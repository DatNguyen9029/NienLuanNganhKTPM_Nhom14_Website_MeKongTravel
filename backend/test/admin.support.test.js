const test = require("node:test");
const assert = require("node:assert/strict");

const { createSupportRepository } = require("../repositories/support.repository");
const { createSupportService } = require("../services/support.service");
const {
  adminSupportQuerySchema,
  updateSupportRequestSchema,
} = require("../validators/support.validator");

const requestRow = {
  YCHT_MA: "support-1",
  YCHT_TIEU_DE: "Khong the dang nhap",
  YCHT_NOI_DUNG: "Toi khong the dang nhap vao tai khoan.",
  YCHT_TRANG_THAI: "CHO_XU_LY",
  YCHT_NGAY_TAO: "2026-10-25 10:00:00",
  YCHT_NGAY_CAP_NHAT: null,
  YCHT_PHIEN_BAN: 4,
  NGUOI_GUI_MA: "user-1",
  NGUOI_GUI_HO_TEN: "Integration User",
  NGUOI_GUI_EMAIL: "user@example.com",
  ND_MAT_KHAU_HASH: "must-not-leak",
};

const historyRow = {
  LSHT_MA: "history-1",
  LSHT_LOAI_THAO_TAC: "CAP_NHAT_TRANG_THAI",
  LSHT_TRANG_THAI_CU: "CHO_XU_LY",
  LSHT_TRANG_THAI_MOI: "DANG_XU_LY",
  LSHT_NOI_DUNG: "Dang kiem tra",
  LSHT_NGAY_TAO: "2026-10-25 11:00:00",
  ADMIN_MA: "admin-1",
  ADMIN_HO_TEN: "Admin",
  ADMIN_EMAIL: "admin@example.com",
  ND_MAT_KHAU_HASH: "must-not-leak",
};

test("T11 admin xem danh sach phan trang va danh sach rong", async () => {
  let filters;
  const service = createSupportService({
    supportRepository: {
      findAllForAdmin: async (args) => {
        filters = args;
        return { supportRequests: [requestRow], total: 11 };
      },
    },
  });

  const result = await service.listForAdmin({
    search: "user@example.com",
    status: "CHO_XU_LY",
    page: 2,
    pageSize: 10,
  });
  assert.deepEqual(filters, {
    search: "user@example.com",
    status: "CHO_XU_LY",
    limit: 10,
    offset: 10,
  });
  assert.equal(result.supportRequests.length, 1);
  assert.equal("YCHT_NOI_DUNG" in result.supportRequests[0], false);
  assert.equal("ND_MAT_KHAU_HASH" in result.supportRequests[0], false);
  assert.deepEqual(result.pagination, { page: 2, pageSize: 10, total: 11, totalPages: 2 });

  const emptyService = createSupportService({
    supportRepository: { findAllForAdmin: async () => ({ supportRequests: [], total: 0 }) },
  });
  const empty = await emptyService.listForAdmin({ search: "missing", page: 1, pageSize: 10 });
  assert.deepEqual(empty.supportRequests, []);
  assert.equal(empty.pagination.totalPages, 0);
});

test("T11 xem chi tiet khong tra hash hoac duong dan file", async () => {
  const service = createSupportService({
    supportRepository: {
      findDetailForAdmin: async () => ({
        supportRequest: requestRow,
        attachments: [{
          TEP_MA: "attachment-1",
          TEP_TEN: "document.pdf",
          TEP_DUONG_DAN: "secret-storage-name.pdf",
          TEP_LOAI_MIME: "application/pdf",
          TEP_DUNG_LUONG: 100,
          TEP_NGAY_TAI_LEN: "2026-10-25 10:30:00",
          YCHT_MA: "support-1",
        }],
        history: [historyRow],
      }),
    },
  });

  const detail = await service.getDetailForAdmin("support-1");
  assert.equal(detail.YCHT_NOI_DUNG, requestRow.YCHT_NOI_DUNG);
  assert.equal(detail.sender.ND_EMAIL, "user@example.com");
  assert.equal("ND_MAT_KHAU_HASH" in detail.sender, false);
  assert.equal("TEP_DUONG_DAN" in detail.attachments[0], false);
  assert.equal("ND_MAT_KHAU_HASH" in detail.history[0].admin, false);
});

test("T11 chi tiet ID khong ton tai tra RESOURCE_NOT_FOUND", async () => {
  const service = createSupportService({
    supportRepository: { findDetailForAdmin: async () => null },
  });

  await assert.rejects(
    service.getDetailForAdmin("missing-support"),
    (error) => error.statusCode === 404 && error.code === "RESOURCE_NOT_FOUND",
  );
});

