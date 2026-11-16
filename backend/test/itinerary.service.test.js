const test = require("node:test");
const assert = require("node:assert/strict");

const { createItineraryService } = require("../services/itinerary.service");

test("DELETE chỉ xóa lịch trình của chủ sở hữu", async () => {
  const deleted = [];
  const service = createItineraryService({
    itineraryRepository: {
      deleteByIdAndUser: async (ltMa, ndMa) => {
        deleted.push({ ltMa, ndMa });
        return true;
      },
    },
  });

  assert.deepEqual(await service.deleteItinerary("user-1", "itinerary-1"), { deleted: true });
  assert.deepEqual(deleted, [{ ltMa: "itinerary-1", ndMa: "user-1" }]);
});

test("DELETE phân biệt lịch trình không tồn tại và lịch trình của người khác", async () => {
  const missingService = createItineraryService({
    itineraryRepository: {
      deleteByIdAndUser: async () => false,
      findById: async () => null,
    },
  });
  await assert.rejects(missingService.deleteItinerary("user-1", "missing"), (error) => error.statusCode === 404);

  const forbiddenService = createItineraryService({
    itineraryRepository: {
      deleteByIdAndUser: async () => false,
      findById: async () => ({ LT_MA: "itinerary-1" }),
    },
  });
  await assert.rejects(forbiddenService.deleteItinerary("user-2", "itinerary-1"), (error) => (
    error.statusCode === 403 && error.code === "ITINERARY_FORBIDDEN"
  ));
});

test("PATCH chỉ cập nhật tên lịch trình không yêu cầu tinhThanhIds", async () => {
  const updatedFields = [];
  const notifications = [];
  const repository = {
    findNameConflict: async () => null,
    findByIdAndUser: async () => ({ LT_MA: "itinerary-1", LT_SO_NGAY: 1 }),
    findById: async () => ({ LT_MA: "itinerary-1", LT_TEN: "Tên mới", LT_SO_NGAY: 1 }),
    findTinhThanhByLtMa: async () => [],
    findDaysAndSpotsByItineraryId: async () => [],
    lockById: async () => ({ LT_MA: "itinerary-1", ND_MA: "user-1", LT_PHIEN_BAN: 1 }),
    updateLichTrinh: async (ltMa, fields) => updatedFields.push({ ltMa, fields }),
  };
  const service = createItineraryService({
    itineraryRepository: repository,
    notificationRepository: { create: async (...args) => notifications.push(args) },
    transaction: async (work) => work({}),
  });

  const result = await service.updateItinerary("user-1", "itinerary-1", { ten: "Tên mới" });

  assert.equal(result.LT_TEN, "Tên mới");
  assert.deepEqual(updatedFields, [{ ltMa: "itinerary-1", fields: { ten: "Tên mới", soNgay: undefined, nganSach: undefined } }]);
  assert.equal(notifications[0][0].recipientUserId, "user-1");
  assert.equal(notifications[0][0].url, "/itineraries/itinerary-1");
});

test("PATCH lưu đủ bốn trường tuyến đường khi thay đổi nơi đi và nơi về", async () => {
  const updates = [];
  const provinceRepository = {
    findById: async (id) => ({ TT_MA: id, TT_TEN: id === "province-start" ? "Cần Thơ" : "Cà Mau", TT_TRANG_THAI: "HOAT_DONG" }),
  };
  const repository = {
    findNameConflict: async () => null,
    findByIdAndUser: async () => ({ LT_MA: "itinerary-1", LT_SO_NGAY: 1 }),
    findById: async () => ({ LT_MA: "itinerary-1", LT_TEN: "Tuyến mới", LT_SO_NGAY: 1 }),
    findTinhThanhByLtMa: async () => [],
    findDaysAndSpotsByItineraryId: async () => [],
    lockById: async () => ({ LT_MA: "itinerary-1", ND_MA: "user-1", LT_PHIEN_BAN: 1 }),
    updateLichTrinh: async (ltMa, fields) => updates.push({ ltMa, fields }),
  };
  const service = createItineraryService({
    itineraryRepository: repository,
    provinceRepository,
    notificationRepository: { create: async () => {} },
    transaction: async (work) => work({}),
  });

  await service.updateItinerary("user-1", "itinerary-1", {
    ten: "Tuyến mới",
    diemXuatPhatTinhThanhId: "province-start",
    diemKetThucTinhThanhId: "province-end",
    gioKhoiHanh: "06:00",
    gioVeMuonNhat: "21:30",
  });

  assert.deepEqual(updates, [{
    ltMa: "itinerary-1",
    fields: {
      ten: "Tuyến mới",
      soNgay: undefined,
      nganSach: undefined,
      diemXuatPhatTinhThanhId: "province-start",
      diemKetThucTinhThanhId: "province-end",
      gioKhoiHanh: "06:00",
      gioVeMuonNhat: "21:30",
    },
  }]);
});

