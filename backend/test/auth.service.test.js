const test = require("node:test");
const assert = require("node:assert/strict");

const AppError = require("../utils/app-error");
const { createAuthService } = require("../services/auth.service");
const { createUserService } = require("../services/user.service");

const baseUser = {
  ND_MA: "user-1",
  ND_HO_TEN: "Nguyễn Thành Đạt",
  ND_EMAIL: "user@example.com",
  ND_VAI_TRO: "USER",
  ND_TRANG_THAI: "HOAT_DONG",
  ND_NGAY_TAO: "2026-10-25 10:00:00",
  ND_NGAY_CAP_NHAT: null,
  ND_MAT_KHAU_HASH: "HASHED",
};

const createPasswordStub = () => ({
  hash: async (value) => `HASHED:${value}`,
  compare: async (value, hash) => value === "Password123" && hash === "HASHED",
});

test("register băm mật khẩu và không trả hash", async () => {
  let createArgs;
  const service = createAuthService({
    userRepository: {
      findByEmail: async () => null,
      create: async (args) => {
        createArgs = args;
        return { ...baseUser, ND_EMAIL: args.email, ND_HO_TEN: args.hoTen };
      },
    },
    password: createPasswordStub(),
  });

  const user = await service.register({
    hoTen: " Nguyễn Thành Đạt ",
    email: " User@Example.COM ",
    matKhau: "Password123",
  });

  assert.equal(createArgs.email, "user@example.com");
  assert.equal(createArgs.passwordHash, "HASHED:Password123");
  assert.equal(user.ND_EMAIL, "user@example.com");
  assert.equal("ND_MAT_KHAU_HASH" in user, false);
});

test("register từ chối email trùng", async () => {
  const service = createAuthService({
    userRepository: { findByEmail: async () => baseUser },
    password: createPasswordStub(),
  });

  await assert.rejects(
    service.register({ hoTen: "Nguyễn Thành Đạt", email: "user@example.com", matKhau: "Password123" }),
    (error) => error instanceof AppError && error.code === "ACCOUNT_EXISTS" && error.statusCode === 409,
  );
});

test("login thành công trả JWT data an toàn", async () => {
  const service = createAuthService({
    userRepository: { findByEmail: async () => baseUser },
    password: createPasswordStub(),
    token: { signAccessToken: (payload) => `token-for-${payload.sub}` },
  });

  const result = await service.login({ email: "USER@example.com", matKhau: "Password123" });

  assert.equal(result.accessToken, "token-for-user-1");
  assert.equal(result.tokenType, "Bearer");
  assert.equal(result.user.ND_MA, "user-1");
  assert.equal("ND_MAT_KHAU_HASH" in result.user, false);
});

test("login từ chối mật khẩu sai và tài khoản bị khóa", async () => {
  const password = createPasswordStub();
  const service = createAuthService({
    userRepository: {
      findByEmail: async (email) =>
        email === "locked@example.com" ? { ...baseUser, ND_TRANG_THAI: "DA_KHOA" } : baseUser,
    },
    password,
    token: { signAccessToken: () => "unused" },
  });

  await assert.rejects(
    service.login({ email: "user@example.com", matKhau: "wrong" }),
    (error) => error.code === "AUTH_INVALID_CREDENTIALS" && error.statusCode === 401,
  );
  await assert.rejects(
    service.login({ email: "locked@example.com", matKhau: "Password123" }),
    (error) => error.code === "AUTH_ACCOUNT_LOCKED" && error.statusCode === 401,
  );
});

test("profile chỉ lấy và cập nhật theo userId từ token", async () => {
  let updatedUserId;
  const service = createUserService({
    userRepository: {
      findById: async (userId) => (userId === "user-1" ? baseUser : null),
      updateName: async (userId, hoTen) => {
        updatedUserId = userId;
        return { ...baseUser, ND_HO_TEN: hoTen };
      },
    },
  });

  const user = await service.updateProfile("user-1", { hoTen: "Tên mới" });
  assert.equal(updatedUserId, "user-1");
  assert.equal(user.ND_HO_TEN, "Tên mới");
  assert.equal("ND_MAT_KHAU_HASH" in user, false);
});
