const test = require("node:test");
const assert = require("node:assert/strict");

const {
  getConstraintName,
  isConstraintViolation,
  isDuplicateEntry,
  isRetryableConflict,
} = require("../utils/db-errors");

const duplicateError = (key) => ({
  code: "ER_DUP_ENTRY",
  errno: 1062,
  message: `Duplicate entry 'value' for key '${key}'`,
});

test("nhận diện lỗi MySQL trùng khóa duy nhất", () => {
  assert.equal(isDuplicateEntry(duplicateError("DIA_DIEM.UQ_DD_TT_TEN")), true);
  assert.equal(isDuplicateEntry({ errno: 1062 }), true);
  assert.equal(isDuplicateEntry({ code: "ER_NO_REFERENCED_ROW_2", errno: 1452 }), false);
  assert.equal(isDuplicateEntry(null), false);
  assert.equal(isDuplicateEntry({}), false);
});

test("đọc tên ràng buộc từ thông điệp MySQL có schema hoặc không", () => {
  assert.equal(getConstraintName(duplicateError("DIA_DIEM.UQ_DD_TT_TEN")), "UQ_DD_TT_TEN");
  assert.equal(getConstraintName(duplicateError("LT_DE_XUAT_MA")), "LT_DE_XUAT_MA");
  assert.equal(getConstraintName({ message: "Không liên quan" }), null);
  assert.equal(getConstraintName(null), null);
});

test("phân biệt đúng ràng buộc gây trùng", () => {
  const error = duplicateError("LICH_TRINH.UQ_LT_ND_TEN");
  assert.equal(isConstraintViolation(error, "UQ_LT_ND_TEN"), true);
  assert.equal(isConstraintViolation(error, "UQ_DD_TT_TEN"), false);
  assert.equal(isConstraintViolation({ code: "ER_LOCK_DEADLOCK" }, "UQ_LT_ND_TEN"), false);
});

test("nhận diện xung đột có thể thử lại", () => {
  assert.equal(isRetryableConflict({ code: "ER_LOCK_DEADLOCK" }), true);
  assert.equal(isRetryableConflict({ code: "ER_LOCK_WAIT_TIMEOUT" }), true);
  assert.equal(isRetryableConflict({ errno: 1205 }), true);
  assert.equal(isRetryableConflict({ errno: 1213 }), true);
  assert.equal(isRetryableConflict(duplicateError("UQ_DD_TT_TEN")), false);
});
