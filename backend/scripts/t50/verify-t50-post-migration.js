const mysql = require("mysql2/promise");
require("dotenv").config();

const {
  TEST_DATABASE_NAME,
  assertT50Environment,
  assertT50DatabaseConnection,
} = require("../../config/test-safety");
const { getRunPaths, readJson } = require("./t50-run-files");
const { getManagedAccounts } = require("./t50-fixture-accounts");

const EXPECTED_TABLES = [
  "DIA_DIEM",
  "DIA_DIEM_HINH_ANH",
  "DIEM_THAM_QUAN",
  "LICH_SU_HT",
  "LICH_TRINH",
  "LICH_TRINH_TINH_THANH",
  "LOAI_DIA_DIEM",
  "NGAY_LICH_TRINH",
  "NGUOI_DUNG",
  "TEP_DINH_KEM",
  "TINH_THANH",
  "YEU_CAU_HT",
];

const EXPECTED_ROW_COUNTS = {
  NGUOI_DUNG: 3,
  YEU_CAU_HT: 14,
  TEP_DINH_KEM: 8,
  LICH_SU_HT: 5,
  DIA_DIEM_HINH_ANH: 0,
  DIA_DIEM: 0,
  DIEM_THAM_QUAN: 0,
  LICH_TRINH: 0,
  LICH_TRINH_TINH_THANH: 0,
  LOAI_DIA_DIEM: 0,
  NGAY_LICH_TRINH: 0,
  TINH_THANH: 0,
};

const run = async () => {
  assertT50Environment();

  const runId = "t50-20261103t065352z-e392ef26";
  const { manifestPath } = getRunPaths(runId);
  const manifest = await readJson(manifestPath);
  const managed = getManagedAccounts(manifest);

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: TEST_DATABASE_NAME,
  });

  try {
    const actualDatabase = await assertT50DatabaseConnection(connection);

    // 1. Check all 12 tables
    const [tableRows] = await connection.execute(
      `SELECT TABLE_NAME AS tableName
         FROM INFORMATION_SCHEMA.TABLES
        WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
        ORDER BY TABLE_NAME`,
      [TEST_DATABASE_NAME]
    );

    const actualTableNames = tableRows
      .map((r) => String(r.tableName || r.TABLE_NAME).toUpperCase())
      .sort();

    const missing = EXPECTED_TABLES.filter((t) => !actualTableNames.includes(t));
    if (missing.length > 0) {
      throw new Error(`Verification failed: missing tables: ${missing.join(", ")}`);
    }

    // 2. Check row counts for all 12 tables
    const rowCounts = {};
    for (const table of EXPECTED_TABLES) {
      const [countRows] = await connection.query(`SELECT COUNT(*) AS total FROM \`${table}\``);
      const count = Number(countRows[0].total);
      rowCounts[table] = count;
      if (count !== EXPECTED_ROW_COUNTS[table]) {
        throw new Error(
          `Verification failed: row count mismatch for ${table}. Expected ${EXPECTED_ROW_COUNTS[table]}, got ${count}`
        );
      }
    }

    // 3. Check DIA_DIEM_HINH_ANH structure
    const [columns] = await connection.execute(
      `SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, CHARACTER_MAXIMUM_LENGTH
         FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'DIA_DIEM_HINH_ANH'
        ORDER BY ORDINAL_POSITION`,
      [TEST_DATABASE_NAME]
    );

    // 4. Verify existing fixture accounts in NGUOI_DUNG
    const [accountRows] = await connection.execute(
      `SELECT ND_MA, ND_EMAIL, ND_VAI_TRO, ND_TRANG_THAI
         FROM NGUOI_DUNG
        ORDER BY ND_MA`
    );

    if (accountRows.length !== 3) {
      throw new Error(`Expected 3 fixture accounts, found ${accountRows.length}`);
    }

    for (const acc of managed.all) {
      const found = accountRows.find((r) => r.ND_MA === acc.id);
      if (!found || found.ND_EMAIL !== acc.email || found.ND_VAI_TRO !== acc.role || found.ND_TRANG_THAI !== "HOAT_DONG") {
        throw new Error(`Fixture account ${acc.role} (${acc.id}) mismatch or modified`);
      }
    }

    console.log(JSON.stringify({
      verified: true,
      database: actualDatabase,
      tableCount: actualTableNames.length,
      newTable: "DIA_DIEM_HINH_ANH",
      newTableColumns: columns.map((c) => ({
        name: c.COLUMN_NAME,
        type: c.DATA_TYPE,
        nullable: c.IS_NULLABLE,
      })),
      rowCounts,
      originalFixturesIntact: true,
      accounts: accountRows.map((a) => ({
        id: a.ND_MA,
        email: a.ND_EMAIL,
        role: a.ND_VAI_TRO,
        status: a.ND_TRANG_THAI,
      })),
    }, null, 2));
  } finally {
    await connection.end();
  }
};

run().catch((error) => {
  console.error("Post-migration verification failed:", error.message);
  process.exitCode = 1;
});
