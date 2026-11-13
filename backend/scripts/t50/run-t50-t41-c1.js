const crypto = require("node:crypto");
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
  decryptLocalCredentials,
  getRunPaths,
  readJson,
} = require("./t50-run-files");
const { getManagedAccounts } = require("./t50-fixture-accounts");

const RUN_ID = "t50-20261103t065352z-e392ef26";
const BASE_URL = "http://127.0.0.1:3001";
const SAFE_USER_FIELDS = [
  "ND_MA", "ND_HO_TEN", "ND_EMAIL", "ND_VAI_TRO", "ND_TRANG_THAI",
  "ND_NGAY_TAO", "ND_NGAY_CAP_NHAT",
].sort();

const parseRunId = () => {
  const value = process.argv.slice(2).find((item) => item.startsWith("--run-id="))?.slice(9);
  const runId = assertRunId(value);
  if (runId !== RUN_ID) throw new Error("C1 is scoped to the approved RUN_ID only");
  return runId;
};

const readBody = async (response) => {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return { nonJsonBody: true }; }
};

const request = async (method, route, { token, body } = {}) => {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) headers["content-type"] = "application/json";
  const response = await fetch(`${BASE_URL}${route}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  return { status: response.status, body: await readBody(response) };
};

const login = async (credentials, expectedAccount) => {
  const result = await request("POST", "/api/auth/login", {
    body: { email: credentials.email, matKhau: credentials.password },
  });
  if (result.status !== 200 || result.body?.data?.user?.ND_MA !== expectedAccount.id
      || !result.body?.data?.accessToken) {
    throw new Error(`Fixture ${expectedAccount.role} login failed`);
  }
  return result.body.data.accessToken;
};

const snapshotDatabase = async () => {
  const [rows] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM NGUOI_DUNG) AS accounts,
      (SELECT COUNT(*) FROM YEU_CAU_HT) AS supports,
      (SELECT COUNT(*) FROM TEP_DINH_KEM) AS attachments,
      (SELECT COUNT(*) FROM LICH_SU_HT) AS histories
  `);
  return Object.fromEntries(Object.entries(rows[0]).map(([key, value]) => [key, Number(value)]));
};

const snapshotFiles = async (directory) => {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) throw new Error("Unexpected non-file upload entry");
    const buffer = await fs.readFile(path.join(directory, entry.name));
    files.push({
      name: entry.name,
      size: buffer.length,
      sha256: crypto.createHash("sha256").update(buffer).digest("hex"),
    });
  }
  return files.sort((left, right) => left.name.localeCompare(right.name));
};

const assertResult = (results, id, actual, expectedStatus, expectedCode = null) => {
  const actualCode = actual.body?.error?.code ?? null;
  const pass = actual.status === expectedStatus && (expectedCode == null || actualCode === expectedCode);
  results.push({ id, status: actual.status, code: actualCode, result: pass ? "PASS" : "FAIL" });
  if (!pass) throw new Error(`${id} expected ${expectedStatus}/${expectedCode || "any"}, got ${actual.status}/${actualCode || "NO_CODE"}`);
};

const assertSafeList = (payload, managedIds) => {
  if (!Array.isArray(payload?.users) || !payload?.pagination) throw new Error("Invalid users payload");
  for (const user of payload.users) {
    const fields = Object.keys(user).sort();
    if (JSON.stringify(fields) !== JSON.stringify(SAFE_USER_FIELDS)) {
      throw new Error("Admin users response contains missing or unsafe fields");
    }
    if (!managedIds.includes(user.ND_MA)) throw new Error("Response contains an unmanaged account");
  }
};

