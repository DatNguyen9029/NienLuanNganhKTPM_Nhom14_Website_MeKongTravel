const Joi = require("joi");

const email = Joi.string().trim().lowercase().email().max(254).required();
const password = Joi.string()
  .min(8)
  .max(72)
  .pattern(/[A-Za-z]/)
  .pattern(/[0-9]/)
  .required();

const registerSchema = Joi.object({
  hoTen: Joi.string().trim().min(2).max(120).required(),
  email,
  matKhau: password,
  xacNhanMatKhau: Joi.any().valid(Joi.ref("matKhau")).required().messages({
    "any.only": "Mật khẩu xác nhận không khớp",
  }),
});

const loginSchema = Joi.object({
  email,
  matKhau: Joi.string().required(),
});

module.exports = { registerSchema, loginSchema };
