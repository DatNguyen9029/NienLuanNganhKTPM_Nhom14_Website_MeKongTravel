const Joi = require("joi");

const uuid = Joi.string().trim().max(36);
const itineraryTime = Joi.string()
  .trim()
  .pattern(/^([01]\d|2[0-3]):[0-5]\d$/)
  .custom((value, helpers) => {
    const minutes = Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
    if (minutes < 5 * 60 || minutes > 21 * 60 + 30) {
      return helpers.error("any.invalid");
    }
    return value;
  })
  .messages({
    "string.pattern.base": "{{#label}} phải có định dạng HH:mm",
    "any.invalid": "{{#label}} phải nằm trong khoảng 05:00-21:30",
  });

const itinerarySuggestionSchema = Joi.object({
  tinhThanhIds: Joi.array().items(uuid).min(1).max(3).required().messages({
    "array.min": "tinhThanhIds phải có ít nhất 1 tỉnh/thành",
    "array.max": "tinhThanhIds tối đa 3 tỉnh/thành",
    "any.required": "tinhThanhIds là trường bắt buộc",
  }),
  diemXuatPhatTinhThanhId: uuid.required().messages({
    "any.required": "diemXuatPhatTinhThanhId là trường bắt buộc",
  }),
  diemKetThucTinhThanhId: uuid.required().messages({
    "any.required": "diemKetThucTinhThanhId là trường bắt buộc",
  }),
  gioKhoiHanh: itineraryTime.required().messages({
    "any.required": "gioKhoiHanh là trường bắt buộc",
  }),
  gioVeMuonNhat: itineraryTime.required().messages({
    "any.required": "gioVeMuonNhat là trường bắt buộc",
  }),
  soNgay: Joi.number().integer().min(1).max(7).required().messages({
    "number.integer": "soNgay phải là số nguyên",
    "number.min": "soNgay phải lớn hơn hoặc bằng 1",
    "number.max": "soNgay phải nhỏ hơn hoặc bằng 7",
    "any.required": "soNgay là trường bắt buộc",
  }),
  soNguoi: Joi.number().integer().min(1).max(50).required().messages({
    "number.integer": "soNguoi phải là số nguyên",
    "number.min": "soNguoi phải lớn hơn hoặc bằng 1",
    "number.max": "soNguoi phải nhỏ hơn hoặc bằng 50",
    "any.required": "soNguoi là trường bắt buộc",
  }),
  nganSach: Joi.number().min(100000).max(9999999999.99).precision(2).allow(null, "").messages({
    "number.min": "nganSach tối thiểu là 100000",
    "number.max": "nganSach quá lớn",
  }),
  soThich: Joi.array().items(Joi.string().trim().max(100)).max(10).allow(null, "").messages({
    "array.max": "soThich tối đa 10 phần tử",
  }),
  moTaThem: Joi.string().trim().max(1000).allow(null, "").messages({
    "string.max": "moTaThem tối đa 1000 ký tự",
  }),
});

const itineraryRefineSchema = Joi.object({
  userMessage: Joi.string().trim().min(2).max(1000).required().messages({
    "string.min": "Yêu cầu tinh chỉnh phải có ít nhất 2 ký tự",
    "string.max": "Yêu cầu tinh chỉnh tối đa 1000 ký tự",
    "any.required": "userMessage là trường bắt buộc",
  }),
  currentItinerary: Joi.object({
    soNgay: Joi.number().integer().min(1).max(7).required().messages({
      "number.integer": "soNgay phải là số nguyên",
      "number.min": "soNgay phải từ 1 đến 7",
      "number.max": "soNgay phải từ 1 đến 7",
      "any.required": "soNgay là trường bắt buộc",
    }),
    ten: Joi.string().trim().max(150).allow(null, ""),
    nhanXet: Joi.string().trim().allow(null, ""),
    nganSach: Joi.number().min(0).max(9999999999.99).allow(null, ""),
    tinhThanhIds: Joi.array().items(uuid).max(13).allow(null),
    diemXuatPhatTinhThanhId: uuid.allow(null, ""),
    diemKetThucTinhThanhId: uuid.allow(null, ""),
    gioKhoiHanh: Joi.string().trim().allow(null, ""),
    gioVeMuonNhat: Joi.string().trim().allow(null, ""),
    lichTrinh: Joi.array().items(Joi.object().unknown(true)).allow(null),
    ngayLichTrinh: Joi.array().items(Joi.object().unknown(true)).allow(null),
  }).unknown(true).required().messages({
    "any.required": "currentItinerary là trường bắt buộc",
  }),
  conversationHistory: Joi.array().items(
    Joi.object({
      role: Joi.string().valid("user", "assistant").required(),
      content: Joi.string().trim().max(1000).required(),
    }),
  ).max(10).default([]),
});

module.exports = {
  itinerarySuggestionSchema,
  itineraryRefineSchema,
};
