const test = require("node:test");
const assert = require("node:assert/strict");

const db = require("../config/db");
const destinationRepository = require("../repositories/destination.repository");
const itineraryRepository = require("../repositories/itinerary.repository");
const notificationRepository = require("../repositories/notification.repository");
const supportRepository = require("../repositories/support.repository");
const userRepository = require("../repositories/user.repository");
const { createUserRepository } = require("../repositories/user.repository");
const { createSupportRepository } = require("../repositories/support.repository");

const destinationController = require("../controllers/destination.controller");
const itineraryController = require("../controllers/itinerary.controller");
const supportController = require("../controllers/support.controller");
const userController = require("../controllers/user.controller");

const createResponse = () => {
  const headers = {};
  let statusCode = 200;
  let body;
  return {
    headers,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    },
    set(name, value) {
      headers[name] = value;
      return this;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(value) {
      body = value;
      return this;
    },
  };
};

const fakeTransactionConnection = () => ({
  beginTransaction: async () => {},
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
});

const activeDestination = {
  DD_MA: "dd-1",
  DD_TEN: "Chợ nổi Cái Răng",
  DD_TRANG_THAI: "HOAT_DONG",
  TT_MA: "province-1",
  TT_TRANG_THAI: "HOAT_DONG",
  DD_PHIEN_BAN: 2,
};