test("PATCH thay thế toàn bộ tỉnh, ngày và điểm khi gửi các mảng đầy đủ", async () => {
  const mutations = [];
  const repository = {
    findNameConflict: async () => null,
    findByIdAndUser: async () => ({ LT_MA: "itinerary-1", LT_SO_NGAY: 3 }),
    findById: async () => ({ LT_MA: "itinerary-1", LT_TEN: "Cần Thơ 2 ngày", LT_SO_NGAY: 2 }),
    lockById: async () => ({ LT_MA: "itinerary-1", ND_MA: "user-1", LT_PHIEN_BAN: 1 }),
    lockDiaDiemStatusesByIds: async () => new Map([
      ["destination-keep", { DD_MA: "destination-keep", DD_TRANG_THAI: "HOAT_DONG" }],
      ["destination-add", { DD_MA: "destination-add", DD_TRANG_THAI: "HOAT_DONG" }],
      ["destination-day-two", { DD_MA: "destination-day-two", DD_TRANG_THAI: "HOAT_DONG" }],
    ]),
    updateLichTrinh: async (...args) => mutations.push(["updateItinerary", ...args]),
    deleteLichTrinhTinhThanhByLtMa: async (...args) => mutations.push(["deleteProvinces", ...args]),
    createLichTrinhTinhThanh: async (...args) => mutations.push(["createProvince", ...args]),
    deleteNgayLichTrinhByLtMa: async (...args) => mutations.push(["deleteDays", ...args]),
    createNgayLichTrinh: async (...args) => mutations.push(["createDay", ...args]),
    createDiemThamQuan: async (...args) => mutations.push(["createStop", ...args]),
    findTinhThanhByLtMa: async () => [],
    findDaysAndSpotsByItineraryId: async () => [],
  };
  const service = createItineraryService({
    itineraryRepository: repository,
    notificationRepository: { create: async () => {} },
    transaction: async (work) => work({}),
  });

  await service.updateItinerary("user-1", "itinerary-1", {
    soNgay: 2,
    tinhThanhIds: ["province-keep", "province-add"],
    ngayLichTrinh: [
      {
        soThuTu: 1,
        diemThamQuan: [
          { diaDiemMa: "destination-keep", gioBatDau: "08:00", gioKetThuc: "09:00" },
          { diaDiemMa: "destination-add", gioBatDau: "10:00", gioKetThuc: "11:00" },
        ],
      },
      {
        soThuTu: 2,
        diemThamQuan: [
          { diaDiemMa: "destination-day-two", gioBatDau: "08:00", gioKetThuc: "09:00" },
        ],
      },
    ],
  });

  assert.deepEqual(mutations.map(([name]) => name), [
    "updateItinerary",
    "deleteProvinces",
    "createProvince",
    "createProvince",
    "deleteDays",
    "createDay",
    "createStop",
    "createStop",
    "createDay",
    "createStop",
  ]);
  assert.deepEqual(mutations.slice(1, 5), [
    ["deleteProvinces", "itinerary-1", {}],
    ["createProvince", "itinerary-1", "province-keep", {}],
    ["createProvince", "itinerary-1", "province-add", {}],
    ["deleteDays", "itinerary-1", {}],
  ]);
  assert.deepEqual(
    mutations.filter(([name]) => name === "createStop").map(([, , , ddMa]) => ddMa),
    ["destination-keep", "destination-add", "destination-day-two"],
  );
});

test("không cho thêm địa điểm đã ngừng hoạt động vào lịch trình", async () => {
  const repository = {
    findNameConflict: async () => null,
    lockDiaDiemStatusesByIds: async () => new Map([
      ["destination-1", { DD_MA: "destination-1", DD_TRANG_THAI: "NGUNG_SU_DUNG" }],
    ]),
  };
  const service = createItineraryService({
    itineraryRepository: repository,
    transaction: async (work) => work({}),
  });

  await assert.rejects(
    service.createItinerary("user-1", {
      ten: "Lịch trình test",
      soNgay: 1,
      tinhThanhIds: ["province-1"],
      ngayLichTrinh: [{
        soThuTu: 1,
        diemThamQuan: [{
          diaDiemMa: "destination-1",
          gioBatDau: "08:00",
          gioKetThuc: "09:00",
        }],
      }],
    }),
    (error) => error.code === "VALIDATION_ERROR" && error.statusCode === 400,
  );
});

