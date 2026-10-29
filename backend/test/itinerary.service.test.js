const test = require("node:test");
const assert = require("node:assert/strict");

const { createItineraryService } = require("../services/itinerary.service");

test("PATCH chỉ cập nhật tên lịch trình không yêu cầu tinhThanhIds", async () => {
  const updatedFields = [];
  const repository = {
    findByIdAndUser: async () => ({ LT_MA: "itinerary-1", LT_SO_NGAY: 1 }),
    findById: async () => ({ LT_MA: "itinerary-1", LT_TEN: "Tên mới", LT_SO_NGAY: 1 }),
    findTinhThanhByLtMa: async () => [],
    findNgayLichTrinhByLtMa: async () => [],
    updateLichTrinh: async (ltMa, fields) => updatedFields.push({ ltMa, fields }),
  };
  const service = createItineraryService({
    itineraryRepository: repository,
    transaction: async (work) => work({}),
  });

  const result = await service.updateItinerary("user-1", "itinerary-1", { ten: "Tên mới" });

  assert.equal(result.LT_TEN, "Tên mới");
  assert.deepEqual(updatedFields, [{ ltMa: "itinerary-1", fields: { ten: "Tên mới", soNgay: undefined, nganSach: undefined } }]);
});

test("không cho thêm địa điểm đã ngừng hoạt động vào lịch trình", async () => {
  const repository = {
    findDiaDiemTrangThai: async () => ({ DD_TRANG_THAI: "NGUNG_SU_DUNG" }),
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
