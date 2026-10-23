const notFoundHandler = (req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "ROUTE_NOT_FOUND",
      message: `Không tìm thấy endpoint ${req.method} ${req.originalUrl}`,
    },
  });
};

const errorHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  const statusCode = error.statusCode || 500;
  const message = statusCode >= 500 ? "Đã xảy ra lỗi máy chủ" : error.message;

  if (statusCode >= 500) {
    console.error(error);
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code: error.code || "INTERNAL_SERVER_ERROR",
      message,
    },
  });
};

module.exports = { notFoundHandler, errorHandler };
