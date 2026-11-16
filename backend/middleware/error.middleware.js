const { logger, serializeError } = require("../utils/logger");
const { isDuplicateEntry, isRetryableConflict } = require("../utils/db-errors");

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

const resolveErrorResponse = (error) => {
  let statusCode = error.statusCode || 500;
  let code = error.code || "INTERNAL_SERVER_ERROR";
  let safeMessage = error.message;

  // Lớp phòng thủ cuối: repository/service nào quên đổi lỗi MySQL vẫn trả JSON
  // ổn định thay vì 500 kèm chi tiết SQL.
  if (!error.statusCode && isDuplicateEntry(error)) {
    statusCode = 409;
    code = "DUPLICATE_RESOURCE";
    safeMessage = "Dữ liệu đã tồn tại.";
  } else if (!error.statusCode && isRetryableConflict(error)) {
    statusCode = 409;
    code = "CONFLICT_RETRY";
    safeMessage = "Dữ liệu đang được người khác cập nhật. Vui lòng thử lại.";
  }

  const message = statusCode >= 500 && !error.expose
    ? "Đã xảy ra lỗi máy chủ"
    : safeMessage;

  return { statusCode, code, message };
};

const errorHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  const { statusCode, code, message } = resolveErrorResponse(error);

  if (statusCode >= 500) {
    logger.error("Xử lý request thất bại", {
      requestId: req.id,
      method: req.method,
      path: getPath(req),
      status: statusCode,
      error: serializeError(error),
    });
  } else if (statusCode === 409) {
    logger.warn("Xung đột dữ liệu khi xử lý request", {
      requestId: req.id,
      method: req.method,
      path: getPath(req),
      status: statusCode,
      code,
    });
  }

  const response = {
    success: false,
    error: {
      code,
      message,
    },
  };

  if (req.id) response.error.requestId = req.id;

  if (error.details && statusCode < 500) {
    response.error.details = error.details;
  }

  res.status(statusCode).json(response);
};

module.exports = { errorHandler, notFoundHandler, resolveErrorResponse };
