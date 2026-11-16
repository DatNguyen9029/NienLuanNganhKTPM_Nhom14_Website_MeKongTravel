const AppError = require("./app-error");

// Idempotency-Key do client tự sinh cho từng thao tác tạo; lặp lại request với
// cùng (ND_MA, ENDPOINT, IDEMPOTENCY_KEY) trả lại đúng kết quả lần tạo đầu tiên,
// không tạo bản ghi thứ hai.
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,79}$/;

const parseIdempotencyKey = (headerValue) => {
  if (headerValue === undefined || headerValue === null || String(headerValue).trim() === "") {
    return null;
  }
  const value = String(headerValue).trim();
  if (!IDEMPOTENCY_KEY_PATTERN.test(value)) {
    throw new AppError("Idempotency-Key không hợp lệ", 400, "INVALID_IDEMPOTENCY_KEY", [
      {
        field: "Idempotency-Key",
        message: "Gửi khóa ngẫu nhiên 8-80 ký tự (a-z, A-Z, 0-9 và '.', '_', ':', '-').",
      },
    ]);
  }
  return value;
};

// Ném khi giao dịch phát hiện request tạo trùng trong lúc tạo; người bắt sẽ đọc
// RESOURCE_ID đã tồn tại (giao dịch thắng chắc chắn đã commit) để trả lại kết quả
// của lần tạo đầu tiên thay vì báo lỗi.
class IdempotencyReplay extends Error {
  constructor({ ndMa, endpoint, key }) {
    super("Trả lại kết quả của request tạo trùng lặp");
    this.name = "IdempotencyReplay";
    this.ndMa = ndMa;
    this.endpoint = endpoint;
    this.key = key;
  }
}

const insertIdempotencyKey = (connection, { ndMa, key, endpoint }) => connection.execute(
  `INSERT INTO IDEMPOTENCY_KEYS (ND_MA, IDEMPOTENCY_KEY, ENDPOINT, NGAY_TAO)
   VALUES (?, ?, ?, NOW())`,
  [ndMa, key, endpoint],
);

// Dùng executor riêng (pool) thay cho connection đang transaction: khi request
// trùng thấy ER_DUP_ENTRY thì giao dịch gốc chắc chắn đã commit.
const findIdempotencyResource = async (executor, { ndMa, key, endpoint }) => {
  const [rows] = await executor.execute(
    `SELECT RESOURCE_ID
       FROM IDEMPOTENCY_KEYS
      WHERE ND_MA = ? AND IDEMPOTENCY_KEY = ? AND ENDPOINT = ?
      LIMIT 1`,
    [ndMa, key, endpoint],
  );
  return rows[0]?.RESOURCE_ID ?? null;
};

const completeIdempotencyKey = (connection, { ndMa, key, endpoint, resourceId }) => connection.execute(
  `UPDATE IDEMPOTENCY_KEYS
      SET RESOURCE_ID = ?
    WHERE ND_MA = ? AND IDEMPOTENCY_KEY = ? AND ENDPOINT = ?`,
  [resourceId, ndMa, key, endpoint],
);

const isIdempotencyKeyConflict = (error) => error?.code === "ER_DUP_ENTRY";

module.exports = {
  IDEMPOTENCY_KEY_PATTERN,
  IdempotencyReplay,
  completeIdempotencyKey,
  findIdempotencyResource,
  insertIdempotencyKey,
  isIdempotencyKeyConflict,
  parseIdempotencyKey,
};
