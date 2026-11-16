const CREATE_TABLE_SQL = `CREATE TABLE IDEMPOTENCY_KEYS (
  ND_MA VARCHAR(36) NOT NULL,
  IDEMPOTENCY_KEY VARCHAR(80) NOT NULL,
  ENDPOINT VARCHAR(60) NOT NULL,
  RESOURCE_ID VARCHAR(36) NULL,
  NGAY_TAO DATETIME NOT NULL,
  PRIMARY KEY (ND_MA, IDEMPOTENCY_KEY, ENDPOINT),
  INDEX IDX_IDEMPOTENCY_NGAY_TAO (NGAY_TAO)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const hasTable = async (connection, table) => {
  const [rows] = await connection.query(
    `SELECT 1
       FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
      LIMIT 1`,
    [table],
  );
  return rows.length > 0;
};

const up = async (connection) => {
  if (await hasTable(connection, "IDEMPOTENCY_KEYS")) return;
  await connection.query(CREATE_TABLE_SQL);
};

module.exports = {
  id: "004_idempotency_keys",
  description: "Thêm bảng IDEMPOTENCY_KEYS chống tạo lặp khi client gửi Idempotency-Key",
  CREATE_TABLE_SQL,
  hasTable,
  up,
};
