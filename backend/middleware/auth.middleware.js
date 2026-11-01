const jwt = require("jsonwebtoken");

const defaultUserRepository = require("../repositories/user.repository");
const { getJwtSecret } = require("../utils/jwt");

const authError = (res, status, code, message) =>
  res.status(status).json({
    success: false,
    error: { code, message },
  });

const getBearerToken = (req) => {
  const header = req.get("authorization");

  if (!header) return { error: "missing" };

  const [scheme, token, ...extra] = header.trim().split(/\s+/);
  if (scheme?.toLowerCase() !== "bearer" || !token || extra.length > 0) {
    return { error: "invalid" };
  }

  return { token };
};

const verifyRequestToken = (req, res) => {
  const bearer = getBearerToken(req);

  if (bearer.error === "missing") {
    authError(res, 401, "AUTH_TOKEN_MISSING", "Yêu cầu cần có Bearer token");
    return null;
  }

  if (bearer.error === "invalid") {
    authError(res, 401, "AUTH_TOKEN_INVALID", "Authorization header không hợp lệ");
    return null;
  }

  try {
    return jwt.verify(bearer.token, getJwtSecret(), { algorithms: ["HS256"] });
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      authError(res, 401, "AUTH_TOKEN_EXPIRED", "Token đã hết hạn");
      return null;
    }

    if (error.name === "JsonWebTokenError" || error.name === "NotBeforeError") {
      authError(res, 401, "AUTH_TOKEN_INVALID", "Token không hợp lệ");
      return null;
    }

    throw error;
  }
};

const getRole = (user) => {
  if (!user) return null;
  if (Array.isArray(user.roles)) return user.roles.map(String).map((role) => role.toUpperCase());

  const role = user.role || user.role_name || user.vai_tro || user.ND_VAI_TRO;
  return role ? [String(role).toUpperCase()] : [];
};

const createAuthMiddleware = ({ userRepository = defaultUserRepository } = {}) => {
  const loadCurrentUser = async (req, res) => {
    const payload = verifyRequestToken(req, res);
    if (!payload) return null;

    if (typeof payload.sub !== "string" || !payload.sub.trim()) {
      authError(res, 401, "AUTH_TOKEN_INVALID", "Token không hợp lệ");
      return null;
    }

    const user = await userRepository.findAuthById(payload.sub);
    if (!user) {
      authError(res, 401, "AUTH_ACCOUNT_NOT_FOUND", "Tài khoản không còn tồn tại");
      return null;
    }

    if (user.ND_TRANG_THAI !== "HOAT_DONG") {
      authError(res, 401, "AUTH_ACCOUNT_LOCKED", "Tài khoản đã bị khóa");
      return null;
    }

    req.user = {
      ...payload,
      role: user.ND_VAI_TRO,
      roles: [user.ND_VAI_TRO],
    };
    return req.user;
  };

  const requireAuth = async (req, res, next) => {
    try {
      if (!await loadCurrentUser(req, res)) return;
      next();
    } catch (error) {
      next(error);
    }
  };

  const requireAdmin = async (req, res, next) => {
    try {
      const user = req.user || await loadCurrentUser(req, res);
      if (!user) return;

      if (!getRole(user).includes("ADMIN")) {
        return authError(res, 403, "AUTH_ADMIN_REQUIRED", "Bạn không có quyền quản trị");
      }

      next();
    } catch (error) {
      next(error);
    }
  };

  return { requireAuth, requireAdmin };
};

const { requireAuth, requireAdmin } = createAuthMiddleware();

module.exports = {
  createAuthMiddleware,
  getBearerToken,
  getRole,
  requireAuth,
  requireAdmin,
};
