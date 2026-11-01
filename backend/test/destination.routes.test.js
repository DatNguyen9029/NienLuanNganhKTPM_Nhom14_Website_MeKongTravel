const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET ||= "test-secret-for-destination-routes";

const app = require("../app");
const userRepository = require("../repositories/user.repository");

const startServer = () =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, () => resolve(server));
  });

const request = async (server, path, options = {}) => {
  const { headers = {}, ...requestOptions } = options;
  const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    ...requestOptions,
    headers: { "content-type": "application/json", ...headers },
  });
  return { status: response.status, body: await response.json() };
};

const bearer = (role) => ({
  authorization: `Bearer ${jwt.sign({ sub: `${role}-1`, role }, process.env.JWT_SECRET, { algorithm: "HS256" })}`,
});

// Các trường hợp dưới đây bị chặn trước khi chạm tới database nên không cần MySQL.
test("route địa điểm validate query và phân quyền admin", async (t) => {
  t.mock.method(userRepository, "findAuthById", async (userId) => ({
    ND_MA: userId,
    ND_VAI_TRO: userId.startsWith("ADMIN") ? "ADMIN" : "USER",
    ND_TRANG_THAI: "HOAT_DONG",
  }));
  const server = await startServer();

  try {
    const invalidQuery = await request(server, "/api/destinations?page=0&pageSize=abc");
    assert.equal(invalidQuery.status, 400);
    assert.equal(invalidQuery.body.error.code, "VALIDATION_ERROR");

    const guestHidden = await request(server, "/api/destinations?status=NGUNG_SU_DUNG");
    assert.equal(guestHidden.status, 403);
    assert.equal(guestHidden.body.error.code, "AUTH_ADMIN_REQUIRED");

    const userHidden = await request(server, "/api/destinations?status=NGUNG_SU_DUNG", { headers: bearer("USER") });
    assert.equal(userHidden.status, 403);

    const badToken = await request(server, "/api/destinations", { headers: { authorization: "Bearer sai" } });
    assert.equal(badToken.status, 401);
    assert.equal(badToken.body.error.code, "AUTH_TOKEN_INVALID");

    const noToken = await request(server, "/api/admin/destinations", { method: "POST", body: "{}" });
    assert.equal(noToken.status, 401);
    assert.equal(noToken.body.error.code, "AUTH_TOKEN_MISSING");

    const userToken = await request(server, "/api/admin/destinations", {
      method: "POST",
      headers: bearer("USER"),
      body: "{}",
    });
    assert.equal(userToken.status, 403);
    assert.equal(userToken.body.error.code, "AUTH_ADMIN_REQUIRED");

    const invalidBody = await request(server, "/api/admin/destinations", {
      method: "POST",
      headers: bearer("ADMIN"),
      body: JSON.stringify({ ten: "A" }),
    });
    assert.equal(invalidBody.status, 400);
    assert.equal(invalidBody.body.error.code, "VALIDATION_ERROR");

    const typeForbidden = await request(server, "/api/admin/destination-types/abc", {
      method: "DELETE",
      headers: bearer("USER"),
    });
    assert.equal(typeForbidden.status, 403);

    const emptyPatch = await request(server, "/api/admin/destination-types/abc", {
      method: "PATCH",
      headers: bearer("ADMIN"),
      body: "{}",
    });
    assert.equal(emptyPatch.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
