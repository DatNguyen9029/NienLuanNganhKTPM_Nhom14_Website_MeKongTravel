const DEFAULT_DEV_ORIGINS = Object.freeze([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
]);

const parsePositiveInt = (value, fallback) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
};

const parseAllowedOrigins = (rawValue, nodeEnv = process.env.NODE_ENV) => {
  if (typeof rawValue === "string" && rawValue.trim() !== "") {
    return rawValue
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);
  }

  // Production bắt buộc khai báo allowlist; dev/test dùng các origin Vite mặc định.
  return nodeEnv === "production" ? [] : [...DEFAULT_DEV_ORIGINS];
};

const isOriginAllowed = (origin, allowedOrigins) => {
  // Request không có Origin (curl, server-to-server, health check) không phải CORS.
  if (!origin) return true;
  return Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
};

const buildCorsOptions = (env = process.env) => {
  const allowedOrigins = parseAllowedOrigins(env.CORS_ALLOWED_ORIGINS, env.NODE_ENV);
  return {
    origin(origin, callback) {
      callback(null, isOriginAllowed(origin, allowedOrigins));
    },
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Request-ID",
      "If-Match",
      "Idempotency-Key",
    ],
    exposedHeaders: [
      "X-Request-ID",
      "ETag",
      "RateLimit-Limit",
      "RateLimit-Remaining",
      "RateLimit-Reset",
      "Retry-After",
    ],
    maxAge: 86400,
  };
};

const parseTrustProxy = (rawValue) => {
  if (rawValue === undefined || rawValue === "") return false;
  if (rawValue === "true") return true;
  if (rawValue === "false") return false;
  const hops = Number(rawValue);
  return Number.isInteger(hops) && hops >= 0 ? hops : false;
};

const isRateLimitEnabled = (env = process.env) => {
  if (env.RATE_LIMIT_DISABLED === "true") return false;
  // E2E/integration dùng NODE_ENV=test để tránh giới hạn tích luỹ giữa các kịch bản.
  return env.NODE_ENV !== "test";
};

const parseRateLimitConfig = (env = process.env) => ({
  auth: {
    windowMs: parsePositiveInt(env.RATE_LIMIT_AUTH_WINDOW_MS, 15 * 60 * 1000),
    max: parsePositiveInt(env.RATE_LIMIT_AUTH_MAX, 20),
  },
  ai: {
    windowMs: parsePositiveInt(env.RATE_LIMIT_AI_WINDOW_MS, 15 * 60 * 1000),
    max: parsePositiveInt(env.RATE_LIMIT_AI_MAX, 30),
  },
  upload: {
    windowMs: parsePositiveInt(env.RATE_LIMIT_UPLOAD_WINDOW_MS, 15 * 60 * 1000),
    max: parsePositiveInt(env.RATE_LIMIT_UPLOAD_MAX, 60),
  },
});

const isTestDbEndpointEnabled = (env = process.env) => {
  if (env.NODE_ENV === "production") return false;
  return env.ENABLE_TEST_DB_ENDPOINT !== "false";
};

const shouldUseHsts = (env = process.env) => (
  env.NODE_ENV === "production" && env.ENABLE_HSTS !== "false"
);

module.exports = {
  DEFAULT_DEV_ORIGINS,
  buildCorsOptions,
  isOriginAllowed,
  isRateLimitEnabled,
  isTestDbEndpointEnabled,
  parseAllowedOrigins,
  parseRateLimitConfig,
  parseTrustProxy,
  shouldUseHsts,
};