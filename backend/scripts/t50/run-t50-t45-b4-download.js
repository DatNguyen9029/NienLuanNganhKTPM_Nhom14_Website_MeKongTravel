const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
require("dotenv").config();

const db = require("../../config/db");
const { createAuthService } = require("../../services/auth.service");
const attachmentStorage = require("../../utils/attachment-storage");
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

const EXPECTED_RUN_ID = "t50-20261103t065352z-e392ef26";
const EXPECTED_PORT = 3001;
const BASE_URL = `http://127.0.0.1:${EXPECTED_PORT}`;
const MISSING_ATTACHMENT_ID = "00000000-0000-4000-8000-000000000000";
const EXPECTED_COUNTS = {
  users: 2,
  supportRequests: 6,
  attachments: 7,
  historyEntries: 4,
};
const SNAPSHOT_SQL = `
  SELECT
    (SELECT COUNT(*) FROM NGUOI_DUNG) AS users,
    (SELECT COUNT(*) FROM YEU_CAU_HT) AS supportRequests,
    (SELECT COUNT(*) FROM TEP_DINH_KEM) AS attachments,
    (SELECT COUNT(*) FROM LICH_SU_HT) AS historyEntries
`;

const getRunId = () => {
  const argument = process.argv.slice(2).find((item) => item.startsWith("--run-id="));
  const runId = assertRunId(argument?.slice("--run-id=".length));
  if (runId !== EXPECTED_RUN_ID) {
    throw new Error(`This B4 test is scoped only to ${EXPECTED_RUN_ID}`);
  }
  return runId;
};

const sha256 = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

const snapshotDatabase = async () => {
  const [rows] = await db.query(SNAPSHOT_SQL);
  return Object.fromEntries(
    Object.entries(rows[0]).map(([key, value]) => [key, Number(value)]),
  );
};

const snapshotUploads = async (uploadDirectory) => {
  const entries = await fs.readdir(uploadDirectory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.isSymbolicLink()) {
      throw new Error("Unexpected non-file entry in T50 upload directory");
    }
    const stats = await fs.lstat(path.join(uploadDirectory, entry.name));
    if (!stats.isFile() || stats.isSymbolicLink()) {
      throw new Error("Unexpected linked or non-file upload entry");
    }
    files.push({ name: entry.name, size: stats.size });
  }
  return files.sort((left, right) => left.name.localeCompare(right.name));
};

const get = (pathName, token) => fetch(`${BASE_URL}${pathName}`, {
  method: "GET",
  headers: token ? { authorization: `Bearer ${token}` } : undefined,
  signal: AbortSignal.timeout(10_000),
});

const readJsonResponse = async (response) => {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { nonJsonBody: true };
  }
};

const testDownload = async ({ id, token, attachmentId, physicalBuffer, expectedMimeType }) => {
  const response = await get(
    `/api/support/attachments/${encodeURIComponent(attachmentId)}/download`,
    token,
  );
  const responseBuffer = Buffer.from(await response.arrayBuffer());
  const contentType = response.headers.get("content-type") || "";
  const contentDisposition = response.headers.get("content-disposition") || "";
  const contentLength = response.headers.get("content-length");
  const responseHash = sha256(responseBuffer);
  const physicalHash = sha256(physicalBuffer);
  const contentTypeMatches = contentType.toLowerCase().startsWith(expectedMimeType.toLowerCase());
  const dispositionIsAttachment = /^attachment;/i.test(contentDisposition);
  const dispositionHasFilename = /filename\*?=/i.test(contentDisposition);
  const dispositionLeaksPath = /(?:uploads[\\/]|t50-support-attachments|[a-z]:\\)/i
    .test(contentDisposition);
  const sizeMatches = responseBuffer.length === physicalBuffer.length;
  const declaredLengthMatches = contentLength === null
    || Number(contentLength) === responseBuffer.length;
  const hashMatches = responseHash === physicalHash;
  const passed = response.status === 200
    && contentTypeMatches
    && dispositionIsAttachment
    && dispositionHasFilename
    && !dispositionLeaksPath
    && sizeMatches
    && declaredLengthMatches
    && hashMatches;

  return {
    id,
    method: "GET",
    actualStatus: response.status,
    contentType,
    dispositionIsAttachment,
    dispositionHasFilename,
    dispositionLeaksPath,
    responseBytes: responseBuffer.length,
    declaredContentLength: contentLength === null ? null : Number(contentLength),
    sha256: responseHash,
    sizeMatches,
    hashMatches,
    result: passed ? "PASS" : "FAIL",
  };
};

