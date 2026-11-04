const Joi = require("joi");

const notificationQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  pageSize: Joi.number().integer().min(1).max(50).default(10),
}).unknown(false);

const notificationParamsSchema = Joi.object({
  id: Joi.string().guid({ version: ["uuidv4"] }).required(),
}).unknown(false);

module.exports = { notificationQuerySchema, notificationParamsSchema };