test("T11 cap nhat trang thai lay adminId tu JWT va tra lich su", async () => {
  let updateArgs;
  const service = createSupportService({
    supportRepository: {
      findById: async () => requestRow,
      updateForAdmin: async (args) => {
        updateArgs = args;
        return {
          supportRequest: { ...requestRow, YCHT_TRANG_THAI: "DANG_XU_LY" },
          historyEntry: historyRow,
        };
      },
    },
  });

  const result = await service.updateForAdmin("admin-from-token", "support-1", {
    trangThai: "DANG_XU_LY",
    noiDung: " Dang kiem tra ",
    adminId: "spoofed-admin",
  });
  assert.deepEqual(updateArgs, {
    supportRequestId: "support-1",
    adminId: "admin-from-token",
    status: "DANG_XU_LY",
    content: "Dang kiem tra",
    expectedVersion: 4,
  });
  assert.equal(result.supportRequest.YCHT_TRANG_THAI, "DANG_XU_LY");
  assert.equal(result.historyEntry.admin.ND_MA, "admin-1");
});

test("T11 validator tu choi trang thai sai va TU_CHOI khong co ly do", () => {
  assert.ok(updateSupportRequestSchema.validate({ trangThai: "KHONG_HOP_LE" }).error);
  assert.ok(updateSupportRequestSchema.validate({ trangThai: "TU_CHOI" }).error);
  assert.ok(updateSupportRequestSchema.validate({}).error);
  assert.equal(updateSupportRequestSchema.validate({ noiDung: "Can bo sung them thong tin" }).error, undefined);
  assert.equal(updateSupportRequestSchema.validate({
    trangThai: "TU_CHOI",
    noiDung: "Yeu cau khong thuoc pham vi ho tro",
  }).error, undefined);
  assert.equal(adminSupportQuerySchema.validate({ status: "dang_xu_ly" }).value.status, "DANG_XU_LY");
});

test("T11 transaction rollback neu ghi lich su that bai", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => calls.push("begin"),
    execute: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes("SELECT YCHT_TRANG_THAI")) return [[{ YCHT_TRANG_THAI: "CHO_XU_LY" }]];
      if (sql.includes("UPDATE YEU_CAU_HT")) return [{ affectedRows: 1 }];
      if (sql.includes("INSERT INTO LICH_SU_HT")) throw new Error("simulated history failure");
      throw new Error("unexpected SQL");
    },
    commit: async () => calls.push("commit"),
    rollback: async () => calls.push("rollback"),
    release: () => calls.push("release"),
  };
  const repository = createSupportRepository(
    { getConnection: async () => connection },
    { create: async () => {} },
  );

  await assert.rejects(
    repository.updateForAdmin({
      supportRequestId: "support-1",
      adminId: "admin-1",
      status: "DANG_XU_LY",
      content: "Dang kiem tra",
    }),
    /simulated history failure/,
  );
  assert.ok(calls.includes("rollback"));
  assert.equal(calls.includes("commit"), false);
  assert.ok(calls.includes("release"));
});

test("T11 phan hoi khong doi trang thai van duoc ghi trong transaction", async () => {
  const sqlCalls = [];
  const connection = {
    beginTransaction: async () => {},
    execute: async (sql, params) => {
      sqlCalls.push({ sql, params });
      if (sql.includes("SELECT YCHT_TRANG_THAI")) {
        return [[{ YCHT_TRANG_THAI: "DANG_XU_LY", ND_MA: "user-1", YCHT_TIEU_DE: "Cần hỗ trợ" }]];
      }
      if (sql.includes("UPDATE YEU_CAU_HT")) return [{ affectedRows: 1 }];
      if (sql.includes("INSERT INTO LICH_SU_HT")) return [{ affectedRows: 1 }];
      if (sql.includes("WHERE request.YCHT_MA")) return [[{ ...requestRow, YCHT_TRANG_THAI: "DANG_XU_LY" }]];
      if (sql.includes("WHERE history.LSHT_MA")) {
        return [[{
          ...historyRow,
          LSHT_LOAI_THAO_TAC: "PHAN_HOI",
          LSHT_TRANG_THAI_CU: null,
          LSHT_TRANG_THAI_MOI: null,
          LSHT_NOI_DUNG: "Can bo sung them thong tin",
        }]];
      }
      throw new Error("unexpected SQL");
    },
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  };
  const notifications = [];
  const repository = createSupportRepository(
    { getConnection: async () => connection },
    { create: async (...args) => notifications.push(args) },
  );

  const result = await repository.updateForAdmin({
    supportRequestId: "support-1",
    adminId: "admin-1",
    content: "Can bo sung them thong tin",
  });

  const updateCall = sqlCalls.find((call) => call.sql.includes("UPDATE YEU_CAU_HT"));
  const historyCall = sqlCalls.find((call) => call.sql.includes("INSERT INTO LICH_SU_HT"));
  assert.deepEqual(updateCall.params, ["DANG_XU_LY", "support-1"]);
  assert.equal(historyCall.params[1], "PHAN_HOI");
  assert.equal(notifications[0][0].recipientUserId, "user-1");
  assert.equal(notifications[0][1], connection);
  assert.equal(historyCall.params[2], null);
  assert.equal(historyCall.params[3], null);
  assert.equal(historyCall.params[4], "Can bo sung them thong tin");
  assert.equal(result.historyEntry.LSHT_LOAI_THAO_TAC, "PHAN_HOI");
});

