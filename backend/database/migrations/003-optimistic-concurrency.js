const VERSION_COLUMNS = [
  { table: "NGUOI_DUNG", column: "ND_PHIEN_BAN" },
  { table: "DIA_DIEM", column: "DD_PHIEN_BAN" },
  { table: "LICH_TRINH", column: "LT_PHIEN_BAN" },
  { table: "YEU_CAU_HT", column: "YCHT_PHIEN_BAN" },
];

const hasColumn = async (connection, table, column) => {
  const [rows] = await connection.query(
    `SELECT 1
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND COLUMN_NAME = ?
      LIMIT 1`,
    [table, column],
  );
  return rows.length > 0;
};

const applyVersionColumns = async (connection) => {
  for (const { table, column } of VERSION_COLUMNS) {
    if (await hasColumn(connection, table, column)) continue;
    await connection.query(
      `ALTER TABLE ${table}
         ADD COLUMN ${column} INT NOT NULL DEFAULT 1`,
    );
  }
};

module.exports = {
  id: "003_optimistic_concurrency",
  description: "Thêm cột phiên bản cho địa điểm, lịch trình, yêu cầu hỗ trợ và người dùng",
  VERSION_COLUMNS,
  applyVersionColumns,
  hasColumn,
  async up(connection) {
    await applyVersionColumns(connection);
  },
};
