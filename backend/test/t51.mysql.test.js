const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const http = require("node:http");

// Explicit opt-in only. Never use .env/default database credentials.
const validateConfig = (env) => {
  assert.match(env.T51_DB_NAME || "", /^t51_security_test(?:_[a-z0-9]+)*$/);
  assert.ok(["127.0.0.1", "localhost", "::1"].includes(env.T51_DB_HOST));
  assert.ok(env.T51_DB_USER?.trim(), "Explicit T51_DB_USER required");
  assert.notEqual(env.T51_DB_PASSWORD, undefined, "Explicit T51_DB_PASSWORD required");
  assert.match(env.T51_DB_PORT || "", /^\d+$/);
  assert.ok(Number(env.T51_DB_PORT) > 0 && Number(env.T51_DB_PORT) <= 65535);
};

test("T51 MySQL safety guards reject unsafe configuration before connecting", () => {
  const valid = {
    T51_DB_NAME: "t51_security_test", T51_DB_HOST: "127.0.0.1",
    T51_DB_USER: "t51_test", T51_DB_PASSWORD: "", T51_DB_PORT: "3306",
  };
  assert.doesNotThrow(() => validateConfig(valid));
  for (const override of [
    { T51_DB_NAME: undefined }, { T51_DB_NAME: "dulich_dbsc" },
    { T51_DB_NAME: "t51_security_test_prod-extra" }, { T51_DB_HOST: "remote.example.com" },
    { T51_DB_USER: "" }, { T51_DB_PASSWORD: undefined },
    { T51_DB_PORT: "0" }, { T51_DB_PORT: "65536" },
  ]) assert.throws(() => validateConfig({ ...valid, ...override }));
});

