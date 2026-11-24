const test = require("node:test");
const assert = require("node:assert/strict");

const AppError = require("../utils/app-error");
const { createDestinationService } = require("../services/destination.service");
const { createDestinationTypeService } = require("../services/destination-type.service");

const activeDestination = {
  DD_MA: "dd-1",
  DD_TEN: "Chợ nổi Cái Răng",
  DD_TRANG_THAI: "HOAT_DONG",
  LDD_MA: "type-1",
  TT_MA: "province-1",
  TT_TRANG_THAI: "HOAT_DONG",
};

// Transaction giả: chạy callback với một "connection" đánh dấu được để kiểm tra repository nhận đúng connection.
const fakeTransaction = () => {
  const connection = { name: "tx" };
  const transaction = async (work) => work(connection);
  return { connection, transaction };
};

const typeRepository = {
  findById: async (id) => (id === "type-1" ? { LDD_MA: id } : null),
};

const provinceRepository = {
  findById: async (id) => (id === "province-1" ? { TT_MA: id, TT_TRANG_THAI: "HOAT_DONG" } : null),
};

test("Guest/User chỉ lấy địa điểm đang hoạt động, Admin lọc được theo trạng thái", async () => {
  const calls = [];
  const service = createDestinationService({
    destinationRepository: {
      list: async (args) => {
        calls.push(args);
        return { items: [activeDestination], total: 41 };
      },
    },
  });

  const publicResult = await service.list({ keyword: "chợ", sort: "cost_asc", page: 2, pageSize: 20 });
  assert.equal(calls[0].status, "HOAT_DONG");
  assert.equal(calls[0].sort, "cost_asc");
  assert.equal(calls[0].activeProvinceOnly, true);
  assert.deepEqual(publicResult.pagination, { page: 2, pageSize: 20, totalItems: 41, totalPages: 3 });

  await service.list({ status: "NGUNG_SU_DUNG", page: 1, pageSize: 20 }, { isAdmin: true });
  assert.equal(calls[1].status, "NGUNG_SU_DUNG");
  assert.equal(calls[1].activeProvinceOnly, false);

  await service.list({ page: 1, pageSize: 20 }, { isAdmin: true });
  assert.equal(calls[2].status, undefined);
});

test("Guest yêu cầu status NGUNG_SU_DUNG bị từ chối 403", async () => {
  const service = createDestinationService({ destinationRepository: {} });

  await assert.rejects(
    service.list({ status: "NGUNG_SU_DUNG", page: 1, pageSize: 20 }),
    (error) => error instanceof AppError && error.statusCode === 403 && error.code === "AUTH_ADMIN_REQUIRED",
  );
});

test("chi tiết: Guest không thấy địa điểm ẩn hoặc thuộc tỉnh ngừng hoạt động, Admin thì thấy", async () => {
  const destinations = {
    "dd-1": activeDestination,
    "dd-hidden": { ...activeDestination, DD_MA: "dd-hidden", DD_TRANG_THAI: "NGUNG_SU_DUNG" },
    "dd-province-off": { ...activeDestination, DD_MA: "dd-province-off", TT_TRANG_THAI: "NGUNG_SU_DUNG" },
  };
  const service = createDestinationService({
    destinationRepository: {
      findById: async (id) => destinations[id] || null,
      findRelated: async () => [{ DD_MA: "dd-2" }],
      countItineraries: async (id) => (id === "dd-hidden" ? 3 : 0),
    },
  });

  const detail = await service.getDetail("dd-1");
  assert.equal(detail.destination.DD_MA, "dd-1");
  assert.deepEqual(detail.relatedDestinations, [{ DD_MA: "dd-2" }]);
  assert.equal(detail.itineraryCount, undefined, "Guest/User không nhận số lịch trình");

  for (const id of ["dd-hidden", "dd-province-off", "missing"]) {
    await assert.rejects(
      service.getDetail(id),
      (error) => error.statusCode === 404 && error.code === "RESOURCE_NOT_FOUND",
    );
  }

  const adminView = await service.getDetail("dd-hidden", { isAdmin: true });
  assert.equal(adminView.destination.DD_TRANG_THAI, "NGUNG_SU_DUNG");
  assert.equal(adminView.itineraryCount, 3);
  await assert.rejects(service.getDetail("missing", { isAdmin: true }), (error) => error.statusCode === 404);
});

