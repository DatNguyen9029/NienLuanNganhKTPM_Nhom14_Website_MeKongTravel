const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = "test-secret-for-auth-middleware";

const { createAuthMiddleware } = require("../middleware/auth.middleware");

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

const createToken = (payload = { sub: "7", role: "USER" }, options = {}) =>
  jwt.sign(payload, process.env.JWT_SECRET, { algorithm: "HS256", ...options });

const runMiddleware = async (middleware, req, res) => {
  let nextCalled = false;
  let nextError;

  await middleware(req, res, (error) => {
    if (error) {
      nextError = error;
    } else {
      nextCalled = true;
    }
  });

  if (nextError) throw nextError;
  return nextCalled;
};

test("requireAuth từ chối request không có token", async () => {
  const { requireAuth } = createAuthMiddleware();
  const req = createRequest();
  const res = createResponse();

  const nextCalled = await runMiddleware(requireAuth, req, res);

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error.code, "AUTH_TOKEN_MISSING");
  assert.equal(nextCalled, false);
});

test("requireAuth nạp trạng thái và vai trò hiện tại từ repository", async () => {
  const { requireAuth } = createAuthMiddleware({
    userRepository: {
      findAuthById: async (userId) => {
        assert.equal(userId, "7");
        return { ND_MA: "7", ND_VAI_TRO: "USER", ND_TRANG_THAI: "HOAT_DONG" };
      },
    },
  });
  const req = createRequest(`Bearer ${createToken()}`);
  const res = createResponse();

  const nextCalled = await runMiddleware(requireAuth, req, res);

  assert.equal(nextCalled, true);
  assert.equal(req.user.sub, "7");
  assert.equal(req.user.role, "USER");
  assert.deepEqual(req.user.roles, ["USER"]);
  assert.equal(res.statusCode, null);
});

test("token đã cấp mất hiệu lực khi tài khoản bị khóa và không giữ quyền ADMIN sau khi hạ quyền", async () => {
  let currentUser = { ND_MA: "7", ND_VAI_TRO: "ADMIN", ND_TRANG_THAI: "HOAT_DONG" };
  const { requireAuth, requireAdmin } = createAuthMiddleware({
    userRepository: { findAuthById: async () => currentUser },
  });
  const authorization = `Bearer ${createToken({ sub: "7", role: "ADMIN", roles: ["ADMIN"] })}`;

  const initiallyAllowed = createResponse();
  assert.equal(
    await runMiddleware(requireAdmin, createRequest(authorization), initiallyAllowed),
    true,
  );

  currentUser = { ...currentUser, ND_TRANG_THAI: "DA_KHOA" };
  const lockedResponse = createResponse();
  assert.equal(
    await runMiddleware(requireAuth, createRequest(authorization), lockedResponse),
    false,
  );
  assert.equal(lockedResponse.statusCode, 401);
  assert.equal(lockedResponse.body.error.code, "AUTH_ACCOUNT_LOCKED");

  currentUser = { ...currentUser, ND_TRANG_THAI: "HOAT_DONG", ND_VAI_TRO: "USER" };
  const demotedResponse = createResponse();
  assert.equal(
    await runMiddleware(requireAdmin, createRequest(authorization), demotedResponse),
    false,
  );
  assert.equal(demotedResponse.statusCode, 403);
  assert.equal(demotedResponse.body.error.code, "AUTH_ADMIN_REQUIRED");
});

test("T51 JWT có claim ADMIN không thể nâng quyền tài khoản USER", async () => {
  const { requireAdmin } = createAuthMiddleware({
    userRepository: {
      findAuthById: async () => ({
        ND_MA: "user-7",
        ND_VAI_TRO: "USER",
        ND_TRANG_THAI: "HOAT_DONG",
      }),
    },
  });
  const token = createToken({ sub: "user-7", role: "ADMIN", roles: ["ADMIN"] });
  const response = createResponse();

  const nextCalled = await runMiddleware(
    requireAdmin,
    createRequest(`Bearer ${token}`),
    response,
  );

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.error.code, "AUTH_ADMIN_REQUIRED");
});

test("requireAuth phân biệt token hết hạn", async () => {
  const { requireAuth } = createAuthMiddleware();
  const token = createToken({ sub: "7" }, { expiresIn: -1 });
  const req = createRequest(`Bearer ${token}`);
  const res = createResponse();

  await runMiddleware(requireAuth, req, res);

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error.code, "AUTH_TOKEN_EXPIRED");
});

test("requireAuth từ chối token có tài khoản không còn tồn tại", async () => {
  const { requireAuth } = createAuthMiddleware({
    userRepository: { findAuthById: async () => null },
  });
  const req = createRequest(`Bearer ${createToken()}`);
  const res = createResponse();

  await runMiddleware(requireAuth, req, res);

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error.code, "AUTH_ACCOUNT_NOT_FOUND");
});