test("T51 P0 MySQL support list isolates both owners across pages and totals", {
  skip: process.env.T51_MYSQL !== "1" ? "BLOCKED: explicit isolated T51_MYSQL/T51_DB_* configuration required" : false,
}, async (t) => {
  validateConfig(process.env);
  // Override every application DB setting before importing its pool.
  for (const key of ["HOST", "PORT", "NAME", "USER", "PASSWORD"]) {
    process.env[`DB_${key}`] = process.env[`T51_DB_${key}`];
  }
  process.env.JWT_SECRET = "t51-mysql-test-key";
  const mysql = require("mysql2/promise");
  const jwt = require("jsonwebtoken");
  const connection = await mysql.createConnection({
    host: process.env.T51_DB_HOST, port: Number(process.env.T51_DB_PORT),
    database: process.env.T51_DB_NAME, user: process.env.T51_DB_USER,
    password: process.env.T51_DB_PASSWORD, timezone: "Z", connectTimeout: 5000,
  });
  t.after(() => connection.end());
  const [[selected]] = await connection.query("SELECT DATABASE() AS name");
  assert.equal(selected.name, process.env.T51_DB_NAME);
  const [tables] = await connection.execute(
    "SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN ('NGUOI_DUNG', 'YEU_CAU_HT')",
    [selected.name],
  );
  assert.equal(tables.length, 2, "Isolated database must already have the required schema");
  assert.ok(tables.every((table) => table.ENGINE === "InnoDB"), "Rollback requires InnoDB");
  const [triggers] = await connection.execute(
    "SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ? AND EVENT_OBJECT_TABLE IN ('NGUOI_DUNG', 'YEU_CAU_HT')",
    [selected.name],
  );
  assert.equal(triggers.length, 0, "Fixture tables must have no triggers with external side effects");
  t.diagnostic("Safety preflight passed: allowed local database, InnoDB tables, no fixture-table triggers; rollback-only fixtures");

  const express = require("express");
  const { notFoundHandler, errorHandler } = require("../middleware/error.middleware");
  const app = express();
  app.use("/api/support", require("../routes/support.routes"));
  app.use(notFoundHandler);
  app.use(errorHandler);
  const db = require("../config/db");
  // All actual repository SQL runs on the one uncommitted fixture connection.
  // Other application DB paths fail closed instead of opening another connection.
  t.mock.method(db, "execute", (sql, params) => {
    assert.match(sql.trim(), /^SELECT\b/i, "HTTP requests must be read-only");
    return connection.execute(sql, params);
  });
  for (const method of ["query", "getConnection"]) {
    t.mock.method(db, method, () => assert.fail(`Unexpected pool access: ${method}`));
  }
  const owners = [randomUUID(), randomUUID()];
  const fixtures = [0, 1, 0, 1, 0].map((owner, index) => ({
    id: randomUUID(), owner: owners[owner], timestamp: `2026-01-01 00:00:0${index}`,
  }));
  // Check tracked primary keys before any write; rollback is the only cleanup.
  for (const id of owners) {
    const [[row]] = await connection.execute("SELECT COUNT(*) AS count FROM NGUOI_DUNG WHERE ND_MA = ?", [id]);
    assert.equal(Number(row.count), 0);
  }
  for (const { id } of fixtures) {
    const [[row]] = await connection.execute("SELECT COUNT(*) AS count FROM YEU_CAU_HT WHERE YCHT_MA = ?", [id]);
    assert.equal(Number(row.count), 0);
  }
  await connection.beginTransaction();
  try {
    for (const id of owners) {
      await connection.execute(
        "INSERT INTO NGUOI_DUNG (ND_MA, ND_HO_TEN, ND_EMAIL, ND_MAT_KHAU_HASH, ND_VAI_TRO, ND_TRANG_THAI, ND_NGAY_TAO) VALUES (?, ?, ?, ?, 'USER', 'HOAT_DONG', NOW())",
        [id, "T51 isolated fixture", `t51-${id}@example.invalid`, "unused-test-hash"],
      );
    }
    for (const fixture of fixtures) {
      await connection.execute(
        "INSERT INTO YEU_CAU_HT (YCHT_MA, YCHT_TIEU_DE, YCHT_NOI_DUNG, YCHT_TRANG_THAI, YCHT_NGAY_TAO, ND_MA) VALUES (?, ?, ?, 'CHO_XU_LY', ?, ?)",
        [fixture.id, "T51 owned support request", "T51 isolated security test content", fixture.timestamp, fixture.owner],
      );
    }
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      for (const owner of owners) {
        const expected = fixtures.filter((fixture) => fixture.owner === owner).reverse().map((fixture) => fixture.id);
        const token = jwt.sign({ sub: owner, role: "USER" }, process.env.JWT_SECRET, { algorithm: "HS256" });
        for (const pageSize of [1, 2]) {
          const seen = [];
          const totalPages = Math.ceil(expected.length / pageSize);
          for (let page = 1; page <= totalPages + 1; page++) {
            const response = await fetch(`http://127.0.0.1:${server.address().port}/api/support?page=${page}&pageSize=${pageSize}`, {
              headers: { authorization: `Bearer ${token}` },
            });
            assert.equal(response.status, 200);
            const { data } = await response.json();
            assert.deepEqual(data.pagination, { page, pageSize, total: expected.length, totalPages });
            const ids = data.supportRequests.map((request) => {
              assert.equal(request.sender.ND_MA, owner);
              return request.YCHT_MA;
            });
            assert.deepEqual(ids, expected.slice((page - 1) * pageSize, page * pageSize));
            seen.push(...ids);
          }
          assert.deepEqual(seen, expected, "No omissions, duplicates, or cross-owner records across pages");
        }
      }
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  } finally {
    await connection.rollback();
    for (const { id } of fixtures) {
      const [[row]] = await connection.execute("SELECT COUNT(*) AS count FROM YEU_CAU_HT WHERE YCHT_MA = ?", [id]);
      assert.equal(Number(row.count), 0, "Support fixture survived rollback");
    }
    for (const id of owners) {
      const [[row]] = await connection.execute("SELECT COUNT(*) AS count FROM NGUOI_DUNG WHERE ND_MA = ?", [id]);
      assert.equal(Number(row.count), 0, "User fixture survived rollback");
    }
    t.diagnostic("Rollback verified: all five tracked support IDs and both user IDs absent");
  }
});
