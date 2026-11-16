const test = require("node:test");
const assert = require("node:assert/strict");

const { resolveErrorResponse } = require("../middleware/error.middleware");
const AppError = require("../utils/app-error");

test("giữ nguyên lỗi nghiệp vụ có status và code ổn định", () => {
  const error = new AppError("Tên đã tồn tại", 409, "ITINERARY_NAME_EXISTS", [
    { field: "ten", existingId: "lt-1" },
  ]);

  assert.deepEqual(resolveErrorResponse(error), {
    statusCode: 409,
    code: "ITINERARY_NAME_EXISTS",
    message: "Tên đã tồn tại",
  });
});

test("ER_DUP_ENTRY chưa được service ánh xạ thành 409 DUPLICATE_RESOURCE an toàn", () => {
  const error = Object.assign(
    new Error("Duplicate entry 'x' for key 'DIA_DIEM.UQ_DD_TT_TEN'"),
    { code: "ER_DUP_ENTRY", errno: 1062 },
  );

  assert.deepEqual(resolveErrorResponse(error), {
    statusCode: 409,
    code: "DUPLICATE_RESOURCE",
    message: "Dữ liệu đã tồn tại.",
  });
});

test("deadlock hoặc lock wait timeout trả 409 CONFLICT_RETRY", () => {
  for (const error of [
    Object.assign(new Error("Deadlock found"), { code: "ER_LOCK_DEADLOCK", errno: 1213 }),
    Object.assign(new Error("Lock wait timeout"), { code: "ER_LOCK_WAIT_TIMEOUT", errno: 1205 }),
  ]) {
    assert.deepEqual(resolveErrorResponse(error), {
      statusCode: 409,
      code: "CONFLICT_RETRY",
      message: "Dữ liệu đang được người khác cập nhật. Vui lòng thử lại.",
    });
  }
});

test("lỗi 500 không lộ thông điệp nội bộ", () => {
  assert.deepEqual(resolveErrorResponse(new Error("secret internal detail")), {
    statusCode: 500,
    code: "INTERNAL_SERVER_ERROR",
    message: "Đã xảy ra lỗi máy chủ",
  });
});
