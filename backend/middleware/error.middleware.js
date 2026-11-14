const notFoundHandler = (req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "RESOURCE_NOT_FOUND",
      message: `Không tìm thấy endpoint ${req.method} ${req.originalUrl}`,
    },
  });
};

const errorHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  const statusCode = error.statusCode || 500;
  const message = statusCode >= 500 && !error.expose
    ? "Đã xảy ra lỗi máy chủ"
    : error.message;

  if (statusCode >= 500) {
    console.error(error);
  }

  const response = {
    success: false,
    error: {
      code: error.code || "INTERNAL_SERVER_ERROR",
      message,
    },
  };

  if (error.details && statusCode < 500) {
    response.error.details = error.details;
  }

  res.status(statusCode).json(response);
};

module.exports = { notFoundHandler, errorHandler };
