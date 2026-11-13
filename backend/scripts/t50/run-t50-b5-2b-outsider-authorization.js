const crypto = require("node:crypto");
const fs = require("node:fs/promises");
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
const {
  getManagedAccounts,
  assertManagedCredentials,
} = require("./t50-fixture-accounts");

const EXPECTED_RUN_ID = "t50-20261103t065352z-e392ef26";
const EXPECTED_PORT = 3001;
const BASE_URL = `http://127.0.0.1:${EXPECTED_PORT}`;
const EXPECTED_COUNTS = {
  accounts: 3,
  supportRequests: 6,
  attachments: 7,
  historyEntries: 4,
};

const getRunId = () => {
  const argument = process.argv.slice(2).find((item) => item.startsWith("--run-id="));
  const runId = assertRunId(argument?.slice("--run-id=".length));
  if (runId !== EXPECTED_RUN_ID) {
    throw new Error(`This B5.2B test is scoped only to ${EXPECTED_RUN_ID}`);
  }
  return runId;
};

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
const sortedUnique = (values) => [...new Set(values)].sort();

const readJsonResponse = async (response) => {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { nonJsonBody: true };
  }
};

const assertSameIds = (label, actual, expected) => {
  const actualIds = sortedUnique(actual);
  const expectedIds = sortedUnique(expected);
  if (JSON.stringify(actualIds) !== JSON.stringify(expectedIds)) {
    throw new Error(`${label} do not match the active manifest`);
  }
};

