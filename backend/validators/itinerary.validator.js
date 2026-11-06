const Joi = require("joi");

const uuid = Joi.string().trim().max(36);

const time = Joi.string()
  .trim()
  .pattern(/^([01]\d|2[0-3]):[0-5]\d$/)
  .messages({ "string.pattern.base": "{{#label}} phải có định dạng HH:mm" });

const idParamSchema = Joi.object({
  id: uuid.required().messages({ "any.required": "Mã lịch trình là trường bắt buộc" }),
});

const diemThamQuanSchema = Joi.object({
  diaDiemMa: Joi.string().trim().max(36).required().messages({
    "any.required": "diaDiemMa là trường bắt buộc",
  }),
  gioBatDau: time.required(),
  gioKetThuc: time.required(),
  lyDo: Joi.string().trim().max(254).allow(null, ""),
});

const ngayLichTrinhSchema = Joi.object({
  soThuTu: Joi.number().integer().min(1).max(7).required().messages({
    "any.required": "soThuTu là trường bắt buộc",
    "number.integer": "soThuTu phải là số nguyên",
  }),
  diemThamQuan: Joi.array()
    .items(diemThamQuanSchema)
    .min(1)
    .unique("diaDiemMa")
    .required()
    .messages({
      "array.min": "Mỗi ngày phải có ít nhất một điểm tham quan",
      "array.unique": "Không được trùng địa điểm trong cùng một ngày",
      "any.required": "diemThamQuan là trường bắt buộc",
    }),
});

const createItinerarySchema = Joi.object({
  ten: Joi.string().trim().min(1).max(150).required().messages({
    "any.required": "ten là trường bắt buộc",
    "string.max": "ten tối đa 150 ký tự",
  }),
  soNgay: Joi.number().integer().min(1).max(7).required().messages({
    "any.required": "soNgay là trường bắt buộc",
    "number.integer": "soNgay phải là số nguyên",
    "number.min": "soNgay phải lớn hơn hoặc bằng 1",
    "number.max": "soNgay phải nhỏ hơn hoặc bằng 7",
  }),
  nganSach: Joi.number().min(100000).max(9999999999.99).precision(2).allow(null, "").messages({
    "number.min": "nganSach tối thiểu là 100000",
    "number.max": "nganSach quá lớn",
  }),
  deXuatMa: uuid.allow(null, ""),
  diemXuatPhatTinhThanhId: uuid.allow(null, ""),
  diemKetThucTinhThanhId: uuid.allow(null, ""),
  gioKhoiHanh: time.allow(null, ""),
  gioVeMuonNhat: time.allow(null, ""),
  tinhThanhIds: Joi.array().items(uuid).min(1).required().messages({
    "array.min": "tinhThanhIds phải có ít nhất 1 tỉnh/thành",
    "any.required": "tinhThanhIds là trường bắt buộc",
  }),
  ngayLichTrinh: Joi.array()
    .items(ngayLichTrinhSchema)
    .min(1)
    .required()
    .messages({
      "array.min": "ngayLichTrinh phải có ít nhất 1 ngày",
      "any.required": "ngayLichTrinh là trường bắt buộc",
    }),
}).and(
  "diemXuatPhatTinhThanhId",
  "diemKetThucTinhThanhId",
  "gioKhoiHanh",
  "gioVeMuonNhat",
);

const updateItinerarySchema = Joi.object({
  ten: Joi.string().trim().min(1).max(150).messages({
    "string.max": "ten tối đa 150 ký tự",
  }),
  soNgay: Joi.number().integer().min(1).max(7).messages({
    "number.integer": "soNgay phải là số nguyên",
    "number.min": "soNgay phải lớn hơn hoặc bằng 1",
    "number.max": "soNgay phải nhỏ hơn hoặc bằng 7",
  }),
  nganSach: Joi.number().min(0).max(9999999999.99).precision(2).allow(null, "").messages({
    "number.min": "nganSach không được nhỏ hơn 0",
    "number.max": "nganSach quá lớn",
  }),
  diemXuatPhatTinhThanhId: uuid.allow(null, ""),
  diemKetThucTinhThanhId: uuid.allow(null, ""),
  gioKhoiHanh: time.allow(null, ""),
  gioVeMuonNhat: time.allow(null, ""),
  tinhThanhIds: Joi.array().items(uuid).min(1).messages({
    "array.min": "tinhThanhIds phải có ít nhất 1 tỉnh/thành",
  }),
  ngayLichTrinh: Joi.array().items(ngayLichTrinhSchema).messages({
    "array.min": "ngayLichTrinh phải có ít nhất 1 ngày",
  }),
}).min(1).and(
  "diemXuatPhatTinhThanhId",
  "diemKetThucTinhThanhId",
  "gioKhoiHanh",
  "gioVeMuonNhat",
).messages({
  "object.min": "Phải gửi ít nhất một trường để cập nhật",
});

module.exports = {
  idParamSchema,
  createItinerarySchema,
  updateItinerarySchema,
  diemThamQuanSchema,
  ngayLichTrinhSchema,
};
