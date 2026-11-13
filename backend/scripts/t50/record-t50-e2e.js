require("dotenv").config();

const db = require("../../config/db");
const {
  TEST_DATABASE_NAME,
  assertT50Environment,
  assertT50DatabaseConnection,
  assertT50UploadPathSafety,
} = require("../../config/test-safety");
const {
  assertRunId,
  getRunPaths,
  readJson,
  replaceJsonSecure,
} = require("./t50-run-files");
const {
  getManagedAccounts,
  placeholders,
} = require("./t50-fixture-accounts");

const getOptions = () => {
  const args = process.argv.slice(2);
  const argument = args.find((item) => item.startsWith("--run-id="));
  return {
    runId: assertRunId(argument?.slice("--run-id=".length)),
    dryRun: args.includes("--dry-run"),
  };
};

const uniqueSorted = (values) => [...new Set(values)].sort();

const assertExistingIdsRemainOwned = (label, existingIds, actualIds) => {
  const actual = new Set(actualIds);
  const missing = existingIds.filter((id) => !actual.has(id));
  if (missing.length > 0) {
    throw new Error(`${label} already recorded in the manifest no longer belongs to this fixture`);
  }
};

const run = async () => {
  const { runId, dryRun } = getOptions();
  assertT50Environment();
  await assertT50UploadPathSafety();
  const { manifestPath } = getRunPaths(runId);
  const manifest = await readJson(manifestPath);
  if (manifest.runId !== runId
      || manifest.databaseName !== TEST_DATABASE_NAME
      || manifest.cleanup?.status !== "ACTIVE") {
    throw new Error("Manifest is not an active run for the configured T50 database");
  }

  const { user, admin, outsider, all: managedAccounts } = getManagedAccounts(manifest);
  const accountIds = managedAccounts.map((account) => account.id);

  const connection = await db.getConnection();
  try {
    await assertT50DatabaseConnection(connection);
    const [accounts] = await connection.execute(
      `SELECT ND_MA, ND_EMAIL, ND_VAI_TRO, ND_TRANG_THAI
         FROM NGUOI_DUNG
        WHERE ND_MA IN (${placeholders(accountIds)})`,
      accountIds,
    );
    const actualUser = accounts.find((row) => row.ND_MA === user.id);
    const actualAdmin = accounts.find((row) => row.ND_MA === admin.id);
    if (actualUser?.ND_EMAIL !== user.email
        || actualUser.ND_VAI_TRO !== "USER"
        || !["HOAT_DONG", "DA_KHOA"].includes(actualUser.ND_TRANG_THAI)
        || actualAdmin?.ND_EMAIL !== admin.email
        || actualAdmin.ND_VAI_TRO !== "ADMIN"
        || actualAdmin.ND_TRANG_THAI !== "HOAT_DONG") {
      throw new Error("Fixture account identity, role, or status does not match the manifest");
    }
    if (accounts.length !== managedAccounts.length) {
      throw new Error("Only part of the managed fixture accounts exists");
    }
    if (outsider) {
      const actualOutsider = accounts.find((row) => row.ND_MA === outsider.id);
      if (actualOutsider?.ND_EMAIL !== outsider.email
          || actualOutsider.ND_VAI_TRO !== "USER"
          || actualOutsider.ND_TRANG_THAI !== "HOAT_DONG") {
        throw new Error("Outsider identity, role, or status does not match the manifest");
      }
    }

    const [supportRows] = await connection.execute(
      `SELECT YCHT_MA, ND_MA
         FROM YEU_CAU_HT
        WHERE ND_MA IN (${placeholders(accountIds)})
        ORDER BY YCHT_NGAY_TAO, YCHT_MA`,
      accountIds,
    );
    if (supportRows.some((row) => row.ND_MA !== user.id)) {
      throw new Error("ADMIN or outsider unexpectedly owns a support request");
    }
    const supportRequestIds = supportRows.map((row) => row.YCHT_MA);

    const [itineraryRows] = await connection.execute(
      `SELECT LT_MA
         FROM LICH_TRINH
        WHERE ND_MA IN (${placeholders(accountIds)})
        LIMIT 1`,
      accountIds,
    );
    if (itineraryRows.length > 0) {
      throw new Error("A managed fixture account owns itinerary data outside the T50 scope");
    }

    if (outsider) {
      const [outsiderRelations] = await connection.execute(
        `SELECT
          (SELECT COUNT(*) FROM YEU_CAU_HT WHERE ND_MA = ?) AS supportRequests,
          (SELECT COUNT(*) FROM LICH_TRINH WHERE ND_MA = ?) AS itineraries,
          (SELECT COUNT(*) FROM LICH_SU_HT WHERE ND_MA = ?) AS historyEntries`,
        [outsider.id, outsider.id, outsider.id],
      );
      if (Number(outsiderRelations[0].supportRequests) !== 0
          || Number(outsiderRelations[0].itineraries) !== 0
          || Number(outsiderRelations[0].historyEntries) !== 0) {
        throw new Error("Outsider owns unexpected business data; tracker refused");
      }
    }

    let attachmentRows = [];
    let historyRows = [];
    if (supportRequestIds.length > 0) {
      [attachmentRows] = await connection.execute(
        `SELECT TEP_MA
           FROM TEP_DINH_KEM
          WHERE YCHT_MA IN (${placeholders(supportRequestIds)})
          ORDER BY TEP_NGAY_TAI_LEN, TEP_MA`,
        supportRequestIds,
      );
      [historyRows] = await connection.execute(
        `SELECT LSHT_MA, ND_MA
           FROM LICH_SU_HT
          WHERE YCHT_MA IN (${placeholders(supportRequestIds)})
          ORDER BY LSHT_NGAY_TAO, LSHT_MA`,
        supportRequestIds,
      );
    }
    if (historyRows.some((row) => ![user.id, admin.id].includes(row.ND_MA))) {
      throw new Error("A support history entry was created by an account outside this fixture");
    }

    const attachmentIds = attachmentRows.map((row) => row.TEP_MA);
    const historyIds = historyRows.map((row) => row.LSHT_MA);
    assertExistingIdsRemainOwned("Support request", manifest.supportRequestIds || [], supportRequestIds);
    assertExistingIdsRemainOwned("Attachment", manifest.attachmentIds || [], attachmentIds);
    assertExistingIdsRemainOwned("Support history", manifest.historyIds || [], historyIds);

    const capturedAt = new Date().toISOString();
    const observations = Array.isArray(manifest.userStatusObservations)
      ? [...manifest.userStatusObservations]
      : [];
    if (observations.at(-1)?.status !== actualUser.ND_TRANG_THAI) {
      observations.push({ status: actualUser.ND_TRANG_THAI, capturedAt });
    }

    const updatedManifest = {
      ...manifest,
      supportRequestIds: uniqueSorted([...(manifest.supportRequestIds || []), ...supportRequestIds]),
      attachmentIds: uniqueSorted([...(manifest.attachmentIds || []), ...attachmentIds]),
      historyIds: uniqueSorted([...(manifest.historyIds || []), ...historyIds]),
      userStatusObservations: observations,
      lastCapturedAt: capturedAt,
    };
    if (!dryRun) await replaceJsonSecure(manifestPath, updatedManifest);

    console.log(JSON.stringify({
      runId,
      dryRun,
      recorded: !dryRun,
      validated: true,
      managedAccountCount: managedAccounts.length,
      outsiderManaged: Boolean(outsider),
      supportRequestCount: updatedManifest.supportRequestIds.length,
      attachmentCount: updatedManifest.attachmentIds.length,
      historyCount: updatedManifest.historyIds.length,
      currentUserStatus: actualUser.ND_TRANG_THAI,
      statusObservationCount: observations.length,
    }, null, 2));
  } finally {
    connection.release();
    await db.end();
  }
};

run().catch((error) => {
  console.error("T50 E2E data recording failed:", error.message);
  process.exitCode = 1;
});
