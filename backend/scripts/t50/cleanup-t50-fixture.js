const fs = require("node:fs/promises");
require("dotenv").config();

const db = require("../../config/db");
const attachmentStorage = require("../../utils/attachment-storage");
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

const storedNamePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|pdf)$/i;

const getOptions = () => {
  const args = process.argv.slice(2);
  const getValue = (name) => args.find((item) => item.startsWith(`${name}=`))?.slice(name.length + 1);
  const runId = assertRunId(getValue("--run-id"));
  const execute = args.includes("--execute");
  const confirmation = getValue("--confirm-run-id");
  if (execute && confirmation !== runId) {
    throw new Error("Real cleanup requires --confirm-run-id with the exact RUN_ID");
  }
  return { runId, execute };
};

const assertIdArray = (manifest, field) => {
  if (!Array.isArray(manifest[field])
      || manifest[field].some((id) => typeof id !== "string" || !id)) {
    throw new Error(`Manifest field ${field} is invalid`);
  }
  const unique = [...new Set(manifest[field])];
  if (unique.length !== manifest[field].length) {
    throw new Error(`Manifest field ${field} contains duplicate IDs`);
  }
  return unique;
};

const assertSameIds = (label, actualIds, manifestIds) => {
  const actual = [...new Set(actualIds)].sort();
  const expected = [...new Set(manifestIds)].sort();
  if (actual.length !== expected.length || actual.some((id, index) => id !== expected[index])) {
    throw new Error(`${label} in the database does not match the run manifest`);
  }
};

const assertStoredNames = (values, label) => {
  if (!Array.isArray(values)
      || values.some((value) => typeof value !== "string" || !storedNamePattern.test(value))) {
    throw new Error(`${label} contains an invalid stored file name`);
  }
  const unique = [...new Set(values)];
  if (unique.length !== values.length) throw new Error(`${label} contains duplicate file names`);
  return unique.sort();
};

const assertAccountRows = (rows, managed) => {
  if (rows.length !== managed.all.length) {
    throw new Error("Only part of the managed fixture accounts exists; cleanup refused");
  }
  for (const expected of managed.all) {
    const actual = rows.find((row) => row.ND_MA === expected.id);
    if (actual?.ND_EMAIL !== expected.email
        || actual.ND_VAI_TRO !== expected.role
        || actual.ND_TRANG_THAI !== "HOAT_DONG") {
      throw new Error("Fixture account identity, role, or status does not match the manifest");
    }
  }
};

const removePendingFiles = async (storedNames) => {
  for (const storedName of assertStoredNames(storedNames, "Cleanup pending files")) {
    await attachmentStorage.remove(storedName);
  }
};

