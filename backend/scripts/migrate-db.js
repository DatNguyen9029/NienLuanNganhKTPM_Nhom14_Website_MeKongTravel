const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");
require("dotenv").config();

const MIGRATIONS_DIRECTORY = path.join(__dirname, "..", "database", "migrations");
const MIGRATION_TABLE = "SCHEMA_MIGRATIONS";
const MIGRATION_FILE_PATTERN = /^\d{3}-[a-z0-9-]+\.js$/;

const loadMigrations = async () => {
  const files = (await fs.readdir(MIGRATIONS_DIRECTORY))
    .filter((file) => MIGRATION_FILE_PATTERN.test(file))
    .sort();

  const seenIds = new Set();
  const migrations = files.map((file) => {
    const migration = require(path.join(MIGRATIONS_DIRECTORY, file));
    if (!migration || typeof migration.id !== "string" || typeof migration.up !== "function") {
      throw new Error(`Migration ${file} phải export { id, description, up(connection) }`);
    }
    if (seenIds.has(migration.id)) {
      throw new Error(`Migration id bị trùng: ${migration.id}`);
    }
    seenIds.add(migration.id);
    return migration;
  });

  return migrations.sort((left, right) => left.id.localeCompare(right.id));
};

const ensureMigrationTable = async (connection) => {
  await connection.query(
    `CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (
       MA_VERSION VARCHAR(64) PRIMARY KEY,
       MA_TEN VARCHAR(255) NOT NULL,
       MA_NGAY_CHAY DATETIME NOT NULL
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  );
};

const getAppliedVersions = async (connection) => {
  const [rows] = await connection.query(`SELECT MA_VERSION FROM ${MIGRATION_TABLE}`);
  return new Set(rows.map((row) => row.MA_VERSION));
};

const runMigrations = async (
  connection,
  { migrations, logger = console, dryRun = false } = {},
) => {
  const availableMigrations = migrations || await loadMigrations();
  await ensureMigrationTable(connection);
  const appliedVersions = await getAppliedVersions(connection);
  const pending = availableMigrations.filter((migration) => !appliedVersions.has(migration.id));

  if (pending.length === 0) {
    logger.log("Không có migration mới.");
    return { applied: [], pending: [] };
  }

  const applied = [];
  for (const migration of pending) {
    if (dryRun) {
      logger.log(`[dry-run] ${migration.id} - ${migration.description || ""}`);
      continue;
    }

    // MySQL tự commit DDL nên không bọc ALTER TABLE trong transaction; tính
    // idempotent được bảo đảm bởi bảng version và kiểm tra trong từng migration.
    await migration.up(connection);
    await connection.query(
      `INSERT INTO ${MIGRATION_TABLE} (MA_VERSION, MA_TEN, MA_NGAY_CHAY) VALUES (?, ?, NOW())`,
      [migration.id, migration.description || migration.id],
    );
    logger.log(`✅ ${migration.id} - ${migration.description || ""}`);
    applied.push(migration.id);
  }

  return {
    applied,
    pending: pending.map((migration) => migration.id),
  };
};

const reportStatus = async (connection, { migrations, logger = console } = {}) => {
  const availableMigrations = migrations || await loadMigrations();
  await ensureMigrationTable(connection);
  const appliedVersions = await getAppliedVersions(connection);

  availableMigrations.forEach((migration) => {
    const state = appliedVersions.has(migration.id) ? "✅ đã chạy" : "⏳ chờ chạy";
    logger.log(`${state}  ${migration.id} - ${migration.description || ""}`);
  });

  return {
    applied: availableMigrations
      .filter((migration) => appliedVersions.has(migration.id))
      .map((migration) => migration.id),
    pending: availableMigrations
      .filter((migration) => !appliedVersions.has(migration.id))
      .map((migration) => migration.id),
  };
};

const run = async () => {
  const dbName = process.env.DB_NAME || "dulich_dbsc";
  if (!/^[A-Za-z0-9_$]+$/.test(dbName)) {
    throw new Error("DB_NAME chỉ được chứa chữ cái, chữ số, dấu gạch dưới hoặc $");
  }

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: dbName,
  });

  try {
    const migrations = await loadMigrations();
    if (process.argv.includes("--status")) {
      await reportStatus(connection, { migrations });
      return;
    }

    const dryRun = process.argv.includes("--dry-run");
    const result = await runMigrations(connection, { migrations, dryRun });
    if (!dryRun && result.applied.length > 0) {
      console.log(`✅ Đã áp dụng ${result.applied.length} migration cho ${dbName}.`);
    }
  } finally {
    await connection.end();
  }
};

if (require.main === module) {
  run().catch((error) => {
    console.error("❌ Chạy migration thất bại:", error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  MIGRATION_TABLE,
  ensureMigrationTable,
  getAppliedVersions,
  loadMigrations,
  reportStatus,
  runMigrations,
};