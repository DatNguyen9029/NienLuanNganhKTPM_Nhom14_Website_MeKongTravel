const defaultAttachmentRepository = require("../repositories/attachment.repository");
const defaultSupportRepository = require("../repositories/support.repository");
const defaultStorage = require("../utils/attachment-storage");
const AppError = require("../utils/app-error");
const { getRoles } = require("../middleware/role.middleware");
const { detectAttachmentType, sanitizeOriginalName } = require("../utils/attachment-file");
const { attachmentConfig } = require("../config/upload");

const toSafeAttachment = (attachment) => ({
  TEP_MA: attachment.TEP_MA,
  TEP_TEN: attachment.TEP_TEN,
  TEP_LOAI_MIME: attachment.TEP_LOAI_MIME,
  TEP_DUNG_LUONG: attachment.TEP_DUNG_LUONG,
  TEP_NGAY_TAI_LEN: attachment.TEP_NGAY_TAI_LEN,
  YCHT_MA: attachment.YCHT_MA,
});

const throwRepositoryReason = (reason, maxAttachmentsPerRequest) => {
  if (reason === "not_found") {
    throw new AppError("Không tìm thấy yêu cầu hỗ trợ", 404, "RESOURCE_NOT_FOUND");
  }
  if (reason === "forbidden") {
    throw new AppError("Bạn không có quyền truy cập yêu cầu hỗ trợ này", 403, "SUPPORT_REQUEST_FORBIDDEN");
  }
  if (reason === "limit") {
    throw new AppError(
      `Mỗi yêu cầu hỗ trợ chỉ được có tối đa ${maxAttachmentsPerRequest} tệp`,
      409,
      "ATTACHMENT_LIMIT_EXCEEDED",
    );
  }
};

const createAttachmentService = ({
  attachmentRepository = defaultAttachmentRepository,
  supportRepository = defaultSupportRepository,
  storage = defaultStorage,
  maxAttachmentsPerRequest = attachmentConfig.maxAttachmentsPerRequest,
} = {}) => ({
  async upload(userId, supportRequestId, file) {
    const supportRequest = await supportRepository.findById(supportRequestId);
    if (!supportRequest) {
      throw new AppError("Không tìm thấy yêu cầu hỗ trợ", 404, "RESOURCE_NOT_FOUND");
    }
    if (String(supportRequest.ND_MA) !== String(userId)) {
      throw new AppError("Bạn không có quyền truy cập yêu cầu hỗ trợ này", 403, "SUPPORT_REQUEST_FORBIDDEN");
    }

    const currentCount = await attachmentRepository.countBySupportRequestId(supportRequestId);
    if (currentCount >= maxAttachmentsPerRequest) {
      throw new AppError(
        `Mỗi yêu cầu hỗ trợ chỉ được có tối đa ${maxAttachmentsPerRequest} tệp`,
        409,
        "ATTACHMENT_LIMIT_EXCEEDED",
      );
    }

    const detectedType = detectAttachmentType(file.buffer);
    if (!detectedType) {
      throw new AppError("Chỉ chấp nhận tệp JPG, PNG hoặc PDF hợp lệ", 400, "ATTACHMENT_TYPE_INVALID");
    }

    const storedFile = await storage.save(file.buffer, detectedType.extension);
    try {
      const result = await attachmentRepository.createWithLimit({
        userId,
        supportRequestId,
        originalName: sanitizeOriginalName(file.originalname),
        storedName: storedFile.storedName,
        mimeType: detectedType.mimeType,
        size: file.buffer.length,
      });

      if (result.reason) throwRepositoryReason(result.reason, maxAttachmentsPerRequest);
      if (!result.attachment) throw new Error("Không thể đọc metadata tệp vừa tạo");
      return toSafeAttachment(result.attachment);
    } catch (error) {
      try {
        await storage.remove(storedFile.storedName);
      } catch (cleanupError) {
        throw new AppError("Không thể dọn tệp sau khi lưu metadata thất bại", 500, "ATTACHMENT_CLEANUP_FAILED");
      }
      throw error;
    }
  },

  async download(user, attachmentId) {
    const attachment = await attachmentRepository.findForDownload(attachmentId);
    if (!attachment) {
      throw new AppError("Không tìm thấy tệp đính kèm", 404, "RESOURCE_NOT_FOUND");
    }

    const roles = getRoles(user);
    const isAdmin = roles.includes("ADMIN");
    const isOwner = roles.includes("USER") && String(user.sub) === String(attachment.OWNER_ID);
    if (!isAdmin && !isOwner) {
      throw new AppError("Bạn không có quyền truy cập tệp đính kèm này", 403, "ATTACHMENT_FORBIDDEN");
    }

    try {
      const buffer = await storage.read(attachment.TEP_DUONG_DAN);
      return {
        buffer,
        fileName: sanitizeOriginalName(attachment.TEP_TEN),
        mimeType: attachment.TEP_LOAI_MIME,
      };
    } catch (error) {
      if (["ENOENT", "INVALID_STORED_FILE_NAME", "INVALID_STORED_FILE_PATH"].includes(error.code)) {
        throw new AppError("Không tìm thấy tệp đính kèm", 404, "RESOURCE_NOT_FOUND");
      }
      throw error;
    }
  },
});

module.exports = { createAttachmentService, toSafeAttachment };
