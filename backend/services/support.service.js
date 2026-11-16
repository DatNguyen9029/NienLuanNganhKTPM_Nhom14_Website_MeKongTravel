const defaultSupportRepository = require("../repositories/support.repository");
const AppError = require("../utils/app-error");
const {
  assertIfMatchRequirement,
  resolveExpectedVersion,
  staleWriteError,
  versionConflictError,
} = require("../utils/version");

const toSender = (row) => ({
  ND_MA: row.NGUOI_GUI_MA,
  ND_HO_TEN: row.NGUOI_GUI_HO_TEN,
  ND_EMAIL: row.NGUOI_GUI_EMAIL,
});

const toSupportRequest = (row, { includeContent = false } = {}) => {
  const supportRequest = {
    YCHT_MA: row.YCHT_MA,
    YCHT_TIEU_DE: row.YCHT_TIEU_DE,
    YCHT_TRANG_THAI: row.YCHT_TRANG_THAI,
    YCHT_NGAY_TAO: row.YCHT_NGAY_TAO,
    YCHT_NGAY_CAP_NHAT: row.YCHT_NGAY_CAP_NHAT,
    YCHT_PHIEN_BAN: row.YCHT_PHIEN_BAN ?? null,
    sender: toSender(row),
  };
  if (includeContent) supportRequest.YCHT_NOI_DUNG = row.YCHT_NOI_DUNG;
  return supportRequest;
};

const toHistoryEntry = (row) => ({
  LSHT_MA: row.LSHT_MA,
  LSHT_LOAI_THAO_TAC: row.LSHT_LOAI_THAO_TAC,
  LSHT_TRANG_THAI_CU: row.LSHT_TRANG_THAI_CU,
  LSHT_TRANG_THAI_MOI: row.LSHT_TRANG_THAI_MOI,
  LSHT_NOI_DUNG: row.LSHT_NOI_DUNG,
  LSHT_NGAY_TAO: row.LSHT_NGAY_TAO,
  admin: {
    ND_MA: row.ADMIN_MA,
    ND_HO_TEN: row.ADMIN_HO_TEN,
    ND_EMAIL: row.ADMIN_EMAIL,
  },
});

const toUserHistoryEntry = (row) => ({
  LSHT_MA: row.LSHT_MA,
  LSHT_LOAI_THAO_TAC: row.LSHT_LOAI_THAO_TAC,
  LSHT_TRANG_THAI_CU: row.LSHT_TRANG_THAI_CU,
  LSHT_TRANG_THAI_MOI: row.LSHT_TRANG_THAI_MOI,
  LSHT_NOI_DUNG: row.LSHT_NOI_DUNG,
  LSHT_NGAY_TAO: row.LSHT_NGAY_TAO,
  admin: {
    ND_HO_TEN: row.ADMIN_HO_TEN,
  },
});

const toAttachmentMetadata = (attachment) => ({
  TEP_MA: attachment.TEP_MA,
  TEP_TEN: attachment.TEP_TEN,
  TEP_LOAI_MIME: attachment.TEP_LOAI_MIME,
  TEP_DUNG_LUONG: attachment.TEP_DUNG_LUONG,
  TEP_NGAY_TAI_LEN: attachment.TEP_NGAY_TAI_LEN,
  YCHT_MA: attachment.YCHT_MA,
});

const createSupportService = ({ supportRepository = defaultSupportRepository } = {}) => ({
  async createRequest(userId, { tieuDe, noiDung }, { idempotencyKey } = {}) {
    return supportRepository.create({
      userId,
      tieuDe: tieuDe.trim(),
      noiDung: noiDung.trim(),
      ...(idempotencyKey ? { idempotencyKey } : {}),
    });
  },

  async listForUser(userId, { page, pageSize }) {
    const { supportRequests, total } = await supportRepository.findAllForUser({
      userId,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });

    return {
      supportRequests: supportRequests.map((request) => toSupportRequest(request)),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      },
    };
  },

  async getDetailForUser(userId, supportRequestId) {
    const detail = await supportRepository.findDetailForUser(supportRequestId, userId);
    if (!detail) {
      throw new AppError("Không tìm thấy yêu cầu hỗ trợ", 404, "RESOURCE_NOT_FOUND");
    }

    return {
      ...toSupportRequest(detail.supportRequest, { includeContent: true }),
      attachments: detail.attachments.map(toAttachmentMetadata),
      history: detail.history.map(toUserHistoryEntry),
    };
  },

  async listForAdmin({ search, status, page, pageSize }) {
    const { supportRequests, total } = await supportRepository.findAllForAdmin({
      search,
      status,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });

    return {
      supportRequests: supportRequests.map((request) => toSupportRequest(request)),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      },
    };
  },

  async getDetailForAdmin(supportRequestId) {
    const detail = await supportRepository.findDetailForAdmin(supportRequestId);
    if (!detail) {
      throw new AppError("Không tìm thấy yêu cầu hỗ trợ", 404, "RESOURCE_NOT_FOUND");
    }

    return {
      ...toSupportRequest(detail.supportRequest, { includeContent: true }),
      attachments: detail.attachments.map(toAttachmentMetadata),
      history: detail.history.map(toHistoryEntry),
    };
  },

  async updateForAdmin(adminId, supportRequestId, { trangThai, noiDung }, { ifMatch } = {}) {
    assertIfMatchRequirement(ifMatch);
    const current = await supportRepository.findById(supportRequestId);
    if (!current) {
      throw new AppError("Không tìm thấy yêu cầu hỗ trợ", 404, "RESOURCE_NOT_FOUND");
    }
    const expectedVersion = resolveExpectedVersion(current.YCHT_PHIEN_BAN, ifMatch);
    const result = await supportRepository.updateForAdmin({
      supportRequestId,
      adminId,
      status: trangThai,
      content: noiDung?.trim(),
      expectedVersion,
    });
    if (result?.conflict) {
      throw (ifMatch?.provided ? versionConflictError(result.currentVersion) : staleWriteError());
    }
    if (!result) {
      throw new AppError("Không tìm thấy yêu cầu hỗ trợ", 404, "RESOURCE_NOT_FOUND");
    }

    return {
      supportRequest: toSupportRequest(result.supportRequest, { includeContent: true }),
      historyEntry: toHistoryEntry(result.historyEntry),
    };
  },
});

module.exports = {
  createSupportService,
  toSupportRequest,
  toHistoryEntry,
  toUserHistoryEntry,
  toAttachmentMetadata,
};
