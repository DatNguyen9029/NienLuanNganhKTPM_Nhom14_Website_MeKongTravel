const { requireAuth, getRole } = require("./auth.middleware");

// Cho phép Guest truy cập; nếu có gửi Authorization thì token phải hợp lệ và req.user được gắn như requireAuth.
const optionalAuth = (req, res, next) => {
  if (!req.get("authorization")) return next();
  return requireAuth(req, res, next);
};

const isAdmin = (user) => Boolean(user) && getRole(user).includes("ADMIN");

module.exports = { optionalAuth, isAdmin };
