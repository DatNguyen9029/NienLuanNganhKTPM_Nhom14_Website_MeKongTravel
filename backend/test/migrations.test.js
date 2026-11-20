const test = require("node:test");
const assert = require("node:assert/strict");

const {
  MIGRATION_TABLE,
  ensureMigrationTable,
  getAppliedVersions,
  loadMigrations,
  reportStatus,
  runMigrations,
} = require("../scripts/migrate-db");

const makeMigration = (id, { description = "", fail = false } = {}) => ({
  id,
  description,
  calls: 0,
  async up() {
    this.calls += 1;
    if (fail) throw new Error(`migration ${id} failed`);
  },
});

// Fake connection tối giản: lưu version đã áp dụng và ghi lại câu SQL.
const createFakeConnection = (initialVersions = []) => {
  const applied = new Set(initialVersions);
  const queries = [];
  const connection = {
    async query(sql, params = []) {
      queries.push({ sql, params });
      if (sql.includes(`SELECT MA_VERSION FROM ${MIGRATION_TABLE}`)) {
        return [[...applied].map((version) => ({ MA_VERSION: version }))];
      }
      if (sql.includes(`INSERT INTO ${MIGRATION_TABLE}`)) {
        applied.add(params[0]);
      }
      return [[]];
    },
  };
  return { connection, applied, queries };
};

const silentLogger = { log() {} };

test("loadMigrations đọc migration thật, có id duy nhất và hàm up", async () => {
  const migrations = await loadMigrations();

  assert.ok(migrations.length >= 1);
  assert.equal(migrations[0].id, "001_itinerary_route_endpoints");
  assert.equal(typeof migrations[0].up, "function");
  const ids = migrations.map((migration) => migration.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, [...ids].sort());
});

test("migration runner tạo bảng version và chỉ chạy migration chưa áp dụng", async () => {
  const first = makeMigration("001_first", { description: "First" });
  const second = makeMigration("002_second", { description: "Second" });
  const { connection, applied, queries } = createFakeConnection();

  const result = await runMigrations(connection, {
    migrations: [first, second],
    logger: silentLogger,
  });

  assert.deepEqual(result.applied, ["001_first", "002_second"]);
  assert.deepEqual(result.pending, ["001_first", "002_second"]);
  assert.equal(first.calls, 1);
  assert.equal(second.calls, 1);
  assert.deepEqual([...applied], ["001_first", "002_second"]);
  assert.equal(queries.some(({ sql }) => sql.includes(`CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE}`)), true);
  assert.deepEqual(
    queries.filter(({ sql }) => sql.includes("INSERT INTO")).map(({ params }) => params),
    [
      ["001_first", "First"],
      ["002_second", "Second"],
    ],
  );
});

test("migration runner idempotent: lần chạy sau không thực thi lại", async () => {
  const migration = makeMigration("001_first");
  const firstRun = createFakeConnection();
  await runMigrations(firstRun.connection, { migrations: [migration], logger: silentLogger });
  assert.equal(migration.calls, 1);

  const secondRun = createFakeConnection([...firstRun.applied]);
  const result = await runMigrations(secondRun.connection, {
    migrations: [migration],
    logger: silentLogger,
  });

  assert.deepEqual(result.applied, []);
  assert.deepEqual(result.pending, []);
  assert.equal(migration.calls, 1);
});

test("dry-run liệt kê migration chờ chạy nhưng không gọi up hay ghi version", async () => {
  const migration = makeMigration("003_pending", { description: "Pending" });
  const { connection, applied, queries } = createFakeConnection();

  const result = await runMigrations(connection, {
    migrations: [migration],
    logger: silentLogger,
    dryRun: true,
  });

  assert.deepEqual(result.applied, []);
  assert.deepEqual(result.pending, ["003_pending"]);
  assert.equal(migration.calls, 0);
  assert.deepEqual([...applied], []);
  assert.equal(queries.some(({ sql }) => sql.includes("INSERT INTO")), false);
});

test("reportStatus phân biệt migration đã chạy và còn chờ", async () => {
  const done = makeMigration("001_done");
  const pending = makeMigration("002_pending");
  const { connection } = createFakeConnection(["001_done"]);

  const status = await reportStatus(connection, {
    migrations: [done, pending],
    logger: silentLogger,
  });

  assert.deepEqual(status.applied, ["001_done"]);
  assert.deepEqual(status.pending, ["002_pending"]);
});

test("ensureMigrationTable dùng tên bảng cố định và engine utf8mb4", async () => {
  const queries = [];
  await ensureMigrationTable({
    async query(sql) {
      queries.push(sql);
    },
  });

  assert.equal(queries.length, 1);
  assert.match(queries[0], /CREATE TABLE IF NOT EXISTS SCHEMA_MIGRATIONS/);
  assert.match(queries[0], /MA_VERSION VARCHAR\(64\) PRIMARY KEY/);
  assert.match(queries[0], /ENGINE=InnoDB/);
});

test("getAppliedVersions trả Set từ bảng version", async () => {
  const { connection } = createFakeConnection(["001_a", "002_b"]);
  const versions = await getAppliedVersions(connection);

  assert.equal(versions instanceof Set, true);
  assert.deepEqual([...versions], ["001_a", "002_b"]);
});
test("migration 005 thêm DD_DIA_CHI_MOI một lần và chỉ điền địa chỉ seed còn trống", async () => {
  const migration = require("../database/migrations/005-destination-new-address");
  const { destinations } = require("../database/seed-data");
  const queries = [];
  const connection = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("information_schema.COLUMNS")) return [[]];
      return [{ affectedRows: 1 }];
    },
  };
  await migration.up(connection);
  const alters = queries.filter(({ sql }) => sql.includes("ALTER TABLE DIA_DIEM"));
  assert.equal(alters.length, 1);
  assert.match(alters[0].sql, /ADD COLUMN DD_DIA_CHI_MOI VARCHAR\(254\) NULL/);
  const updates = queries.filter(({ sql }) => sql.includes("SET dd.DD_DIA_CHI_MOI"));
  assert.equal(updates.length, destinations.length);
  assert.ok(updates.every(({ sql }) => sql.includes("DD_DIA_CHI_MOI IS NULL")), "không ghi đè địa chỉ Admin đã nhập");

  queries.length = 0;
  connection.query = async (sql) => {
    queries.push({ sql });
    if (sql.includes("information_schema.COLUMNS")) return [[{ 1: 1 }]];
    return [{ affectedRows: 0 }];
  };
  await migration.up(connection);
  assert.equal(queries.filter(({ sql }) => sql.includes("ALTER TABLE")).length, 0);
});
