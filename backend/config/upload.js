const path = require("node:path");

const backendRoot = path.resolve(__dirname, "..");
const supportUploadDirectory = path.resolve(
  backendRoot,
  process.env.SUPPORT_UPLOAD_DIR || "uploads/support-attachments",
);

const DEFAULT_MAX_ATTACHMENT_SIZE_MB = 5;
const MAX_ATTACHMENT_SIZE_MB = 25;
const DEFAULT_MAX_ATTACHMENTS_PER_REQUEST = 3;
const MAX_ATTACHMENTS_PER_REQUEST_LIMIT = 20;

const parsePositiveInt = (value, fallback, maximum) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return fallback;
  return Math.min(parsed, maximum);
};

// Cấu hình thuần để test được các tổ hợp env mà không cần nạp lại module.
const parseAttachmentConfig = (env = {}) => {
  const maxSizeMb = parsePositiveInt(
    env.MAX_ATTACHMENT_SIZE_MB,
    DEFAULT_MAX_ATTACHMENT_SIZE_MB,
    MAX_ATTACHMENT_SIZE_MB,
  );
  const maxAttachmentsPerRequest = parsePositiveInt(
    env.MAX_ATTACHMENTS_PER_REQUEST,
    DEFAULT_MAX_ATTACHMENTS_PER_REQUEST,
    MAX_ATTACHMENTS_PER_REQUEST_LIMIT,
  );

  return {
    maxFileSizeBytes: maxSizeMb * 1024 * 1024,
    maxFileSizeMb: maxSizeMb,
    maxAttachmentsPerRequest,
  };
};

const attachmentConfig = Object.freeze({
  ...parseAttachmentConfig(process.env),
  uploadDirectory: supportUploadDirectory,
});

module.exports = {
  DEFAULT_MAX_ATTACHMENTS_PER_REQUEST,
  DEFAULT_MAX_ATTACHMENT_SIZE_MB,
  MAX_ATTACHMENTS_PER_REQUEST_LIMIT,
  MAX_ATTACHMENT_SIZE_MB,
  attachmentConfig,
  parseAttachmentConfig,
  supportUploadDirectory,
};