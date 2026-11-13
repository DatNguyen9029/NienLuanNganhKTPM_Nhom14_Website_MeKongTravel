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
const PAGINATION_TITLE_PREFIX = "[T50 B6 PAG";

const getRunId = () => {
  const argument = process.argv.slice(2).find((item) => item.startsWith("--run-id="));
  const runId = assertRunId(argument?.slice("--run-id=".length));
  if (runId !== EXPECTED_RUN_ID) throw new Error(`This pagination test is scoped only to ${EXPECTED_RUN_ID}`);
  return runId;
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
      || manifest.supportRequestIds.length !== 11
      || manifest.historyIds.length !== 5) {
    throw new Error("Manifest baseline does not match B6 pagination scope");
  }
  const managed = getManagedAccounts(manifest);
  assertManagedCredentials(credentials, managed);

  const [countRows] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM NGUOI_DUNG) AS accounts,
      (SELECT COUNT(*) FROM YEU_CAU_HT) AS supports,
      (SELECT COUNT(*) FROM TEP_DINH_KEM) AS attachments,
      (SELECT COUNT(*) FROM LICH_SU_HT) AS histories
  `);
  const counts = Object.fromEntries(
    Object.entries(countRows[0]).map(([key, value]) => [key, Number(value)]),
  );
  const uploadEntries = await fs.readdir(environment.uploadDirectory, { withFileTypes: true });
  if (JSON.stringify(counts) !== JSON.stringify({
    accounts: 3, supports: 11, attachments: 7, histories: 5,
  }) || uploadEntries.length !== 7 || uploadEntries.some((entry) => !entry.isFile())) {
    throw new Error("Database or upload baseline changed before pagination verification");
  }

  const authService = createAuthService();
  const adminLogin = await authService.login({
    email: credentials.admin.email,
    matKhau: credentials.admin.password,
  });
  if (adminLogin.user.ND_MA !== managed.admin.id || adminLogin.user.ND_VAI_TRO !== "ADMIN") {
    throw new Error("ADMIN fixture authentication identity mismatch");
  }
  const getList = async (params) => {
    const query = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]));
    const response = await fetch(`${BASE_URL}/api/admin/support?${query}`, {
      headers: { authorization: `Bearer ${adminLogin.accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    return { response, body: await readJsonResponse(response) };
  };

  const page1 = await getList({ page: 1, pageSize: 10 });
  const page2 = await getList({ page: 2, pageSize: 10 });
  const list1 = page1.body?.data?.supportRequests;
  const list2 = page2.body?.data?.supportRequests;
  const ids1 = Array.isArray(list1) ? list1.map((item) => item.YCHT_MA) : [];
  const ids2 = Array.isArray(list2) ? list2.map((item) => item.YCHT_MA) : [];
  const combined = [...ids1, ...ids2];
  if (page1.response.status !== 200
      || page2.response.status !== 200
      || ids1.length !== 10
      || ids2.length !== 1
      || page1.body.data.pagination.total !== 11
      || page1.body.data.pagination.totalPages !== 2
      || page2.body.data.pagination.total !== 11
      || page2.body.data.pagination.totalPages !== 2
      || new Set(combined).size !== 11
      || JSON.stringify([...combined].sort()) !== JSON.stringify([...manifest.supportRequestIds].sort())) {
    throw new Error("pageSize=10 page 1/2 results contain missing or duplicate IDs");
  }

  const pageSizes = [];
  for (const pageSize of [20, 50, 100]) {
    const result = await getList({ page: 1, pageSize });
    const items = result.body?.data?.supportRequests;
    if (result.response.status !== 200
        || !Array.isArray(items)
        || items.length !== 11
        || result.body.data.pagination.total !== 11
        || result.body.data.pagination.totalPages !== 1) {
      throw new Error(`pageSize=${pageSize} pagination verification failed`);
    }
    pageSizes.push({ pageSize, returned: items.length, totalPages: 1 });
  }

  const tooLarge = await getList({ page: 1, pageSize: 101 });
  if (tooLarge.response.status !== 400
      || tooLarge.body?.success !== false
      || tooLarge.body?.error?.code !== "VALIDATION_ERROR") {
    throw new Error("pageSize above 100 was not rejected by the API contract");
  }

  const searched = await getList({ page: 1, pageSize: 10, search: "T50 B6 PAG" });
  const searchedItems = searched.body?.data?.supportRequests;
  if (searched.response.status !== 200
      || !Array.isArray(searchedItems)
      || searchedItems.length !== 5
      || searched.body.data.pagination.total !== 5
      || searchedItems.some((item) => !item.YCHT_TIEU_DE.startsWith(PAGINATION_TITLE_PREFIX))) {
    throw new Error("Pagination search did not return the five B6 fixtures");
  }

  const filtered = await getList({ page: 1, pageSize: 10, status: "CHO_XU_LY" });
  if (filtered.response.status !== 200
      || filtered.body?.data?.pagination?.total !== 7
      || filtered.body.data.supportRequests.some((item) => item.YCHT_TRANG_THAI !== "CHO_XU_LY")) {
    throw new Error("CHO_XU_LY pagination filter returned unexpected data");
  }

  const combinedFilter = await getList({
    page: 2,
    pageSize: 10,
    search: "T50 B6 PAG",
    status: "CHO_XU_LY",
  });
  if (combinedFilter.response.status !== 200
      || combinedFilter.body?.data?.pagination?.total !== 5
      || combinedFilter.body.data.pagination.totalPages !== 1
      || combinedFilter.body.data.supportRequests.length !== 0) {
    throw new Error("Combined search/filter out-of-range page behavior is unexpected");
  }

  console.log(JSON.stringify({
    runId,
    databaseName,
    pageSize10: {
      page1Status: page1.response.status,
      page1Count: ids1.length,
      page2Status: page2.response.status,
      page2Count: ids2.length,
      total: 11,
      totalPages: 2,
      duplicateCount: combined.length - new Set(combined).size,
      manifestCoverage: true,
    },
    otherPageSizes: pageSizes,
    pageSize101: { status: tooLarge.response.status, code: tooLarge.body.error.code },
    search: { total: searched.body.data.pagination.total, returned: searchedItems.length },
    filter: { status: "CHO_XU_LY", total: filtered.body.data.pagination.total },
    combinedSearchFilter: {
      requestedPage: 2,
      serverTotalPages: combinedFilter.body.data.pagination.totalPages,
      returned: combinedFilter.body.data.supportRequests.length,
      frontendMustRedirectToPage1: true,
    },
    databaseCounts: counts,
    physicalFileCount: uploadEntries.length,
    result: "PASS",
  }, null, 2));
};

run()
  .catch((error) => {
    console.error("T50 B6 pagination test aborted:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
