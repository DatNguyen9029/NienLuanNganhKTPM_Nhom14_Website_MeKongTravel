const { logger: defaultLogger } = require("../utils/logger");

const shouldLogRequests = (env = process.env) => (
  env.NODE_ENV !== "test" && env.REQUEST_LOG_DISABLED !== "true"
);

const getPath = (req) => req.originalUrl?.split("?")[0] || req.path;

const createRequestLogger = ({
  logger = defaultLogger,
  enabled = shouldLogRequests(),
  now = Date.now,
} = {}) => {
  if (!enabled) return (req, res, next) => next();

  return (req, res, next) => {
    const startedAt = now();
    res.on("finish", () => {
      logger.info("HTTP request hoàn tất", {
        requestId: req.id,
        method: req.method,
        path: getPath(req),
        status: res.statusCode,
        durationMs: Math.max(0, now() - startedAt),
      });
    });
    next();
  };
};

module.exports = { createRequestLogger, shouldLogRequests };