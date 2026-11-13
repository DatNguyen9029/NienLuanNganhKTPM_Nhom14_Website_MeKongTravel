const fs = require("node:fs/promises");
require("dotenv").config();

const db = require("../../config/db");
const { createAuthService } = require("../../services/auth.service");
const {
  assertT50Environment,
  assertT50DatabaseConnection,
  assertT50UploadPathSafety,
} = require("../../config/test-safety");
const {
  assertRunId,
  getRunPaths,
  readJson,
  decryptLocalCredentials,
} = require("./t50-run-files");
const {
  getManagedAccounts,
  assertManagedCredentials,
} = require("./t50-fixture-accounts");

const EXPECTED_RUN_ID = "t50-20261103t065352z-e392ef26";
const EXPECTED_PORT = 3001;
const BASE_URL = `http://127.0.0.1:${EXPECTED_PORT}`;

const getOptions = () => {
  const args = process.argv.slice(2);
  const value = (name) => args.find((item) => item.startsWith(`${name}=`))?.slice(name.length + 1);
  const runId = assertRunId(value("--run-id"));
  const sequence = Number(value("--sequence"));
  if (runId !== EXPECTED_RUN_ID) throw new Error(`This B6 fixture is scoped only to ${EXPECTED_RUN_ID}`);
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 5) {
    throw new Error("--sequence must be an integer from 1 to 5");
  }
  return { runId, sequence };
};

const run = async () => {
  const { runId, sequence } = getOptions();
  if (Number(process.env.PORT) !== EXPECTED_PORT) throw new Error("Backend test port must be 3001");
  const environment = assertT50Environment();
  await assertT50UploadPathSafety({ requireLeaf: true });
  const databaseName = await assertT50DatabaseConnection(db);
  const { manifestPath, credentialPath } = getRunPaths(runId);
  const [manifest, encryptedCredentials] = await Promise.all([
    readJson(manifestPath),
    readJson(credentialPath),
  ]);
  const credentials = decryptLocalCredentials(encryptedCredentials);
  if (manifest.runId !== runId
      || credentials.runId !== runId
      || manifest.databaseName !== databaseName
      || credentials.databaseName !== databaseName
      || manifest.cleanup?.status !== "ACTIVE"
      || manifest.pendingOutsider) {
    throw new Error("Manifest, credential, database, or cleanup status mismatch");
  }
  const managed = getManagedAccounts(manifest);
  if (!managed.outsider) throw new Error("B6 pagination requires the three-account fixture");
  assertManagedCredentials(credentials, managed);

  const expectedBefore = 6 + sequence - 1;
  const title = `[T50 B6 PAG ${String(sequence).padStart(2, "0")}] ${runId}`;
  const content = `Yêu cầu phân trang tự động số ${sequence} thuộc ${runId}.`;
  const [countRows] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM NGUOI_DUNG) AS accounts,
      (SELECT COUNT(*) FROM YEU_CAU_HT) AS supports,
      (SELECT COUNT(*) FROM TEP_DINH_KEM) AS attachments,
      (SELECT COUNT(*) FROM LICH_SU_HT) AS histories
  `);
  const before = Object.fromEntries(
    Object.entries(countRows[0]).map(([key, value]) => [key, Number(value)]),
  );
  const filesBefore = await fs.readdir(environment.uploadDirectory, { withFileTypes: true });
  if (JSON.stringify(before) !== JSON.stringify({
    accounts: 3, supports: expectedBefore, attachments: 7, histories: 5,
  }) || filesBefore.length !== 7 || filesBefore.some((entry) => !entry.isFile())) {
    throw new Error(`Sequence ${sequence} baseline does not match the approved fixture state`);
  }
  if (manifest.supportRequestIds.length !== expectedBefore) {
    throw new Error("Manifest support count does not match the database before creation");
  }
  const [existing] = await db.execute(
    "SELECT YCHT_MA FROM YEU_CAU_HT WHERE YCHT_TIEU_DE = ?",
    [title],
  );
  if (existing.length > 0) throw new Error("Pagination support title already exists; duplicate creation refused");

  const authService = createAuthService();
  const userLogin = await authService.login({
    email: credentials.user.email,
    matKhau: credentials.user.password,
  });
  if (userLogin.user.ND_MA !== managed.user.id || userLogin.user.ND_VAI_TRO !== "USER") {
    throw new Error("USER fixture authentication identity mismatch");
  }

  const response = await fetch(`${BASE_URL}/api/support`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${userLogin.accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ tieuDe: title, noiDung: content }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json().catch(() => null);
  const support = body?.data?.supportRequest;
  if (response.status !== 201
      || body?.success !== true
      || !support?.YCHT_MA
      || support.ND_MA !== managed.user.id
      || support.YCHT_TRANG_THAI !== "CHO_XU_LY") {
    throw new Error(`Pagination support creation failed with HTTP ${response.status}`);
  }

  const [createdRows] = await db.execute(
    `SELECT YCHT_MA, ND_MA, YCHT_TRANG_THAI, YCHT_TIEU_DE
       FROM YEU_CAU_HT
      WHERE YCHT_MA = ? AND YCHT_TIEU_DE = ?`,
    [support.YCHT_MA, title],
  );
  if (createdRows.length !== 1
      || createdRows[0].ND_MA !== managed.user.id
      || createdRows[0].YCHT_TRANG_THAI !== "CHO_XU_LY") {
    throw new Error("Created pagination support could not be verified");
  }
  const [afterRows] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM NGUOI_DUNG) AS accounts,
      (SELECT COUNT(*) FROM YEU_CAU_HT) AS supports,
      (SELECT COUNT(*) FROM TEP_DINH_KEM) AS attachments,
      (SELECT COUNT(*) FROM LICH_SU_HT) AS histories
  `);
  const after = Object.fromEntries(
    Object.entries(afterRows[0]).map(([key, value]) => [key, Number(value)]),
  );
  const filesAfter = await fs.readdir(environment.uploadDirectory, { withFileTypes: true });
  if (JSON.stringify(after) !== JSON.stringify({
    accounts: 3, supports: expectedBefore + 1, attachments: 7, histories: 5,
  }) || filesAfter.length !== 7) {
    throw new Error("Unexpected data change after pagination support creation");
  }

  console.log(JSON.stringify({
    runId,
    sequence,
    supportId: support.YCHT_MA,
    status: response.status,
    databaseBefore: before,
    databaseAfter: after,
    physicalFileCount: filesAfter.length,
    result: "PASS",
  }, null, 2));
};

run()
  .catch((error) => {
    console.error("T50 B6 pagination fixture creation aborted:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
