const { logger, serializeError } = require("../utils/logger");

const notFoundHandler = (req, res) => {
  const error = {
    code: "RESOURCE_NOT_FOUND",
    message: `Không tìm thấy endpoint ${req.method} ${req.originalUrl}`,
  };
  if (req.id) error.requestId = req.id;

  res.status(404).json({
    success: false,
    error,
  });
};

const getPath = (req) => req.originalUrl?.split("?")[0] || req.path;

const errorHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  const statusCode = error.statusCode || 500;
  const message = statusCode >= 500 && !error.expose
    ? "Đã xảy ra lỗi máy chủ"
    : error.message;

  if (statusCode >= 500) {
    logger.error("Xử lý request thất bại", {
      requestId: req.id,
      method: req.method,
      path: getPath(req),
      status: statusCode,
      error: serializeError(error),
    });
  }

  const response = {
    success: false,
    error: {
      code: error.code || "INTERNAL_SERVER_ERROR",
      message,
    },
  };

  if (req.id) response.error.requestId = req.id;

  if (error.details && statusCode < 500) {
    response.error.details = error.details;
  }

  res.status(statusCode).json(response);
};

module.exports = { notFoundHandler, errorHandler };