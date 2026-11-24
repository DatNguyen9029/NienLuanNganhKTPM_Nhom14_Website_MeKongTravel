const test = require("node:test");
const assert = require("node:assert/strict");

const validate = require("../middleware/validate.middleware");
const {
  listDestinationsQuerySchema,
  createDestinationSchema,
  updateDestinationSchema,
} = require("../validators/destination.validator");
const { createDestinationTypeSchema } = require("../validators/destination-type.validator");
const { buildFilters, buildOrderBy } = require("../repositories/destination.repository");

const runValidation = (schema, source, input) =>
  new Promise((resolve) => {
    const req = { [source]: input };
    validate(schema, source)(req, {}, (error) => resolve({ error, value: req[source] }));
  });

const validDestination = {
  ten: "Chợ nổi Cái Răng",
  diaChi: "Quận Cái Răng, TP. Cần Thơ",
  moTa: "Chợ nổi lớn nhất miền Tây Nam Bộ.",
  gioMo: "05:00",
  gioDong: "09:00",
  chiPhiThamKhao: 150000,
  thoiGianThamQuan: 2.5,
  loaiMa: "type-1",
  tinhThanhMa: "province-1",
};

test("query danh sách địa điểm được ép kiểu và có giá trị mặc định", async () => {
  const { error, value } = await runValidation(listDestinationsQuerySchema, "query", {
    keyword: "  cái răng ",
    status: "NGUNG_SU_DUNG",
    page: "2",
  });

  assert.equal(error, undefined);
  assert.deepEqual(value, { keyword: "cái răng", status: "NGUNG_SU_DUNG", page: 2, pageSize: 20 });
});

test("query danh sách từ chối phân trang sai và field lạ", async () => {
  const { error } = await runValidation(listDestinationsQuerySchema, "query", {
    page: "0",
    pageSize: "101",
    status: "DA_XOA",
    q: "tên cũ",
  });

  assert.equal(error.code, "VALIDATION_ERROR");
  assert.deepEqual(error.details.map((detail) => detail.field).sort(), ["page", "pageSize", "q", "status"]);

  const tooFar = await runValidation(listDestinationsQuerySchema, "query", { page: "999999999999" });
  assert.equal(tooFar.error.details[0].field, "page");
});

test("validate query ghi đè được req.query kiểu getter của Express 5", async () => {
  const req = {};
  Object.defineProperty(req, "query", { get: () => ({ page: "3" }), configurable: true });

  await new Promise((resolve) => validate(listDestinationsQuerySchema, "query")(req, {}, resolve));

  assert.equal(req.query.page, 3);
  assert.equal(req.query.pageSize, 20);
});

test("tạo địa điểm hợp lệ", async () => {
  const { error, value } = await runValidation(createDestinationSchema, "body", validDestination);

  assert.equal(error, undefined);
  assert.equal(value.ten, "Chợ nổi Cái Răng");
});

test("tạo địa điểm thiếu field bắt buộc và sai định dạng bị từ chối", async () => {
  const { error } = await runValidation(createDestinationSchema, "body", {
    ten: "A",
    gioMo: "25:00",
    chiPhiThamKhao: -1,
    hinhAnhUrl: "javascript:alert(1)",
  });

  const fields = error.details.map((detail) => detail.field);
  for (const field of ["ten", "diaChi", "moTa", "loaiMa", "tinhThanhMa", "gioMo", "chiPhiThamKhao", "hinhAnhUrl"]) {
    assert.ok(fields.includes(field), `thiếu lỗi cho ${field}`);
  }
});

test("cập nhật địa điểm cần ít nhất một field", async () => {
  const { error } = await runValidation(updateDestinationSchema, "body", {});
  assert.equal(error.code, "VALIDATION_ERROR");

  const ok = await runValidation(updateDestinationSchema, "body", { trangThai: "NGUNG_SU_DUNG" });
  assert.equal(ok.error, undefined);
});

test("loại địa điểm bắt buộc có tên", async () => {
  const { error } = await runValidation(createDestinationTypeSchema, "body", { moTa: "Không tên" });
  assert.equal(error.details[0].field, "ten");
});

