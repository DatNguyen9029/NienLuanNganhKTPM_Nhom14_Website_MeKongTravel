const path = require("node:path");

const backendRoot = path.resolve(__dirname, "..");

// Thư mục lưu ảnh địa điểm (T42). Ảnh địa điểm là dữ liệu công khai nên được phục vụ tĩnh.
const destinationImageDirectory = path.resolve(
  backendRoot,
  process.env.DESTINATION_IMAGE_DIR || "uploads/destination-images",
);
const DESTINATION_IMAGE_PUBLIC_PATH = "/uploads/destination-images";
const MAX_DESTINATION_IMAGE_SIZE = 2 * 1024 * 1024;

module.exports = { destinationImageDirectory, DESTINATION_IMAGE_PUBLIC_PATH, MAX_DESTINATION_IMAGE_SIZE };
