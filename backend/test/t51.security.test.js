const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

// Use a test-only key, regardless of local configuration. Never open MySQL.
process.env.JWT_SECRET = "t51-http-security-test-key";
const express = require("express");
const { notFoundHandler, errorHandler } = require("../middleware/error.middleware");
// Mount the production routers at their app.js paths without unrelated AI startup.
const app = express();
app.use(express.json());
app.use("/api/users", require("../routes/user.routes"));
app.use("/api/admin", require("../routes/admin.routes"));
app.use("/api/support", require("../routes/support.routes"));
app.use(notFoundHandler);
app.use(errorHandler);
const db = require("../config/db");
const userRepository = require("../repositories/user.repository");
const attachmentRepository = require("../repositories/attachment.repository");
const attachmentStorage = require("../utils/attachment-storage");

test("T51 HTTP security contracts (no database or filesystem writes)", async (t) => {
  for (const method of ["execute", "query", "getConnection"]) {
    t.mock.method(db, method, () => assert.fail(`Unexpected database access: ${method}`));
  }
  for (const method of ["read", "save", "remove"]) {
    t.mock.method(attachmentStorage, method, () => assert.fail(`Unexpected storage access: ${method}`));
  }
  const lookups = [];
  t.mock.method(userRepository, "findAuthById", async (id) => {
    lookups.push(id);
    return { ND_MA: id, ND_VAI_TRO: "USER", ND_TRANG_THAI: "HOAT_DONG" };
  });
  const attachmentLookups = [];
  t.mock.method(attachmentRepository, "findForDownload", async (id) => {
    attachmentLookups.push(id);
    return null;
  });

  const sign = (payload = { sub: "t51-user" }, options = {}) =>
    jwt.sign(payload, process.env.JWT_SECRET, { algorithm: "HS256", ...options });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const request = async (path, authorization) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      headers: authorization === undefined ? {} : { authorization },
    });
    return { status: response.status, body: await response.json() };
  };

  await t.test("P0 signed ADMIN claims cannot elevate a repository USER over HTTP", async () => {
    const before = lookups.length;
    const response = await request("/api/admin/users", `Bearer ${sign({
      sub: "t51-user", role: "ADMIN", roles: ["ADMIN"],
    })}`);
    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, "AUTH_ADMIN_REQUIRED");
    assert.deepEqual(lookups.slice(before), ["t51-user"]);
  });

  const invalidCases = [
    ["missing Authorization", undefined, "AUTH_TOKEN_MISSING"],
    ["empty Authorization", "", "AUTH_TOKEN_MISSING"],
    ["whitespace Authorization", "   ", "AUTH_TOKEN_MISSING"],
    ["missing Bearer token", "Bearer"],
    ["wrong scheme", `Basic ${sign()}`],
    ["extra Bearer field", `Bearer ${sign()} extra`],
    ["token without scheme", sign()],
    ["malformed JWT", "Bearer not-a-jwt"],
    ["malformed JWT segments", "Bearer a.b.c"],
    ["P0 wrong signing secret", `Bearer ${jwt.sign({ sub: "t51-user" }, "t51-wrong-key")}`],
    ["missing sub", `Bearer ${sign({ role: "USER" })}`],
    ["empty sub", `Bearer ${sign({ sub: "" })}`],
    ["blank sub", `Bearer ${sign({ sub: "   " })}`],
    ["numeric sub", `Bearer ${sign({ sub: 7 })}`],
    ["future nbf", `Bearer ${sign({ sub: "t51-user", nbf: Math.floor(Date.now() / 1000) + 3600 })}`],
    ["unsupported HS384", `Bearer ${sign({ sub: "t51-user" }, { algorithm: "HS384" })}`],
    ["unsupported HS512", `Bearer ${sign({ sub: "t51-user" }, { algorithm: "HS512" })}`],
    ["unsigned JWT", `Bearer ${jwt.sign({ sub: "t51-user" }, null, { algorithm: "none" })}`],
  ];
  for (const [name, header, code = "AUTH_TOKEN_INVALID"] of invalidCases) {
    await t.test(`${name}: HTTP 401 ${code}`, async () => {
      const before = lookups.length;
      const response = await request("/api/users/me", header);
      assert.equal(response.status, 401);
      assert.equal(response.body.error.code, code);
      assert.equal(lookups.length, before, "Invalid credentials must be rejected before repository access");
    });
  }

  await t.test("P1 anonymous attachment download returns 401 before lookup/storage", async () => {
    const response = await request("/api/support/attachments/t51-missing/download");
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, "AUTH_TOKEN_MISSING");
    assert.deepEqual(attachmentLookups, []);
  });
  await t.test("P1 authenticated nonexistent attachment returns 404", async () => {
    const response = await request("/api/support/attachments/t51-missing/download", `Bearer ${sign()}`);
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "RESOURCE_NOT_FOUND");
    assert.deepEqual(attachmentLookups, ["t51-missing"]);
  });
});