test("tạo địa điểm kiểm tra loại, tỉnh/thành và trùng tên trong cùng transaction", async () => {
  const { connection, transaction } = fakeTransaction();
  const calls = [];
  const notifications = [];
  const service = createDestinationService({
    destinationRepository: {
      findDuplicateName: async (criteria, conn) => {
        calls.push(["findDuplicateName", criteria, conn]);
        return criteria.ten === "Chợ nổi Cái Răng" ? { DD_TEN: criteria.ten, DD_TRANG_THAI: "NGUNG_SU_DUNG" } : null;
      },
      create: async (data, conn) => {
        calls.push(["create", data, conn]);
        return { DD_MA: "new", ...data, DD_TRANG_THAI: data.trangThai, TT_TRANG_THAI: "HOAT_DONG" };
      },
    },
    destinationTypeRepository: typeRepository,
    provinceRepository,
    transaction,
    notificationRepository: { create: async (...args) => notifications.push(args) },
  });

  await assert.rejects(
    service.create({ ten: "X", loaiMa: "missing", tinhThanhMa: "missing" }),
    (error) =>
      error.code === "VALIDATION_ERROR" &&
      error.details.map((detail) => detail.field).join(",") === "loaiMa,tinhThanhMa",
  );
  assert.equal(calls.length, 0);

  await assert.rejects(
    service.create({ ten: "Chợ nổi Cái Răng", loaiMa: "type-1", tinhThanhMa: "province-1" }),
    (error) => error.code === "DESTINATION_EXISTS" && error.statusCode === 409 && error.message.includes("đang ẩn"),
  );
  assert.equal(calls.some(([name]) => name === "create"), false);

  await service.create({ ten: "Mới", loaiMa: "type-1", tinhThanhMa: "province-1", hinhAnhUrl: "" });
  const [, created, createConnection] = calls.at(-1);
  assert.equal(created.trangThai, "HOAT_DONG");
  assert.equal(created.hinhAnhUrl, null);
  assert.equal(createConnection, connection);
  assert.equal(calls.at(-2)[2], connection);
  assert.equal(notifications[0][0].recipientRole, "USER");
  assert.equal(notifications[0][1], connection);

  // Địa điểm tạo ở trạng thái ẩn không sinh thông báo cho người dùng.
  await service.create({ ten: "Ẩn", loaiMa: "type-1", tinhThanhMa: "province-1", trangThai: "NGUNG_SU_DUNG" });
  assert.equal(notifications.length, 1);
});

test("cập nhật chỉ kiểm tra trùng tên khi đổi tên hoặc tỉnh/thành, bỏ qua chính nó", async () => {
  const { transaction } = fakeTransaction();
  const duplicateChecks = [];
  const service = createDestinationService({
    destinationRepository: {
      findById: async (id) => (id === "dd-1" ? activeDestination : null),
      lockById: async () => ({ DD_MA: "dd-1", DD_HINH_ANH_URL: null, DD_PHIEN_BAN: 1, DD_TRANG_THAI: "HOAT_DONG" }),
      findDuplicateName: async (criteria) => {
        duplicateChecks.push(criteria);
        return criteria.ten === "Bến Ninh Kiều" ? { DD_TEN: criteria.ten, DD_TRANG_THAI: "HOAT_DONG" } : null;
      },
      update: async (id, data) => ({ ...activeDestination, ...data }),
    },
    destinationTypeRepository: typeRepository,
    provinceRepository,
    transaction,
  });

  await service.update("dd-1", { moTa: "Mô tả mới đủ dài" });
  assert.equal(duplicateChecks.length, 0);

  await assert.rejects(service.update("dd-1", { ten: "Bến Ninh Kiều" }), (error) => error.code === "DESTINATION_EXISTS");
  assert.deepEqual(duplicateChecks[0], { ten: "Bến Ninh Kiều", tinhThanhMa: "province-1", excludeId: "dd-1" });

  await assert.rejects(service.update("missing", { ten: "Tên mới" }), (error) => error.statusCode === 404);
});

test("trùng tên địa điểm trả kèm existingId để frontend mở bản ghi đã có", async () => {
  const { transaction } = fakeTransaction();
  const service = createDestinationService({
    destinationRepository: {
      findDuplicateName: async () => ({
        DD_MA: "dd-existing",
        DD_TEN: "Bến Ninh Kiều",
        DD_TRANG_THAI: "HOAT_DONG",
      }),
    },
    destinationTypeRepository: typeRepository,
    provinceRepository,
    transaction,
  });

  await assert.rejects(
    service.create({ ten: "Bến Ninh Kiều", loaiMa: "type-1", tinhThanhMa: "province-1" }),
    (error) => (
      error.code === "DESTINATION_EXISTS"
      && error.statusCode === 409
      && error.details[0].field === "ten"
      && error.details[0].existingId === "dd-existing"
    ),
  );
});