const run = async () => {
  const { runId, execute } = getOptions();
  assertT50Environment();
  const uploadDirectory = await assertT50UploadPathSafety({ requireLeaf: true });
  const { manifestPath, credentialPath } = getRunPaths(runId);
  let manifest = await readJson(manifestPath);
  if (manifest.runId !== runId || manifest.databaseName !== TEST_DATABASE_NAME) {
    throw new Error("Manifest identity or database does not match this T50 run");
  }
  if (!["ACTIVE", "CLEANING", "CLEANED"].includes(manifest.cleanup?.status)) {
    throw new Error("Manifest cleanup status is invalid");
  }

  const managed = getManagedAccounts(manifest);
  const accountIds = managed.all.map((account) => account.id);
  const supportRequestIds = assertIdArray(manifest, "supportRequestIds");
  const attachmentIds = assertIdArray(manifest, "attachmentIds");
  const historyIds = assertIdArray(manifest, "historyIds");
  if (supportRequestIds.length === 0 && (attachmentIds.length > 0 || historyIds.length > 0)) {
    throw new Error("Manifest cannot contain attachments or history without a support request");
  }

  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await assertT50DatabaseConnection(connection);
    const [users] = await connection.execute(
      `SELECT ND_MA, ND_EMAIL, ND_VAI_TRO, ND_TRANG_THAI
         FROM NGUOI_DUNG
        WHERE ND_MA IN (${placeholders(accountIds)})`,
      accountIds,
    );

    if (users.length === 0) {
      const pendingFiles = assertStoredNames(
        manifest.cleanup?.pendingStoredFiles || [],
        "Cleanup pending files",
      );
      const canFinalize = manifest.cleanup?.status === "CLEANING"
        || manifest.cleanup?.status === "CLEANED";
      if (!execute) {
        console.log(JSON.stringify({
          runId,
          dryRun: true,
          alreadyAbsent: true,
          canFinalize,
          pendingPhysicalFileCount: pendingFiles.length,
          managedAccountCount: accountIds.length,
        }, null, 2));
        return;
      }
      if (!canFinalize) {
        throw new Error("Managed accounts are absent without a recoverable CLEANING state");
      }
      await removePendingFiles(pendingFiles);
      await fs.unlink(credentialPath).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
      await replaceJsonSecure(manifestPath, {
        ...manifest,
        cleanup: {
          status: "CLEANED",
          startedAt: manifest.cleanup?.startedAt || null,
          cleanedAt: manifest.cleanup?.cleanedAt || new Date().toISOString(),
          pendingStoredFiles: [],
        },
      });
      console.log(JSON.stringify({ runId, cleaned: true, recovered: true }, null, 2));
      return;
    }

    if (manifest.cleanup?.status === "CLEANED") {
      throw new Error("Manifest is CLEANED but managed accounts still exist");
    }
    assertAccountRows(users, managed);

    const [supportRows] = await connection.execute(
      `SELECT YCHT_MA, ND_MA
         FROM YEU_CAU_HT
        WHERE ND_MA IN (${placeholders(accountIds)})`,
      accountIds,
    );
    if (supportRows.some((row) => row.ND_MA !== managed.user.id)) {
      throw new Error("ADMIN or outsider owns an unexpected support request");
    }
    assertSameIds("Support requests", supportRows.map((row) => row.YCHT_MA), supportRequestIds);

    const [itineraries] = await connection.execute(
      `SELECT LT_MA
         FROM LICH_TRINH
        WHERE ND_MA IN (${placeholders(accountIds)})
        LIMIT 1`,
      accountIds,
    );
    if (itineraries.length > 0) {
      throw new Error("Fixture accounts own itinerary data outside the T50 cleanup scope");
    }

    let attachmentRows = [];
    let historyRows = [];
    if (supportRequestIds.length > 0) {
      [attachmentRows] = await connection.execute(
        `SELECT TEP_MA, TEP_DUONG_DAN, YCHT_MA
           FROM TEP_DINH_KEM
          WHERE YCHT_MA IN (${placeholders(supportRequestIds)})`,
        supportRequestIds,
      );
      [historyRows] = await connection.execute(
        `SELECT LSHT_MA, YCHT_MA, ND_MA
           FROM LICH_SU_HT
          WHERE YCHT_MA IN (${placeholders(supportRequestIds)})
             OR ND_MA IN (${placeholders(accountIds)})`,
        [...supportRequestIds, ...accountIds],
      );
    } else {
      [historyRows] = await connection.execute(
        `SELECT LSHT_MA, YCHT_MA, ND_MA
           FROM LICH_SU_HT
          WHERE ND_MA IN (${placeholders(accountIds)})`,
        accountIds,
      );
    }
    if (historyRows.some((row) => ![managed.user.id, managed.admin.id].includes(row.ND_MA))) {
      throw new Error("Outsider or unknown account created support history; cleanup refused");
    }
    assertSameIds("Attachments", attachmentRows.map((row) => row.TEP_MA), attachmentIds);
    assertSameIds("Support history", historyRows.map((row) => row.LSHT_MA), historyIds);

    const storedNames = assertStoredNames(
      attachmentRows.map((row) => row.TEP_DUONG_DAN),
      "Database attachment paths",
    );
    const uploadEntries = await fs.readdir(uploadDirectory, { withFileTypes: true });
    if (uploadEntries.some((entry) => !entry.isFile() || entry.isSymbolicLink())) {
      throw new Error("Unexpected non-file entry in the T50 upload directory");
    }
    const physicalNames = uploadEntries.map((entry) => entry.name).sort();
    if (JSON.stringify(physicalNames) !== JSON.stringify(storedNames)) {
      throw new Error("Physical upload files do not exactly match managed attachment metadata");
    }

    const summary = {
      runId,
      dryRun: !execute,
      cleanupStatus: manifest.cleanup.status,
      accounts: accountIds,
      supportRequestIds,
      attachmentIds,
      historyIds,
      physicalFileCount: physicalNames.length,
    };
    if (!execute) {
      console.log(JSON.stringify(summary, null, 2));
      return;
    }

    if (manifest.cleanup.status === "ACTIVE") {
      manifest = {
        ...manifest,
        cleanup: {
          status: "CLEANING",
          startedAt: new Date().toISOString(),
          cleanedAt: null,
          pendingStoredFiles: storedNames,
        },
      };
      await replaceJsonSecure(manifestPath, manifest);
    } else {
      const pendingFiles = assertStoredNames(
        manifest.cleanup.pendingStoredFiles || [],
        "Cleanup pending files",
      );
      if (JSON.stringify(pendingFiles) !== JSON.stringify(storedNames)) {
        throw new Error("CLEANING file recovery list does not match database metadata");
      }
    }

    await connection.beginTransaction();
    transactionStarted = true;
    await assertT50DatabaseConnection(connection);

    if (historyIds.length > 0) {
      const [result] = await connection.execute(
        `DELETE FROM LICH_SU_HT
          WHERE LSHT_MA IN (${placeholders(historyIds)})
            AND YCHT_MA IN (${placeholders(supportRequestIds)})`,
        [...historyIds, ...supportRequestIds],
      );
      if (result.affectedRows !== historyIds.length) throw new Error("History cleanup count mismatch");
    }
    if (attachmentIds.length > 0) {
      const [result] = await connection.execute(
        `DELETE FROM TEP_DINH_KEM
          WHERE TEP_MA IN (${placeholders(attachmentIds)})
            AND YCHT_MA IN (${placeholders(supportRequestIds)})`,
        [...attachmentIds, ...supportRequestIds],
      );
      if (result.affectedRows !== attachmentIds.length) throw new Error("Attachment cleanup count mismatch");
    }
    if (supportRequestIds.length > 0) {
      const [result] = await connection.execute(
        `DELETE FROM YEU_CAU_HT
          WHERE YCHT_MA IN (${placeholders(supportRequestIds)}) AND ND_MA = ?`,
        [...supportRequestIds, managed.user.id],
      );
      if (result.affectedRows !== supportRequestIds.length) throw new Error("Support request cleanup count mismatch");
    }

    for (const account of managed.all) {
      const [result] = await connection.execute(
        `DELETE FROM NGUOI_DUNG
          WHERE ND_MA = ? AND ND_EMAIL = ? AND ND_VAI_TRO = ?`,
        [account.id, account.email, account.role],
      );
      if (result.affectedRows !== 1) throw new Error("Account cleanup count mismatch");
    }

    await connection.commit();
    transactionStarted = false;

    await removePendingFiles(manifest.cleanup.pendingStoredFiles);
    await fs.unlink(credentialPath).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    await replaceJsonSecure(manifestPath, {
      ...manifest,
      cleanup: {
        status: "CLEANED",
        startedAt: manifest.cleanup.startedAt,
        cleanedAt: new Date().toISOString(),
        pendingStoredFiles: [],
      },
    });
    console.log(JSON.stringify({ ...summary, dryRun: false, cleaned: true }, null, 2));
  } catch (error) {
    if (transactionStarted) await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
    await db.end();
  }
};

run().catch((error) => {
  console.error("T50 cleanup failed:", error.message);
  process.exitCode = 1;
});