test("T11 rollback cập nhật nếu không ghi được thông báo cho người gửi", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => {},
    execute: async (sql) => {
      calls.push(sql);
      if (sql.includes("SELECT YCHT_TRANG_THAI")) {
        return [[{ YCHT_TRANG_THAI: "CHO_XU_LY", ND_MA: "user-1", YCHT_TIEU_DE: "Cần hỗ trợ" }]];
      }
      if (sql.includes("UPDATE YEU_CAU_HT") || sql.includes("INSERT INTO LICH_SU_HT")) {
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("WHERE request.YCHT_MA")) return [[requestRow]];
      if (sql.includes("WHERE history.LSHT_MA")) return [[historyRow]];
      throw new Error("unexpected SQL");
    },
    commit: async () => calls.push("commit"),
    rollback: async () => calls.push("rollback"),
    release: () => {},
  };
  const repository = createSupportRepository(
    { getConnection: async () => connection },
    { create: async () => { throw new Error("notification insert failed"); } },
  );

  await assert.rejects(
    repository.updateForAdmin({
      supportRequestId: "support-1",
      adminId: "admin-1",
      status: "DANG_XU_LY",
    }),
    /notification insert failed/,
  );
  assert.ok(calls.includes("rollback"));
  assert.equal(calls.includes("commit"), false);
});

test("T11 máy trạng thái từ chối chuyển không hợp lệ và rollback nguyên transaction", async () => {
  for (const [from, to] of [
    ["CHO_XU_LY", "DA_XU_LY"],
    ["DANG_XU_LY", "CHO_XU_LY"],
    ["DA_XU_LY", "DANG_XU_LY"],
    ["DA_XU_LY", "CHO_XU_LY"],
    ["TU_CHOI", "DANG_XU_LY"],
    ["TU_CHOI", "CHO_XU_LY"],
  ]) {
    const calls = [];
    const connection = {
      beginTransaction: async () => calls.push("begin"),
      execute: async (sql, params) => {
        calls.push({ sql, params });
        if (sql.includes("SELECT YCHT_TRANG_THAI")) {
          return [[{ YCHT_TRANG_THAI: from, YCHT_PHIEN_BAN: 3, ND_MA: "user-1", YCHT_TIEU_DE: "Cần hỗ trợ" }]];
        }
        throw new Error(`unexpected SQL: ${sql}`);
      },
      commit: async () => calls.push("commit"),
      rollback: async () => calls.push("rollback"),
      release: async () => calls.push("release"),
    };
    const notifications = [];
    const repository = createSupportRepository(
      { getConnection: async () => connection },
      { create: async (...args) => notifications.push(args) },
    );

    await assert.rejects(
      repository.updateForAdmin({ supportRequestId: "support-1", adminId: "admin-1", status: to, content: "Nội dung đủ dài" }),
      (error) => error.statusCode === 409 && error.code === "SUPPORT_STATUS_TRANSITION_INVALID",
    );
    assert.ok(calls.includes("rollback"), "rollback được gọi");
    assert.equal(calls.some((call) => call?.sql?.includes("UPDATE YEU_CAU_HT")), false);
    assert.equal(calls.some((call) => call?.sql?.includes("INSERT INTO LICH_SU_HT")), false);
    assert.equal(calls.includes("commit"), false);
    assert.equal(notifications.length, 0);
  }
});

