const test = require("node:test");
const assert = require("node:assert/strict");

const { createSupportRepository } = require("../repositories/support.repository");
const { createSupportService } = require("../services/support.service");
const {
  createSupportRequestSchema,
  userSupportQuerySchema,
} = require("../validators/support.validator");

const supportRequest = {
  YCHT_MA: "support-1",
  YCHT_TIEU_DE: "Khong the dang nhap",
  YCHT_NOI_DUNG: "Toi khong the dang nhap vao tai khoan.",
  YCHT_TRANG_THAI: "CHO_XU_LY",
  YCHT_NGAY_TAO: "2026-10-25 10:00:00",
  YCHT_NGAY_CAP_NHAT: null,
  ND_MA: "user-from-token",
};

test("T09 tao yeu cau ho tro bang userId tu JWT", async () => {
  let createArgs;
  const service = createSupportService({
    supportRepository: {
      create: async (args) => {
        createArgs = args;
        return supportRequest;
      },
    },
  });

  const result = await service.createRequest("user-from-token", {
    tieuDe: " Khong the dang nhap ",
    noiDung: " Toi khong the dang nhap vao tai khoan. ",
    ND_MA: "spoofed-user",
  });

  assert.deepEqual(createArgs, {
    userId: "user-from-token",
    tieuDe: "Khong the dang nhap",
    noiDung: "Toi khong the dang nhap vao tai khoan.",
  });
  assert.equal(result.YCHT_TRANG_THAI, "CHO_XU_LY");
});

test("T09 validate tieu de, noi dung va tu choi field ND_MA", () => {
  const valid = createSupportRequestSchema.validate({
    tieuDe: "Khong the dang nhap",
    noiDung: "Toi khong the dang nhap vao tai khoan.",
  });
  assert.equal(valid.error, undefined);

  const invalid = createSupportRequestSchema.validate({
    tieuDe: "Ngan",
    noiDung: "Qua ngan",
    ND_MA: "spoofed-user",
  }, { abortEarly: false });
  assert.ok(invalid.error);
  assert.equal(invalid.error.details.length, 3);
});

test("T09 dung parameterized SQL va gan trang thai CHO_XU_LY", async () => {
  const calls = [];
  const notifications = [];
  const connection = {
    beginTransaction: async () => {},
    async execute(sql, params) {
      calls.push({ sql, params });
      return calls.length === 1 ? [{ affectedRows: 1 }] : [[supportRequest]];
    },
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  };
  const repository = createSupportRepository(
    { getConnection: async () => connection },
    { create: async (...args) => notifications.push(args) },
  );

  await repository.create({
    userId: "user-from-token",
    tieuDe: "Khong the dang nhap",
    noiDung: "Toi khong the dang nhap vao tai khoan.",
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].params[1], "Khong the dang nhap");
  assert.equal(calls[0].params[2], "Toi khong the dang nhap vao tai khoan.");
  assert.equal(calls[0].params[3], "user-from-token");
  assert.equal(calls[0].sql.includes("Khong the dang nhap"), false);
  assert.ok(calls[0].sql.includes("'CHO_XU_LY'"));
  assert.deepEqual(calls[1].params, [calls[0].params[0]]);
  assert.equal(notifications[0][0].recipientRole, "ADMIN");
  assert.equal(notifications[0][1], connection);
});

test("Support history validates pagination and enforces its bounds", () => {
  assert.deepEqual(userSupportQuerySchema.validate({}).value, { page: 1, pageSize: 10 });
  assert.equal(userSupportQuerySchema.validate({ page: 2, pageSize: 100 }).error, undefined);
  assert.ok(userSupportQuerySchema.validate({ page: 0 }).error);
  assert.ok(userSupportQuerySchema.validate({ pageSize: 101 }).error);
});

test("Support history list is paginated and scoped to the JWT user", async () => {
  let received;
  const service = createSupportService({
    supportRepository: {
      findAllForUser: async (args) => {
        received = args;
        return {
          supportRequests: [{
            ...supportRequest,
            NGUOI_GUI_MA: "user-from-token",
            NGUOI_GUI_HO_TEN: "Integration User",
            NGUOI_GUI_EMAIL: "user@example.com",
            ND_MAT_KHAU_HASH: "must-not-leak",
          }],
          total: 11,
        };
      },
    },
  });

  const result = await service.listForUser("user-from-token", { page: 2, pageSize: 10 });
  assert.deepEqual(received, { userId: "user-from-token", limit: 10, offset: 10 });
  assert.equal(result.supportRequests[0].YCHT_MA, "support-1");
  assert.equal("YCHT_NOI_DUNG" in result.supportRequests[0], false);
  assert.equal("ND_MAT_KHAU_HASH" in result.supportRequests[0], false);
  assert.deepEqual(result.pagination, { page: 2, pageSize: 10, total: 11, totalPages: 2 });
});

