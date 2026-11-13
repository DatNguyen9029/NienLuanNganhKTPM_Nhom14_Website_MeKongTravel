const fs = require("node:fs/promises");
const path = require("node:path");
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

const EXPECTED_RUN_ID = "t50-20261103t065352z-e392ef26";
const EXPECTED_PORT = 3001;
const BASE_URL = `http://127.0.0.1:${EXPECTED_PORT}`;
const EXPECTED_DATABASE_COUNTS = Object.freeze({
  users: 2,
  supportRequests: 6,
  attachments: 7,
  historyEntries: 4,
});
const DATABASE_COUNTS_SQL = `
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
    throw new Error(`This B3 test is scoped only to ${EXPECTED_RUN_ID}`);
  }
  return runId;
};

const snapshotDatabaseCounts = async () => {
  const [rows] = await db.query(DATABASE_COUNTS_SQL);
  return Object.fromEntries(
    Object.entries(rows[0]).map(([key, value]) => [key, Number(value)]),
  );
};

const snapshotUploads = async (uploadDirectory) => {
  const entries = await fs.readdir(uploadDirectory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) throw new Error("Unexpected non-file entry in T50 upload directory");
    const stats = await fs.stat(path.join(uploadDirectory, entry.name));
    files.push({ name: entry.name, size: stats.size });
  }
  return files.sort((left, right) => left.name.localeCompare(right.name));
};

const snapshotTarget = async (targetId) => {
  const [targetRows] = await db.execute(
    `SELECT request.YCHT_MA,
            request.YCHT_TRANG_THAI,
            COUNT(history.LSHT_MA) AS targetHistoryCount
       FROM YEU_CAU_HT request
       LEFT JOIN LICH_SU_HT history ON history.YCHT_MA = request.YCHT_MA
      WHERE request.YCHT_MA = ?
      GROUP BY request.YCHT_MA, request.YCHT_TRANG_THAI`,
    [targetId],
  );
  if (!targetRows[0]) throw new Error("Selected support request no longer exists");
  const [historyRows] = await db.query("SELECT COUNT(*) AS totalHistory FROM LICH_SU_HT");
  return {
    supportRequestId: targetRows[0].YCHT_MA,
    status: targetRows[0].YCHT_TRANG_THAI,
    targetHistoryCount: Number(targetRows[0].targetHistoryCount),
    totalHistory: Number(historyRows[0].totalHistory),
  };
};

const readJsonResponse = async (response) => {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { nonJsonBody: true };
  }
};

const patchReject = (targetId, token, payload) => fetch(
  `${BASE_URL}/api/admin/support/${encodeURIComponent(targetId)}`,
  {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  },
);

const snapshotsEqual = (left, right) => JSON.stringify(left) === JSON.stringify(right);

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
    throw new Error("RUN_ID, database, or manifest status mismatch");
  }
  if (manifest.accounts?.outsider || manifest.pendingOutsider) {
    throw new Error("Historical B3 is scoped to the two-account baseline; do not run it after outsider staging");
  }
  if (manifest.supportRequestIds.length !== 6
      || manifest.attachmentIds.length !== 7
      || manifest.historyIds.length !== 4) {
    throw new Error("Manifest counts do not match the approved B3 baseline");
  }

  const placeholders = manifest.supportRequestIds.map(() => "?").join(", ");
  const [targetRows] = await db.execute(
    `SELECT request.YCHT_MA,
            request.YCHT_TRANG_THAI,
            COUNT(history.LSHT_MA) AS targetHistoryCount
       FROM YEU_CAU_HT request
       LEFT JOIN LICH_SU_HT history ON history.YCHT_MA = request.YCHT_MA
      WHERE request.YCHT_MA IN (${placeholders})
        AND request.ND_MA = ?
        AND request.YCHT_TRANG_THAI = ?
      GROUP BY request.YCHT_MA, request.YCHT_TRANG_THAI
      ORDER BY targetHistoryCount ASC, request.YCHT_MA ASC`,
    [...manifest.supportRequestIds, manifest.accounts.user.id, "CHO_XU_LY"],
  );
  const selectedTarget = targetRows[0];
  if (!selectedTarget) throw new Error("No eligible CHO_XU_LY target exists in the manifest");

  const baseline = {
    target: await snapshotTarget(selectedTarget.YCHT_MA),
    database: await snapshotDatabaseCounts(),
    uploads: await snapshotUploads(environment.uploadDirectory),
  };
  if (baseline.target.status !== "CHO_XU_LY"
      || !snapshotsEqual(baseline.database, EXPECTED_DATABASE_COUNTS)
      || baseline.uploads.length !== 7) {
    throw new Error("Target, database, or upload baseline is not safe for B3");
  }

  const authService = createAuthService();
  const adminLogin = await authService.login({
    email: credentials.admin.email,
    matKhau: credentials.admin.password,
  });
  if (adminLogin.user.ND_MA !== manifest.accounts.admin.id
      || adminLogin.user.ND_VAI_TRO !== "ADMIN") {
    throw new Error("ADMIN fixture authentication identity mismatch");
  }

  const healthResponse = await fetch(`${BASE_URL}/api/health`, {
    method: "GET",
    signal: AbortSignal.timeout(10_000),
  });
  if (healthResponse.status !== 200) throw new Error("Backend test health check failed");

  const definitions = [
    {
      id: "T50-45-13-MISSING-CONTENT",
      payload: { trangThai: "TU_CHOI" },
    },
    {
      id: "T50-45-13-EMPTY-CONTENT",
      payload: { trangThai: "TU_CHOI", noiDung: "" },
    },
    {
      id: "T50-45-13-SPACES-ONLY",
      payload: { trangThai: "TU_CHOI", noiDung: "     " },
    },
    {
      id: "T50-45-13-MIXED-WHITESPACE",
      payload: { trangThai: "TU_CHOI", noiDung: " \t\r\n " },
    },
  ];
  const results = [];
  for (const definition of definitions) {
    const before = await snapshotTarget(selectedTarget.YCHT_MA);
    if (!snapshotsEqual(before, baseline.target)) {
      throw new Error(`${definition.id}: target changed before request; B3 aborted`);
    }

    const response = await patchReject(
      selectedTarget.YCHT_MA,
      adminLogin.accessToken,
      definition.payload,
    );
    const body = await readJsonResponse(response);
    const after = await snapshotTarget(selectedTarget.YCHT_MA);
    const databaseAfter = await snapshotDatabaseCounts();
    const uploadsAfter = await snapshotUploads(environment.uploadDirectory);
    const dataUnchanged = snapshotsEqual(after, before)
      && snapshotsEqual(databaseAfter, baseline.database)
      && snapshotsEqual(uploadsAfter, baseline.uploads);
    const errorContractValid = body?.success === false
      && body?.error?.code === "VALIDATION_ERROR"
      && typeof body?.error?.message === "string"
      && body.error.message.length > 0;
    const passed = response.status === 400 && errorContractValid && dataUnchanged;

    results.push({
      id: definition.id,
      method: "PATCH",
      actualStatus: response.status,
      actualCode: body?.error?.code ?? null,
      errorContractValid,
      before,
      after,
      dataUnchanged,
      result: passed ? "PASS" : "FAIL",
    });

    if (response.status >= 200 && response.status < 300) {
      throw new Error(`${definition.id}: request was unexpectedly accepted; B3 stopped`);
    }
    if (!dataUnchanged) {
      throw new Error(`${definition.id}: data changed unexpectedly; B3 stopped`);
    }
  }

  const finalSnapshot = {
    target: await snapshotTarget(selectedTarget.YCHT_MA),
    database: await snapshotDatabaseCounts(),
    uploads: await snapshotUploads(environment.uploadDirectory),
  };
  const finalUnchanged = snapshotsEqual(finalSnapshot, baseline);
  if (!finalUnchanged) throw new Error("Final B3 snapshot does not match baseline");

  const failed = results.filter((result) => result.result === "FAIL");
  console.log(JSON.stringify({
    runId,
    baseUrl: BASE_URL,
    databaseName,
    target: {
      id: selectedTarget.YCHT_MA,
      initialStatus: baseline.target.status,
    },
    results,
    snapshot: {
      before: {
        target: baseline.target,
        databaseCounts: baseline.database,
        uploadFileCount: baseline.uploads.length,
      },
      after: {
        target: finalSnapshot.target,
        databaseCounts: finalSnapshot.database,
        uploadFileCount: finalSnapshot.uploads.length,
      },
      unchanged: finalUnchanged,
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
    console.error("T50 T45 B3 reject validation test aborted:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
