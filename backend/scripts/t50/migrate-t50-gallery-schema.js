const mysql = require("mysql2/promise");
require("dotenv").config();

const {
  TEST_DATABASE_NAME,
  assertT50Environment,
  assertT50DatabaseConnection,
} = require("../../config/test-safety");

const CREATE_GALLERY_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS DIA_DIEM_HINH_ANH (
    DDHA_MA VARCHAR(36) PRIMARY KEY,
    DDHA_URL VARCHAR(500) NOT NULL,
    DDHA_THU_TU INT NOT NULL,
    DDHA_NGAY_TAO DATETIME NOT NULL,
    DD_MA VARCHAR(36) NOT NULL,
    UNIQUE KEY UQ_DDHA_DD_THU_TU (DD_MA, DDHA_THU_TU),
    INDEX IDX_DDHA_DD_MA (DD_MA)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`.trim();

const getOptions = () => {
  const args = process.argv.slice(2);
  const execute = args.includes("--execute");
  return { execute };
};

const checkGalleryTable = async (connection) => {
  const [rows] = await connection.execute(
    `SELECT TABLE_NAME AS tableName
       FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'DIA_DIEM_HINH_ANH'`,
    [TEST_DATABASE_NAME],
  );
  return rows.length > 0;
};

const run = async () => {
  const { execute } = getOptions();
  assertT50Environment();

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: TEST_DATABASE_NAME,
  });

  try {
    await assertT50DatabaseConnection(connection);
    const tableExistsBefore = await checkGalleryTable(connection);

    if (tableExistsBefore) {
      console.log(JSON.stringify({
        databaseName: TEST_DATABASE_NAME,
        table: "DIA_DIEM_HINH_ANH",
        exists: true,
        action: "none_needed",
      }, null, 2));
      return;
    }

    if (!execute) {
      console.log(JSON.stringify({
        databaseName: TEST_DATABASE_NAME,
        table: "DIA_DIEM_HINH_ANH",
        exists: false,
        dryRun: true,
        action: "pending_approval",
        migrationSql: CREATE_GALLERY_TABLE_SQL,
      }, null, 2));
      return;
    }

    await connection.query(CREATE_GALLERY_TABLE_SQL);
    const tableExistsAfter = await checkGalleryTable(connection);
    if (!tableExistsAfter) {
      throw new Error("Failed to verify DIA_DIEM_HINH_ANH table creation after DDL execution");
    }

    console.log(JSON.stringify({
      databaseName: TEST_DATABASE_NAME,
      table: "DIA_DIEM_HINH_ANH",
      created: true,
      action: "migrated",
    }, null, 2));
  } finally {
    await connection.end();
  }
};

if (require.main === module) {
  run().catch((error) => {
    console.error("Gallery schema migration error:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { CREATE_GALLERY_TABLE_SQL, checkGalleryTable };