const snapshot = async ({ uploadDirectory, manifest, managed }) => {
  const [countRows] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM NGUOI_DUNG) AS accounts,
      (SELECT COUNT(*) FROM YEU_CAU_HT) AS supportRequests,
      (SELECT COUNT(*) FROM TEP_DINH_KEM) AS attachments,
      (SELECT COUNT(*) FROM LICH_SU_HT) AS historyEntries
  `);
  const counts = Object.fromEntries(
    Object.entries(countRows[0]).map(([key, value]) => [key, Number(value)]),
  );
  if (JSON.stringify(counts) !== JSON.stringify(EXPECTED_COUNTS)) {
    throw new Error("Database counts differ from the approved B5.2B baseline");
  }

  const [supports] = await db.execute(
    "SELECT YCHT_MA, ND_MA FROM YEU_CAU_HT ORDER BY YCHT_MA",
  );
  if (supports.some((row) => row.ND_MA !== managed.user.id)) {
    throw new Error("A support request is not owned by the primary USER fixture");
  }
  assertSameIds("Support IDs", supports.map((row) => row.YCHT_MA), manifest.supportRequestIds);

  const [attachments] = await db.execute(
    `SELECT attachment.TEP_MA,
            attachment.TEP_DUONG_DAN,
            attachment.TEP_LOAI_MIME,
            attachment.TEP_DUNG_LUONG,
            attachment.YCHT_MA,
            request.ND_MA AS OWNER_ID
       FROM TEP_DINH_KEM attachment
       JOIN YEU_CAU_HT request ON request.YCHT_MA = attachment.YCHT_MA
      ORDER BY attachment.TEP_MA`,
  );
  assertSameIds("Attachment IDs", attachments.map((row) => row.TEP_MA), manifest.attachmentIds);
  if (attachments.some((row) => row.OWNER_ID !== managed.user.id)) {
    throw new Error("An attachment is not owned by the primary USER fixture");
  }

  const [history] = await db.execute(
    "SELECT LSHT_MA FROM LICH_SU_HT ORDER BY LSHT_MA",
  );
  assertSameIds("History IDs", history.map((row) => row.LSHT_MA), manifest.historyIds);

  const [outsiderRelations] = await db.execute(
    `SELECT
      (SELECT COUNT(*) FROM YEU_CAU_HT WHERE ND_MA = ?) AS supportRequests,
      (SELECT COUNT(*) FROM LICH_TRINH WHERE ND_MA = ?) AS itineraries,
      (SELECT COUNT(*) FROM LICH_SU_HT WHERE ND_MA = ?) AS historyEntries`,
    [managed.outsider.id, managed.outsider.id, managed.outsider.id],
  );
  const outsiderData = Object.fromEntries(
    Object.entries(outsiderRelations[0]).map(([key, value]) => [key, Number(value)]),
  );
  if (Object.values(outsiderData).some((value) => value !== 0)) {
    throw new Error("Outsider unexpectedly owns business data");
  }

  const directoryEntries = await fs.readdir(uploadDirectory, { withFileTypes: true });
  if (directoryEntries.some((entry) => !entry.isFile() || entry.isSymbolicLink())) {
    throw new Error("Unexpected non-file entry in the T50 upload directory");
  }
  const physicalNames = directoryEntries.map((entry) => entry.name).sort();
  const databaseNames = attachments.map((row) => row.TEP_DUONG_DAN).sort();
  if (JSON.stringify(physicalNames) !== JSON.stringify(databaseNames)) {
    throw new Error("Physical files do not exactly match attachment metadata");
  }

  const attachmentFiles = [];
  for (const attachment of attachments) {
    const buffer = await attachmentStorage.read(attachment.TEP_DUONG_DAN);
    if (buffer.length !== Number(attachment.TEP_DUNG_LUONG)) {
      throw new Error("Physical file size differs from attachment metadata");
    }
    attachmentFiles.push({
      id: attachment.TEP_MA,
      supportId: attachment.YCHT_MA,
      mimeType: attachment.TEP_LOAI_MIME,
      bytes: buffer.length,
      sha256: sha256(buffer),
    });
  }
  attachmentFiles.sort((left, right) => left.id.localeCompare(right.id));

  return {
    counts,
    supportIds: supports.map((row) => row.YCHT_MA).sort(),
    attachmentFiles,
    historyIds: history.map((row) => row.LSHT_MA).sort(),
    outsiderData,
    physicalFileCount: physicalNames.length,
    physicalSetSha256: sha256(JSON.stringify(attachmentFiles)),
  };
};

const assertUnchanged = (label, before, after) => {
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    throw new Error(`${label} changed database IDs or physical file hashes`);
  }
};

const assertErrorResponse = (response, body, status, code) => {
  const validContract = body?.success === false
    && body?.error?.code === code
    && typeof body?.error?.message === "string"
    && body.error.message.length > 0;
  if (response.status !== status || !validContract) {
    throw new Error(`Expected HTTP ${status} ${code}, received ${response.status} ${body?.error?.code || "NO_CODE"}`);
  }
  return true;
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
      || manifest.cleanup?.status !== "ACTIVE"
      || manifest.pendingOutsider) {
    throw new Error("RUN_ID, database, ACTIVE manifest, or pending state mismatch");
  }
  const managed = getManagedAccounts(manifest);
  if (!managed.outsider) throw new Error("Managed outsider is required for B5.2B");
  assertManagedCredentials(credentials, managed);

  const before = await snapshot({
    uploadDirectory: environment.uploadDirectory,
    manifest,
    managed,
  });
  const targetAttachment = before.attachmentFiles.find(
    (attachment) => attachment.mimeType === "application/pdf",
  );
  if (!targetAttachment) throw new Error("No manifest-owned PDF is available for B5.2B");

  const authService = createAuthService();
  const outsiderLogin = await authService.login({
    email: credentials.outsider.email,
    matKhau: credentials.outsider.password,
  });
  if (outsiderLogin.user.ND_MA !== managed.outsider.id
      || outsiderLogin.user.ND_VAI_TRO !== "USER"
      || outsiderLogin.user.ND_TRANG_THAI !== "HOAT_DONG") {
    throw new Error("Outsider authentication identity mismatch");
  }

  const healthResponse = await fetch(`${BASE_URL}/api/health`, {
    method: "GET",
    signal: AbortSignal.timeout(10_000),
  });
  if (healthResponse.status !== 200) throw new Error("Backend test health check failed");

  const downloadResponse = await fetch(
    `${BASE_URL}/api/support/attachments/${encodeURIComponent(targetAttachment.id)}/download`,
    {
      method: "GET",
      headers: { authorization: `Bearer ${outsiderLogin.accessToken}` },
      signal: AbortSignal.timeout(10_000),
    },
  );
  const downloadBody = await readJsonResponse(downloadResponse);
  assertErrorResponse(downloadResponse, downloadBody, 403, "ATTACHMENT_FORBIDDEN");
  const afterDownload = await snapshot({
    uploadDirectory: environment.uploadDirectory,
    manifest,
    managed,
  });
  assertUnchanged("Outsider download rejection", before, afterDownload);

  const validPdf = Buffer.from(
    "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF\n",
    "ascii",
  );
  const form = new FormData();
  form.append(
    "file",
    new Blob([validPdf], { type: "application/pdf" }),
    `t50-outsider-negative-${runId}.pdf`,
  );
  const uploadResponse = await fetch(
    `${BASE_URL}/api/support/${encodeURIComponent(targetAttachment.supportId)}/attachments`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${outsiderLogin.accessToken}` },
      body: form,
      signal: AbortSignal.timeout(10_000),
    },
  );
  const uploadBody = await readJsonResponse(uploadResponse);
  assertErrorResponse(uploadResponse, uploadBody, 403, "SUPPORT_REQUEST_FORBIDDEN");
  const afterUpload = await snapshot({
    uploadDirectory: environment.uploadDirectory,
    manifest,
    managed,
  });
  assertUnchanged("Outsider upload rejection", before, afterUpload);

  console.log(JSON.stringify({
    runId,
    databaseName,
    baseUrl: BASE_URL,
    outsiderId: managed.outsider.id,
    target: {
      supportId: targetAttachment.supportId,
      attachmentId: targetAttachment.id,
      ownerIsPrimaryUser: true,
    },
    results: [
      {
        id: "T50-45-08-OUTSIDER-DOWNLOAD",
        method: "GET",
        actualStatus: downloadResponse.status,
        actualCode: downloadBody.error.code,
        snapshotUnchanged: true,
        result: "PASS",
      },
      {
        id: "T50-T10-OUTSIDER-UPLOAD",
        method: "POST",
        actualStatus: uploadResponse.status,
        actualCode: uploadBody.error.code,
        snapshotUnchanged: true,
        result: "PASS",
      },
    ],
    snapshot: {
      counts: before.counts,
      outsiderData: before.outsiderData,
      physicalFileCount: before.physicalFileCount,
      physicalSetSha256: before.physicalSetSha256,
      attachmentFiles: before.attachmentFiles.map(({ id, bytes, sha256: hash }) => ({
        id,
        bytes,
        sha256: hash,
      })),
      afterDownloadMatches: true,
      afterUploadMatches: true,
    },
    summary: { pass: 2, fail: 0 },
  }, null, 2));
};

run()
  .catch((error) => {
    console.error("T50 B5.2B outsider authorization test aborted:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
