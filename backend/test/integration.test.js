const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
require("dotenv").config();

const app = require("../app");
const db = require("../config/db");

const request = async (baseUrl, path, options = {}) => {
  const { headers = {}, ...requestOptions } = options;
  const response = await fetch(`${baseUrl}${path}`, {
    ...requestOptions,
    headers: { "content-type": "application/json", ...headers },
  });
  return { status: response.status, body: await response.json() };
};

test("Auth/User flow với MySQL", async (t) => {
  try {
    await db.testConnection();
  } catch (error) {
    t.skip(`MySQL chưa sẵn sàng: ${error.code || error.message}`);
    return;
  }

  process.env.JWT_SECRET ||= "integration-test-secret";
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const email = `integration-${Date.now()}@example.com`;
  let userId;

  try {
    const register = await request(baseUrl, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ hoTen: "Integration User", email, matKhau: "Password123", xacNhanMatKhau: "Password123" }),
    });
    assert.equal(register.status, 201);
    userId = register.body.data.user.ND_MA;

    const login = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, matKhau: "Password123" }),
    });
    assert.equal(login.status, 200);
    const token = login.body.data.accessToken;
    assert.equal(login.body.data.tokenType, "Bearer");

    const noToken = await request(baseUrl, "/api/users/me");
    assert.equal(noToken.status, 401);

    const profile = await request(baseUrl, "/api/users/me", {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(profile.status, 200);
    assert.equal(profile.body.data.user.ND_EMAIL, email);

    const update = await request(baseUrl, "/api/users/me", {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ hoTen: "Integration Updated" }),
    });
    assert.equal(update.status, 200);
    assert.equal(update.body.data.user.ND_HO_TEN, "Integration Updated");

    const logout = await request(baseUrl, "/api/auth/logout", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(logout.status, 200);

    const expiredToken = jwt.sign({ sub: userId, role: "USER" }, process.env.JWT_SECRET, { expiresIn: -1 });
    const expired = await request(baseUrl, "/api/users/me", {
      headers: { authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(expired.status, 401);
    assert.equal(expired.body.error.code, "AUTH_TOKEN_EXPIRED");
  } finally {
    if (userId) await db.execute("DELETE FROM NGUOI_DUNG WHERE ND_MA = ?", [userId]);
    await new Promise((resolve) => server.close(resolve));
  }
});
