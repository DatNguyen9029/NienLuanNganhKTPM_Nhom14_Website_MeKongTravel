const bcrypt = require("bcryptjs");

const defaultUserRepository = require("../repositories/user.repository");
const { signAccessToken } = require("../utils/jwt");
const AppError = require("../utils/app-error");

const toSafeUser = (user) => {
  if (!user) return null;

  return {
    ND_MA: user.ND_MA,
    ND_HO_TEN: user.ND_HO_TEN,
    ND_EMAIL: user.ND_EMAIL,
    ND_VAI_TRO: user.ND_VAI_TRO,
    ND_TRANG_THAI: user.ND_TRANG_THAI,
    ND_NGAY_TAO: user.ND_NGAY_TAO,
    ND_NGAY_CAP_NHAT: user.ND_NGAY_CAP_NHAT,
    ND_PHIEN_BAN: user.ND_PHIEN_BAN,
  };
};

const normalizeEmail = (email) => email.trim().toLowerCase();

const createAuthService = ({ userRepository = defaultUserRepository, password = bcrypt, token = { signAccessToken } } = {}) => ({
  async register({ hoTen, email, matKhau }) {
    const normalizedEmail = normalizeEmail(email);
    const existingUser = await userRepository.findByEmail(normalizedEmail);

    if (existingUser) {
      throw new AppError("Email đã được đăng ký", 409, "ACCOUNT_EXISTS");
    }

    const passwordHash = await password.hash(matKhau, 12);

    try {
      const user = await userRepository.create({
        hoTen: hoTen.trim(),
        email: normalizedEmail,
        passwordHash,
      });

      return toSafeUser(user);
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") {
        throw new AppError("Email đã được đăng ký", 409, "ACCOUNT_EXISTS");
      }
      throw error;
    }
  },

  async login({ email, matKhau }) {
    const user = await userRepository.findByEmail(normalizeEmail(email));
    if (!user) {
      throw new AppError("Email hoặc mật khẩu không chính xác", 401, "AUTH_INVALID_CREDENTIALS");
    }

    if (user.ND_TRANG_THAI !== "HOAT_DONG") {
      throw new AppError("Tài khoản đã bị khóa", 401, "AUTH_ACCOUNT_LOCKED");
    }

    const isPasswordValid = await password.compare(matKhau, user.ND_MAT_KHAU_HASH);
    if (!isPasswordValid) {
      throw new AppError("Email hoặc mật khẩu không chính xác", 401, "AUTH_INVALID_CREDENTIALS");
    }

    const accessToken = token.signAccessToken({
      sub: user.ND_MA,
      role: user.ND_VAI_TRO,
    });

    return {
      accessToken,
      tokenType: "Bearer",
      user: toSafeUser(user),
    };
  },

  toSafeUser,
});

module.exports = { createAuthService, toSafeUser };
