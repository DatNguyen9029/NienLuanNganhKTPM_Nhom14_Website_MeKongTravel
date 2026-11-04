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

const galleryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_DESTINATION_IMAGE_SIZE,
    files: 10,
    fields: 0,
  },
});

const handleUploadError = (error, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      next(new AppError("Ảnh địa điểm không được vượt quá 2 MB", 413, "DESTINATION_IMAGE_TOO_LARGE"));
      return true;
    }
    next(new AppError("Dữ liệu upload không hợp lệ", 400, "DESTINATION_IMAGE_UPLOAD_INVALID"));
    return true;
  }
  if (!error) return false;
  next(error);
  return true;
};

// Nhận một tệp ở field "image" (multipart/form-data), tối đa 2 MB.
const uploadDestinationImage = (req, res, next) => {
  upload.single("image")(req, res, (error) => {
    if (handleUploadError(error, next)) return;
    if (!req.file) {
      return next(new AppError("Vui lòng chọn ảnh địa điểm", 400, "DESTINATION_IMAGE_REQUIRED"));
    }

    next();
  });
};

const uploadDestinationImages = (req, res, next) => {
  galleryUpload.array("images", 10)(req, res, (error) => {
    if (handleUploadError(error, next)) return;
    if (!req.files?.length) {
      return next(new AppError("Vui lòng chọn ít nhất một ảnh địa điểm", 400, "DESTINATION_IMAGE_REQUIRED"));
    }

    next();
  });
};

module.exports = { uploadDestinationImage, uploadDestinationImages };
