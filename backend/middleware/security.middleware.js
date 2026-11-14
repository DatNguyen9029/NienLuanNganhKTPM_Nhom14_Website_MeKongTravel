const { shouldUseHsts } = require("../config/security.config");

// Header bảo vệ chung cho API và tệp tĩnh. Không đặt CSP ở đây vì frontend được
// phục vụ bởi Vite/static host riêng và cần CSP riêng nếu triển khai.
const securityHeaders = (req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Resource-Policy", "same-site");
  if (shouldUseHsts(process.env)) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
};

module.exports = { securityHeaders };