test("đua tạo địa điểm: ER_DUP_ENTRY sau pre-check vẫn trả 409 nghiệp vụ", async () => {
  const { transaction } = fakeTransaction();
  const lookups = [];
  const duplicateError = Object.assign(
    new Error("Duplicate entry 'Bến Ninh Kiều' for key 'DIA_DIEM.UQ_DD_TT_TEN'"),
    { code: "ER_DUP_ENTRY", errno: 1062 },
  );
  const service = createDestinationService({
    destinationRepository: {
      findDuplicateName: async (criteria) => {
        lookups.push(criteria);
        return criteria.forUpdate === false
          ? { DD_MA: "dd-winner", DD_TEN: "Bến Ninh Kiều", DD_TRANG_THAI: "HOAT_DONG" }
          : null;
      },
      create: async () => {
        throw duplicateError;
      },
    },
    destinationTypeRepository: typeRepository,
    provinceRepository,
    transaction,
  });

  await assert.rejects(
    service.create({ ten: "Bến Ninh Kiều", loaiMa: "type-1", tinhThanhMa: "province-1" }),
    (error) => error.code === "DESTINATION_EXISTS" && error.details[0].existingId === "dd-winner",
  );
  assert.equal(lookups.length, 2);
  assert.equal(lookups[1].forUpdate, false);
});

test("mở lại địa điểm công khai gửi thông báo tới User trong cùng transaction", async () => {
  const { connection, transaction } = fakeTransaction();
  const notifications = [];
  const hiddenDestination = {
    ...activeDestination,
    DD_TRANG_THAI: "NGUNG_SU_DUNG",
  };
  const service = createDestinationService({
    destinationRepository: {
      findById: async () => hiddenDestination,
      lockById: async () => ({ DD_MA: "dd-1", DD_HINH_ANH_URL: null, DD_PHIEN_BAN: 1, DD_TRANG_THAI: hiddenDestination.DD_TRANG_THAI }),
      update: async (id, data) => ({ ...activeDestination, ...data }),
    },
    transaction,
    notificationRepository: { create: async (...args) => notifications.push(args) },
  });

  await service.update("dd-1", { trangThai: "HOAT_DONG" });

  assert.equal(notifications.length, 1);
  assert.equal(notifications[0][0].recipientRole, "USER");
  assert.equal(notifications[0][0].url, "/destinations/dd-1");
  assert.equal(notifications[0][1], connection);
});

test("DELETE địa điểm chỉ chuyển trạng thái sang NGUNG_SU_DUNG", async () => {
  let updateArgs;
  const service = createDestinationService({
    destinationRepository: {
      findById: async (id) => (
        id === "dd-1" ? { ...activeDestination, DD_PHIEN_BAN: 1 } : null
      ),
      update: async (id, data) => {
        updateArgs = { id, data };
        return id === "dd-1" ? { ...activeDestination, DD_TRANG_THAI: data.trangThai } : null;
      },
    },
  });

  const hidden = await service.hide("dd-1");
  assert.deepEqual(updateArgs, { id: "dd-1", data: { trangThai: "NGUNG_SU_DUNG" } });
  assert.equal(hidden.DD_TRANG_THAI, "NGUNG_SU_DUNG");

  await assert.rejects(service.hide("missing"), (error) => error.statusCode === 404);
});

test("loại địa điểm không cho trùng tên", async () => {
  const service = createDestinationTypeService({
    destinationTypeRepository: {
      findById: async (id) => ({ LDD_MA: id }),
      findByName: async (name) => (name === "Chợ nổi" ? { LDD_MA: "type-1" } : null),
      create: async () => {
        throw new Error("không được gọi");
      },
      update: async (id, data) => ({ LDD_MA: id, LDD_TEN: data.ten }),
    },
  });

  await assert.rejects(
    service.create({ ten: "Chợ nổi" }),
    (error) => error.code === "DESTINATION_TYPE_EXISTS" && error.statusCode === 409,
  );
  await assert.rejects(service.update("type-2", { ten: "Chợ nổi" }), (error) => error.statusCode === 409);

  const renamed = await service.update("type-1", { ten: "Chợ nổi" });
  assert.equal(renamed.LDD_TEN, "Chợ nổi");
});

