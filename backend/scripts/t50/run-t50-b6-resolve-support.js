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
const TARGET_SUPPORT_ID = "63785b86-11a8-4c4c-9a20-c53fce3862aa";
const EXPECTED_PORT = 3001;
const BASE_URL = `http://127.0.0.1:${EXPECTED_PORT}`;
const CONTENT = `[T50 ${EXPECTED_RUN_ID}] Đã xử lý yêu cầu kiểm thử tự động B6.`;

const getRunId = () => {
  const argument = process.argv.slice(2).find((item) => item.startsWith("--run-id="));
  const runId = assertRunId(argument?.slice("--run-id=".length));
  if (runId !== EXPECTED_RUN_ID) throw new Error(`This B6 test is scoped only to ${EXPECTED_RUN_ID}`);
  return runId;
};

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");

const fileSnapshot = async (uploadDirectory) => {
  const [rows] = await db.execute(
    "SELECT TEP_MA, TEP_DUONG_DAN, TEP_DUNG_LUONG FROM TEP_DINH_KEM ORDER BY TEP_MA",
  );
  const entries = await fs.readdir(uploadDirectory, { withFileTypes: true });
  if (entries.some((entry) => !entry.isFile() || entry.isSymbolicLink())) {
    throw new Error("Unexpected non-file entry in the T50 upload directory");
  }
  const physicalNames = entries.map((entry) => entry.name).sort();
  const databaseNames = rows.map((row) => row.TEP_DUONG_DAN).sort();
  if (JSON.stringify(physicalNames) !== JSON.stringify(databaseNames)) {
    throw new Error("Physical files do not match attachment metadata");
  }
  const files = [];
  for (const row of rows) {
    const buffer = await attachmentStorage.read(row.TEP_DUONG_DAN);
    if (buffer.length !== Number(row.TEP_DUNG_LUONG)) throw new Error("Attachment size mismatch");
    files.push({ id: row.TEP_MA, bytes: buffer.length, sha256: sha256(buffer) });
  }
  return files;
};

const readJsonResponse = async (response) => {
  const body = await response.json().catch(() => null);
  if (!body) throw new Error(`HTTP ${response.status} returned non-JSON data`);
  return body;
};

