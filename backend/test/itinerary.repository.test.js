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