test("xóa loại địa điểm: khóa, đếm và xóa trong một transaction; loại đang dùng bị từ chối", async () => {
  const { connection, transaction } = fakeTransaction();
  const usage = { used: 3, free: 0 };
  const removed = [];
  const service = createDestinationTypeService({
    destinationTypeRepository: {
      lockById: async (id, conn) => {
        assert.equal(conn, connection);
        return id in usage ? { LDD_MA: id } : null;
      },
      countDestinations: async (id, conn) => {
        assert.equal(conn, connection);
        return usage[id];
      },
      remove: async (id, conn) => {
        assert.equal(conn, connection);
        removed.push(id);
        return true;
      },
    },
    transaction,
  });

  await assert.rejects(
    service.remove("used"),
    (error) => error.code === "DESTINATION_TYPE_IN_USE" && error.statusCode === 409 && error.message.includes("3"),
  );
  await assert.rejects(service.remove("missing"), (error) => error.statusCode === 404);
  assert.deepEqual(removed, []);

  await service.remove("free");
  assert.deepEqual(removed, ["free"]);
});

test("đua tạo địa điểm: deadlock MySQL vẫn trả 409 DESTINATION_EXISTS khi bên thắng đã lưu", async () => {
  const { transaction } = fakeTransaction();
  const deadlock = Object.assign(new Error("Deadlock found when trying to get lock"), {
    code: "ER_LOCK_DEADLOCK",
    errno: 1213,
  });
  let winnerSaved = false;
  const service = createDestinationService({
    destinationRepository: {
      findDuplicateName: async () => (
        winnerSaved
          ? { DD_MA: "dd-winner", DD_TEN: "Bến Ninh Kiều", DD_TRANG_THAI: "HOAT_DONG" }
          : null
      ),
      create: async () => {
        winnerSaved = true;
        throw deadlock;
      },
    },
    destinationTypeRepository: typeRepository,
    provinceRepository,
    transaction,
  });

  await assert.rejects(
    service.create({ ten: "Bến Ninh Kiều", loaiMa: "type-1", tinhThanhMa: "province-1" }),
    (error) => error.code === "DESTINATION_EXISTS"
      && error.statusCode === 409
      && error.message.startsWith("Khu vực này đã có địa điểm"),
  );
});

test("deadlock không do trùng tên thì giữ nguyên lỗi để trả CONFLICT_RETRY", async () => {
  const { transaction } = fakeTransaction();
  const deadlock = Object.assign(new Error("Deadlock"), { code: "ER_LOCK_DEADLOCK", errno: 1213 });
  const lookups = [];
  const service = createDestinationService({
    destinationRepository: {
      findById: async () => ({ ...activeDestination, DD_PHIEN_BAN: 1 }),
      findDuplicateName: async (criteria) => {
        lookups.push(criteria);
        return null;
      },
      lockById: async () => {
        throw deadlock;
      },
    },
    destinationTypeRepository: typeRepository,
    provinceRepository,
    transaction,
  });

  await assert.rejects(service.update("dd-1", { ten: "Tên mới" }), (error) => error === deadlock);
  // Bước kiểm tra sau deadlock phải loại chính địa điểm đang sửa và đọc có khóa.
  assert.equal(lookups.length, 2);
  assert.equal(lookups.at(-1).forUpdate, true);
  assert.equal(lookups.at(-1).excludeId, "dd-1");
});

test("sửa một giờ vẫn kiểm giờ đóng sau giờ mở theo dữ liệu hiện có", async () => {
  const { transaction } = fakeTransaction();
  let updates = 0;
  const service = createDestinationService({
    destinationRepository: {
      findById: async () => ({ ...activeDestination, DD_GIO_MO: "08:00:00", DD_GIO_DONG: "17:00:00", DD_PHIEN_BAN: 1 }),
      lockById: async () => ({ DD_MA: "dd-1", DD_PHIEN_BAN: 1 }),
      update: async (id, data) => {
        updates += 1;
        return { ...activeDestination, ...data };
      },
    },
    destinationTypeRepository: typeRepository,
    provinceRepository,
    transaction,
  });

  await assert.rejects(
    service.update("dd-1", { gioDong: "07:30" }),
    (error) => error.code === "VALIDATION_ERROR" && error.details[0].field === "gioDong",
  );
  await assert.rejects(
    service.update("dd-1", { gioMo: "18:00" }),
    (error) => error.code === "VALIDATION_ERROR" && error.details[0].field === "gioMo",
  );
  assert.equal(updates, 0);

  await service.update("dd-1", { gioDong: "18:30" });
  await service.update("dd-1", { gioMo: null });
  assert.equal(updates, 2);
});
