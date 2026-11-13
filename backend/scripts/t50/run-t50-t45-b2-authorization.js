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
const SENSITIVE_KEY_PATTERN = /^(ND_MAT_KHAU_HASH|TEP_DUONG_DAN|password|accessToken|token|secret)$/i;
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
    throw new Error(`This B2 test is scoped only to ${EXPECTED_RUN_ID}`);
  }
  return runId;
};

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
    if (!entry.isFile()) throw new Error("Unexpected non-file entry in T50 upload directory");
    const stats = await fs.stat(path.join(uploadDirectory, entry.name));
    files.push({ name: entry.name, size: stats.size });
  }
  return files.sort((left, right) => left.name.localeCompare(right.name));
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

const findSensitiveKeys = (value, currentPath = "$", matches = []) => {
  if (Array.isArray(value)) {
    value.forEach((item, index) => findSensitiveKeys(item, `${currentPath}[${index}]`, matches));
    return matches;
  }
  if (!value || typeof value !== "object") return matches;
  for (const [key, nestedValue] of Object.entries(value)) {
    const nextPath = `${currentPath}.${key}`;
    if (SENSITIVE_KEY_PATTERN.test(key)) matches.push(nextPath);
    findSensitiveKeys(nestedValue, nextPath, matches);
  }
  return matches;
};

const get = (pathName, token) => {
  const headers = token ? { authorization: `Bearer ${token}` } : undefined;
  return fetch(`${BASE_URL}${pathName}`, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(10_000),
  });
};

const pushErrorContractResult = async (
  results,
  { id, request, expectedStatus, expectedCode },
) => {
  const response = await request();
  const body = await readJsonResponse(response);
  const validContract = body?.success === false
    && body?.error?.code === expectedCode
    && typeof body?.error?.message === "string"
    && body.error.message.length > 0;
  const passed = response.status === expectedStatus && validContract;
  results.push({
    id,
    method: "GET",
    actualStatus: response.status,
    actualCode: body?.error?.code ?? null,
    errorContractValid: validContract,
    result: passed ? "PASS" : "FAIL",
  });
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
  if (manifest.accounts?.outsider || manifest.pendingOutsider) {
    throw new Error("Historical B2 is scoped to the two-account baseline; do not run it after outsider staging");
  }
  if (manifest.supportRequestIds.length !== 6
      || manifest.attachmentIds.length !== 7
      || manifest.historyIds.length !== 4) {
    throw new Error("Manifest counts do not match the approved B2 baseline");
  }

  const baseline = {
    database: await snapshotDatabase(),
    uploads: await snapshotUploads(environment.uploadDirectory),
  };
  const expectedCounts = {
    users: 2,
    supportRequests: 6,
    attachments: 7,
    historyEntries: 4,
  };
  if (JSON.stringify(baseline.database) !== JSON.stringify(expectedCounts)
      || baseline.uploads.length !== 7) {
    throw new Error("Database or upload baseline does not match the approved B2 scope");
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
  await pushErrorContractResult(results, {
    id: "T50-45-01-GUEST",
    expectedStatus: 401,
    expectedCode: "AUTH_TOKEN_MISSING",
    request: () => get("/api/admin/support"),
  });
  await pushErrorContractResult(results, {
    id: "T50-45-01-INVALID-JWT",
    expectedStatus: 401,
    expectedCode: "AUTH_TOKEN_INVALID",
    request: () => get("/api/admin/support", "not-a-valid-jwt"),
  });
  await pushErrorContractResult(results, {
    id: "T50-45-01-USER",
    expectedStatus: 403,
    expectedCode: "AUTH_ADMIN_REQUIRED",
    request: () => get("/api/admin/support", userLogin.accessToken),
  });

  const adminListResponse = await get(
    "/api/admin/support?page=1&pageSize=10",
    adminLogin.accessToken,
  );
  const adminListBody = await readJsonResponse(adminListResponse);
  const listSensitiveKeys = findSensitiveKeys(adminListBody);
  const listRequests = adminListBody?.data?.supportRequests;
  const listPassed = adminListResponse.status === 200
    && adminListBody?.success === true
    && Array.isArray(listRequests)
    && listRequests.length === 6
    && Number(adminListBody?.data?.pagination?.total) === 6
    && listSensitiveKeys.length === 0;
  results.push({
    id: "T50-45-01-ADMIN-LIST",
    method: "GET",
    actualStatus: adminListResponse.status,
    actualCode: null,
    success: adminListBody?.success === true,
    returnedCount: Array.isArray(listRequests) ? listRequests.length : null,
    paginationTotal: Number(adminListBody?.data?.pagination?.total),
    sensitiveKeyCount: listSensitiveKeys.length,
    result: listPassed ? "PASS" : "FAIL",
  });

  const supportRequestId = manifest.supportRequestIds[0];
  const adminDetailResponse = await get(
    `/api/admin/support/${encodeURIComponent(supportRequestId)}`,
    adminLogin.accessToken,
  );
  const adminDetailBody = await readJsonResponse(adminDetailResponse);
  const detailSensitiveKeys = findSensitiveKeys(adminDetailBody);
  const detail = adminDetailBody?.data?.supportRequest;
  const serializedDetail = JSON.stringify(adminDetailBody);
  const exposesPhysicalUploadPath = serializedDetail.includes(environment.uploadDirectory)
    || serializedDetail.includes("uploads/t50-support-attachments");
  const detailPassed = adminDetailResponse.status === 200
    && adminDetailBody?.success === true
    && detail?.YCHT_MA === supportRequestId
    && Array.isArray(detail?.attachments)
    && Array.isArray(detail?.history)
    && detailSensitiveKeys.length === 0
    && !exposesPhysicalUploadPath;
  results.push({
    id: "T50-45-01-ADMIN-DETAIL-SAFETY",
    method: "GET",
    actualStatus: adminDetailResponse.status,
    actualCode: null,
    success: adminDetailBody?.success === true,
    supportRequestIdMatches: detail?.YCHT_MA === supportRequestId,
    sensitiveKeyCount: detailSensitiveKeys.length,
    exposesPhysicalUploadPath,
    result: detailPassed ? "PASS" : "FAIL",
  });

  const after = {
    database: await snapshotDatabase(),
    uploads: await snapshotUploads(environment.uploadDirectory),
  };
  const databaseUnchanged = JSON.stringify(after.database) === JSON.stringify(baseline.database);
  const uploadsUnchanged = JSON.stringify(after.uploads) === JSON.stringify(baseline.uploads);
  if (!databaseUnchanged || !uploadsUnchanged) {
    throw new Error("B2 GET-only test changed database counts or upload files");
  }

  const failed = results.filter((result) => result.result === "FAIL");
  console.log(JSON.stringify({
    runId,
    baseUrl: BASE_URL,
    databaseName,
    requestsUsedOnlyGet: true,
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
    console.error("T50 T45 B2 authorization test aborted:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
