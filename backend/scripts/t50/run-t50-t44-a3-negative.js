const fs = require("node:fs/promises");
const path = require("node:path");
require("dotenv").config();

const db = require("../../config/db");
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
const SUPPORT_COUNTS_SQL = `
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
    throw new Error(`This A3 test is scoped only to ${EXPECTED_RUN_ID}`);
  }
  return runId;
};

const readResponseBody = async (response) => {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { nonJsonBody: true };
  }
};

const snapshotDatabase = async () => {
  const [rows] = await db.query(SUPPORT_COUNTS_SQL);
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

const assertSnapshotUnchanged = async (label, baseline, uploadDirectory) => {
  const currentDatabase = await snapshotDatabase();
  const currentUploads = await snapshotUploads(uploadDirectory);
  if (JSON.stringify(currentDatabase) !== JSON.stringify(baseline.database)) {
    throw new Error(`${label}: database counts changed unexpectedly`);
  }
  if (JSON.stringify(currentUploads) !== JSON.stringify(baseline.uploads)) {
    throw new Error(`${label}: upload directory changed unexpectedly`);
  }
  return {
    group: label,
    databaseCounts: currentDatabase,
    uploadFileCount: currentUploads.length,
    unchanged: true,
  };
};

const login = async (credentials, expectedAccount) => {
  const response = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: credentials.email, matKhau: credentials.password }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await readResponseBody(response);
  if (response.status !== 200
      || body?.data?.user?.ND_MA !== expectedAccount.id
      || body?.data?.user?.ND_VAI_TRO !== expectedAccount.role
      || !body?.data?.accessToken) {
    throw new Error(`Fixture login failed for ${expectedAccount.role}`);
  }
  return body.data.accessToken;
};

const jsonPost = (token, body) => {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(`${BASE_URL}/api/support`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
};

const uploadPost = (token, supportRequestId, buffer, fileName, mimeType) => {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mimeType }), fileName);
  return fetch(`${BASE_URL}/api/support/${encodeURIComponent(supportRequestId)}/attachments`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
};

const runRejectedCase = async (results, definition) => {
  const response = await definition.request();
  const body = await readResponseBody(response);
  const errorCode = body?.error?.code ?? null;

  if (response.status >= 200 && response.status < 300) {
    const acceptedId = body?.data?.supportRequest?.YCHT_MA
      || body?.data?.attachment?.TEP_MA
      || null;
    throw new Error(
      `${definition.id}: request was unexpectedly accepted (${response.status})`
      + (acceptedId ? `, created ID ${acceptedId}` : ""),
    );
  }

  const passed = response.status === definition.expectedStatus
    && errorCode === definition.expectedCode;
  results.push({
    id: definition.id,
    expectedStatus: definition.expectedStatus,
    expectedCode: definition.expectedCode,
    actualStatus: response.status,
    actualCode: errorCode,
    result: passed ? "PASS" : "FAIL",
  });
};

const verifyManifestOwnership = async (manifest) => {
  const userId = manifest.accounts.user.id;
  const supportIds = [...manifest.supportRequestIds].sort();
  const attachmentIds = [...manifest.attachmentIds].sort();
  const historyIds = [...manifest.historyIds].sort();

  const [supportRows] = await db.execute(
    "SELECT YCHT_MA, ND_MA FROM YEU_CAU_HT ORDER BY YCHT_MA",
  );
  const [attachmentRows] = await db.execute(
    "SELECT TEP_MA, YCHT_MA FROM TEP_DINH_KEM ORDER BY TEP_MA",
  );
  const [historyRows] = await db.execute(
    "SELECT LSHT_MA, YCHT_MA, ND_MA FROM LICH_SU_HT ORDER BY LSHT_MA",
  );

  const actualSupportIds = supportRows.map((row) => row.YCHT_MA).sort();
  const actualAttachmentIds = attachmentRows.map((row) => row.TEP_MA).sort();
  const actualHistoryIds = historyRows.map((row) => row.LSHT_MA).sort();
  if (JSON.stringify(actualSupportIds) !== JSON.stringify(supportIds)
      || JSON.stringify(actualAttachmentIds) !== JSON.stringify(attachmentIds)
      || JSON.stringify(actualHistoryIds) !== JSON.stringify(historyIds)) {
    throw new Error("Manifest IDs do not exactly match T50 business records");
  }
  if (supportRows.some((row) => row.ND_MA !== userId)) {
    throw new Error("A support request is not owned by the fixture USER");
  }
  if (attachmentRows.some((row) => !supportIds.includes(row.YCHT_MA))) {
    throw new Error("An attachment is outside the manifest support request scope");
  }
  if (historyRows.some((row) => !supportIds.includes(row.YCHT_MA))) {
    throw new Error("A history entry is outside the manifest support request scope");
  }

  const [requestCounts] = await db.execute(
    `SELECT y.YCHT_MA, COUNT(t.TEP_MA) AS attachmentCount
       FROM YEU_CAU_HT y
       LEFT JOIN TEP_DINH_KEM t ON t.YCHT_MA = y.YCHT_MA
      GROUP BY y.YCHT_MA
      ORDER BY y.YCHT_MA`,
  );
  const requestBelowLimit = requestCounts.find((row) => Number(row.attachmentCount) < 3);
  const requestAtLimit = requestCounts.find((row) => Number(row.attachmentCount) === 3);
  if (!requestBelowLimit || !requestAtLimit) {
    throw new Error("A3 requires one request below the limit and one request at exactly 3 files");
  }
  return {
    requestBelowLimit: requestBelowLimit.YCHT_MA,
    requestAtLimit: requestAtLimit.YCHT_MA,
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
    throw new Error("RUN_ID, database, or manifest status mismatch");
  }

  const healthResponse = await fetch(`${BASE_URL}/api/health`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (healthResponse.status !== 200) throw new Error("Backend test health check failed");

  const selectedRequests = await verifyManifestOwnership(manifest);
  const baseline = {
    database: await snapshotDatabase(),
    uploads: await snapshotUploads(environment.uploadDirectory),
  };
  const userToken = await login(credentials.user, manifest.accounts.user);
  const adminToken = await login(credentials.admin, manifest.accounts.admin);
  const validBody = {
    tieuDe: "T50 A3 request expected to be rejected",
    noiDung: "This valid body is used only for authorization rejection checks.",
  };
  const results = [];
  const groupChecks = [];

  await runRejectedCase(results, {
    id: "T50-44-03-ADMIN-FORBIDDEN",
    expectedStatus: 403,
    expectedCode: "AUTH_USER_REQUIRED",
    request: () => jsonPost(adminToken, validBody),
  });
  await runRejectedCase(results, {
    id: "T50-44-A3-GUEST-MISSING-TOKEN",
    expectedStatus: 401,
    expectedCode: "AUTH_TOKEN_MISSING",
    request: () => jsonPost(null, validBody),
  });
  await runRejectedCase(results, {
    id: "T50-44-A3-INVALID-JWT",
    expectedStatus: 401,
    expectedCode: "AUTH_TOKEN_INVALID",
    request: () => jsonPost("not-a-valid-jwt", validBody),
  });
  groupChecks.push(await assertSnapshotUnchanged("authorization", baseline, environment.uploadDirectory));

  const validationCases = [
    {
      id: "T50-44-04-TITLE-4",
      body: { tieuDe: "abcd", noiDung: "Valid support request content." },
    },
    {
      id: "T50-44-04-TITLE-201",
      body: { tieuDe: "a".repeat(201), noiDung: "Valid support request content." },
    },
    {
      id: "T50-44-05-CONTENT-9",
      body: { tieuDe: "Valid title", noiDung: "123456789" },
    },
    {
      id: "T50-44-05-CONTENT-1001",
      body: { tieuDe: "Valid title", noiDung: "a".repeat(1001) },
    },
    {
      id: "T50-44-11-FORGED-ND-MA",
      body: {
        ...validBody,
        ND_MA: "00000000-0000-4000-8000-000000000001",
      },
    },
    {
      id: "T50-44-11-CLIENT-STATUS",
      body: { ...validBody, trangThai: "DA_XU_LY" },
    },
  ];
  for (const testCase of validationCases) {
    await runRejectedCase(results, {
      id: testCase.id,
      expectedStatus: 400,
      expectedCode: "VALIDATION_ERROR",
      request: () => jsonPost(userToken, testCase.body),
    });
  }
  groupChecks.push(await assertSnapshotUnchanged("support-validation", baseline, environment.uploadDirectory));

  await runRejectedCase(results, {
    id: "T50-44-08-INVALID-PDF-MAGIC",
    expectedStatus: 400,
    expectedCode: "ATTACHMENT_TYPE_INVALID",
    request: () => uploadPost(
      userToken,
      selectedRequests.requestBelowLimit,
      Buffer.from("This is not a real PDF."),
      "t50-invalid-magic.pdf",
      "application/pdf",
    ),
  });
  const oversizedPdf = Buffer.alloc((5 * 1024 * 1024) + 1, 0x20);
  Buffer.from("%PDF-1.4\n").copy(oversizedPdf, 0);
  await runRejectedCase(results, {
    id: "T50-44-09-OVER-5-MIB",
    expectedStatus: 413,
    expectedCode: "ATTACHMENT_TOO_LARGE",
    request: () => uploadPost(
      userToken,
      selectedRequests.requestBelowLimit,
      oversizedPdf,
      "t50-over-5mib.pdf",
      "application/pdf",
    ),
  });
  await runRejectedCase(results, {
    id: "T50-44-10-FOURTH-FILE",
    expectedStatus: 409,
    expectedCode: "ATTACHMENT_LIMIT_EXCEEDED",
    request: () => uploadPost(
      userToken,
      selectedRequests.requestAtLimit,
      Buffer.from("%PDF-1.4\nT50 limit check\n"),
      "t50-fourth-file.pdf",
      "application/pdf",
    ),
  });
  groupChecks.push(await assertSnapshotUnchanged("attachment-validation", baseline, environment.uploadDirectory));

  const failed = results.filter((result) => result.result === "FAIL");
  console.log(JSON.stringify({
    runId,
    baseUrl: BASE_URL,
    databaseName,
    baseline: {
      databaseCounts: baseline.database,
      uploadFileCount: baseline.uploads.length,
    },
    results,
    blocked: [{
      id: "T50-44-A3-OUTSIDER-OWNERSHIP",
      reason: "No second USER fixture exists in the active manifest",
    }],
    groupChecks,
    summary: {
      pass: results.length - failed.length,
      fail: failed.length,
      blocked: 1,
    },
  }, null, 2));

  if (failed.length > 0) process.exitCode = 1;
};

run()
  .catch((error) => {
    console.error("T50 T44 A3 negative test aborted:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
