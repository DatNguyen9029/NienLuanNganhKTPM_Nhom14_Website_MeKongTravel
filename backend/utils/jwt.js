const jwt = require("jsonwebtoken");

const getJwtSecret = () => {
  if (!process.env.JWT_SECRET) {
    const error = new Error("JWT_SECRET chưa được cấu hình");
    error.code = "JWT_SECRET_MISSING";
    error.statusCode = 500;
    throw error;
  }

  return process.env.JWT_SECRET;
};

const signAccessToken = (payload, options = {}) => {
  const { expiresIn = process.env.JWT_EXPIRES_IN || "1h", ...signOptions } = options;

  return jwt.sign(payload, getJwtSecret(), {
    algorithm: "HS256",
    expiresIn,
    ...signOptions,
  });
};

module.exports = { getJwtSecret, signAccessToken };
