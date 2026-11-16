const test = require("node:test");
const assert = require("node:assert/strict");

const migration = require("../database/migrations/003-optimistic-concurrency");

const createConnection = (existingColumns = []) => {
  const queries = [];
  const columns = new Set(existingColumns);
  return {
    queries,
    async query(sql, params = []) {
      queries.push({ sql, params });
      if (sql.includes("FROM information_schema.COLUMNS")) {
        return [columns.has(`${params[0]}.${params[1]}`) ? [{ "1": 1 }] : []];
      }
      if (sql.startsWith("ALTER TABLE")) return [{}];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
};

test("migration 003 có id ổn định và mô tả bốn bảng cần phiên bản", () => {
  assert.equal(migration.id, "003_optimistic_concurrency");
  assert.deepEqual(
    migration.VERSION_COLUMNS.map(({ table, column }) => `${table}.${column}`),
    [
      "NGUOI_DUNG.ND_PHIEN_BAN",
      "DIA_DIEM.DD_PHIEN_BAN",
      "LICH_TRINH.LT_PHIEN_BAN",
      "YEU_CAU_HT.YCHT_PHIEN_BAN",
    ],
  );
});

test("applyVersionColumns thêm cột phiên bản còn thiếu với mặc định 1", async () => {
  const connection = createConnection();

  await migration.applyVersionColumns(connection);

  const alters = connection.queries.filter(({ sql }) => sql.startsWith("ALTER TABLE"));
  assert.equal(alters.length, 4);
  for (const { sql } of alters) {
    assert.match(sql, /ADD COLUMN \w+ INT NOT NULL DEFAULT 1/);
  }
});

test("applyVersionColumns bỏ qua cột đã tồn tại", async () => {
  const connection = createConnection([
    "NGUOI_DUNG.ND_PHIEN_BAN",
    "LICH_TRINH.LT_PHIEN_BAN",
  ]);

  await migration.applyVersionColumns(connection);

  const alters = connection.queries.filter(({ sql }) => sql.startsWith("ALTER TABLE"));
  assert.equal(alters.length, 2);
  assert.match(alters[0].sql, /ALTER TABLE DIA_DIEM/);
  assert.match(alters[1].sql, /ALTER TABLE YEU_CAU_HT/);
});

test("hasColumn dùng tham số hóa và giới hạn trong database hiện tại", async () => {
  const connection = createConnection(["DIA_DIEM.DD_PHIEN_BAN"]);

  assert.equal(await migration.hasColumn(connection, "DIA_DIEM", "DD_PHIEN_BAN"), true);
  assert.equal(await migration.hasColumn(connection, "LICH_TRINH", "LT_PHIEN_BAN"), false);
  assert.deepEqual(connection.queries[0].params, ["DIA_DIEM", "DD_PHIEN_BAN"]);
  assert.match(connection.queries[0].sql, /TABLE_SCHEMA = DATABASE\(\)/);
});
