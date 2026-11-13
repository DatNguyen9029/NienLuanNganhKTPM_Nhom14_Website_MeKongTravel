const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");
require("dotenv").config();

const {
  TEST_DATABASE_NAME,
  assertT50Environment,
  assertT50DatabaseConnection,
} = require("../../config/test-safety");
const { runDirectory } = require("./t50-run-files");

const EXPECTED_INITIAL_TABLES = [
  "DIA_DIEM",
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
  DIA_DIEM: 0,
  DIEM_THAM_QUAN: 0,
  LICH_TRINH: 0,
  LICH_TRINH_TINH_THANH: 0,
  LOAI_DIA_DIEM: 0,
  NGAY_LICH_TRINH: 0,
  TINH_THANH: 0,
};

const escapeSqlValue = (val) => {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "number" || typeof val === "bigint") return String(val);
  if (typeof val === "boolean") return val ? "1" : "0";
  if (val instanceof Date) return `'${val.toISOString().slice(0, 19).replace("T", " ")}'`;
  if (Buffer.isBuffer(val)) return `X'${val.toString("hex")}'`;
  return `'${String(val).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
};

const run = async () => {
  assertT50Environment();

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: TEST_DATABASE_NAME,
  });

  try {
    const actualDatabase = await assertT50DatabaseConnection(connection);

    // 1. Check existing tables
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

    const missing = EXPECTED_INITIAL_TABLES.filter((t) => !actualTableNames.includes(t));
    if (missing.length > 0) {
      throw new Error(`Prerequisite failed: missing expected tables: ${missing.join(", ")}`);
    }

    if (actualTableNames.includes("DIA_DIEM_HINH_ANH")) {
      throw new Error("Table DIA_DIEM_HINH_ANH already exists; migration not needed or already executed");
    }

    // 2. Check row counts
    const rowCounts = {};
    for (const table of EXPECTED_INITIAL_TABLES) {
      const [countRows] = await connection.query(`SELECT COUNT(*) AS total FROM \`${table}\``);
      const count = Number(countRows[0].total);
      rowCounts[table] = count;
      if (EXPECTED_ROW_COUNTS[table] !== undefined && count !== EXPECTED_ROW_COUNTS[table]) {
        throw new Error(
          `Prerequisite failed: row count mismatch for ${table}. Expected ${EXPECTED_ROW_COUNTS[table]}, got ${count}`
        );
      }
    }

    // 3. Generate SQL dump
    const dumpLines = [
      `-- T50 Database Backup before DIA_DIEM_HINH_ANH migration`,
      `-- Database: ${TEST_DATABASE_NAME}`,
      `-- Created: ${new Date().toISOString()}`,
      `SET FOREIGN_KEY_CHECKS=0;`,
      "",
    ];

    for (const table of EXPECTED_INITIAL_TABLES) {
      const [createRows] = await connection.query(`SHOW CREATE TABLE \`${table}\``);
      const createSql = createRows[0]["Create Table"];

      dumpLines.push(`-- Table: ${table}`);
      dumpLines.push(`DROP TABLE IF EXISTS \`${table}\`;`);
      dumpLines.push(`${createSql};`);

      const [dataRows] = await connection.query(`SELECT * FROM \`${table}\``);
      if (dataRows.length > 0) {
        const columns = Object.keys(dataRows[0]);
        const colList = columns.map((c) => `\`${c}\``).join(", ");
        const valuesList = dataRows
          .map((row) => `(${columns.map((col) => escapeSqlValue(row[col])).join(", ")})`)
          .join(",\n  ");
        dumpLines.push(`INSERT INTO \`${table}\` (${colList}) VALUES\n  ${valuesList};`);
      }
      dumpLines.push("");
    }

    dumpLines.push(`SET FOREIGN_KEY_CHECKS=1;`);

    const backupFileName = "backup-pre-migration-dulich_t50_test.sql";
    const backupFilePath = path.join(runDirectory, backupFileName);
    const dumpContent = dumpLines.join("\n") + "\n";

    await fs.writeFile(backupFilePath, dumpContent, { mode: 0o600 });
    const stat = await fs.stat(backupFilePath);

    console.log(JSON.stringify({
      prerequisitesPassed: true,
      database: actualDatabase,
      tableCount: actualTableNames.length,
      rowCounts,
      backupFile: backupFilePath,
      backupSizeBytes: stat.size,
    }, null, 2));
  } finally {
    await connection.end();
  }
};

run().catch((error) => {
  console.error("Backup and prerequisite check failed:", error.message);
  process.exitCode = 1;
});
