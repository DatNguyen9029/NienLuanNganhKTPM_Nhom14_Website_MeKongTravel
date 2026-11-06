const test = require("node:test");
const assert = require("node:assert/strict");
const { itinerarySuggestionSchema } = require("../validators/ai.itinerary.validator");
const { createItinerarySchema } = require("../validators/itinerary.validator");

const suggestion = {
  tinhThanhIds: ["province-1"],
  diemXuatPhatTinhThanhId: "province-start",
  diemKetThucTinhThanhId: "province-end",
  gioKhoiHanh: "06:00",
  gioVeMuonNhat: "21:30",
  soNgay: 2,
  soNguoi: 2,
  soThich: ["Thiên nhiên"],
  moTaThem: "",
};

test("AI itinerary accepts optional budget or a budget from 100,000 VND", () => {
  for (const nganSach of [undefined, null, "", 100000, 500000]) {
    const { error } = itinerarySuggestionSchema.validate({ ...suggestion, nganSach });
    assert.equal(error, undefined, `expected ${String(nganSach)} to be accepted`);
  }

  for (const nganSach of [0, 99999]) {
    const { error } = itinerarySuggestionSchema.validate({ ...suggestion, nganSach });
    assert.equal(error?.details[0]?.path[0], "nganSach");
  }
});

test("AI itinerary enforces province, day, and traveler bounds", () => {
  assert.equal(itinerarySuggestionSchema.validate(suggestion).error, undefined);
  assert.ok(itinerarySuggestionSchema.validate({ ...suggestion, tinhThanhIds: [] }).error);
  assert.ok(itinerarySuggestionSchema.validate({ ...suggestion, tinhThanhIds: ["a", "b", "c", "d"] }).error);
  assert.ok(itinerarySuggestionSchema.validate({ ...suggestion, soNgay: 0 }).error);
  assert.ok(itinerarySuggestionSchema.validate({ ...suggestion, soNgay: 8 }).error);
  assert.ok(itinerarySuggestionSchema.validate({ ...suggestion, soNguoi: 0 }).error);
  assert.ok(itinerarySuggestionSchema.validate({ ...suggestion, soNguoi: 51 }).error);
});

test("AI itinerary requires a complete and daytime route context", () => {
  for (const field of [
    "diemXuatPhatTinhThanhId",
    "diemKetThucTinhThanhId",
    "gioKhoiHanh",
    "gioVeMuonNhat",
  ]) {
    const next = { ...suggestion };
    delete next[field];
    assert.ok(itinerarySuggestionSchema.validate(next).error, field);
  }

  assert.ok(itinerarySuggestionSchema.validate({ ...suggestion, gioKhoiHanh: "04:59" }).error);
  assert.ok(itinerarySuggestionSchema.validate({ ...suggestion, gioVeMuonNhat: "21:31" }).error);
  assert.equal(itinerarySuggestionSchema.validate(suggestion).error, undefined);
});

test("saving an itinerary also rejects a non-empty budget below 100,000 VND", () => {
  const payload = {
    ten: "Khám phá miền Tây",
    soNgay: 1,
    tinhThanhIds: ["province-1"],
    ngayLichTrinh: [{
      soThuTu: 1,
      diemThamQuan: [{ diaDiemMa: "destination-1", gioBatDau: "08:00", gioKetThuc: "09:00" }],
    }],
  };

  assert.equal(createItinerarySchema.validate(payload).error, undefined);
  assert.equal(createItinerarySchema.validate({ ...payload, nganSach: 100000 }).error, undefined);
  assert.equal(createItinerarySchema.validate({ ...payload, nganSach: 99999 }).error?.details[0]?.path[0], "nganSach");
});