const run = async () => {
  const runId = parseRunId();
  if (Number(process.env.PORT) !== 3001) throw new Error("C1 requires Backend test port 3001");
  const environment = assertT50Environment();
  const uploadDirectory = await assertT50UploadPathSafety({ requireLeaf: true });
  const databaseName = await assertT50DatabaseConnection(db);
  const { manifestPath, credentialPath } = getRunPaths(runId);
  const [manifest, encrypted] = await Promise.all([readJson(manifestPath), readJson(credentialPath)]);
  const credentials = decryptLocalCredentials(encrypted);
  if (manifest.runId !== runId || manifest.databaseName !== databaseName
      || manifest.cleanup?.status !== "ACTIVE" || manifest.pendingOutsider
      || credentials.runId !== runId) {
    throw new Error("Manifest, credentials, database, or cleanup status mismatch");
  }
  const managed = getManagedAccounts(manifest);
  if (managed.all.length !== 3 || !managed.outsider) throw new Error("C1 expected exactly three managed accounts");
  const managedIds = managed.all.map((account) => account.id).sort();
  const [accountRows] = await db.query(
    `SELECT ND_MA, ND_HO_TEN, ND_EMAIL, ND_VAI_TRO, ND_TRANG_THAI
       FROM NGUOI_DUNG ORDER BY ND_MA`,
  );
  if (accountRows.length !== 3
      || JSON.stringify(accountRows.map((row) => row.ND_MA).sort()) !== JSON.stringify(managedIds)
      || accountRows.some((row) => row.ND_TRANG_THAI !== "HOAT_DONG")) {
    throw new Error("Account baseline is not the exact active three-account fixture");
  }
  const before = { database: await snapshotDatabase(), files: await snapshotFiles(uploadDirectory) };
  if (JSON.stringify(before.database) !== JSON.stringify({ accounts: 3, supports: 14, attachments: 8, histories: 5 })
      || before.files.length !== 8) {
    throw new Error("C1 database/file baseline differs from approved A4 state");
  }
  const health = await request("GET", "/api/health");
  if (health.status !== 200) throw new Error("Backend health check failed");
  const [adminToken, userToken] = await Promise.all([
    login(credentials.admin, managed.admin),
    login(credentials.user, managed.user),
  ]);
  const results = [];

  assertResult(results, "41-02-GUEST-LIST", await request("GET", "/api/admin/users"), 401, "AUTH_TOKEN_MISSING");
  assertResult(results, "41-02-INVALID-JWT-LIST", await request("GET", "/api/admin/users", { token: "invalid-jwt" }), 401, "AUTH_TOKEN_INVALID");
  assertResult(results, "41-02-USER-LIST", await request("GET", "/api/admin/users", { token: userToken }), 403, "AUTH_ADMIN_REQUIRED");

  const adminList = await request("GET", "/api/admin/users?page=1&pageSize=10", { token: adminToken });
  assertResult(results, "41-03-ADMIN-SAFE-LIST", adminList, 200);
  assertSafeList(adminList.body?.data, managedIds);
  if (adminList.body.data.pagination.total !== 3 || adminList.body.data.users.length !== 3) {
    throw new Error("Admin list total does not match exact fixture accounts");
  }

  const primaryRow = accountRows.find((row) => row.ND_MA === managed.user.id);
  const nameSearch = primaryRow.ND_HO_TEN.slice(0, Math.min(12, primaryRow.ND_HO_TEN.length));
  const emailSearch = primaryRow.ND_EMAIL.split("@")[0].slice(0, 18);
  const searchCases = [
    ["41-04-NAME", nameSearch],
    ["41-04-EMAIL", emailSearch],
    ["41-04-TRIM", `  ${emailSearch}  `],
  ];
  for (const [id, search] of searchCases) {
    const value = encodeURIComponent(search);
    const result = await request("GET", `/api/admin/users?search=${value}&page=1&pageSize=10`, { token: adminToken });
    assertResult(results, id, result, 200);
    assertSafeList(result.body?.data, managedIds);
    if (!result.body.data.users.some((user) => user.ND_MA === managed.user.id)) {
      throw new Error(`${id} did not return the fixture USER`);
    }
  }
  const empty = await request("GET", "/api/admin/users?search=t50-c1-definitely-missing&page=1&pageSize=10", { token: adminToken });
  assertResult(results, "41-04-EMPTY", empty, 200);
  if (empty.body?.data?.users?.length !== 0 || empty.body?.data?.pagination?.total !== 0) {
    throw new Error("Missing search did not return an empty successful page");
  }

  const active = await request("GET", "/api/admin/users?status=HOAT_DONG&page=1&pageSize=10", { token: adminToken });
  assertResult(results, "41-05-ACTIVE", active, 200);
  if (active.body?.data?.pagination?.total !== 3
      || active.body.data.users.some((user) => user.ND_TRANG_THAI !== "HOAT_DONG")) {
    throw new Error("HOAT_DONG filter is inconsistent");
  }
  const locked = await request("GET", "/api/admin/users?status=DA_KHOA&page=1&pageSize=10", { token: adminToken });
  assertResult(results, "41-05-LOCKED-EMPTY", locked, 200);
  if (locked.body?.data?.pagination?.total !== 0 || locked.body.data.users.length !== 0) {
    throw new Error("DA_KHOA filter should currently be empty");
  }
  assertResult(
    results,
    "41-05-INVALID-STATUS",
    await request("GET", "/api/admin/users?status=CHO_XU_LY", { token: adminToken }),
    400,
    "VALIDATION_ERROR",
  );

  const page1 = await request("GET", "/api/admin/users?page=1&pageSize=2", { token: adminToken });
  const page2 = await request("GET", "/api/admin/users?page=2&pageSize=2", { token: adminToken });
  assertResult(results, "41-06-PAGE-1", page1, 200);
  assertResult(results, "41-06-PAGE-2", page2, 200);
  assertSafeList(page1.body?.data, managedIds);
  assertSafeList(page2.body?.data, managedIds);
  const pageIds = [...page1.body.data.users, ...page2.body.data.users].map((user) => user.ND_MA);
  if (page1.body.data.users.length !== 2 || page2.body.data.users.length !== 1
      || new Set(pageIds).size !== 3 || page1.body.data.pagination.total !== 3
      || page1.body.data.pagination.totalPages !== 2) {
    throw new Error("Server pagination with pageSize 2 is inconsistent");
  }
  assertResult(
    results,
    "41-06-PAGESIZE-101",
    await request("GET", "/api/admin/users?page=1&pageSize=101", { token: adminToken }),
    400,
    "VALIDATION_ERROR",
  );

  assertResult(
    results,
    "41-10-SELF-LOCK",
    await request("PATCH", `/api/admin/users/${managed.admin.id}/status`, {
      token: adminToken, body: { trangThai: "DA_KHOA" },
    }),
    400,
    "ADMIN_SELF_LOCK_FORBIDDEN",
  );
  assertResult(
    results,
    "41-11-INVALID-STATUS",
    await request("PATCH", `/api/admin/users/${managed.user.id}/status`, {
      token: adminToken, body: { trangThai: "KHONG_HOP_LE" },
    }),
    400,
    "VALIDATION_ERROR",
  );
  const missingId = "00000000-0000-4000-8000-000000000099";
  assertResult(
    results,
    "41-11-MISSING-ID",
    await request("PATCH", `/api/admin/users/${missingId}/status`, {
      token: adminToken, body: { trangThai: "DA_KHOA" },
    }),
    404,
    "RESOURCE_NOT_FOUND",
  );
  assertResult(
    results,
    "41-11-GUEST-PATCH",
    await request("PATCH", `/api/admin/users/${managed.user.id}/status`, { body: { trangThai: "DA_KHOA" } }),
    401,
    "AUTH_TOKEN_MISSING",
  );
  assertResult(
    results,
    "41-11-USER-PATCH",
    await request("PATCH", `/api/admin/users/${managed.user.id}/status`, {
      token: userToken, body: { trangThai: "DA_KHOA" },
    }),
    403,
    "AUTH_ADMIN_REQUIRED",
  );

  const [adminAfter] = await db.execute(
    "SELECT ND_VAI_TRO, ND_TRANG_THAI FROM NGUOI_DUNG WHERE ND_MA = ?",
    [managed.admin.id],
  );
  const after = { database: await snapshotDatabase(), files: await snapshotFiles(uploadDirectory) };
  if (adminAfter[0]?.ND_VAI_TRO !== "ADMIN" || adminAfter[0]?.ND_TRANG_THAI !== "HOAT_DONG"
      || JSON.stringify(before) !== JSON.stringify(after)) {
    throw new Error("C1 changed fixture data or physical files unexpectedly");
  }

  console.log(JSON.stringify({
    runId,
    databaseName,
    summary: { pass: results.length, fail: 0 },
    results,
    safeList: {
      total: adminList.body.data.pagination.total,
      returnedFields: SAFE_USER_FIELDS,
      sensitiveFieldsPresent: false,
    },
    pagination: { pageSize: 2, page1: 2, page2: 1, total: 3, duplicateIds: 0 },
    snapshot: {
      before: before.database,
      after: after.database,
      physicalFilesBefore: before.files.length,
      physicalFilesAfter: after.files.length,
      unchanged: true,
    },
  }, null, 2));
};

run().catch((error) => {
  console.error("T50 T41 C1 aborted:", error.message);
  process.exitCode = 1;
}).finally(async () => db.end());