test("tạo lịch trình trùng tên trả ITINERARY_NAME_EXISTS kèm existingId", async () => {
  const nameChecks = [];
  const service = createItineraryService({
    itineraryRepository: {
      findNameConflict: async (...args) => {
        nameChecks.push(args);
        return { LT_MA: "lt-existing" };
      },
    },
    transaction: async (work) => work("tx"),
  });

  await assert.rejects(
    service.createItinerary("user-1", {
      ten: "Lịch trình test",
      soNgay: 1,
      tinhThanhIds: ["province-1"],
      ngayLichTrinh: [{
        soThuTu: 1,
        diemThamQuan: [{
          diaDiemMa: "destination-1",
          gioBatDau: "08:00",
          gioKetThuc: "09:00",
        }],
      }],
    }),
    (error) => (
      error.code === "ITINERARY_NAME_EXISTS"
      && error.statusCode === 409
      && error.details[0].field === "ten"
      && error.details[0].existingId === "lt-existing"
    ),
  );
  assert.deepEqual(nameChecks[0], ["Lịch trình test", "user-1", null, "tx"]);
});

test("đề xuất AI đã lưu trả DE_XUAT_DA_LUU kèm existingId trước khi tạo", async () => {
  const service = createItineraryService({
    itineraryRepository: {
      findNameConflict: async () => null,
      findByDeXuatMa: async () => ({ LT_MA: "lt-saved" }),
    },
    transaction: async (work) => work({}),
  });

  await assert.rejects(
    service.createItinerary("user-1", {
      ten: "Lịch trình test",
      soNgay: 1,
      deXuatMa: "proposal-1",
      tinhThanhIds: ["province-1"],
      ngayLichTrinh: [{
        soThuTu: 1,
        diemThamQuan: [{
          diaDiemMa: "destination-1",
          gioBatDau: "08:00",
          gioKetThuc: "09:00",
        }],
      }],
    }),
    (error) => (
      error.code === "DE_XUAT_DA_LUU"
      && error.statusCode === 409
      && error.details[0].field === "deXuatMa"
      && error.details[0].existingId === "lt-saved"
    ),
  );
});

test("đua lưu đề xuất: ER_DUP_ENTRY trên LT_DE_XUAT_MA vẫn trả DE_XUAT_DA_LUU", async () => {
  let proposalLookups = 0;
  const duplicateError = Object.assign(
    new Error("Duplicate entry 'proposal-1' for key 'LICH_TRINH.LT_DE_XUAT_MA'"),
    { code: "ER_DUP_ENTRY", errno: 1062 },
  );
  const service = createItineraryService({
    itineraryRepository: {
      findNameConflict: async () => null,
      findByDeXuatMa: async () => {
        proposalLookups += 1;
        return proposalLookups === 1 ? null : { LT_MA: "lt-winner" };
      },
      lockDiaDiemStatusesByIds: async () => new Map([
        ["destination-1", { DD_MA: "destination-1", DD_TRANG_THAI: "HOAT_DONG" }],
      ]),
      createLichTrinh: async () => {
        throw duplicateError;
      },
    },
    transaction: async (work) => work({}),
  });

  await assert.rejects(
    service.createItinerary("user-1", {
      ten: "Lịch trình test",
      soNgay: 1,
      deXuatMa: "proposal-1",
      tinhThanhIds: ["province-1"],
      ngayLichTrinh: [{
        soThuTu: 1,
        diemThamQuan: [{
          diaDiemMa: "destination-1",
          gioBatDau: "08:00",
          gioKetThuc: "09:00",
        }],
      }],
    }),
    (error) => error.code === "DE_XUAT_DA_LUU" && error.details[0].existingId === "lt-winner",
  );
  assert.equal(proposalLookups, 2);
});

test("không cho lưu các địa điểm có thời gian tham quan chồng lấn trong cùng ngày", async () => {
  const service = createItineraryService({
    itineraryRepository: {},
    transaction: async () => {
      throw new Error("Transaction không được chạy khi cấu trúc lịch trình sai");
    },
  });
  const stops = [
    { diaDiemMa: "destination-1", gioBatDau: "08:00", gioKetThuc: "10:00" },
    { diaDiemMa: "destination-2", gioBatDau: "09:30", gioKetThuc: "11:00" },
  ];

  await assert.rejects(
    service.createItinerary("user-1", {
      ten: "Lịch trình test",
      soNgay: 1,
      tinhThanhIds: ["province-1"],
      ngayLichTrinh: [{ soThuTu: 1, diemThamQuan: stops }],
    }),
    (error) =>
      error.code === "VALIDATION_ERROR" &&
      error.details.some((detail) => detail.message.includes("không được chồng lấn")),
  );
});
