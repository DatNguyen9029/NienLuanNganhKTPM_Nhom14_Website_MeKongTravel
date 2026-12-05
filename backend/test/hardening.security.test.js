const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET ||= "hardening-test-secret";

const {
  buildCorsOptions,
  isOriginAllowed,
  isRateLimitEnabled,
  isTestDbEndpointEnabled,
  parseAllowedOrigins,
  parseRateLimitConfig,
  parseTrustProxy,
} = require("../config/security.config");
const { securityHeaders } = require("../middleware/security.middleware");
const { createRateLimiter, createRateLimiters } = require("../middleware/rate-limit.middleware");
const app = require("../app");
const db = require("../config/db");
const userRepository = require("../repositories/user.repository");

const makeResponse = () => ({
  headers: {},
  statusCode: 200,
  body: null,
  setHeader(name, value) {
    this.headers[name.toLowerCase()] = String(value);
  },
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const listen = (handler) => new Promise((resolve) => {
  const server = http.createServer(handler);
  server.listen(0, "127.0.0.1", () => resolve(server));
});

test("CORS allowlist mặc định chỉ mở Vite local, production phải khai báo env", () => {
  const devOrigins = parseAllowedOrigins(undefined, "development");
  assert.ok(devOrigins.includes("http://localhost:5173"));
  assert.ok(devOrigins.includes("http://127.0.0.1:5173"));
  assert.deepEqual(parseAllowedOrigins(undefined, "production"), []);

  const custom = parseAllowedOrigins(" https://app.example.com, https://admin.example.com ", "production");
  assert.deepEqual(custom, ["https://app.example.com", "https://admin.example.com"]);
  assert.equal(isOriginAllowed(undefined, custom), true);
  assert.equal(isOriginAllowed("https://app.example.com", custom), true);
  assert.equal(isOriginAllowed("https://evil.example.com", custom), false);

  const options = buildCorsOptions({ CORS_ALLOWED_ORIGINS: "https://app.example.com" });
  assert.equal(options.methods.includes("PATCH"), true);
  assert.equal(options.allowedHeaders.includes("If-Match"), true);
  assert.equal(options.allowedHeaders.includes("Idempotency-Key"), true);
  assert.equal(options.exposedHeaders.includes("ETag"), true);
  let allowedResult;
  options.origin("https://app.example.com", (error, allowed) => {
    assert.equal(error, null);
    allowedResult = allowed;
  });
  assert.equal(allowedResult, true);
  options.origin("https://evil.example.com", (error, allowed) => {
    assert.equal(error, null);
    allowedResult = allowed;
  });
  assert.equal(allowedResult, false);
});

test("security headers được gắn cho mọi response API", async () => {
  const mini = express();
  mini.disable("x-powered-by");
  mini.use(securityHeaders);
  mini.get("/ping", (req, res) => res.json({ ok: true }));
  const server = await listen(mini);
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/ping`);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.match(response.headers.get("permissions-policy"), /camera=\(\)/);
    assert.equal(response.headers.get("x-powered-by"), null);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("CORS trả header cho origin trong allowlist và bỏ qua origin lạ", async () => {
  const mini = express();
  mini.use(cors(buildCorsOptions({ CORS_ALLOWED_ORIGINS: "http://allowed.test" })));
  mini.get("/ping", (req, res) => res.json({ ok: true }));
  const server = await listen(mini);
  const baseUrl = `http://127.0.0.1:${server.address().port}/ping`;
  try {
    const allowed = await fetch(baseUrl, { headers: { origin: "http://allowed.test" } });
    assert.equal(allowed.headers.get("access-control-allow-origin"), "http://allowed.test");

    const blocked = await fetch(baseUrl, { headers: { origin: "http://blocked.test" } });
    assert.equal(blocked.status, 200);
    assert.equal(blocked.headers.get("access-control-allow-origin"), null);

    const noOrigin = await fetch(baseUrl);
    assert.equal(noOrigin.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("rate limiter trả 429 và Retry-After khi vượt ngưỡng, reset theo window", () => {
  let clock = 0;
  const limiter = createRateLimiter({
    windowMs: 1000,
    max: 2,
    scope: "auth",
    code: "AUTH_RATE_LIMITED",
    now: () => clock,
  });
  const req = { ip: "127.0.0.1", socket: {} };
  let passed = 0;

  for (let index = 0; index < 2; index += 1) {
    const res = makeResponse();
    limiter(req, res, () => { passed += 1; });
    assert.equal(res.statusCode, 200);
  }

  const blocked = makeResponse();
  limiter(req, blocked, () => { passed += 1; });
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.body.error.code, "AUTH_RATE_LIMITED");
  assert.equal(blocked.headers["ratelimit-limit"], "2");
  assert.equal(blocked.headers["ratelimit-remaining"], "0");
  assert.ok(Number(blocked.headers["retry-after"]) >= 1);
  assert.equal(passed, 2);

  clock = 1001;
  const afterReset = makeResponse();
  limiter(req, afterReset, () => { passed += 1; });
  assert.equal(afterReset.statusCode, 200);
  assert.equal(passed, 3);
});

test("rate limiter tách bucket theo IP và cấu hình env hợp lệ", () => {
  let clock = 0;
  const limiter = createRateLimiter({ windowMs: 1000, max: 1, now: () => clock });
  const first = makeResponse();
  limiter({ ip: "10.0.0.1", socket: {} }, first, () => {});
  const second = makeResponse();
  limiter({ ip: "10.0.0.2", socket: {} }, second, () => {});
  assert.equal(first.statusCode, 200);
  assert.equal(second.statusCode, 200);

  assert.deepEqual(parseRateLimitConfig({
    RATE_LIMIT_AUTH_MAX: "5",
    RATE_LIMIT_AI_WINDOW_MS: "60000",
    RATE_LIMIT_UPLOAD_MAX: "0",
  }), {
    auth: { windowMs: 15 * 60 * 1000, max: 5 },
    ai: { windowMs: 60000, max: 30 },
    upload: { windowMs: 15 * 60 * 1000, max: 60 },
  });
  assert.equal(isRateLimitEnabled({ NODE_ENV: "test" }), false);
  assert.equal(isRateLimitEnabled({ NODE_ENV: "production" }), true);
  assert.equal(isRateLimitEnabled({ NODE_ENV: "production", RATE_LIMIT_DISABLED: "true" }), false);
  const noop = createRateLimiters({ NODE_ENV: "test" });
  let noopPassed = 0;
  noop.auth({}, makeResponse(), () => { noopPassed += 1; });
  assert.equal(noopPassed, 1);
  assert.equal(parseTrustProxy("2"), 2);
  assert.equal(parseTrustProxy("true"), true);
  assert.equal(parseTrustProxy("invalid"), false);
});

test("endpoint test-db chỉ bật ngoài production và có thể tắt bằng env", () => {
  assert.equal(isTestDbEndpointEnabled({ NODE_ENV: "production" }), false);
  assert.equal(isTestDbEndpointEnabled({ NODE_ENV: "development" }), true);
  assert.equal(isTestDbEndpointEnabled({ NODE_ENV: "development", ENABLE_TEST_DB_ENDPOINT: "false" }), false);
});

test("GET /api/test-db yêu cầu ADMIN và không trả dữ liệu bảng", async (t) => {
  t.mock.method(userRepository, "findAuthById", async (userId) => ({
    ND_MA: userId,
    ND_VAI_TRO: userId === "admin-1" ? "ADMIN" : "USER",
    ND_TRANG_THAI: "HOAT_DONG",
  }));
  let querySql = null;
  t.mock.method(db, "query", async (sql) => {
    querySql = sql;
    return [[{ serverTime: "2026-11-14 10:00:00" }]];
  });
  const server = await listen(app);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("x-powered-by"), null);
    assert.equal(health.headers.get("x-content-type-options"), "nosniff");

    const missingToken = await fetch(`${baseUrl}/api/test-db`);
    assert.equal(missingToken.status, 401);

    const userToken = jwt.sign({ sub: "user-1", role: "USER" }, process.env.JWT_SECRET);
    const forbidden = await fetch(`${baseUrl}/api/test-db`, {
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(forbidden.status, 403);

    const adminToken = jwt.sign({ sub: "admin-1", role: "ADMIN" }, process.env.JWT_SECRET);
    const response = await fetch(`${baseUrl}/api/test-db`, {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.data, { connected: true, serverTime: "2026-11-14 10:00:00" });
    assert.equal(Array.isArray(body.data), false);
    assert.equal(querySql, "SELECT NOW() AS serverTime");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});