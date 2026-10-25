const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = "test-secret-for-auth-middleware";

const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");

const createResponse = () => {
  const response = {
    statusCode: null,
    body: null,
    status(code) {
      response.statusCode = code;
      return response;
    },
    json(body) {
      response.body = body;
      return response;
    },
  };

  return response;
};

const createRequest = (authorization) => ({
  get(name) {
    return name.toLowerCase() === "authorization" ? authorization : undefined;
  },
});

test("requireAuth từ chối request không có token", () => {
  const req = createRequest();
  const res = createResponse();
  let nextCalled = false;

  requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error.code, "AUTH_TOKEN_MISSING");
  assert.equal(nextCalled, false);
});

test("requireAuth gắn payload vào req.user khi token hợp lệ", () => {
  const token = jwt.sign({ sub: "7", role: "USER" }, process.env.JWT_SECRET, {
    algorithm: "HS256",
  });
  const req = createRequest(`Bearer ${token}`);
  const res = createResponse();
  let nextCalled = false;

  requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(req.user.sub, "7");
  assert.equal(res.statusCode, null);
});

test("requireAuth phân biệt token hết hạn", () => {
  const token = jwt.sign({ sub: "7" }, process.env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: -1,
  });
  const req = createRequest(`Bearer ${token}`);
  const res = createResponse();

  requireAuth(req, res, () => {});

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error.code, "AUTH_TOKEN_EXPIRED");
});

test("requireAdmin từ chối user thường và cho phép admin", () => {
  const userToken = jwt.sign({ sub: "7", role: "USER" }, process.env.JWT_SECRET);
  const userReq = createRequest(`Bearer ${userToken}`);
  const userRes = createResponse();
  requireAdmin(userReq, userRes, () => {});
  assert.equal(userRes.statusCode, 403);
  assert.equal(userRes.body.error.code, "AUTH_ADMIN_REQUIRED");

  const adminToken = jwt.sign({ sub: "1", role: "ADMIN" }, process.env.JWT_SECRET);
  const adminReq = createRequest(`Bearer ${adminToken}`);
  const adminRes = createResponse();
  let nextCalled = false;
  requireAdmin(adminReq, adminRes, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(adminRes.statusCode, null);
});

test("requireAdmin nhận đúng vai trò ND_VAI_TRO của schema nhóm", () => {
  const token = jwt.sign({ sub: "admin-1", ND_VAI_TRO: "ADMIN" }, process.env.JWT_SECRET);
  const req = createRequest(`Bearer ${token}`);
  const res = createResponse();
  let nextCalled = false;

  requireAdmin(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, null);
});
