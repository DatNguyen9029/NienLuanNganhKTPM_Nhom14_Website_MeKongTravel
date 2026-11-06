const Joi = require("joi");

const DESTINATION_STATUSES = ["HOAT_DONG", "NGUNG_SU_DUNG"];
// UC-06: Tên A–Z, Chi phí tăng dần, Mới cập nhật. Bỏ trống thì sắp theo tên như trước.
const DESTINATION_SORTS = ["name_asc", "cost_asc", "updated_desc"];

const id = Joi.string().trim().max(36);
const optionalFilterId = id.allow("");
const time = Joi.string()
  .trim()
  .pattern(/^([01]\d|2[0-3]):[0-5]\d$/)
  .messages({ "string.pattern.base": "{{#label}} phải có định dạng HH:mm" });

const idParamSchema = Joi.object({
  id: id.required(),
});

const destinationImageParamSchema = Joi.object({
  id: id.required(),
  imageId: id.required(),
});

const destinationImageOrderSchema = Joi.object({
  imageIds: Joi.array().items(id.required()).max(500).required(),
});

// Contract T13: keyword, provinceId, typeId, status, page, pageSize (mặc định 20); sort là tham số tùy chọn thêm cho UC-06.
const listDestinationsQuerySchema = Joi.object({
  keyword: Joi.string().trim().max(100).allow(""),
  provinceId: optionalFilterId,
  typeId: optionalFilterId,
  status: Joi.string().valid(...DESTINATION_STATUSES).allow(""),
  sort: Joi.string().valid(...DESTINATION_SORTS).allow(""),
  page: Joi.number().integer().min(1).max(10000).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(20),
});

const destinationFields = {
  ten: Joi.string().trim().min(2).max(150),
  diaChi: Joi.string().trim().min(5).max(254),
  moTa: Joi.string().trim().min(10).max(5000),
  hinhAnhUrl: Joi.string().trim().uri({ scheme: ["http", "https"] }).max(500).allow(null, ""),
  gioMo: time.allow(null),
  gioDong: time.allow(null),
  chiPhiThamKhao: Joi.number().min(0).max(9999999999.99).precision(2).allow(null),
  thoiGianThamQuan: Joi.number().greater(0).max(24).allow(null),
  trangThai: Joi.string().valid(...DESTINATION_STATUSES),
  loaiMa: id,
  tinhThanhMa: id,
};

const createDestinationSchema = Joi.object(destinationFields).fork(
  ["ten", "diaChi", "moTa", "loaiMa", "tinhThanhMa"],
  (schema) => schema.required(),
);

const updateDestinationSchema = Joi.object(destinationFields).min(1);

module.exports = {
  DESTINATION_STATUSES,
  DESTINATION_SORTS,
  idParamSchema,
  destinationImageParamSchema,
  destinationImageOrderSchema,
  listDestinationsQuerySchema,
  createDestinationSchema,
  updateDestinationSchema,
};
