const Joi = require("joi");

const createSupportRequestSchema = Joi.object({
  tieuDe: Joi.string().trim().min(5).max(200).required(),
  noiDung: Joi.string().trim().min(10).max(1000).required(),
});

const supportRequestParamsSchema = Joi.object({
  id: Joi.string().trim().min(1).max(36).required(),
});

const userSupportQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(10),
});

const attachmentParamsSchema = Joi.object({
  attachmentId: Joi.string().trim().min(1).max(36).required(),
});

const adminSupportQuerySchema = Joi.object({
  search: Joi.string().trim().max(254).empty("").default(""),
  status: Joi.string()
    .trim()
    .uppercase()
    .valid("CHO_XU_LY", "DANG_XU_LY", "DA_XU_LY", "TU_CHOI"),
  page: Joi.number().integer().min(1).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(10),
});

const updateSupportRequestSchema = Joi.object({
  trangThai: Joi.string()
    .valid("CHO_XU_LY", "DANG_XU_LY", "DA_XU_LY", "TU_CHOI")
    .optional(),
  noiDung: Joi.string().trim().min(1).max(1000).optional(),
})
  .or("trangThai", "noiDung")
  .custom((value, helpers) => {
    if (value.trangThai === "TU_CHOI" && !value.noiDung) {
      return helpers.message({ custom: "Từ chối yêu cầu hỗ trợ phải có lý do trong noiDung" });
    }
    return value;
  });

module.exports = {
  createSupportRequestSchema,
  supportRequestParamsSchema,
  userSupportQuerySchema,
  attachmentParamsSchema,
  adminSupportQuerySchema,
  updateSupportRequestSchema,
};
