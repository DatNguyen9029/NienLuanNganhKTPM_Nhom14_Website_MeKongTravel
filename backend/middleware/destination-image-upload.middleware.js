const multer = require("multer");

const AppError = require("../utils/app-error");
const { MAX_DESTINATION_IMAGE_SIZE } = require("../config/destination-image");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_DESTINATION_IMAGE_SIZE,
    files: 1,
    fields: 0,
  },
});

// Nhận một tệp ở field "image" (multipart/form-data), tối đa 2 MB.
const uploadDestinationImage = (req, res, next) => {
  upload.single("image")(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return next(new AppError("Ảnh địa điểm không được vượt quá 2 MB", 413, "DESTINATION_IMAGE_TOO_LARGE"));
      }
      return next(new AppError("Dữ liệu upload không hợp lệ", 400, "DESTINATION_IMAGE_UPLOAD_INVALID"));
    }

    if (error) return next(error);
    if (!req.file) {
      return next(new AppError("Vui lòng chọn ảnh địa điểm", 400, "DESTINATION_IMAGE_REQUIRED"));
    }

    next();
  });
};

module.exports = { uploadDestinationImage };
