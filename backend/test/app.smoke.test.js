const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const app = require("../app");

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

test("app tích hợp health, validation và auth route", async () => {
  const server = await startServer();

  try {
    const health = await request(server, "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.success, true);

    const invalidRegister = await request(server, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email: "invalid" }),
    });
    assert.equal(invalidRegister.status, 400);
    assert.equal(invalidRegister.body.error.code, "VALIDATION_ERROR");
    assert.ok(Array.isArray(invalidRegister.body.error.details));

    const missingToken = await request(server, "/api/users/me");
    assert.equal(missingToken.status, 401);
    assert.equal(missingToken.body.error.code, "AUTH_TOKEN_MISSING");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