const run = async () => {
  const runId = getRunId();
  if (Number(process.env.PORT) !== EXPECTED_PORT) {
    throw new Error(`Backend test port must be exactly ${EXPECTED_PORT}`);
  }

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
      || manifest.cleanup?.status !== "ACTIVE") {
    throw new Error("RUN_ID, database, or ACTIVE manifest status mismatch");
  }
  if (manifest.accounts?.outsider || manifest.pendingOutsider) {
    throw new Error("Historical B4 is scoped to the two-account baseline; do not run it after outsider staging");
  }
  if (manifest.supportRequestIds.length !== EXPECTED_COUNTS.supportRequests
      || manifest.attachmentIds.length !== EXPECTED_COUNTS.attachments
      || manifest.historyIds.length !== EXPECTED_COUNTS.historyEntries) {
    throw new Error("Manifest counts do not match the approved B4 baseline");
  }

  const [attachmentRows] = await db.execute(
    `SELECT attachment.TEP_MA,
            attachment.TEP_TEN,
            attachment.TEP_DUONG_DAN,
            attachment.TEP_LOAI_MIME,
            attachment.TEP_DUNG_LUONG,
            attachment.YCHT_MA,
            request.ND_MA AS OWNER_ID
       FROM TEP_DINH_KEM attachment
       JOIN YEU_CAU_HT request ON request.YCHT_MA = attachment.YCHT_MA
      ORDER BY attachment.TEP_MA ASC`,
  );
  const manifestAttachmentIds = new Set(manifest.attachmentIds);
  const manifestSupportIds = new Set(manifest.supportRequestIds);
  if (attachmentRows.length !== EXPECTED_COUNTS.attachments
      || attachmentRows.some((row) => !manifestAttachmentIds.has(row.TEP_MA))
      || attachmentRows.some((row) => !manifestSupportIds.has(row.YCHT_MA))
      || attachmentRows.some((row) => row.OWNER_ID !== manifest.accounts.user.id)) {
    throw new Error("Attachment ownership or manifest membership mismatch");
  }

  const attachment = attachmentRows.find((row) => row.TEP_LOAI_MIME === "application/pdf");
  if (!attachment) throw new Error("No manifest-owned PDF is available for B4");
  if (path.basename(attachment.TEP_DUONG_DAN) !== attachment.TEP_DUONG_DAN) {
    throw new Error("Selected attachment does not use a safe stored filename");
  }
  if (manifestAttachmentIds.has(MISSING_ATTACHMENT_ID)) {
    throw new Error("The missing attachment test ID unexpectedly exists in the manifest");
  }
  const [missingRows] = await db.execute(
    "SELECT COUNT(*) AS total FROM TEP_DINH_KEM WHERE TEP_MA = ?",
    [MISSING_ATTACHMENT_ID],
  );
  if (Number(missingRows[0]?.total) !== 0) {
    throw new Error("The missing attachment test ID unexpectedly exists in the database");
  }

  const baseline = {
    database: await snapshotDatabase(),
    uploads: await snapshotUploads(environment.uploadDirectory),
  };
  if (JSON.stringify(baseline.database) !== JSON.stringify(EXPECTED_COUNTS)
      || baseline.uploads.length !== EXPECTED_COUNTS.attachments) {
    throw new Error("Database or upload baseline does not match the approved B4 scope");
  }
  const databaseStoredFiles = attachmentRows
    .map((row) => ({ name: row.TEP_DUONG_DAN, size: Number(row.TEP_DUNG_LUONG) }))
    .sort((left, right) => left.name.localeCompare(right.name));
  if (JSON.stringify(baseline.uploads) !== JSON.stringify(databaseStoredFiles)) {
    throw new Error("Physical upload files do not match database metadata");
  }

  const physicalBuffer = await attachmentStorage.read(attachment.TEP_DUONG_DAN);
  if (physicalBuffer.length !== Number(attachment.TEP_DUNG_LUONG)) {
    throw new Error("Selected physical PDF size does not match database metadata");
  }

  const authService = createAuthService();
  const [userLogin, adminLogin] = await Promise.all([
    authService.login({
      email: credentials.user.email,
      matKhau: credentials.user.password,
    }),
    authService.login({
      email: credentials.admin.email,
      matKhau: credentials.admin.password,
    }),
  ]);
  if (userLogin.user.ND_MA !== manifest.accounts.user.id
      || userLogin.user.ND_VAI_TRO !== "USER"
      || adminLogin.user.ND_MA !== manifest.accounts.admin.id
      || adminLogin.user.ND_VAI_TRO !== "ADMIN") {
    throw new Error("Fixture authentication identity mismatch");
  }

  const healthResponse = await get("/api/health");
  if (healthResponse.status !== 200) throw new Error("Backend test health check failed");

  const results = [];
  results.push(await testDownload({
    id: "T50-45-08-OWNER-USER",
    token: userLogin.accessToken,
    attachmentId: attachment.TEP_MA,
    physicalBuffer,
    expectedMimeType: attachment.TEP_LOAI_MIME,
  }));
  if (results.at(-1).result === "FAIL") {
    throw new Error("Owner USER download assertion failed; remaining requests were stopped");
  }

  results.push(await testDownload({
    id: "T50-45-08-ADMIN",
    token: adminLogin.accessToken,
    attachmentId: attachment.TEP_MA,
    physicalBuffer,
    expectedMimeType: attachment.TEP_LOAI_MIME,
  }));
  if (results.at(-1).result === "FAIL") {
    throw new Error("ADMIN download assertion failed; remaining requests were stopped");
  }

  const missingResponse = await get(
    `/api/support/attachments/${MISSING_ATTACHMENT_ID}/download`,
    userLogin.accessToken,
  );
  const missingBody = await readJsonResponse(missingResponse);
  const missingContractValid = missingBody?.success === false
    && missingBody?.error?.code === "RESOURCE_NOT_FOUND"
    && typeof missingBody?.error?.message === "string"
    && missingBody.error.message.length > 0;
  results.push({
    id: "T50-45-08-MISSING",
    method: "GET",
    actualStatus: missingResponse.status,
    actualCode: missingBody?.error?.code ?? null,
    errorContractValid: missingContractValid,
    result: missingResponse.status === 404 && missingContractValid ? "PASS" : "FAIL",
  });

  const after = {
    database: await snapshotDatabase(),
    uploads: await snapshotUploads(environment.uploadDirectory),
  };
  const databaseUnchanged = JSON.stringify(after.database) === JSON.stringify(baseline.database);
  const uploadsUnchanged = JSON.stringify(after.uploads) === JSON.stringify(baseline.uploads);
  if (!databaseUnchanged || !uploadsUnchanged) {
    throw new Error("B4 GET-only test changed database counts or upload files");
  }

  const failed = results.filter((result) => result.result === "FAIL");
  console.log(JSON.stringify({
    runId,
    baseUrl: BASE_URL,
    databaseName,
    manifestStatus: manifest.cleanup.status,
    requestsUsedOnlyGet: true,
    selectedAttachment: {
      id: attachment.TEP_MA,
      supportId: attachment.YCHT_MA,
      belongsToFixtureUser: attachment.OWNER_ID === manifest.accounts.user.id,
      isInManifest: manifestAttachmentIds.has(attachment.TEP_MA),
      mimeType: attachment.TEP_LOAI_MIME,
      bytes: physicalBuffer.length,
      sha256: sha256(physicalBuffer),
    },
    results,
    snapshot: {
      before: {
        databaseCounts: baseline.database,
        uploadFileCount: baseline.uploads.length,
      },
      after: {
        databaseCounts: after.database,
        uploadFileCount: after.uploads.length,
      },
      databaseUnchanged,
      uploadsUnchanged,
    },
    summary: {
      pass: results.length - failed.length,
      fail: failed.length,
    },
  }, null, 2));

  if (failed.length > 0) process.exitCode = 1;
};

run()
  .catch((error) => {
    console.error("T50 T45 B4 download test aborted:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
