const test = require("node:test");
const assert = require("node:assert/strict");

const migration = require("../database/migrations/004-idempotency-keys");

const createConnection = (existingTables = []) => {
  const queries = [];
  const tables = new Set(existingTables);
  return {
    queries,
    async query(sql, params = []) {
      queries.push({ sql, params });
      if (sql.includes("FROM information_schema.TABLES")) {
        return [tables.has(params[0]) ? [{ "1": 1 }] : []];
      }
      if (sql.startsWith("CREATE TABLE IDEMPOTENCY_KEYS")) return [{}];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
};

test("migration 004 có id ổn định và tạo bảng IDEMPOTENCY_KEYS an toàn khi chạy lại", () => {
  assert.equal(migration.id, "004_idempotency_keys");
  assert.match(migration.CREATE_TABLE_SQL, /IDEMPOTENCY_KEYS/);
  assert.match(migration.CREATE_TABLE_SQL, /PRIMARY KEY \(ND_MA, IDEMPOTENCY_KEY, ENDPOINT\)/);
  assert.match(migration.CREATE_TABLE_SQL, /IDX_IDEMPOTENCY_NGAY_TAO/);
});

test("up tạo bảng khi chưa có", async () => {
  const connection = createConnection();

  await migration.up(connection);

  const creates = connection.queries.filter(({ sql }) => sql.startsWith("CREATE TABLE IDEMPOTENCY_KEYS"));
  assert.equal(creates.length, 1);
  assert.deepEqual(connection.queries[0].params, ["IDEMPOTENCY_KEYS"]);
});

test("up bỏ qua khi bảng đã tồn tại", async () => {
  const connection = createConnection(["IDEMPOTENCY_KEYS"]);

  await migration.up(connection);

  const creates = connection.queries.filter(({ sql }) => sql.startsWith("CREATE TABLE IDEMPOTENCY_KEYS"));
  assert.equal(creates.length, 0);
});

test("hasTable kiểm tra trong database hiện tại", async () => {
  const connection = createConnection(["IDEMPOTENCY_KEYS"]);

  assert.equal(await migration.hasTable(connection, "IDEMPOTENCY_KEYS"), true);
  assert.equal(await migration.hasTable(connection, "KHONG_TON_TAI"), false);
  assert.match(connection.queries[0].sql, /TABLE_SCHEMA = DATABASE\(\)/);
});
