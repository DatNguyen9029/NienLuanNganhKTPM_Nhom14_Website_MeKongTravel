const path = require("node:path");
const fs = require("node:fs/promises");

const TEST_DATABASE_NAME = "dulich_t50_test";
const TEST_DATABASE_HOST = "127.0.0.1";
const TEST_UPLOAD_RELATIVE_DIRECTORY = "uploads/t50-support-attachments";

const backendRoot = path.resolve(__dirname, "..");
const expectedUploadDirectory = path.resolve(
  backendRoot,
  TEST_UPLOAD_RELATIVE_DIRECTORY,
);

const assertT50Environment = () => {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("T50 safety check failed: NODE_ENV must be test");
  }

  if (process.env.T50_ALLOW_WRITE !== "YES") {
    throw new Error("T50 safety check failed: T50_ALLOW_WRITE must be explicitly enabled");
  }

  if (process.env.T50_STRICT_MODE !== "YES") {
    throw new Error("T50 safety check failed: T50_STRICT_MODE must be enabled");
  }

  if (process.env.DB_NAME !== TEST_DATABASE_NAME) {
    throw new Error(
      `T50 safety check failed: DB_NAME must be exactly ${TEST_DATABASE_NAME}`,
    );
  }

  if (process.env.DB_HOST !== TEST_DATABASE_HOST) {
    throw new Error(
      `T50 safety check failed: DB_HOST must be exactly ${TEST_DATABASE_HOST}`,
    );
  }

  if (!process.env.SUPPORT_UPLOAD_DIR) {
    throw new Error("T50 safety check failed: SUPPORT_UPLOAD_DIR is required");
  }

  const configuredUploadDirectory = path.resolve(
    backendRoot,
    process.env.SUPPORT_UPLOAD_DIR,
  );

  if (configuredUploadDirectory !== expectedUploadDirectory) {
    throw new Error(
      `T50 safety check failed: SUPPORT_UPLOAD_DIR must resolve to ${TEST_UPLOAD_RELATIVE_DIRECTORY}`,
    );
  }

  return {
    databaseName: TEST_DATABASE_NAME,
    uploadDirectory: expectedUploadDirectory,
  };
};

const isT50StrictMode = () => process.env.T50_STRICT_MODE === "YES";

const assertT50UploadPathSafety = async ({
  uploadDirectory = expectedUploadDirectory,
  requireLeaf = false,
} = {}) => {
  assertT50Environment();

  const resolvedUploadDirectory = path.resolve(uploadDirectory);
  if (resolvedUploadDirectory !== expectedUploadDirectory) {
    throw new Error(
      `T50 safety check failed: file operation must stay in ${TEST_UPLOAD_RELATIVE_DIRECTORY}`,
    );
  }

  const uploadParent = path.dirname(expectedUploadDirectory);
  const candidates = [backendRoot, uploadParent, expectedUploadDirectory];
  const realBackendRoot = await fs.realpath(backendRoot);

  for (const candidate of candidates) {
    let stats;
    try {
      stats = await fs.lstat(candidate);
    } catch (error) {
      const missingLeaf = error.code === "ENOENT" && candidate === expectedUploadDirectory;
      if (missingLeaf && !requireLeaf) continue;
      throw new Error(
        `T50 safety check failed: upload path component is unavailable (${path.basename(candidate)})`,
        { cause: error },
      );
    }

    if (stats.isSymbolicLink()) {
      throw new Error(
        `T50 safety check failed: upload path cannot contain a symbolic link or junction (${path.basename(candidate)})`,
      );
    }
    if (!stats.isDirectory()) {
      throw new Error(
        `T50 safety check failed: upload path component is not a directory (${path.basename(candidate)})`,
      );
    }

    const realCandidate = await fs.realpath(candidate);
    const relativeToBackend = path.relative(realBackendRoot, realCandidate);
    if (relativeToBackend.startsWith("..") || path.isAbsolute(relativeToBackend)) {
      throw new Error("T50 safety check failed: upload path escapes the backend directory");
    }
  }

  return expectedUploadDirectory;
};

const assertT50DatabaseConnection = async (connection) => {
  assertT50Environment();
  const [rows] = await connection.query("SELECT DATABASE() AS databaseName");
  const actualDatabaseName = rows[0]?.databaseName;

  if (actualDatabaseName !== TEST_DATABASE_NAME) {
    throw new Error(
      `T50 safety check failed: active database is not ${TEST_DATABASE_NAME}`,
    );
  }

  return actualDatabaseName;
};

module.exports = {
  TEST_DATABASE_NAME,
  TEST_DATABASE_HOST,
  TEST_UPLOAD_RELATIVE_DIRECTORY,
  assertT50Environment,
  assertT50DatabaseConnection,
  assertT50UploadPathSafety,
  isT50StrictMode,
};
