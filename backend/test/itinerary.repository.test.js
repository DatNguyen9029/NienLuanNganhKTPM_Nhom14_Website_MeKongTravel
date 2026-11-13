const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("../config/db");
const itineraryRepository = require("../repositories/itinerary.repository");

test("danh sách lịch trình lọc theo chủ sở hữu và sắp xếp mới nhất trước", async () => {
  const originalExecute = db.execute;
  let query;
  let params;
  db.execute = async (sql, values) => {
    query = sql;
    params = values;
    return [[{ LT_MA: "itinerary-1", LT_NGAN_SACH: null }]];
  };

  try {
    const items = await itineraryRepository.listByUser("user-1");
    assert.deepEqual(params, ["user-1"]);
    assert.match(query, /WHERE lt\.ND_MA = \?/);
    assert.match(query, /ORDER BY lt\.LT_NGAY_TAO DESC, lt\.LT_MA DESC/);
    assert.equal(items[0].LT_MA, "itinerary-1");
  } finally {
    db.execute = originalExecute;
  }
});

test("xóa lịch trình luôn ràng buộc đồng thời mã lịch trình và chủ sở hữu", async () => {
  const originalExecute = db.execute;
  let query;
  let params;
  db.execute = async (sql, values) => {
    query = sql;
    params = values;
    return [{ affectedRows: 1 }];
  };

  try {
    assert.equal(await itineraryRepository.deleteByIdAndUser("itinerary-1", "user-1"), true);
    assert.match(query, /DELETE FROM LICH_TRINH WHERE LT_MA = \? AND ND_MA = \?/);
    assert.deepEqual(params, ["itinerary-1", "user-1"]);
  } finally {
    db.execute = originalExecute;
  }
});

test("loads provinces for itinerary ids in one query", async () => {
  const originalExecute = db.execute;
  let query;
  let params;
  db.execute = async (sql, values) => {
    query = sql;
    params = values;
    return [[
      { LT_MA: "itinerary-1", TT_MA: "province-1", TT_TEN: "Can Tho" },
      { LT_MA: "itinerary-2", TT_MA: "province-2", TT_TEN: "Ben Tre" },
    ]];
  };

  try {
    const provinces = await itineraryRepository.findTinhThanhByLtMas(["itinerary-1", "itinerary-2"]);
    assert.deepEqual(params, ["itinerary-1", "itinerary-2"]);
    assert.match(query, /WHERE lttt\.LT_MA IN \(\?, \?\)/);
    assert.equal(provinces.length, 2);
  } finally {
    db.execute = originalExecute;
  }
});

test("does not query for an empty itinerary id list", async () => {
  const originalExecute = db.execute;
  db.execute = async () => {
    throw new Error("Unexpected database query");
  };

  try {
    assert.deepEqual(await itineraryRepository.findTinhThanhByLtMas([]), []);
  } finally {
    db.execute = originalExecute;
  }
});

test("loads itinerary days and spots in one query", async () => {
  const originalExecute = db.execute;
  let query;
  let params;
  db.execute = async (sql, values) => {
    query = sql;
    params = values;
    return [[{ NLT_MA: "day-1", NLT_SO_THU_TU: 1, DTQ_MA: "spot-1" }]];
  };

  try {
    const rows = await itineraryRepository.findDaysAndSpotsByItineraryId("itinerary-1");
    assert.deepEqual(params, ["itinerary-1"]);
    assert.match(query, /LEFT JOIN DIEM_THAM_QUAN/);
    assert.match(query, /LEFT JOIN DIA_DIEM/);
    assert.equal(rows[0].NLT_MA, "day-1");
  } finally {
    db.execute = originalExecute;
  }
});
