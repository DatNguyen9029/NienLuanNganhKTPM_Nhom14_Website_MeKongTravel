const {
  isRateLimitEnabled,
  parseRateLimitConfig,
} = require("../config/security.config");

const SWEEP_INTERVAL_MS = 60 * 1000;

const createRateLimiter = ({
  windowMs,
  max,
  scope = "default",
  code = "RATE_LIMITED",
  message = "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.",
  now = Date.now,
  keyGenerator,
} = {}) => {
  if (!Number.isInteger(windowMs) || windowMs <= 0) {
    throw new Error("Rate limit windowMs phải là số nguyên dương");
  }
  if (!Number.isInteger(max) || max <= 0) {
    throw new Error("Rate limit max phải là số nguyên dương");
  }

  const buckets = new Map();
  let lastSweep = now();

  const sweepExpired = (currentTime) => {
    if (currentTime - lastSweep < SWEEP_INTERVAL_MS) return;
    lastSweep = currentTime;
    for (const [key, bucket] of buckets) {
      if (currentTime - bucket.start >= windowMs) buckets.delete(key);
    }
  };

  const middleware = (req, res, next) => {
    const currentTime = now();
    sweepExpired(currentTime);

    const key = keyGenerator
      ? keyGenerator(req)
      : `${req.ip || req.socket?.remoteAddress || "unknown"}:${scope}`;
    let bucket = buckets.get(key);
    if (!bucket || currentTime - bucket.start >= windowMs) {
      bucket = { start: currentTime, count: 0 };
      buckets.set(key, bucket);
    }
    bucket.count += 1;

    const resetSeconds = Math.max(1, Math.ceil((bucket.start + windowMs - currentTime) / 1000));
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, max - bucket.count)));
    res.setHeader("RateLimit-Reset", String(resetSeconds));

    if (bucket.count > max) {
      res.setHeader("Retry-After", String(resetSeconds));
      return res.status(429).json({
        success: false,
        error: { code, message },
      });
    }

    next();
  };

  middleware.reset = () => buckets.clear();
  return middleware;
};

const noopLimiter = (req, res, next) => next();

const createRateLimiters = (env = process.env) => {
  if (!isRateLimitEnabled(env)) {
    return { auth: noopLimiter, ai: noopLimiter, upload: noopLimiter };
  }

  const config = parseRateLimitConfig(env);
  return {
    auth: createRateLimiter({
      ...config.auth,
      scope: "auth",
      code: "AUTH_RATE_LIMITED",
      message: "Bạn đã thử đăng nhập/đăng ký quá nhiều lần. Vui lòng thử lại sau.",
    }),
    ai: createRateLimiter({
      ...config.ai,
      scope: "ai",
      code: "AI_RATE_LIMITED",
      message: "Bạn đã gửi quá nhiều yêu cầu AI. Vui lòng thử lại sau.",
    }),
    upload: createRateLimiter({
      ...config.upload,
      scope: "upload",
      code: "UPLOAD_RATE_LIMITED",
      message: "Bạn đã tải lên quá nhiều tệp. Vui lòng thử lại sau.",
    }),
  };
};

const defaultLimiters = createRateLimiters();

module.exports = {
  createRateLimiter,
  createRateLimiters,
  authLimiter: defaultLimiters.auth,
  aiLimiter: defaultLimiters.ai,
  uploadLimiter: defaultLimiters.upload,
};