test("Support history detail returns safe metadata and omits staff email", async () => {
  let received;
  const service = createSupportService({
    supportRepository: {
      findDetailForUser: async (supportRequestId, userId) => {
        received = { supportRequestId, userId };
        return {
          supportRequest: {
            ...supportRequest,
            NGUOI_GUI_MA: "user-from-token",
            NGUOI_GUI_HO_TEN: "Integration User",
            NGUOI_GUI_EMAIL: "user@example.com",
            ND_MAT_KHAU_HASH: "must-not-leak",
          },
          attachments: [{
            TEP_MA: "attachment-1",
            TEP_TEN: "document.pdf",
            TEP_DUONG_DAN: "secret-storage-name.pdf",
            TEP_LOAI_MIME: "application/pdf",
            TEP_DUNG_LUONG: 100,
            TEP_NGAY_TAI_LEN: "2026-10-25 10:30:00",
            YCHT_MA: "support-1",
          }],
          history: [{
            LSHT_MA: "history-1",
            LSHT_LOAI_THAO_TAC: "PHAN_HOI",
            LSHT_TRANG_THAI_CU: null,
            LSHT_TRANG_THAI_MOI: null,
            LSHT_NOI_DUNG: "Dang kiem tra",
            LSHT_NGAY_TAO: "2026-10-25 11:00:00",
            ADMIN_MA: "admin-1",
            ADMIN_HO_TEN: "Admin",
            ADMIN_EMAIL: "admin@example.com",
            ND_MAT_KHAU_HASH: "must-not-leak",
          }],
        };
      },
    },
  });

  const detail = await service.getDetailForUser("user-from-token", "support-1");
  assert.deepEqual(received, { supportRequestId: "support-1", userId: "user-from-token" });
  assert.equal(detail.YCHT_NOI_DUNG, supportRequest.YCHT_NOI_DUNG);
  assert.equal("TEP_DUONG_DAN" in detail.attachments[0], false);
  assert.deepEqual(detail.history[0].admin, { ND_HO_TEN: "Admin" });
  assert.equal("ND_EMAIL" in detail.history[0].admin, false);
  assert.equal("ND_MAT_KHAU_HASH" in detail.history[0].admin, false);
});

test("Support history detail treats another user's request as not found", async () => {
  const service = createSupportService({
    supportRepository: { findDetailForUser: async () => null },
  });

  await assert.rejects(
    service.getDetailForUser("user-from-token", "other-users-request"),
    (error) => error.statusCode === 404 && error.code === "RESOURCE_NOT_FOUND",
  );
});

test("Support history repository always filters lists and details by owner ID", async () => {
  const calls = [];
  const repository = createSupportRepository({
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("COUNT(*)")) return [[{ total: 1 }]];
      if (sql.includes("WHERE request.YCHT_MA = ? AND request.ND_MA = ?")) {
        return [[{ ...supportRequest }]];
      }
      if (sql.includes("FROM YEU_CAU_HT request")) return [[{ ...supportRequest }]];
      if (sql.includes("FROM TEP_DINH_KEM")) return [[{ TEP_MA: "attachment-1" }]];
      if (sql.includes("FROM LICH_SU_HT history")) return [[{ LSHT_MA: "history-1" }]];
      throw new Error("unexpected SQL");
    },
  });

  await repository.findAllForUser({ userId: "user-1", limit: 10, offset: 0 });
  const detail = await repository.findDetailForUser("support-1", "user-1");

  assert.match(calls[0].sql, /WHERE request\.ND_MA = \?/);
  assert.deepEqual(calls[0].params, ["user-1"]);
  assert.match(calls[1].sql, /WHERE request\.ND_MA = \?/);
  assert.deepEqual(calls[1].params, ["user-1", 10, 0]);
  assert.match(calls[2].sql, /WHERE request\.YCHT_MA = \? AND request\.ND_MA = \?/);
  assert.deepEqual(calls[2].params, ["support-1", "user-1"]);
  assert.equal(detail.attachments.length, 1);
  assert.equal(detail.history.length, 1);
});
