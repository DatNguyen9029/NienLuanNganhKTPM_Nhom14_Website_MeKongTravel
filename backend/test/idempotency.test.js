const test = require("node:test");
const assert = require("node:assert/strict");

const { createSupportRepository } = require("../repositories/support.repository");
const { createItineraryService } = require("../services/itinerary.service");
const { createSupportService } = require("../services/support.service");
const {
  IdempotencyReplay,
  findIdempotencyResource,
  insertIdempotencyKey,
  isIdempotencyKeyConflict,
  parseIdempotencyKey,
} = require("../utils/idempotency");

test("parseIdempotencyKey chấp nhận UUID và khóa hợp lệ, từ chối giá trị sai", () => {
  assert.equal(parseIdempotencyKey(undefined), null);
  assert.equal(parseIdempotencyKey(""), null);
  assert.equal(parseIdempotencyKey("   "), null);
  assert.equal(parseIdempotencyKey("550e8400-e29b-41d4-a716-446655440000"), "550e8400-e29b-41d4-a716-446655440000");
  assert.equal(parseIdempotencyKey("request.abc_123:40-x"), "request.abc_123:40-x");

  const invalid = [
    "ngắn",                // quá ngắn
    "có dấu cách",         // chứa khoảng trắng
    "có/dấu/gạch/chéo",    // ký tự không cho phép
    "chữ'quote",           // nháy đơn không hợp lệ
    "x".repeat(81),        // quá 80 ký tự
  ];
  for (const bad of invalid) {
    assert.throws(
      () => parseIdempotencyKey(bad),
      (error) => error.statusCode === 400 && error.code === "INVALID_IDEMPOTENCY_KEY",
    );
  }
});

test("isIdempotencyKeyConflict chỉ nhận diện ER_DUP_ENTRY", () => {
  assert.equal(isIdempotencyKeyConflict({ code: "ER_DUP_ENTRY" }), true);
  assert.equal(isIdempotencyKeyConflict({ code: "ER_LOCK_DEADLOCK" }), false);
  assert.equal(isIdempotencyKeyConflict(null), false);
});

test("findIdempotencyResource và insertIdempotencyKey dùng tham số hóa", async () => {
  const seen = [];
  const executor = {
    async execute(sql, params) {
      seen.push({ sql, params });
      return [[{ RESOURCE_ID: "resource-1" }]];
    },
  };

  assert.equal(await findIdempotencyResource(executor, { ndMa: "u1", key: "key-1", endpoint: "POST /api/support" }), "resource-1");
  await insertIdempotencyKey(executor, { ndMa: "u1", key: "key-1", endpoint: "POST /api/support" });

  assert.equal(seen[0].params[0], "u1");
  assert.match(seen[0].sql, /WHERE ND_MA = \? AND IDEMPOTENCY_KEY = \? AND ENDPOINT = \?/);
  assert.equal(seen[1].params[1], "key-1");
  assert.match(seen[1].sql, /INSERT INTO IDEMPOTENCY_KEYS/);
});

test("T09 tạo yêu cầu hỗ trợ: ghi khóa idempotency và hoàn tất khóa trong cùng transaction", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => calls.push("begin"),
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("INSERT INTO IDEMPOTENCY_KEYS")) return [{ affectedRows: 1 }];
      if (sql.includes("INSERT INTO YEU_CAU_HT")) return [{ affectedRows: 1 }];
      if (sql.includes("UPDATE IDEMPOTENCY_KEYS")) return [{ affectedRows: 1 }];
      if (sql.includes("FROM YEU_CAU_HT")) {
        return [[{
          YCHT_MA: params[0],
          YCHT_TIEU_DE: "Khong the dang nhap",
          YCHT_NOI_DUNG: "Noi dung yeu cau ho tro du dai.",
          YCHT_TRANG_THAI: "CHO_XU_LY",
          YCHT_NGAY_TAO: "2026-11-16 00:00:00",
          YCHT_NGAY_CAP_NHAT: null,
          YCHT_PHIEN_BAN: 1,
          ND_MA: "user-1",
        }]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    commit: async () => calls.push("commit"),
    rollback: async () => calls.push("rollback"),
    release: () => calls.push("release"),
  };
  const notifications = [];
  const repository = createSupportRepository(
    { getConnection: async () => connection },
    { create: async (...args) => notifications.push(args) },
  );

  const result = await repository.create({
    userId: "user-1",
    tieuDe: "Khong the dang nhap",
    noiDung: "Noi dung yeu cau ho tro du dai.",
    idempotencyKey: "550e8400-e29b-41d4-a716-446655440000",
  });

  const keyInsert = calls.find((call) => call?.sql?.includes("INSERT INTO IDEMPOTENCY_KEYS"));
  assert.equal(keyInsert.params[1], "550e8400-e29b-41d4-a716-446655440000");
  assert.equal(keyInsert.params[2], "POST /api/support");
  assert.ok(calls.some((call) => call?.sql?.includes("UPDATE IDEMPOTENCY_KEYS")));
  assert.equal(calls.includes("commit"), true);
  assert.equal(result.YCHT_TRANG_THAI, "CHO_XU_LY");
});

