// Nhận diện lỗi ràng buộc MySQL để service đổi thành lỗi nghiệp vụ có mã ổn định.
// Tách riêng để test không cần kết nối database thật.

const DUPLICATE_ENTRY = "ER_DUP_ENTRY";
const RETRYABLE_CONFLICT_CODES = new Set(["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"]);

const isDuplicateEntry = (error) => error?.code === DUPLICATE_ENTRY || error?.errno === 1062;

const isRetryableConflict = (error) => (
  RETRYABLE_CONFLICT_CODES.has(error?.code)
  || error?.errno === 1205
  || error?.errno === 1213
);

// MySQL 8 trả dạng "Duplicate entry '...' for key 'DIA_DIEM.UQ_DD_TT_TEN'".
const getConstraintName = (error) => {
  const message = String(error?.sqlMessage || error?.message || "");
  const match = /for key ['"]([^'"]+)['"]/.exec(message);
  if (!match) return null;
  const qualifiedName = match[1];
  return qualifiedName.includes(".") ? qualifiedName.split(".").pop() : qualifiedName;
};

const isConstraintViolation = (error, constraintName) => (
  isDuplicateEntry(error) && getConstraintName(error) === constraintName
);

module.exports = {
  DUPLICATE_ENTRY,
  getConstraintName,
  isConstraintViolation,
  isDuplicateEntry,
  isRetryableConflict,
};
