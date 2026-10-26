const AppError = require("../utils/app-error");

const getRoles = (user) => {
  if (!user) return [];
  if (Array.isArray(user.roles)) {
    return user.roles.map(String).map((role) => role.toUpperCase());
  }

  const role = user.role || user.role_name || user.vai_tro || user.ND_VAI_TRO;
  return role ? [String(role).toUpperCase()] : [];
};

const requireUser = (req, res, next) => {
  const roles = getRoles(req.user);
  if (roles.length !== 1 || roles[0] !== "USER") {
    return next(new AppError("Chỉ tài khoản người dùng được gửi yêu cầu hỗ trợ", 403, "AUTH_USER_REQUIRED"));
  }

  next();
};

module.exports = { getRoles, requireUser };
