const test = require("node:test");
const assert = require("node:assert/strict");

const { createItineraryService } = require("../services/itinerary.service");

test("getItineraries loads provinces for all user itineraries in one batch", async () => {
  let queriedIds;
  const service = createItineraryService({
    itineraryRepository: {
      listByUser: async () => [
        { LT_MA: "itinerary-1", LT_TEN: "Trip one" },
        { LT_MA: "itinerary-2", LT_TEN: "Trip two" },
      ],
      findTinhThanhByLtMas: async (ids) => {
        queriedIds = ids;
        return [
          { LT_MA: "itinerary-1", TT_MA: "province-1", TT_TEN: "Can Tho" },
          { LT_MA: "itinerary-2", TT_MA: "province-2", TT_TEN: "Ben Tre" },
        ];
      },
    },
  });

  const result = await service.getItineraries("user-1");

  assert.deepEqual(queriedIds, ["itinerary-1", "itinerary-2"]);
  assert.deepEqual(result.map((item) => item.tinhThanh), [
    [{ TT_MA: "province-1", TT_TEN: "Can Tho" }],
    [{ TT_MA: "province-2", TT_TEN: "Ben Tre" }],
  ]);
});

test("getItineraries skips the province query when the user has no itineraries", async () => {
  const service = createItineraryService({
    itineraryRepository: {
      listByUser: async () => [],
      findTinhThanhByLtMas: async () => {
        throw new Error("Unexpected province query");
      },
    },
  });

  assert.deepEqual(await service.getItineraries("user-1"), []);
});

test("getItinerary groups batched day and spot rows into the response", async () => {
  let detailQueryCount = 0;
  const itinerary = {
    LT_MA: "itinerary-1",
    LT_DIEM_XUAT_PHAT_TT_MA: null,
    LT_DIEM_KET_THUC_TT_MA: null,
  };
  const service = createItineraryService({
    itineraryRepository: {
      findByIdAndUser: async () => itinerary,
      findById: async () => itinerary,
      findTinhThanhByLtMa: async () => [],
      findDaysAndSpotsByItineraryId: async () => {
        detailQueryCount += 1;
        return [
          {
            NLT_MA: "day-1",
            NLT_SO_THU_TU: 1,
            DTQ_MA: "spot-1",
            DTQ_THU_TU: 1,
            DTQ_GIO_BAT_DAU: "08:00",
            DTQ_GIO_KET_THUC: "09:00",
            DTQ_LY_DO: null,
            DD_MA: "destination-1",
            DD_TEN: "Destination",
            DD_DIA_CHI: "Address",
            DD_TRANG_THAI: "HOAT_DONG",
          },
          {
            NLT_MA: "day-2",
            NLT_SO_THU_TU: 2,
            DTQ_MA: null,
          },
        ];
      },
    },
  });

  const result = await service.getItinerary("user-1", "itinerary-1");

  assert.equal(detailQueryCount, 1);
  assert.deepEqual(result.ngayLichTrinh.map((day) => day.NLT_MA), ["day-1", "day-2"]);
  assert.equal(result.ngayLichTrinh[0].diemThamQuan[0].diaDiem.DD_MA, "destination-1");
  assert.deepEqual(result.ngayLichTrinh[1].diemThamQuan, []);
});
