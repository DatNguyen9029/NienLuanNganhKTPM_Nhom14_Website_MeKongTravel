require("dotenv").config();

const db = require("../../config/db");
const {
  TEST_DATABASE_NAME,
  assertT50Environment,
  assertT50DatabaseConnection,
  assertT50UploadPathSafety,
} = require("../../config/test-safety");

const BUSINESS_TABLES = [
  "NGUOI_DUNG",
  "TINH_THANH",
  "LOAI_DIA_DIEM",
  "DIA_DIEM",
  "LICH_TRINH",
  "LICH_TRINH_TINH_THANH",
  "NGAY_LICH_TRINH",
  "DIEM_THAM_QUAN",
  "YEU_CAU_HT",
  "TEP_DINH_KEM",
  "LICH_SU_HT",
];

const run = async () => {
  const environment = assertT50Environment();
  await assertT50UploadPathSafety();
  const databaseName = await assertT50DatabaseConnection(db);

  const [tableRows] = await db.execute(
    `SELECT TABLE_NAME AS tableName
       FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
      ORDER BY TABLE_NAME`,
    [TEST_DATABASE_NAME],
  );
  // MySQL on Windows can normalize table names to lowercase in INFORMATION_SCHEMA.
  const tableNames = new Set(
    tableRows.map((row) => String(row.tableName || row.TABLE_NAME).toUpperCase()),
  );
  const missingTables = BUSINESS_TABLES.filter((name) => !tableNames.has(name));
  if (missingTables.length > 0) {
    throw new Error(`Missing tables: ${missingTables.join(", ")}`);
  }

  const counts = {};
  for (const tableName of BUSINESS_TABLES) {
    const [rows] = await db.query(`SELECT COUNT(*) AS rowCount FROM \`${tableName}\``);
    counts[tableName] = Number(rows[0].rowCount);
  }

  console.log(JSON.stringify({
    safe: true,
    databaseName,
    uploadDirectory: environment.uploadDirectory,
    tableCount: tableRows.length,
    rowCounts: counts,
  }, null, 2));
};

run()
  .catch((error) => {
    console.error("Test environment verification failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
