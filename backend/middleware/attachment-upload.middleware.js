const multer = require("multer");

const AppError = require("../utils/app-error");
const { attachmentConfig } = require("../config/upload");

const MAX_ATTACHMENT_SIZE = attachmentConfig.maxFileSizeBytes;

// Multer giữ tệp trong bộ nhớ để kiểm tra magic bytes trước khi ghi xuống đĩa.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ATTACHMENT_SIZE,
    files: 1,
    fields: 5,
  },
});

const uploadSingleAttachment = (req, res, next) => {
  upload.single("file")(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return next(new AppError(
          `Tệp đính kèm không được vượt quá ${attachmentConfig.maxFileSizeMb} MB`,
          413,
          "ATTACHMENT_TOO_LARGE",
        ));
      }

      return next(new AppError("Dữ liệu upload không hợp lệ", 400, "ATTACHMENT_UPLOAD_INVALID"));
    }

    if (error) return next(error);
    if (!req.file) {
      return next(new AppError("Vui lòng chọn tệp đính kèm", 400, "ATTACHMENT_REQUIRED"));
    }

    next();
  });
};

module.exports = { MAX_ATTACHMENT_SIZE, uploadSingleAttachment };