const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");
require("dotenv").config();

const { attachmentConfig } = require("../config/upload");
const { storedNamePattern } = require("../utils/attachment-storage");

const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_OLDER_THAN_HOURS = 24;

const collectDatabaseAttachments = async (database) => {
  const [rows] = await database.query("SELECT TEP_MA, TEP_DUONG_DAN FROM TEP_DINH_KEM");
  const referencedNames = new Set(
    rows.map((row) => row.TEP_DUONG_DAN).filter((name) => typeof name === "string" && name),
  );
  return { rows, referencedNames };
};

const readDirectory = async (uploadDirectory) => {
  try {
    return await fs.readdir(uploadDirectory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
};

const isSafeStoredName = (name) => (
  typeof name === "string"
  && storedNamePattern.test(name)
  && path.basename(name) === name
);

// Tìm tệp không còn dòng TEP_DINH_KEM tham chiếu và đủ cũ để tránh xóa nhầm
// tệp đang trong quá trình upload (file được ghi trước khi insert DB).
const cleanupOrphanAttachments = async ({
  uploadDirectory,
  attachments = [],
  referencedNames = new Set(),
  olderThanMs = DEFAULT_OLDER_THAN_HOURS * HOUR_MS,
  dryRun = true,
  now = Date.now(),
  removeFile = fs.unlink,
} = {}) => {
  const entries = await readDirectory(uploadDirectory);
  const references = new Set([
    ...referencedNames,
    ...attachments.map((row) => row.TEP_DUONG_DAN).filter(Boolean),
  ]);

  const orphanFiles = [];
  const recentFiles = [];
  const ignoredFiles = [];

  for (const entry of entries) {
    if (!entry.isFile() || !isSafeStoredName(entry.name)) {
      ignoredFiles.push(entry.name);
      continue;
    }
    if (references.has(entry.name)) continue;

    const absolutePath = path.join(uploadDirectory, entry.name);
    let stats;
    try {
      stats = await fs.stat(absolutePath);
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }

    if (now - stats.mtimeMs < olderThanMs) {
      recentFiles.push(entry.name);
      continue;
    }

    orphanFiles.push(entry.name);
  }

  const deletedFiles = [];
  if (!dryRun) {
    for (const name of orphanFiles) {
      await removeFile(path.join(uploadDirectory, name));
      deletedFiles.push(name);
    }
  }

  const missingDatabaseFiles = [];
  for (const attachment of attachments) {
    const storedName = attachment.TEP_DUONG_DAN;
    if (!storedName) continue;
    if (!isSafeStoredName(storedName)) {
      missingDatabaseFiles.push({
        id: attachment.TEP_MA,
        storedName,
        reason: "invalid_name",
      });
      continue;
    }
    try {
      await fs.access(path.join(uploadDirectory, storedName));
    } catch {
      missingDatabaseFiles.push({ id: attachment.TEP_MA, storedName });
    }
  }

  return {
    dryRun,
    olderThanHours: olderThanMs / HOUR_MS,
    scannedFiles: entries.filter((entry) => entry.isFile()).length,
    referencedFiles: references.size,
    orphanFiles,
    recentFiles,
    ignoredFiles,
    deletedFiles,
    missingDatabaseFiles,
  };
};

const parseOlderThanHours = (args = process.argv.slice(2)) => {
  const argument = args.find((value) => value.startsWith("--older-than-hours="));
  if (!argument) return DEFAULT_OLDER_THAN_HOURS;
  const hours = Number(argument.split("=")[1]);
  return Number.isFinite(hours) && hours >= 0 ? hours : DEFAULT_OLDER_THAN_HOURS;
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
    const { rows, referencedNames } = await collectDatabaseAttachments(connection);
    const dryRun = !process.argv.includes("--apply");
    const result = await cleanupOrphanAttachments({
      uploadDirectory: attachmentConfig.uploadDirectory,
      attachments: rows,
      referencedNames,
      olderThanMs: parseOlderThanHours() * HOUR_MS,
      dryRun,
    });

    console.log(JSON.stringify({
      database: dbName,
      uploadDirectory: attachmentConfig.uploadDirectory,
      ...result,
    }, null, 2));

    if (dryRun && result.orphanFiles.length > 0) {
      console.log("Chạy lại với --apply để xóa các tệp mồ côi ở trên.");
    }
  } finally {
    await connection.end();
  }
};

if (require.main === module) {
  run().catch((error) => {
    console.error("❌ Dọn tệp đính kèm mồ côi thất bại:", error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  DEFAULT_OLDER_THAN_HOURS,
  cleanupOrphanAttachments,
  collectDatabaseAttachments,
  parseOlderThanHours,
};