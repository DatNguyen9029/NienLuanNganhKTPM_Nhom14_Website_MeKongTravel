const Joi = require("joi");

const updateProfileSchema = Joi.object({
  hoTen: Joi.string().trim().min(2).max(120).required(),
});

module.exports = { updateProfileSchema };
