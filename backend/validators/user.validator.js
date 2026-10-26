const Joi = require("joi");

const updateProfileSchema = Joi.object({
  hoTen: Joi.string().trim().min(2).max(120).required(),
});

const listUsersQuerySchema = Joi.object({
  search: Joi.string().trim().max(254).empty("").default(""),
  status: Joi.string().trim().uppercase().valid("HOAT_DONG", "DA_KHOA"),
  page: Joi.number().integer().min(1).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(10),
});

const updateUserStatusParamsSchema = Joi.object({
  id: Joi.string().trim().min(1).max(36).required(),
});

const updateUserStatusBodySchema = Joi.object({
  trangThai: Joi.string().valid("HOAT_DONG", "DA_KHOA").required(),
});

module.exports = {
  updateProfileSchema,
  listUsersQuerySchema,
  updateUserStatusParamsSchema,
  updateUserStatusBodySchema,
};