test("T09 tạo lặp cùng Idempotency-Key trả về bản ghi cũ, không chèn lại và không thông báo", async () => {
  const calls = [];
  const duplicateKey = Object.assign(new Error("Duplicate entry"), { code: "ER_DUP_ENTRY", errno: 1062 });
  let resourceId = "support-winner";
  const connection = {
    beginTransaction: async () => calls.push("begin"),
    async execute(sql) {
      calls.push(sql);
      if (sql.includes("INSERT INTO IDEMPOTENCY_KEYS")) throw duplicateKey;
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    commit: async () => calls.push("commit"),
    rollback: async () => calls.push("rollback"),
    release: () => calls.push("release"),
  };
  const notifications = [];
  const database = {
    getConnection: async () => connection,
    async execute(sql) {
      calls.push(sql);
      if (sql.includes("SELECT RESOURCE_ID")) return [[{ RESOURCE_ID: resourceId }]];
      if (sql.includes("FROM YEU_CAU_HT")) {
        return [[{
          YCHT_MA: resourceId,
          YCHT_TIEU_DE: "Khong the dang nhap",
          YCHT_NOI_DUNG: "Noi dung yeu cau ho tro du dai.",
          YCHT_TRANG_THAI: "CHO_XU_LY",
          YCHT_NGAY_TAO: "2026-11-16 00:00:00",
          YCHT_NGAY_CAP_NHAT: null,
          YCHT_PHIEN_BAN: 1,
          ND_MA: "user-1",
        }]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const repository = createSupportRepository(
    database,
    { create: async (...args) => notifications.push(args) },
  );

  const result = await repository.create({
    userId: "user-1",
    tieuDe: "Khong the dang nhap",
    noiDung: "Noi dung yeu cau ho tro du dai.",
    idempotencyKey: "550e8400-e29b-41d4-a716-446655440000",
  });

  assert.equal(result.YCHT_MA, "support-winner");
  assert.equal(calls.some((sql) => sql.includes("INSERT INTO YEU_CAU_HT")), false);
  assert.equal(notifications.length, 0);
  assert.ok(calls.includes("rollback"));
  assert.equal(calls.includes("commit"), false);
  assert.equal(resourceId, "support-winner");
});

test("POST /api/itineraries lặp cùng Idempotency-Key trả lại lịch trình cũ thay vì tạo mới", async () => {
  const notifications = [];
  const connection = {
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    async execute(sql) {
      if (sql.includes("INSERT INTO IDEMPOTENCY_KEYS")) {
        // Giao dịch thua chờ khóa unique; khi người thắng commit, dòng khóa đã tồn tại.
        throw Object.assign(new Error("Duplicate entry"), { code: "ER_DUP_ENTRY", errno: 1062 });
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const db = {
    async execute(sql) {
      if (sql.includes("SELECT RESOURCE_ID")) return [[{ RESOURCE_ID: "lt-winner" }]];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const service = createItineraryService({
    itineraryRepository: {
      findNameConflict: async () => null,
      findById: async () => ({
        LT_MA: "lt-winner",
        LT_TEN: "Lịch trình đã lưu",
        LT_SO_NGAY: 1,
        LT_PHIEN_BAN: 1,
        LT_DIEM_XUAT_PHAT_TT_MA: null,
        LT_DIEM_KET_THUC_TT_MA: null,
      }),
      findTinhThanhByLtMa: async () => [],
      findDaysAndSpotsByItineraryId: async () => [],
    },
    provinceRepository: { findById: async () => null },
    notificationRepository: { create: async (...args) => notifications.push(args) },
    transaction: async (work) => work(connection),
    db,
  });

  const result = await service.createItinerary("user-1", {
    ten: "Lịch trình đã lưu",
    soNgay: 1,
    tinhThanhIds: [],
    ngayLichTrinh: [{
      soThuTu: 1,
      diemThamQuan: [{ diaDiemMa: "destination-1", gioBatDau: "08:00", gioKetThuc: "09:00" }],
    }],
  }, { idempotencyKey: "request-abc123def456" });

  assert.equal(result.LT_MA, "lt-winner");
  assert.equal(result.LT_TEN, "Lịch trình đã lưu");
  assert.equal(notifications.length, 0);
});

test("service support truyền Idempotency-Key từ controller xuống repository", async () => {
  let createArgs;
  const service = createSupportService({
    supportRepository: {
      create: async (args) => {
        createArgs = args;
        return { YCHT_MA: "support-1" };
      },
    },
  });

  await service.createRequest("user-1", {
    tieuDe: " Khong the dang nhap ",
    noiDung: " Noi dung yeu cau ho tro du dai. ",
  }, { idempotencyKey: "550e8400-e29b-41d4-a716-446655440000" });

  assert.equal(createArgs.idempotencyKey, "550e8400-e29b-41d4-a716-446655440000");
  await service.createRequest("user-1", {
    tieuDe: " Khong the dang nhap ",
    noiDung: " Noi dung yeu cau ho tro du dai. ",
  });
  assert.equal(Object.prototype.hasOwnProperty.call(createArgs, "idempotencyKey"), false);
});

test("IdempotencyReplay mang đủ thông tin để khôi phục bản ghi cần trả lại", () => {
  const replay = new IdempotencyReplay({ ndMa: "u1", endpoint: "POST /api/support", key: "k" });
  assert.equal(replay.ndMa, "u1");
  assert.equal(replay.endpoint, "POST /api/support");
  assert.equal(replay.key, "k");
});
