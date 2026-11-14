const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET ||= "itinerary-authorization-test-secret";

const express = require("express");
const { notFoundHandler, errorHandler } = require("../middleware/error.middleware");
const userRepository = require("../repositories/user.repository");

const app = express();
app.use(express.json());
app.use("/api/itineraries", require("../routes/itinerary.routes"));
app.use(notFoundHandler);
app.use(errorHandler);

const startServer = () => new Promise((resolve) => {
  const server = http.createServer(app);
  server.listen(0, () => resolve(server));
});

const request = async (server, path, options = {}) => {
  const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers || {}) },
  });
  return { status: response.status, body: await response.json() };
};

test("lịch trình chỉ dành cho USER: ADMIN nhận 403 trên mọi method", async (t) => {
  t.mock.method(userRepository, "findAuthById", async (userId) => ({
    ND_MA: userId,
    ND_VAI_TRO: userId === "admin-1" ? "ADMIN" : "USER",
    ND_TRANG_THAI: "HOAT_DONG",
  }));
  const server = await startServer();
  const adminToken = jwt.sign({ sub: "admin-1", role: "ADMIN" }, process.env.JWT_SECRET);

  try {
    const cases = [
      { method: "GET", path: "/api/itineraries" },
      { method: "GET", path: "/api/itineraries/lt-1" },
      { method: "POST", path: "/api/itineraries", body: JSON.stringify({}) },
      { method: "PATCH", path: "/api/itineraries/lt-1", body: JSON.stringify({}) },
      { method: "DELETE", path: "/api/itineraries/lt-1" },
    ];

    for (const testCase of cases) {
      const response = await request(server, testCase.path, {
        method: testCase.method,
        headers: { authorization: `Bearer ${adminToken}` },
        ...(testCase.body ? { body: testCase.body } : {}),
      });
      assert.equal(response.status, 403, `${testCase.method} ${testCase.path}`);
      assert.equal(response.body.error.code, "AUTH_USER_REQUIRED");
    }

    const anonymous = await request(server, "/api/itineraries");
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.body.error.code, "AUTH_TOKEN_MISSING");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});