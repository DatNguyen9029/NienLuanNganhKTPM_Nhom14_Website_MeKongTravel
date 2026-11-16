const test = require("node:test");
const assert = require("node:assert/strict");

const migration = require("../database/migrations/002-unique-names");

const createConnection = ({ duplicateDestinations = [], duplicateItineraries = [], existingIndexes = [] } = {}) => {
  const queries = [];
  const indexes = new Set(existingIndexes);
  const query = async (sql, params = []) => {
    queries.push({ sql, params });
    if (sql.includes("FROM information_schema.STATISTICS")) {
      return [indexes.has(params[1]) ? [{ "1": 1 }] : []];
    }
    if (sql.includes("FROM DIA_DIEM dd") && sql.includes("HAVING COUNT(*) > 1")) {
      return [duplicateDestinations];
    }
    if (sql.includes("FROM LICH_TRINH lt") && sql.includes("HAVING COUNT(*) > 1")) {
      return [duplicateItineraries];
    }
    if (sql.includes("FROM DIA_DIEM") && sql.includes("WHERE TT_MA = ?")) {
      return [[{ DD_MA: "dd-1" }, { DD_MA: "dd-2" }]];
    }
    if (sql.includes("FROM LICH_TRINH") && sql.includes("WHERE ND_MA = ?")) {
      return [[{ LT_MA: "lt-1" }, { LT_MA: "lt-2" }]];
    }
    if (sql.startsWith("ALTER TABLE")) return [{}];
    throw new Error(`Unexpected SQL: ${sql}`);
  };
  return {
    queries,
    query,
    execute: query,
  };
};

test("assertNoDuplicates chặn migration và liệt kê nhóm trùng", () => {
  assert.throws(
    () => migration.assertNoDuplicates({
      destinations: [{
        type: "destination",
        provinceId: "tt-1",
        provinceName: "Cần Thơ",
        name: "Chợ nổi",
        count: 2,
        ids: ["dd-1", "dd-2"],
      }],
      itineraries: [],
    }),
    /Chợ nổi.*Cần Thơ.*dd-1, dd-2/,
  );
  assert.doesNotThrow(() => migration.assertNoDuplicates({ destinations: [], itineraries: [] }));
});

test("applyUniqueIndexes tạo hai unique key khi dữ liệu sạch", async () => {
  const connection = createConnection();

  await migration.applyUniqueIndexes(connection);

  const alters = connection.queries.filter(({ sql }) => sql.startsWith("ALTER TABLE"));
  assert.deepEqual(alters.map(({ sql }) => sql.replace(/\s+/g, " ").trim()), [
    "ALTER TABLE DIA_DIEM ADD UNIQUE KEY UQ_DD_TT_TEN (TT_MA, DD_TEN)",
    "ALTER TABLE LICH_TRINH ADD UNIQUE KEY UQ_LT_ND_TEN (ND_MA, LT_TEN)",
  ]);
});

test("applyUniqueIndexes bỏ qua index đã tồn tại", async () => {
  const connection = createConnection({ existingIndexes: ["UQ_DD_TT_TEN", "UQ_LT_ND_TEN"] });

  await migration.applyUniqueIndexes(connection);

  assert.equal(connection.queries.some(({ sql }) => sql.startsWith("ALTER TABLE")), false);
});

test("applyUniqueIndexes dừng trước ALTER khi còn dữ liệu trùng", async () => {
  const connection = createConnection({
    duplicateDestinations: [{
      TT_MA: "tt-1",
      TT_TEN: "Cần Thơ",
      DD_TEN: "Chợ nổi",
      SO_LUONG: 2,
    }],
  });

  await assert.rejects(migration.applyUniqueIndexes(connection), /Chợ nổi/);
  assert.equal(connection.queries.some(({ sql }) => sql.startsWith("ALTER TABLE")), false);
});

test("migration 002 có id ổn định để ghi nhận đã chạy", () => {
  assert.equal(migration.id, "002_unique_names");
  assert.equal(typeof migration.up, "function");
});