test("T11 máy trạng thái từ chối gửi lại trạng thái hiện tại", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => {},
    execute: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes("SELECT YCHT_TRANG_THAI")) {
        return [[{ YCHT_TRANG_THAI: "DANG_XU_LY", YCHT_PHIEN_BAN: 7, ND_MA: "user-1", YCHT_TIEU_DE: "Cần hỗ trợ" }]];
      }
      throw new Error(`unexpected SQL: ${sql}`);
    },
    commit: async () => calls.push("commit"),
    rollback: async () => calls.push("rollback"),
    release: async () => calls.push("release"),
  };
  const repository = createSupportRepository({ getConnection: async () => connection }, { create: async () => {} });

  await assert.rejects(
    repository.updateForAdmin({ supportRequestId: "support-1", adminId: "admin-1", status: "DANG_XU_LY" }),
    (error) => error.statusCode === 409 && error.code === "SUPPORT_STATUS_TRANSITION_INVALID",
  );
  assert.equal(calls.includes("commit"), false);
  assert.equal(calls.some((call) => call?.sql?.includes("UPDATE YEU_CAU_HT")), false);
});

test("T11 máy trạng thái cho phép chuỗi hợp lệ CHO_XU_LY -> DANG_XU_LY -> DA_XU_LY", async () => {
  const applied = [];
  let currentStatus = "CHO_XU_LY";
  let currentVersion = 1;
  const connection = {
    beginTransaction: async () => {},
    execute: async (sql, params) => {
      if (sql.includes("SELECT YCHT_TRANG_THAI")) {
        return [[{ YCHT_TRANG_THAI: currentStatus, YCHT_PHIEN_BAN: currentVersion, ND_MA: "user-1", YCHT_TIEU_DE: "Cần hỗ trợ" }]];
      }
      if (sql.includes("UPDATE YEU_CAU_HT")) {
        currentStatus = params[0];
        currentVersion += 1;
        applied.push(["update", params[0]]);
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("INSERT INTO LICH_SU_HT")) {
        applied.push(["history", params[2], params[3]]);
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("WHERE request.YCHT_MA")) {
        return [[{ ...requestRow, YCHT_TRANG_THAI: currentStatus, YCHT_PHIEN_BAN: currentVersion }]];
      }
      if (sql.includes("WHERE history.LSHT_MA")) {
        return [[{ ...historyRow, LSHT_TRANG_THAI_MOI: currentStatus }]];
      }
      throw new Error(`unexpected SQL: ${sql}`);
    },
    commit: async () => applied.push(["commit"]),
    rollback: async () => applied.push(["rollback"]),
    release: async () => applied.push(["release"]),
  };
  const repository = createSupportRepository({ getConnection: async () => connection }, { create: async () => {} });

  await repository.updateForAdmin({ supportRequestId: "support-1", adminId: "admin-1", status: "DANG_XU_LY" });
  assert.equal(currentStatus, "DANG_XU_LY");
  await repository.updateForAdmin({ supportRequestId: "support-1", adminId: "admin-1", status: "DA_XU_LY" });
  assert.equal(currentStatus, "DA_XU_LY");
  assert.equal(applied.filter(([name]) => name === "update").length, 2);
  assert.equal(applied.filter(([name]) => name === "rollback").length, 0);
});

test("T11 cap nhat ID khong ton tai tra RESOURCE_NOT_FOUND", async () => {
  const service = createSupportService({
    supportRepository: {
      findById: async () => null,
      updateForAdmin: async () => null,
    },
  });

  await assert.rejects(
    service.updateForAdmin("admin-1", "missing-support", { trangThai: "DANG_XU_LY" }),
    (error) => error.statusCode === 404 && error.code === "RESOURCE_NOT_FOUND",
  );
});

test("T11 SQL danh sach dung placeholders cho search, status va phan trang", async () => {
  const calls = [];
  const repository = createSupportRepository({
    async execute(sql, params) {
      calls.push({ sql, params });
      return calls.length === 1 ? [[{ total: 1 }]] : [[requestRow]];
    },
  });

  await repository.findAllForAdmin({
    search: "user@example.com",
    status: "CHO_XU_LY",
    limit: 20,
    offset: 40,
  });
  assert.deepEqual(calls[0].params, [
    "%user@example.com%",
    "%user@example.com%",
    "%user@example.com%",
    "CHO_XU_LY",
  ]);
  assert.deepEqual(calls[1].params.slice(-2), [20, 40]);
  assert.equal(calls[1].sql.includes("user@example.com"), false);
});
