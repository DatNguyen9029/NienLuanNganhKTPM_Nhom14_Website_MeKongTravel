const test = require("node:test");
const assert = require("node:assert/strict");

const validate = require("../middleware/validate.middleware");
const { registerSchema } = require("../validators/auth.validator");

const runValidation = (body) =>
  new Promise((resolve) => {
    const req = { body };
    const next = (error) => resolve({ error, body: req.body });
    validate(registerSchema)(req, {}, next);
  });

test("Joi chuẩn hóa email hợp lệ", async () => {
  const result = await runValidation({
    hoTen: "Nguyễn Thành Đạt",
    email: " USER@Example.COM ",
    matKhau: "Password123",
    xacNhanMatKhau: "Password123",
  });

  assert.equal(result.error, undefined);
  assert.equal(result.body.email, "user@example.com");
});

test("Joi trả nhiều lỗi cho dữ liệu đăng ký không hợp lệ", async () => {
  const result = await runValidation({
    hoTen: "",
    email: "invalid-email",
    matKhau: "weak",
    xacNhanMatKhau: "different",
  });

  assert.equal(result.error.code, "VALIDATION_ERROR");
  assert.equal(result.error.statusCode, 400);
  assert.ok(result.error.details.length >= 4);
});
