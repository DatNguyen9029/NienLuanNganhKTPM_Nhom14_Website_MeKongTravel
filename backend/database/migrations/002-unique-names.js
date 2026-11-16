const {
  countDuplicates,
  findDuplicateRecords,
  formatDuplicateReport,
} = require("../../scripts/checks/find-duplicate-records");

const INDEX_DEFINITIONS = [
  {
    table: "DIA_DIEM",
    name: "UQ_DD_TT_TEN",
    columns: "(TT_MA, DD_TEN)",
    label: "địa điểm theo khu vực",
  },
  {
    table: "LICH_TRINH",
    name: "UQ_LT_ND_TEN",
    columns: "(ND_MA, LT_TEN)",
    label: "lịch trình theo tài khoản",
  },
];

const hasIndex = async (connection, table, indexName) => {
  const [rows] = await connection.query(
    `SELECT 1
       FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND INDEX_NAME = ?
      LIMIT 1`,
    [table, indexName],
  );
  return rows.length > 0;
};

const assertNoDuplicates = (duplicates) => {
  if (countDuplicates(duplicates) === 0) return;
  throw new Error(
    "Không thể tạo unique index vì còn dữ liệu trùng tên. Hãy xử lý thủ công rồi chạy lại:\n"
    + `${formatDuplicateReport(duplicates)}\n`
    + "Gợi ý: node scripts/checks/find-duplicate-records.js",
  );
};

const applyUniqueIndexes = async (connection) => {
  const duplicates = await findDuplicateRecords(connection);
  assertNoDuplicates(duplicates);

  for (const definition of INDEX_DEFINITIONS) {
    if (await hasIndex(connection, definition.table, definition.name)) continue;
    await connection.query(
      `ALTER TABLE ${definition.table}
         ADD UNIQUE KEY ${definition.name} ${definition.columns}`,
    );
  }
};

module.exports = {
  id: "002_unique_names",
  description: "Chặn trùng tên địa điểm trong cùng khu vực và lịch trình trong cùng tài khoản",
  INDEX_DEFINITIONS,
  applyUniqueIndexes,
  assertNoDuplicates,
  hasIndex,
  async up(connection) {
    await applyUniqueIndexes(connection);
  },
};
