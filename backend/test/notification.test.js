const test = require("node:test");
const assert = require("node:assert/strict");

const { createNotificationRepository } = require("../repositories/notification.repository");
const { createNotificationService } = require("../services/notification.service");
const {
  notificationParamsSchema,
  notificationQuerySchema,
} = require("../validators/notification.validator");

const notificationRow = {
  TB_MA: "b3f09d53-a9ea-4c7a-b95f-768e48ef3bc9",
  TB_LOAI: "SUPPORT",
  TB_TIEU_DE: "Yêu cầu hỗ trợ đã được cập nhật",
  TB_NOI_DUNG: "Đội ngũ đã cập nhật yêu cầu.",
  TB_DUONG_DAN: "/support/requests",
  TB_NGAY_TAO: "2026-10-25 11:00:00",
  DA_XEM: 0,
};

test("notification list is scoped to the current user and role", async () => {
  const calls = [];
  const repository = createNotificationRepository({
    async execute(sql, params) {
      calls.push({ sql, params });
      return calls.length === 1
        ? [[{ total: 3, unreadCount: 2 }]]
        : [[notificationRow]];
    },
  });

  const result = await repository.listForRecipient({
    userId: "user-1",
    role: "USER",
    limit: 10,
    offset: 0,
  });

  assert.deepEqual(calls[0].params, ["user-1", "user-1", "user-1", "USER"]);
  assert.deepEqual(calls[1].params, ["user-1", "user-1", "user-1", "USER", 10, 0]);
  assert.match(calls[0].sql, /notification\.TB_ND_MA = \?/);
  assert.match(calls[0].sql, /notification\.TB_VAI_TRO_NHAN = \?/);
  assert.match(calls[0].sql, /THONG_BAO_DA_AN/);
  assert.equal(result.total, 3);
  assert.equal(result.unreadCount, 2);
});

test("notification creation uses the transaction executor and requires one recipient", async () => {
  const calls = [];
  const executor = {
    async execute(sql, params) {
      calls.push({ sql, params });
      return [{ affectedRows: 1 }];
    },
  };
  const repository = createNotificationRepository({});

  await repository.create({
    recipientRole: "ADMIN",
    type: "SUPPORT",
    title: "Yêu cầu mới",
    message: "Có yêu cầu hỗ trợ mới.",
    url: "/admin/support",
  }, executor);

  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /INSERT INTO THONG_BAO/);
  assert.deepEqual(calls[0].params.slice(1), [
    null,
    "ADMIN",
    "SUPPORT",
    "Yêu cầu mới",
    "Có yêu cầu hỗ trợ mới.",
    "/admin/support",
  ]);
  await assert.rejects(
    repository.create({
      recipientUserId: "user-1",
      recipientRole: "USER",
      type: "SUPPORT",
      title: "Tiêu đề",
      message: "Nội dung",
      url: "/",
    }, executor),
    /đúng một đối tượng nhận/,
  );
});

test("notification read endpoint cannot mark another recipient's notification", async () => {
  const calls = [];
  const repository = createNotificationRepository({
    async execute(sql, params) {
      calls.push({ sql, params });
      return [[]];
    },
  });

  const marked = await repository.markAsRead({
    notificationId: notificationRow.TB_MA,
    userId: "user-1",
    role: "USER",
  });

  assert.equal(marked, false);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].params, [notificationRow.TB_MA, "user-1", "USER", "user-1"]);
});

test("notification deletion hides only the current recipient's notification", async () => {
  const calls = [];
  const repository = createNotificationRepository({
    async execute(sql, params) {
      calls.push({ sql, params });
      return [{ affectedRows: 1 }];
    },
  });

  const deleted = await repository.deleteForRecipient({
    notificationId: notificationRow.TB_MA,
    userId: "user-1",
    role: "USER",
  });

  assert.equal(deleted, true);
  assert.match(calls[0].sql, /INSERT INTO THONG_BAO_DA_AN/);
  assert.match(calls[0].sql, /notification\.TB_ND_MA = \?/);
  assert.match(calls[0].sql, /notification\.TB_VAI_TRO_NHAN = \?/);
  assert.deepEqual(calls[0].params, [
    "user-1",
    notificationRow.TB_MA,
    "user-1",
    "USER",
    "user-1",
  ]);
});

test("notification deletion reports an ID outside the recipient scope as not found", async () => {
  const repository = createNotificationRepository({
    execute: async () => [{ affectedRows: 0 }],
  });

  const deleted = await repository.deleteForRecipient({
    notificationId: notificationRow.TB_MA,
    userId: "other-user",
    role: "USER",
  });

  assert.equal(deleted, false);
});

test("notification service returns a frontend-friendly paginated response", async () => {
  const service = createNotificationService({
    notificationRepository: {
      listForRecipient: async (args) => {
        assert.deepEqual(args, { userId: "user-1", role: "ADMIN", limit: 10, offset: 10 });
        return { notifications: [notificationRow], total: 11, unreadCount: 2 };
      },
    },
  });

  const result = await service.listForRecipient("user-1", "admin", { page: 2, pageSize: 10 });

  assert.deepEqual(result, {
    notifications: [{
      id: notificationRow.TB_MA,
      type: "SUPPORT",
      title: notificationRow.TB_TIEU_DE,
      message: notificationRow.TB_NOI_DUNG,
      url: notificationRow.TB_DUONG_DAN,
      createdAt: notificationRow.TB_NGAY_TAO,
      isRead: false,
    }],
    unreadCount: 2,
    pagination: { page: 2, pageSize: 10, totalItems: 11, totalPages: 2 },
  });
});

test("notification service returns 404 when a recipient deletes an unavailable notification", async () => {
  const service = createNotificationService({
    notificationRepository: { deleteForRecipient: async () => false },
  });

  await assert.rejects(
    service.deleteForRecipient("user-1", "user", notificationRow.TB_MA),
    (error) => error.statusCode === 404 && error.code === "RESOURCE_NOT_FOUND",
  );
});

test("notification validators apply bounded pagination and UUID IDs", () => {
  assert.deepEqual(notificationQuerySchema.validate({}).value, { page: 1, pageSize: 10 });
  assert.ok(notificationQuerySchema.validate({ page: 0 }).error);
  assert.ok(notificationQuerySchema.validate({ pageSize: 51 }).error);
  assert.equal(
    notificationParamsSchema.validate({ id: notificationRow.TB_MA }).error,
    undefined,
  );
  assert.ok(notificationParamsSchema.validate({ id: "invalid" }).error);
});
