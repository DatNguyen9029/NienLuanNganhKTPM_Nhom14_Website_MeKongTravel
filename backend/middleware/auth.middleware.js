const jwt = require("jsonwebtoken");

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

const requireAuth = (req, res, next) => {
  const payload = verifyRequestToken(req, res);
  if (!payload) return;

  req.user = payload;
  next();
};

const getRole = (user) => {
  if (!user) return null;
  if (Array.isArray(user.roles)) return user.roles.map(String).map((role) => role.toUpperCase());

  const role = user.role || user.role_name || user.vai_tro || user.ND_VAI_TRO;
  return role ? [String(role).toUpperCase()] : [];
};

const requireAdmin = (req, res, next) => {
  if (!req.user) {
    const payload = verifyRequestToken(req, res);
    if (!payload) return;
    req.user = payload;
  }

  if (!getRole(req.user).includes("ADMIN")) {
    return authError(res, 403, "AUTH_ADMIN_REQUIRED", "Bạn không có quyền quản trị");
  }

  next();
};

module.exports = { getBearerToken, getRole, requireAuth, requireAdmin };
