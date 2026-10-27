const path = require("node:path");

const backendRoot = path.resolve(__dirname, "..");
const supportUploadDirectory = path.resolve(
  backendRoot,
  process.env.SUPPORT_UPLOAD_DIR || "uploads/support-attachments",
);

module.exports = { supportUploadDirectory };