test("destination hide gửi If-Match thành CAS và trả ETag phiên bản mới", async (t) => {
  let receivedOptions;
  let receivedData;
  t.mock.method(destinationRepository, "findById", async () => activeDestination);
  t.mock.method(destinationRepository, "update", async (id, data, executor, options) => {
    receivedOptions = options;
    receivedData = data;
    return {
      ...activeDestination,
      DD_TRANG_THAI: data.trangThai ?? activeDestination.DD_TRANG_THAI,
      DD_PHIEN_BAN: 3,
    };
  });

  const res = createResponse();
  await destinationController.hideDestination({
    params: { id: "dd-1" },
    get: (name) => (name === "If-Match" ? '"2"' : undefined),
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers.ETag, '"3"');
  assert.deepEqual(receivedOptions, { expectedVersion: 2 });
  assert.deepEqual(receivedData, { trangThai: "NGUNG_SU_DUNG" });
  assert.equal(res.body.data.destination.DD_TRANG_THAI, "NGUNG_SU_DUNG");
});

test("destination hide với If-Match cũ trả 412 và không ghi dữ liệu", async (t) => {
  t.mock.method(destinationRepository, "findById", async () => activeDestination);
  t.mock.method(destinationRepository, "update", async () => {
    throw new Error("không được update khi If-Match cũ");
  });

  await assert.rejects(
    destinationController.hideDestination({
      params: { id: "dd-1" },
      get: () => '"1"',
    }, createResponse()),
    (error) => error.statusCode === 412
      && error.code === "VERSION_CONFLICT"
      && error.details[0].currentVersion === 2,
  );
});

test("destination headerless race trả 409 CONFLICT_RETRY thay vì ghi đè", async (t) => {
  let reads = 0;
  t.mock.method(destinationRepository, "findById", async () => {
    reads += 1;
    return { ...activeDestination, DD_PHIEN_BAN: reads === 1 ? 2 : 3 };
  });
  t.mock.method(destinationRepository, "update", async () => null);

  await assert.rejects(
    destinationController.hideDestination({
      params: { id: "dd-1" },
      get: () => undefined,
    }, createResponse()),
    (error) => error.statusCode === 409 && error.code === "CONFLICT_RETRY",
  );
  assert.equal(reads, 2);
});

test("itinerary update gửi If-Match thành CAS và trả ETag phiên bản mới", async (t) => {
  let receivedOptions;
  t.mock.method(db, "getConnection", async () => fakeTransactionConnection());
  t.mock.method(itineraryRepository, "findByIdAndUser", async () => ({
    LT_MA: "lt-1",
    LT_TEN: "Lịch trình cũ",
    LT_SO_NGAY: 1,
    LT_PHIEN_BAN: 4,
  }));
  t.mock.method(itineraryRepository, "findNameConflict", async () => null);
  t.mock.method(itineraryRepository, "lockById", async () => ({ LT_MA: "lt-1", ND_MA: "user-1", LT_PHIEN_BAN: 4 }));
  t.mock.method(itineraryRepository, "updateLichTrinh", async (id, fields, connection, options) => {
    receivedOptions = options;
    return { LT_MA: id };
  });
  t.mock.method(itineraryRepository, "findById", async () => ({
    LT_MA: "lt-1",
    LT_TEN: "Lịch trình mới",
    LT_SO_NGAY: 1,
    LT_PHIEN_BAN: 5,
    LT_DIEM_XUAT_PHAT_TT_MA: null,
    LT_DIEM_KET_THUC_TT_MA: null,
  }));
  t.mock.method(itineraryRepository, "findTinhThanhByLtMa", async () => []);
  t.mock.method(itineraryRepository, "findDaysAndSpotsByItineraryId", async () => []);
  t.mock.method(notificationRepository, "create", async () => {});

  const res = createResponse();
  await itineraryController.updateItinerary({
    user: { sub: "user-1" },
    params: { id: "lt-1" },
    body: { ten: "Lịch trình mới" },
    get: () => '"4"',
  }, res, (error) => {
    throw error;
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers.ETag, '"5"');
  assert.deepEqual(receivedOptions, { expectedVersion: 4 });
  assert.equal(res.body.data.LT_TEN, "Lịch trình mới");
});

test("support update gửi If-Match thành CAS và trả ETag phiên bản mới", async (t) => {
  let receivedArgs;
  t.mock.method(supportRepository, "findById", async () => ({
    YCHT_MA: "support-1",
    YCHT_PHIEN_BAN: 2,
  }));
  t.mock.method(supportRepository, "updateForAdmin", async (args) => {
    receivedArgs = args;
    return {
      supportRequest: {
        YCHT_MA: "support-1",
        YCHT_TIEU_DE: "Cần hỗ trợ",
        YCHT_TRANG_THAI: "DANG_XU_LY",
        YCHT_PHIEN_BAN: 3,
        NGUOI_GUI_MA: "user-1",
        NGUOI_GUI_HO_TEN: "Người gửi",
        NGUOI_GUI_EMAIL: "user@example.com",
      },
      historyEntry: {
        LSHT_MA: "history-1",
        ADMIN_MA: "admin-1",
        ADMIN_HO_TEN: "Admin",
        ADMIN_EMAIL: "admin@example.com",
      },
    };
  });

  const res = createResponse();
  await supportController.updateSupportRequestForAdmin({
    user: { sub: "admin-1" },
    params: { id: "support-1" },
    body: { trangThai: "DANG_XU_LY", noiDung: "Đang kiểm tra" },
    get: () => '"2"',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers.ETag, '"3"');
  assert.deepEqual(receivedArgs, {
    supportRequestId: "support-1",
    adminId: "admin-1",
    status: "DANG_XU_LY",
    content: "Đang kiểm tra",
    expectedVersion: 2,
  });
  assert.equal(res.body.data.supportRequest.YCHT_PHIEN_BAN, 3);
});

test("support update không có If-Match vẫn phát hiện dữ liệu đổi giữa hai lần đọc", async (t) => {
  t.mock.method(supportRepository, "findById", async () => ({
    YCHT_MA: "support-1",
    YCHT_PHIEN_BAN: 2,
  }));
  t.mock.method(supportRepository, "updateForAdmin", async () => ({
    conflict: true,
    currentVersion: 3,
  }));

  await assert.rejects(
    supportController.updateSupportRequestForAdmin({
      user: { sub: "admin-1" },
      params: { id: "support-1" },
      body: { noiDung: "Bổ sung thông tin" },
      get: () => undefined,
    }, createResponse()),
    (error) => error.statusCode === 409 && error.code === "CONFLICT_RETRY",
  );
});

test("user profile update gửi If-Match thành CAS và trả ETag phiên bản mới", async (t) => {
  let receivedOptions;
  t.mock.method(userRepository, "findById", async () => ({
    ND_MA: "user-1",
    ND_HO_TEN: "Nguyễn Văn A",
    ND_EMAIL: "user@example.com",
    ND_VAI_TRO: "USER",
    ND_TRANG_THAI: "HOAT_DONG",
    ND_PHIEN_BAN: 7,
  }));
  t.mock.method(userRepository, "updateName", async (id, name, options) => {
    receivedOptions = options;
    return {
      ND_MA: id,
      ND_HO_TEN: name,
      ND_EMAIL: "user@example.com",
      ND_VAI_TRO: "USER",
      ND_TRANG_THAI: "HOAT_DONG",
      ND_PHIEN_BAN: 8,
    };
  });

  const res = createResponse();
  await userController.updateProfile({
    user: { sub: "user-1" },
    body: { hoTen: "Nguyễn Văn B" },
    get: () => '"7"',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers.ETag, '"8"');
  assert.deepEqual(receivedOptions, { expectedVersion: 7 });
  assert.equal(res.body.data.user.ND_PHIEN_BAN, 8);
});

test("destination repository tăng phiên bản và lọc UPDATE theo phiên bản", async (t) => {
  const calls = [];
  t.mock.method(db, "execute", async (sql, params) => {
    calls.push({ sql, params });
    if (sql.startsWith("UPDATE DIA_DIEM")) return [{ affectedRows: 1 }];
    if (sql.includes("FROM DIA_DIEM dd")) {
      return [[{
        DD_MA: "dd-1",
        DD_TEN: "Tên mới",
        DD_PHIEN_BAN: 4,
        DD_CHI_PHI_THAM_KHAO: null,
      }]];
    }
    if (sql.includes("FROM DIA_DIEM_HINH_ANH")) return [[]];
    throw new Error(`Unexpected SQL: ${sql}`);
  });

  const updated = await destinationRepository.update(
    "dd-1",
    { ten: "Tên mới" },
    undefined,
    { expectedVersion: 3 },
  );

  const updateCall = calls.find(({ sql }) => sql.startsWith("UPDATE DIA_DIEM"));
  assert.match(updateCall.sql, /DD_PHIEN_BAN = DD_PHIEN_BAN \+ 1/);
  assert.match(updateCall.sql, /WHERE DD_MA = \? AND DD_PHIEN_BAN = \?/);
  assert.deepEqual(updateCall.params, ["Tên mới", "dd-1", 3]);
  assert.equal(updated.DD_PHIEN_BAN, 4);
});

test("itinerary repository không trả bản ghi khi phiên bản đã đổi", async (t) => {
  const calls = [];
  t.mock.method(db, "execute", async (sql, params) => {
    calls.push({ sql, params });
    if (sql.startsWith("UPDATE LICH_TRINH")) return [{ affectedRows: 0 }];
    throw new Error(`Unexpected SQL: ${sql}`);
  });

  const updated = await itineraryRepository.updateLichTrinh(
    "lt-1",
    { ten: "Tên mới" },
    undefined,
    { expectedVersion: 5 },
  );

  assert.equal(updated, null);
  const updateCall = calls[0];
  assert.match(updateCall.sql, /LT_PHIEN_BAN = LT_PHIEN_BAN \+ 1/);
  assert.match(updateCall.sql, /AND LT_PHIEN_BAN = \?/);
  assert.deepEqual(updateCall.params, ["Tên mới", "lt-1", 5]);
});

test("user repository chỉ cập nhật khi phiên bản khớp", async () => {
  const calls = [];
  const repository = createUserRepository({
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.startsWith("UPDATE NGUOI_DUNG")) return [{ affectedRows: 1 }];
      return [[{
        ND_MA: "user-1",
        ND_HO_TEN: "Tên mới",
        ND_PHIEN_BAN: 6,
        ND_MAT_KHAU_HASH: "không được lộ",
      }]];
    },
  });

  await repository.updateName("user-1", "Tên mới", { expectedVersion: 5 });

  assert.match(calls[0].sql, /ND_PHIEN_BAN = ND_PHIEN_BAN \+ 1/);
  assert.match(calls[0].sql, /AND ND_PHIEN_BAN = \?/);
  assert.deepEqual(calls[0].params, ["Tên mới", "user-1", 5]);
});

test("support repository rollback và báo phiên bản hiện tại khi CAS thất bại", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => calls.push("begin"),
    execute: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes("SELECT YCHT_TRANG_THAI")) {
        return [[{
          YCHT_TRANG_THAI: "CHO_XU_LY",
          YCHT_PHIEN_BAN: 5,
          ND_MA: "user-1",
          YCHT_TIEU_DE: "Cần hỗ trợ",
        }]];
      }
      throw new Error("Không được ghi khi phiên bản đã đổi");
    },
    commit: async () => calls.push("commit"),
    rollback: async () => calls.push("rollback"),
    release: () => calls.push("release"),
  };
  const repository = createSupportRepository(
    { getConnection: async () => connection },
    { create: async () => {} },
  );

  const result = await repository.updateForAdmin({
    supportRequestId: "support-1",
    adminId: "admin-1",
    status: "DANG_XU_LY",
    expectedVersion: 4,
  });

  assert.deepEqual(result, { conflict: true, currentVersion: 5 });
  assert.ok(calls.includes("rollback"));
  assert.equal(calls.includes("commit"), false);
  assert.equal(
    calls.some((call) => typeof call === "object" && /^(UPDATE|INSERT)/.test(call.sql.trim())),
    false,
  );
});