test("bộ lọc SQL dùng tham số, escape ký tự LIKE và chuẩn hóa đ/d", () => {
  const { where, params } = buildFilters({
    keyword: "Đồng 50%_",
    provinceId: "province-1",
    typeId: "type-1",
    status: "HOAT_DONG",
    activeProvinceOnly: true,
  });

  const pattern = "%Dồng 50\\%\\_%";
  assert.deepEqual(params, [pattern, pattern, pattern, "province-1", "type-1", "HOAT_DONG"]);
  assert.ok(where.includes("DD_DIA_CHI"), "từ khóa phải tìm cả địa chỉ");
  assert.ok(where.includes("DD_DIA_CHI_MOI"), "từ khóa phải tìm cả địa chỉ mới sau 1/7/2025");
  assert.ok(where.includes("dd.TT_MA = ?") && where.includes("dd.LDD_MA = ?") && where.includes("dd.DD_TRANG_THAI = ?"));
  assert.ok(where.includes("tt.TT_TRANG_THAI = 'HOAT_DONG'"));
  assert.equal(buildFilters({}).where, "");
});

test("query sort chỉ nhận name_asc/cost_asc/updated_desc và map sang ORDER BY cố định", async () => {
  for (const sort of ["name_asc", "cost_asc", "updated_desc", ""]) {
    const { error, value } = await runValidation(listDestinationsQuerySchema, "query", { sort });
    assert.equal(error, undefined);
    assert.equal(value.sort, sort);
  }

  const { error } = await runValidation(listDestinationsQuerySchema, "query", { sort: "DD_TEN; DROP TABLE" });
  assert.equal(error.details[0].field, "sort");

  assert.ok(buildOrderBy("cost_asc").startsWith("dd.DD_CHI_PHI_THAM_KHAO IS NULL"));
  assert.ok(buildOrderBy("updated_desc").includes("DESC"));
  assert.equal(buildOrderBy(undefined), buildOrderBy("name_asc"));
  assert.equal(buildOrderBy("khac"), buildOrderBy("name_asc"));
});

test("giờ đóng cửa phải sau giờ mở cửa khi gửi cả hai giờ", async () => {
  for (const schema of [createDestinationSchema, updateDestinationSchema]) {
    const input = schema === createDestinationSchema
      ? { ...validDestination, gioMo: "17:00", gioDong: "08:00" }
      : { gioMo: "09:00", gioDong: "09:00" };
    const { error } = await runValidation(schema, "body", input);
    assert.equal(error.code, "VALIDATION_ERROR");
    assert.ok(error.details.some((detail) => detail.message === "Giờ đóng cửa phải sau giờ mở cửa"));
  }

  const onlyClose = await runValidation(updateDestinationSchema, "body", { gioDong: "08:00" });
  assert.equal(onlyClose.error, undefined);
  const withoutOpen = await runValidation(createDestinationSchema, "body", { ...validDestination, gioMo: null });
  assert.equal(withoutOpen.error, undefined);
});

test("địa chỉ mới không bắt buộc, cho phép xóa bằng null hoặc chuỗi rỗng", async () => {
  const base = { ten: "Chợ nổi thử", diaChi: "Phường Cái Răng cũ", moTa: "Mô tả đủ dài để qua kiểm tra", loaiMa: "t", tinhThanhMa: "p" };
  assert.equal((await runValidation(createDestinationSchema, "body", base)).error, undefined);
  const withNew = await runValidation(createDestinationSchema, "body", { ...base, diaChiMoi: "  Phường Cái Răng, TP. Cần Thơ " });
  assert.equal(withNew.error, undefined);
  assert.equal(withNew.value.diaChiMoi, "Phường Cái Răng, TP. Cần Thơ");
  for (const diaChiMoi of [null, ""]) {
    assert.equal((await runValidation(updateDestinationSchema, "body", { diaChiMoi })).error, undefined);
  }
  const tooShort = await runValidation(updateDestinationSchema, "body", { diaChiMoi: "abc" });
  assert.equal(tooShort.error.details[0].field, "diaChiMoi");
  const tooLong = await runValidation(updateDestinationSchema, "body", { diaChiMoi: "x".repeat(255) });
  assert.equal(tooLong.error.details[0].field, "diaChiMoi");
});