const run = async () => {
  const runId = getRunId();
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
      || manifest.pendingOutsider
      || !manifest.supportRequestIds.includes(TARGET_SUPPORT_ID)) {
    throw new Error("Manifest identity, status, or target support mismatch");
  }
  const managed = getManagedAccounts(manifest);
  if (!managed.outsider) throw new Error("B6 requires the managed outsider baseline");
  assertManagedCredentials(credentials, managed);

  const [countRows] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM NGUOI_DUNG) AS accounts,
      (SELECT COUNT(*) FROM YEU_CAU_HT) AS supports,
      (SELECT COUNT(*) FROM TEP_DINH_KEM) AS attachments,
      (SELECT COUNT(*) FROM LICH_SU_HT) AS histories
  `);
  const beforeCounts = Object.fromEntries(
    Object.entries(countRows[0]).map(([key, value]) => [key, Number(value)]),
  );
  if (JSON.stringify(beforeCounts) !== JSON.stringify({
    accounts: 3, supports: 6, attachments: 7, histories: 4,
  })) {
    throw new Error("B6 resolve baseline counts do not match 3/6/7/4");
  }

  const [targetRows] = await db.execute(
    `SELECT request.YCHT_MA,
            request.ND_MA,
            request.YCHT_TRANG_THAI,
            COUNT(DISTINCT attachment.TEP_MA) AS attachmentCount,
            COUNT(DISTINCT history.LSHT_MA) AS historyCount
       FROM YEU_CAU_HT request
       LEFT JOIN TEP_DINH_KEM attachment ON attachment.YCHT_MA = request.YCHT_MA
       LEFT JOIN LICH_SU_HT history ON history.YCHT_MA = request.YCHT_MA
      WHERE request.YCHT_MA = ?
      GROUP BY request.YCHT_MA, request.ND_MA, request.YCHT_TRANG_THAI`,
    [TARGET_SUPPORT_ID],
  );
  const targetBefore = targetRows[0];
  if (!targetBefore
      || targetBefore.ND_MA !== managed.user.id
      || targetBefore.YCHT_TRANG_THAI !== "CHO_XU_LY"
      || Number(targetBefore.attachmentCount) !== 0
      || Number(targetBefore.historyCount) !== 0) {
    throw new Error("Target support is not the approved isolated CHO_XU_LY request");
  }
  const filesBefore = await fileSnapshot(environment.uploadDirectory);

  const authService = createAuthService();
  const adminLogin = await authService.login({
    email: credentials.admin.email,
    matKhau: credentials.admin.password,
  });
  if (adminLogin.user.ND_MA !== managed.admin.id || adminLogin.user.ND_VAI_TRO !== "ADMIN") {
    throw new Error("ADMIN fixture authentication identity mismatch");
  }

  const patchResponse = await fetch(
    `${BASE_URL}/api/admin/support/${encodeURIComponent(TARGET_SUPPORT_ID)}`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${adminLogin.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ trangThai: "DA_XU_LY", noiDung: CONTENT }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  const patchBody = await readJsonResponse(patchResponse);
  if (patchResponse.status !== 200
      || patchBody?.success !== true
      || patchBody?.data?.supportRequest?.YCHT_MA !== TARGET_SUPPORT_ID
      || patchBody?.data?.supportRequest?.YCHT_TRANG_THAI !== "DA_XU_LY"
      || !patchBody?.data?.historyEntry?.LSHT_MA) {
    throw new Error(`PATCH resolve failed with HTTP ${patchResponse.status}`);
  }
  const historyId = patchBody.data.historyEntry.LSHT_MA;

  const [verifiedRows] = await db.execute(
    `SELECT request.YCHT_TRANG_THAI,
            history.LSHT_MA,
            history.ND_MA,
            history.LSHT_LOAI_THAO_TAC,
            history.LSHT_TRANG_THAI_CU,
            history.LSHT_TRANG_THAI_MOI,
            history.LSHT_NOI_DUNG
       FROM YEU_CAU_HT request
       JOIN LICH_SU_HT history ON history.YCHT_MA = request.YCHT_MA
      WHERE request.YCHT_MA = ? AND history.LSHT_MA = ?`,
    [TARGET_SUPPORT_ID, historyId],
  );
  const verified = verifiedRows[0];
  if (!verified
      || verified.YCHT_TRANG_THAI !== "DA_XU_LY"
      || verified.ND_MA !== managed.admin.id
      || verified.LSHT_LOAI_THAO_TAC !== "CAP_NHAT_TRANG_THAI"
      || verified.LSHT_TRANG_THAI_CU !== "CHO_XU_LY"
      || verified.LSHT_TRANG_THAI_MOI !== "DA_XU_LY"
      || verified.LSHT_NOI_DUNG !== CONTENT) {
    throw new Error("Resolved support or history verification failed");
  }

  const detailResponse = await fetch(
    `${BASE_URL}/api/admin/support/${encodeURIComponent(TARGET_SUPPORT_ID)}`,
    { headers: { authorization: `Bearer ${adminLogin.accessToken}` } },
  );
  const detailBody = await readJsonResponse(detailResponse);
  const detailHistory = detailBody?.data?.supportRequest?.history;
  if (detailResponse.status !== 200
      || detailBody?.data?.supportRequest?.YCHT_TRANG_THAI !== "DA_XU_LY"
      || !Array.isArray(detailHistory)
      || !detailHistory.some((entry) => entry.LSHT_MA === historyId
        && entry.LSHT_NOI_DUNG === CONTENT)) {
    throw new Error("Admin detail timeline does not contain the new history entry");
  }

  const filterResponse = await fetch(
    `${BASE_URL}/api/admin/support?page=1&pageSize=100&status=DA_XU_LY`,
    { headers: { authorization: `Bearer ${adminLogin.accessToken}` } },
  );
  const filterBody = await readJsonResponse(filterResponse);
  if (filterResponse.status !== 200
      || !filterBody?.data?.supportRequests?.some((item) => item.YCHT_MA === TARGET_SUPPORT_ID)) {
    throw new Error("DA_XU_LY filter does not return the resolved support");
  }

  const [afterRows] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM NGUOI_DUNG) AS accounts,
      (SELECT COUNT(*) FROM YEU_CAU_HT) AS supports,
      (SELECT COUNT(*) FROM TEP_DINH_KEM) AS attachments,
      (SELECT COUNT(*) FROM LICH_SU_HT) AS histories
  `);
  const afterCounts = Object.fromEntries(
    Object.entries(afterRows[0]).map(([key, value]) => [key, Number(value)]),
  );
  const filesAfter = await fileSnapshot(environment.uploadDirectory);
  if (JSON.stringify(afterCounts) !== JSON.stringify({
    accounts: 3, supports: 6, attachments: 7, histories: 5,
  }) || JSON.stringify(filesAfter) !== JSON.stringify(filesBefore)) {
    throw new Error("Unexpected database or physical-file change after T50-45-11 PATCH");
  }

  console.log(JSON.stringify({
    runId,
    databaseName,
    targetSupportId: TARGET_SUPPORT_ID,
    historyId,
    patch: { status: patchResponse.status, newStatus: "DA_XU_LY" },
    databaseVerification: {
      oldStatus: "CHO_XU_LY",
      newStatus: verified.YCHT_TRANG_THAI,
      historyAction: verified.LSHT_LOAI_THAO_TAC,
      historyContentMatches: true,
      adminMatchesManifest: true,
      detailTimelineContainsEntry: true,
      statusFilterContainsSupport: true,
    },
    snapshot: {
      before: beforeCounts,
      after: afterCounts,
      physicalFileCount: filesAfter.length,
      physicalFilesUnchanged: true,
    },
    result: "PASS",
  }, null, 2));
};

run()
  .catch((error) => {
    console.error("T50 B6 resolve support test aborted:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
