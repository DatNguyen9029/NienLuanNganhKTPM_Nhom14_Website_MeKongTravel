
/**
 * run-t50-t44-integration.js
 *
 * Backend/MySQL integration test for T50-44-07, T50-44-12,
 * T50-44-13, T50-44-14.
 *
 * CRASH-SAFETY MODEL — OPERATION JOURNAL
 *
 * The API may commit to MySQL before the test runner
 * receives a response or updates its manifest.
 *
 * An INTENT is persisted before an HTTP request.
 * Uncertain outcomes must be reconciled before new writes.
 *
 * Dry-run must not create a new journal or change DB data.
 *
 * Write limits:
 * 6 supports, 9 attachments, 9 new physical files,
 * 0 histories and 0 images.
 *
 * T44-12 and T44-14 remain PARTIAL until sufficient
 * real-browser evidence is available.
 */

"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const mysql = require("mysql2/promise");

require("dotenv").config({
  path: path.resolve(__dirname, "../../.env"),
});

const {
  TEST_DATABASE_NAME,
  assertT50Environment,
  assertT50DatabaseConnection,
  assertT50UploadPathSafety,
} = require("../../config/test-safety");

const {
  runDirectory,
  getRunPaths,
  readJson,
  replaceJsonSecure,
  decryptLocalCredentials,
} = require("./t50-run-files");

const {
  getSidecarPaths,
} = require("./manage-t50-extension");

// Constants
const PARENT_RUN_ID =
  "t50-20261103t065352z-e392ef26";

const SIDECAR_EXTENSION_ID =
  "completion-20261105";

const JOURNAL_FILE = path.join(
  runDirectory,
  "journal-t44-integration.json"
);

const PROTECTED_FILE_COUNT = 8;

const WRITE_CAPS = {
  maxSupports: 6,
  maxAttachments: 9,
  maxPhysicalFiles: 9,
  maxHistories: 0,
  maxImages: 0,
};

const OP = {
  INTENT: "INTENT",
  CONFIRMED: "CONFIRMED",
  UNCERTAIN: "UNCERTAIN",
  FAILED: "FAILED",
};

// CLI
const getCliOptions = () => {
  const args = process.argv.slice(2);
  const execute = args.includes("--execute");

  const confirm = args
    .find((arg) =>
      arg.startsWith("--confirm-execute=")
    )
    ?.slice("--confirm-execute=".length);

  if (
    execute &&
    confirm !== "T50-T44-FINAL"
  ) {
    throw new Error(
      "Execution requires " +
      "--confirm-execute=T50-T44-FINAL"
    );
  }

  return { execute };
};

// Synthetic test files
const makeJpg = (size = 2048) => {
  const buf = Buffer.alloc(size, 0x55);

  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;

  buf[buf.length - 2] = 0xff;
  buf[buf.length - 1] = 0xd9;

  return buf;
};

const makePng = (size = 2048) => {
  const buf = Buffer.alloc(size, 0xaa);

  Buffer.from([
    0x89, 0x50, 0x4e, 0x47,
    0x0d, 0x0a, 0x1a, 0x0a,
  ]).copy(buf, 0);

  return buf;
};

const makePdf = (size = 2048) => {
  const buf = Buffer.alloc(size, 0x20);

  Buffer.from("%PDF-1.7\n").copy(buf, 0);

  Buffer.from("\n%%EOF\n").copy(
    buf,
    buf.length - 7
  );

  return buf;
};

const sha256hex = (buf) =>
  crypto
    .createHash("sha256")
    .update(buf)
    .digest("hex");

// Operation journal helpers
const loadJournal = async () => {
  try {
    return await readJson(JOURNAL_FILE);
  } catch (err) {
    if (err.code === "ENOENT") {
      return null;
    }

    throw err;
  }
};

const saveJournal = async (journal) => {
  try {
    await fs.writeFile(
      JOURNAL_FILE,
      JSON.stringify(journal, null, 2) + "\n",
      {
        flag: "wx",
        mode: 0o600,
      }
    );
  } catch (err) {
    if (err.code !== "EEXIST") {
      throw err;
    }

    await replaceJsonSecure(
      JOURNAL_FILE,
      journal
    );
  }
};

const updateJournalEntry = async (
  journal,
  opId,
  patch
) => {
  const idx = journal.entries.findIndex(
    (entry) => entry.opId === opId
  );

  if (idx === -1) {
    throw new Error(
      `Journal entry not found: ${opId}`
    );
  }

  journal.entries[idx] = {
    ...journal.entries[idx],
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  await saveJournal(journal);

  return journal.entries[idx];
};

const intentEntry = async (
  journal,
  entry
) => {
  const newEntry = {
    ...entry,
    status: OP.INTENT,
    writtenAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  journal.entries.push(newEntry);

  await saveJournal(journal);

  return newEntry;
};

// The remaining functions continue in Part 2.

/**
 * PART 2/5
 * Journal reconciliation and write-cap safety.
 *
 * IMPORTANT:
 * - Reconciliation does not modify MySQL.
 * - No missing row is automatically treated as FAILED.
 * - Any unresolved operation blocks further writes.
 * - Dry-run must call reconciliation with persist=false.
 */

// Check an operation against existing MySQL records.
const inspectJournalOperation = async (
  entry,
  connection
) => {
  if (entry.type === "support") {
    if (!entry.marker) {
      return {
        outcome: "UNCERTAIN",
        reason: "Support marker is missing",
        rows: [],
      };
    }

    const [rows] = await connection.execute(
      `SELECT
         YCHT_MA,
         ND_MA,
         YCHT_TIEU_DE,
         YCHT_TRANG_THAI
       FROM YEU_CAU_HT
       WHERE YCHT_TIEU_DE = ?`,
      [entry.marker]
    );

    return {
      outcome: "UNCERTAIN",
      reason: rows.length === 0
        ? "No matching row currently visible; commit status is not proven"
        : "Matching database rows require reconciliation",
      rows,
    };
  }

  if (entry.type === "attachment") {
    if (!entry.supportId || !entry.filename) {
      return {
        outcome: "UNCERTAIN",
        reason: "Attachment identification is incomplete",
        rows: [],
      };
    }

    const [rows] = await connection.execute(
      `SELECT
         TEP_MA,
         YCHT_MA,
         TEP_TEN,
         TEP_LOAI_MIME,
         TEP_DUNG_LUONG,
         TEP_DUONG_DAN
       FROM TEP_DINH_KEM
       WHERE YCHT_MA = ?
         AND TEP_TEN = ?`,
      [entry.supportId, entry.filename]
    );

    return {
      outcome: "UNCERTAIN",
      reason: rows.length === 0
        ? "No matching attachment currently visible; storage must also be checked"
        : "Matching attachment rows require reconciliation",
      rows,
    };
  }

  return {
    outcome: "UNCERTAIN",
    reason: `Unknown operation type: ${entry.type}`,
    rows: [],
  };
};

// Inspect journal entries without automatically
// resolving uncertain operations.
const reconcileJournal = async (
  journal,
  connection,
  options = {}
) => {
  const {
    persist = false,
  } = options;

  if (!journal) {
    return {
      hasUncertain: false,
      report: [],
      unresolvedEntries: [],
    };
  }

  if (!Array.isArray(journal.entries)) {
    throw new Error(
      "Invalid T44 journal: entries must be an array"
    );
  }

  const report = [];
  const unresolvedEntries = [];

  for (const entry of journal.entries) {
    if (
      entry.status === OP.CONFIRMED ||
      entry.status === OP.FAILED
    ) {
      continue;
    }

    const inspection =
      await inspectJournalOperation(
        entry,
        connection
      );

    // Never silently mark an interrupted request
    // FAILED just because the row was not found.
    const unresolved = {
      opId: entry.opId,
      type: entry.type,
      previousStatus: entry.status,
      outcome: OP.UNCERTAIN,
      reason: inspection.reason,
      matchingRowCount: inspection.rows.length,
      matchingIds: inspection.rows.map((row) =>
        row.YCHT_MA || row.TEP_MA
      ),
    };

    unresolvedEntries.push(unresolved);
    report.push(unresolved);
  }

  // This function intentionally does not mutate
  // the journal's operation statuses.
  // Reconciliation requires separate review.
  //
  // Keep persist=false in dry-run.
  // No journal writes are necessary here.
  if (persist && unresolvedEntries.length > 0) {
    // Report only: do not overwrite evidence
    // or automatically resolve operations.
    report.push({
      action: "HALT",
      reason: "Manual reconciliation required",
    });
  }

  return {
    hasUncertain: unresolvedEntries.length > 0,
    unresolvedEntries,
    report,
  };
};

// Count sidecar-owned resources already recorded
// in the manifest.
const getManifestCounts = async (
  sidecarPaths
) => {
  const manifest = await readJson(
    sidecarPaths.manifestPath
  );

  return {
    supports:
      (manifest.resources?.supports || []).length,

    attachments:
      (manifest.resources?.attachments || []).length,
  };
};

// Count existing T44 supports and attachments
// directly in the test database.
const getLiveT44Counts = async (
  connection,
  markerPrefix
) => {
  const [supportRows] =
    await connection.execute(
      `SELECT YCHT_MA
       FROM YEU_CAU_HT
       WHERE YCHT_TIEU_DE LIKE ?`,
      [`${markerPrefix}%`]
    );

  const supportIds = supportRows.map(
    (row) => row.YCHT_MA
  );

  let attachments = 0;

  if (supportIds.length > 0) {
    const placeholders = supportIds
      .map(() => "?")
      .join(",");

    const [rows] = await connection.execute(
      `SELECT COUNT(*) AS total
       FROM TEP_DINH_KEM
       WHERE YCHT_MA IN (${placeholders})`,
      supportIds
    );

    attachments = Number(rows[0].total);
  }

  return {
    supports: supportIds.length,
    attachments,
  };
};

// Enforce configured caps before attempting
// a resource-creating API request.
const assertCapLive = async (
  resource,
  incrementBy,
  sidecarPaths,
  connection,
  markerPrefix,
  journal
) => {
  const capNames = {
    supports: "maxSupports",
    attachments: "maxAttachments",
  };

  const capName = capNames[resource];

  if (!capName) {
    throw new Error(
      `Unsupported capped resource: ${resource}`
    );
  }

  if (
    !Number.isInteger(incrementBy) ||
    incrementBy < 1
  ) {
    throw new Error(
      "incrementBy must be a positive integer"
    );
  }

  // Never proceed while a previous operation
  // has an unresolved outcome.
  const inspection = await reconcileJournal(
    journal,
    connection,
    { persist: false }
  );

  if (inspection.hasUncertain) {
    throw new Error(
      "UNCERTAIN journal entries exist. " +
      "Stop and reconcile before new writes."
    );
  }

  const manifestCounts =
    await getManifestCounts(sidecarPaths);

  const liveCounts =
    await getLiveT44Counts(
      connection,
      markerPrefix
    );

  // Using the larger count is conservative
  // when all manifest records belong to this
  // Sidecar and the live query covers this run.
  //
  // This is not a substitute for verifying that
  // every Sidecar record is present in MySQL.
  const current = Math.max(
    manifestCounts[resource],
    liveCounts[resource]
  );

  const limit = WRITE_CAPS[capName];

  if (current + incrementBy > limit) {
    throw new Error(
      `WRITE CAP EXCEEDED: ${resource}. ` +
      `Current=${current}, requested=${incrementBy}, ` +
      `limit=${limit}`
    );
  }

  return {
    resource,
    current,
    remaining: limit - current,
  };
};

// Verify original upload files remain unchanged.
const computeFileHashes = async (
  uploadDir,
  filenames
) => {
  const hashes = {};

  for (const name of filenames) {
    if (
      path.basename(name) !== name ||
      name === "." ||
      name === ".."
    ) {
      throw new Error(
        `Invalid protected filename: ${name}`
      );
    }

    const filename = path.join(uploadDir, name);
    const contents = await fs.readFile(filename);

    hashes[name] = sha256hex(contents);
  }

  return hashes;
};

const verifyProtectedFiles = async (
  uploadDir,
  originalHashes
) => {
  const filenames = Object.keys(originalHashes);

  const latestHashes =
    await computeFileHashes(
      uploadDir,
      filenames
    );

  const changed = filenames.filter(
    (name) =>
      latestHashes[name] !== originalHashes[name]
  );

  return {
    valid: changed.length === 0,
    protectedCount: filenames.length,
    changed,
  };
};

// End of Part 2/5.

/**
 * PART 3/5
 * Environment verification, read-only preflight,
 * dry-run and local backend startup.
 *
 * SAFETY:
 * - No HTTP POST during dry-run.
 * - No journal creation during dry-run.
 * - An existing nonempty journal blocks execution.
 * - Execution requires explicit CLI confirmation.
 */

const RUN_MARKER_PREFIX =
  `[T44-INT-${SIDECAR_EXTENSION_ID}]`;

const run = async () => {
  const { execute } = getCliOptions();

  // 1. Verify T50 environment.
  assertT50Environment();

  const uploadDir =
    await assertT50UploadPathSafety({
      requireLeaf: true,
    });

  // 2. Verify parent manifest.
  const parentPaths = getRunPaths(PARENT_RUN_ID);

  const parentManifest = await readJson(
    parentPaths.manifestPath
  );

  if (
    parentManifest.cleanup?.status !== "ACTIVE" ||
    parentManifest.databaseName !== TEST_DATABASE_NAME
  ) {
    throw new Error(
      "Parent T50 manifest is not ACTIVE " +
      "or database identity is invalid"
    );
  }

  // 3. Verify Sidecar manifest.
  const sidecarPaths =
    getSidecarPaths(SIDECAR_EXTENSION_ID);

  const sidecarManifest = await readJson(
    sidecarPaths.manifestPath
  );

  if (
    sidecarManifest.status !== "ACTIVE" ||
    sidecarManifest.databaseName !== TEST_DATABASE_NAME ||
    sidecarManifest.extensionId !==
      SIDECAR_EXTENSION_ID
  ) {
    throw new Error(
      "Sidecar identity/status verification failed"
    );
  }

  // 4. Read encrypted Sidecar credentials.
  const encryptedCredentials = await readJson(
    sidecarPaths.credentialPath
  );

  const sidecarCredentials =
    decryptLocalCredentials(
      encryptedCredentials
    );

  const sidecarUser =
    sidecarCredentials.accounts?.user;

  if (
    !sidecarUser?.id ||
    !sidecarUser?.email ||
    !sidecarUser?.password
  ) {
    throw new Error(
      "Missing valid Sidecar USER credentials"
    );
  }

  // Never print password or access token.

  // 5. Verify backup file exists.
  const backupPath = path.join(
    __dirname,
    "../../.t50/backup-pre-migration-dulich_t50_test.sql"
  );

  const backupStat = await fs.stat(
    backupPath
  );

  if (
    !backupStat.isFile() ||
    backupStat.size < 1000
  ) {
    throw new Error(
      "T50 backup missing or unexpectedly small"
    );
  }

  // Note: File existence/size alone does not
  // establish that the backup is restorable.

  // 6. Snapshot original physical files.
  const startEntries = await fs.readdir(
    uploadDir,
    { withFileTypes: true }
  );

  const protectedFileNames = startEntries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();

  if (
    protectedFileNames.length !==
    PROTECTED_FILE_COUNT
  ) {
    throw new Error(
      `Expected ${PROTECTED_FILE_COUNT} ` +
      `protected files, found ` +
      `${protectedFileNames.length}`
    );
  }

  const protectedFileHashes =
    await computeFileHashes(
      uploadDir,
      protectedFileNames
    );

  // 7. Connect explicitly to isolated test DB.
  const connection =
    await mysql.createConnection({
      host:
        process.env.DB_HOST ||
        "127.0.0.1",

      port: Number(
        process.env.DB_PORT || 3306
      ),

      user:
        process.env.DB_USER ||
        "root",

      password:
        process.env.DB_PASSWORD ||
        "",

      database: TEST_DATABASE_NAME,
    });

  try {
    const actualDatabase =
      await assertT50DatabaseConnection(
        connection
      );

    if (
      actualDatabase !== TEST_DATABASE_NAME
    ) {
      throw new Error(
        "Connected database is not the T50 test DB"
      );
    }

    // 8. Load existing journal (READ ONLY).
    const existingJournal =
      await loadJournal();

    if (
      existingJournal &&
      (
        !Array.isArray(
          existingJournal.entries
        ) ||
        existingJournal.sidecarExtensionId !==
          SIDECAR_EXTENSION_ID
      )
    ) {
      throw new Error(
        "Existing journal has an invalid identity"
      );
    }

    const journalInspection =
      await reconcileJournal(
        existingJournal,
        connection,
        { persist: false }
      );

    // 9. Inspect live resource counts.
    const manifestCounts =
      await getManifestCounts(
        sidecarPaths
      );

    const liveCounts =
      await getLiveT44Counts(
        connection,
        RUN_MARKER_PREFIX
      );

    // 10. Build a read-only preflight report.
    const preflight = {
      database: actualDatabase,

      parentRunId: PARENT_RUN_ID,
      parentStatus:
        parentManifest.cleanup?.status,

      sidecarExtensionId:
        SIDECAR_EXTENSION_ID,

      sidecarStatus:
        sidecarManifest.status,

      backup: {
        exists: true,
        sizeBytes: backupStat.size,
        restoreTested: false,
      },

      protectedFiles: {
        count: protectedFileNames.length,
        sha256Computed: true,
      },

      journal: {
        exists: Boolean(existingJournal),
        totalEntries:
          existingJournal?.entries?.length || 0,

        hasUncertain:
          journalInspection.hasUncertain,

        reconciliationReport:
          journalInspection.report,
      },

      existingResources: {
        manifest: manifestCounts,
        liveT44: liveCounts,
      },

      plannedWrites: {
        supports: 6,
        attachments: 9,
        newPhysicalFiles: 9,
        totalPhysicalFilesAfter: 17,
        histories: 0,
        images: 0,
      },

      writeCaps: WRITE_CAPS,

      cases: {
        "T50-44-07": "PENDING",
        "T50-44-12": "PARTIAL",
        "T50-44-13": "PENDING",
        "T50-44-14": "PARTIAL",
      },
    };

    // 11. Dry-run exits without writing.
    if (!execute) {
      console.log(
        JSON.stringify(
          {
            dryRun: true,
            ...preflight,

            note:
              "Read-only preflight completed. " +
              "No test records created.",
          },
          null,
          2
        )
      );

      return;
    }

    // 12. Execute mode: reject any unresolved
    // operation or previous journal content.
    if (
      journalInspection.hasUncertain
    ) {
      throw new Error(
        "Execution blocked: unresolved " +
        "journal operations"
      );
    }

    if (
      existingJournal?.entries?.length > 0
    ) {
      throw new Error(
        "Execution blocked: existing T44 " +
        "journal contains prior operations. " +
        "Review the previous run first."
      );
    }

    // Verify this is a fresh execution.
    if (
      manifestCounts.supports !== 0 ||
      manifestCounts.attachments !== 0 ||
      liveCounts.supports !== 0 ||
      liveCounts.attachments !== 0
    ) {
      throw new Error(
        "Execution blocked: previous T44 " +
        "resources already exist. " +
        "Manual review is required."
      );
    }

    // 13. Prepare journal for confirmed execution.
    const journal =
      existingJournal || {
        journalVersion: 1,

        sidecarExtensionId:
          SIDECAR_EXTENSION_ID,

        runMarkerPrefix:
          RUN_MARKER_PREFIX,

        createdAt:
          new Date().toISOString(),

        entries: [],
      };

    // Save intent journal before the first
    // operation. This does not write MySQL.
    await saveJournal(journal);

    // 14. Start local backend only in execute mode.
    const app = require("../../app");

    const server = http.createServer(app);

    const testPort = 3106;

    await new Promise(
      (resolve, reject) => {
        server.once("error", reject);

        server.listen(
          testPort,
          "127.0.0.1",
          resolve
        );
      }
    );

    const baseUrl =
      `http://127.0.0.1:${testPort}`;

    const results = {};
    const evidence = {};

    let opCounter = 0;

    const nextOpId = () =>
      `op-${String(
        ++opCounter
      ).padStart(3, "0")}`;

    try {
      // The login and safe POST helpers
      // continue in Part 4/5.

// PART 3 ENDS HERE.
// Do not close these try blocks yet.
// Their remaining code will be added
// in Parts 4 and 5.

      /**
       * PART 4/5
       * Login, API operations, journal tracking,
       * MySQL verification and physical file checks.
       *
       * All functions below belong inside the
       * execution try block opened in Part 3.
       */

      // Login with the Sidecar USER account.
      const loginResponse = await fetch(
        `${baseUrl}/api/auth/login`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
          },
          body: JSON.stringify({
            email: sidecarUser.email,
            matKhau: sidecarUser.password,
          }),
        }
      );

      const loginBody =
        await loginResponse.json();

      const userToken =
        loginBody?.data?.accessToken;

      if (
        loginResponse.status !== 200 ||
        !userToken
      ) {
        throw new Error(
          "Sidecar USER login failed"
        );
      }

      // Persist newly confirmed database resources.
      // Read the current manifest to avoid replacing
      // unrelated Sidecar resources.
      const flushManifest = async (
        supports = [],
        attachments = []
      ) => {
        const current = await readJson(
          sidecarPaths.manifestPath
        );

        const previousSupports =
          current.resources?.supports || [];

        const previousAttachments =
          current.resources?.attachments || [];

        const mergeUnique = (
          existing,
          additions
        ) => {
          const ids = new Set(
            existing.map((row) => row.id)
          );

          const merged = [...existing];

          for (const row of additions) {
            if (!row.id) {
              throw new Error(
                "Cannot persist a resource without an ID"
              );
            }

            if (!ids.has(row.id)) {
              merged.push(row);
              ids.add(row.id);
            }
          }

          return merged;
        };

        await replaceJsonSecure(
          sidecarPaths.manifestPath,
          {
            ...current,
            resources: {
              ...current.resources,

              supports: mergeUnique(
                previousSupports,
                supports
              ),

              attachments: mergeUnique(
                previousAttachments,
                attachments
              ),
            },
          }
        );
      };

      // Check that adding one new physical file
      // will not exceed the configured limit.
      const assertPhysicalFileCapacity =
        async () => {
          const entries = await fs.readdir(
            uploadDir,
            { withFileTypes: true }
          );

          const currentFiles = entries
            .filter((entry) => entry.isFile())
            .map((entry) => entry.name);

          const newFiles = currentFiles.filter(
            (name) =>
              !protectedFileNames.includes(name)
          );

          if (
            newFiles.length + 1 >
            WRITE_CAPS.maxPhysicalFiles
          ) {
            throw new Error(
              "Physical file cap reached"
            );
          }

          return newFiles.length;
        };

      // Add a journal intent before sending
      // any resource-creating API request.
      const createIntent = async (
        operation
      ) => {
        const opId = nextOpId();

        await intentEntry(journal, {
          opId,
          ...operation,
        });

        return opId;
      };

      // Mark a request uncertain and stop.
      const markUncertain = async (
        opId,
        reason,
        extra = {}
      ) => {
        await updateJournalEntry(
          journal,
          opId,
          {
            status: OP.UNCERTAIN,
            reason,
            ...extra,
          }
        );

        throw new Error(
          `UNCERTAIN operation ${opId}: ${reason}. ` +
          "Stop and reconcile before retrying."
        );
      };

      // Create exactly one support request.
      const postSupportSafe = async (
        caseLabel,
        title,
        content
      ) => {
        await assertCapLive(
          "supports",
          1,
          sidecarPaths,
          connection,
          RUN_MARKER_PREFIX,
          journal
        );

        const opId = await createIntent({
          type: "support",
          resourceType: "supports",
          case: caseLabel,
          marker: title,
          userId: sidecarUser.id,
        });

        let response;
        let body;

        try {
          response = await fetch(
            `${baseUrl}/api/support`,
            {
              method: "POST",
              headers: {
                "content-type":
                  "application/json",

                authorization:
                  `Bearer ${userToken}`,
              },
              body: JSON.stringify({
                tieuDe: title,
                noiDung: content,
              }),
            }
          );

          body = await response.json();
        } catch (error) {
          await markUncertain(
            opId,
            "Support response unavailable",
            {
              errorName: error.name,
            }
          );
        }

        const supportId =
          body?.data?.supportRequest?.YCHT_MA;

        if (
          response.status === 201 &&
          supportId
        ) {
          const [rows] =
            await connection.execute(
              `SELECT
                 YCHT_MA,
                 ND_MA,
                 YCHT_TIEU_DE,
                 YCHT_TRANG_THAI
               FROM YEU_CAU_HT
               WHERE YCHT_MA = ?`,
              [supportId]
            );

          if (
            rows.length !== 1 ||
            rows[0].ND_MA !==
              sidecarUser.id ||
            rows[0].YCHT_TIEU_DE !==
              title
          ) {
            await markUncertain(
              opId,
              "Support DB verification mismatch",
              { supportId }
            );
          }

          // Manifest is persisted before marking
          // the journal operation CONFIRMED.
          await flushManifest(
            [{
              id: supportId,
              userId: sidecarUser.id,
              title,
              status:
                rows[0].YCHT_TRANG_THAI,
              journalOpId: opId,
            }],
            []
          );

          await updateJournalEntry(
            journal,
            opId,
            {
              status: OP.CONFIRMED,
              httpStatus: 201,
              supportId,
            }
          );

          return {
            supportId,
            opId,
            httpStatus: 201,
          };
        }

        if (
          response.status >= 400 &&
          response.status < 500
        ) {
          // A 4xx is treated as rejected only
          // if a database lookup finds no
          // matching support request.
          const [existing] =
            await connection.execute(
              `SELECT YCHT_MA
               FROM YEU_CAU_HT
               WHERE YCHT_TIEU_DE = ?
                 AND ND_MA = ?`,
              [title, sidecarUser.id]
            );

          if (existing.length > 0) {
            await markUncertain(
              opId,
              "Rejected HTTP request has DB rows"
            );
          }

          await updateJournalEntry(
            journal,
            opId,
            {
              status: OP.FAILED,
              httpStatus: response.status,
              errorCode:
                body?.error?.code,
            }
          );

          throw new Error(
            `Support API rejected request: ` +
            `HTTP ${response.status}`
          );
        }

        await markUncertain(
          opId,
          "Unexpected support API response",
          {
            httpStatus: response.status,
          }
        );
      };

      // Upload one attachment, then verify
      // its exact MySQL row and physical file.
      const postAttachmentSafe = async (
        caseLabel,
        supportId,
        buffer,
        filename,
        mimeType
      ) => {
        await assertCapLive(
          "attachments",
          1,
          sidecarPaths,
          connection,
          RUN_MARKER_PREFIX,
          journal
        );

        await assertPhysicalFileCapacity();

        const opId = await createIntent({
          type: "attachment",
          resourceType: "attachments",
          case: caseLabel,
          supportId,
          filename,
          expectedMimeType: mimeType,
          expectedSha256:
            sha256hex(buffer),
        });

        let response;
        let body;

        try {
          const form = new FormData();

          form.append(
            "file",
            new Blob(
              [buffer],
              { type: mimeType }
            ),
            filename
          );

          response = await fetch(
            `${baseUrl}/api/support/` +
            `${supportId}/attachments`,
            {
              method: "POST",
              headers: {
                authorization:
                  `Bearer ${userToken}`,
              },
              body: form,
            }
          );

          body = await response.json();
        } catch (error) {
          await markUncertain(
            opId,
            "Attachment response unavailable",
            {
              errorName: error.name,
            }
          );
        }

        const attachmentId =
          body?.data?.attachment?.TEP_MA;

        if (
          response.status === 201 &&
          attachmentId
        ) {
          const [dbRows] =
            await connection.execute(
              `SELECT
                 TEP_MA,
                 YCHT_MA,
                 TEP_TEN,
                 TEP_LOAI_MIME,
                 TEP_DUNG_LUONG,
                 TEP_DUONG_DAN
               FROM TEP_DINH_KEM
               WHERE TEP_MA = ?`,
              [attachmentId]
            );

          if (
            dbRows.length !== 1 ||
            dbRows[0].YCHT_MA !==
              supportId ||
            dbRows[0].TEP_LOAI_MIME !==
              mimeType ||
            Number(
              dbRows[0].TEP_DUNG_LUONG
            ) !== buffer.length
          ) {
            await markUncertain(
              opId,
              "Attachment DB metadata mismatch",
              { attachmentId }
            );
          }

          const dbRow = dbRows[0];

          const storedName =
            dbRow.TEP_DUONG_DAN;

          if (
            !storedName ||
            path.basename(storedName) !==
              storedName ||
            storedName === "." ||
            storedName === ".." ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|jpeg|png|pdf)$/i
              .test(storedName)
          ) {
            await markUncertain(
              opId,
              "Invalid stored filename",
              { attachmentId }
            );
          }

          const storedPath = path.join(
            uploadDir,
            storedName
          );

          let storedContents;

          try {
            storedContents =
              await fs.readFile(
                storedPath
              );
          } catch {
            await markUncertain(
              opId,
              "Physical attachment not found",
              { attachmentId }
            );
          }

          const actualHash =
            sha256hex(storedContents);

          if (
            actualHash !==
            sha256hex(buffer)
          ) {
            await markUncertain(
              opId,
              "Physical attachment SHA-256 mismatch",
              { attachmentId }
            );
          }

          await flushManifest(
            [],
            [{
              id: attachmentId,
              supportId,
              storedName,
              originalName: filename,
              mimeType,
              size: buffer.length,
              sha256: actualHash,
              journalOpId: opId,
            }]
          );

          await updateJournalEntry(
            journal,
            opId,
            {
              status: OP.CONFIRMED,
              httpStatus: 201,
              attachmentId,
              storedName,
            }
          );

          return {
            opId,
            attachmentId,
            httpStatus: 201,
            storedName,
            sha256: actualHash,
          };
        }

        // A validation error is an expected
        // outcome for the invalid upload test.
        if (
          response.status === 400 &&
          body?.error?.code ===
            "ATTACHMENT_TYPE_INVALID"
        ) {
          await updateJournalEntry(
            journal,
            opId,
            {
              status: OP.FAILED,
              httpStatus: 400,
              errorCode:
                "ATTACHMENT_TYPE_INVALID",
            }
          );

          return {
            opId,
            httpStatus: 400,
            errorCode:
              "ATTACHMENT_TYPE_INVALID",
            attachmentId: null,
          };
        }

        await markUncertain(
          opId,
          "Unexpected attachment API response",
          {
            httpStatus: response.status,
          }
        );
      };

      // T44 cases and final verification follow
      // in Part 5/5.

      /**
       * PART 5/5
       * T44 test cases, final verification,
       * result reporting and resource cleanup.
       */

      // Unique marker for this execution.
      const executionId =
        `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

      // -----------------------------------------
      // T50-44-07: Sequential attachment uploads
      // -----------------------------------------
      const marker07 =
        `${RUN_MARKER_PREFIX} T50-44-07 ${executionId}`;

      // Variant A: One JPG
      const supportA = await postSupportSafe(
        "T50-44-07-VarA",
        `${marker07} VarA`,
        "Noi dung yeu cau ho tro variant A 1 JPG"
      );

      const a1 = await postAttachmentSafe(
        "T50-44-07-VarA-att1",
        supportA.supportId,
        makeJpg(),
        "sample1.jpg",
        "image/jpeg"
      );

      // Variant B: JPG followed by PNG
      const supportB = await postSupportSafe(
        "T50-44-07-VarB",
        `${marker07} VarB`,
        "Noi dung yeu cau ho tro variant B 2 files"
      );

      const b1 = await postAttachmentSafe(
        "T50-44-07-VarB-att1",
        supportB.supportId,
        makeJpg(),
        "sampleB1.jpg",
        "image/jpeg"
      );

      const b2 = await postAttachmentSafe(
        "T50-44-07-VarB-att2",
        supportB.supportId,
        makePng(),
        "sampleB2.png",
        "image/png"
      );

      // Variant C: JPG, PNG, PDF
      const supportC = await postSupportSafe(
        "T50-44-07-VarC",
        `${marker07} VarC`,
        "Noi dung yeu cau ho tro variant C 3 files"
      );

      const c1 = await postAttachmentSafe(
        "T50-44-07-VarC-att1",
        supportC.supportId,
        makeJpg(),
        "sampleC1.jpg",
        "image/jpeg"
      );

      const c2 = await postAttachmentSafe(
        "T50-44-07-VarC-att2",
        supportC.supportId,
        makePng(),
        "sampleC2.png",
        "image/png"
      );

      const c3 = await postAttachmentSafe(
        "T50-44-07-VarC-att3",
        supportC.supportId,
        makePdf(),
        "sampleC3.pdf",
        "application/pdf"
      );

      // Verify exact attachment IDs and MIME types.
      const getSupportAttachments = async (
        supportId
      ) => {
        const [rows] = await connection.execute(
          `SELECT
             TEP_MA,
             YCHT_MA,
             TEP_LOAI_MIME,
             TEP_DUNG_LUONG,
             TEP_DUONG_DAN
           FROM TEP_DINH_KEM
           WHERE YCHT_MA = ?`,
          [supportId]
        );

        return rows;
      };

      const verifyAttachmentSet = (
        rows,
        expected
      ) => {
        if (rows.length !== expected.length) {
          return false;
        }

        const byId = new Map(
          rows.map((row) => [
            row.TEP_MA,
            row,
          ])
        );

        return expected.every((item) => {
          const row = byId.get(item.id);

          return (
            row &&
            row.TEP_LOAI_MIME === item.mime &&
            Boolean(row.TEP_DUONG_DAN)
          );
        });
      };

      const rowsA =
        await getSupportAttachments(
          supportA.supportId
        );

      const rowsB =
        await getSupportAttachments(
          supportB.supportId
        );

      const rowsC =
        await getSupportAttachments(
          supportC.supportId
        );

      const variantAPass =
        verifyAttachmentSet(rowsA, [
          {
            id: a1.attachmentId,
            mime: "image/jpeg",
          },
        ]);

      const variantBPass =
        verifyAttachmentSet(rowsB, [
          {
            id: b1.attachmentId,
            mime: "image/jpeg",
          },
          {
            id: b2.attachmentId,
            mime: "image/png",
          },
        ]);

      const variantCPass =
        verifyAttachmentSet(rowsC, [
          {
            id: c1.attachmentId,
            mime: "image/jpeg",
          },
          {
            id: c2.attachmentId,
            mime: "image/png",
          },
          {
            id: c3.attachmentId,
            mime: "application/pdf",
          },
        ]);

      results["T50-44-07"] =
        variantAPass &&
        variantBPass &&
        variantCPass;

      evidence["T50-44-07"] = {
        variantA: {
          supportId: supportA.supportId,
          attachmentIds: [a1.attachmentId],
          passed: variantAPass,
        },

        variantB: {
          supportId: supportB.supportId,
          attachmentIds: [
            b1.attachmentId,
            b2.attachmentId,
          ],
          passed: variantBPass,
        },

        variantC: {
          supportId: supportC.supportId,
          attachmentIds: [
            c1.attachmentId,
            c2.attachmentId,
            c3.attachmentId,
          ],
          passed: variantCPass,
        },

        sequentialRequests: true,
        databaseVerified: true,
        physicalHashesVerifiedByUploadHelper: true,
      };

      // -----------------------------------------
      // T50-44-12: Double-submit prevention
      // -----------------------------------------
      const marker12 =
        `${RUN_MARKER_PREFIX} T50-44-12 ${executionId}`;

      const support12 = await postSupportSafe(
        "T50-44-12",
        `${marker12} Single`,
        "Noi dung kiem thu backend single-submit"
      );

      const [rows12] = await connection.execute(
        `SELECT YCHT_MA
         FROM YEU_CAU_HT
         WHERE YCHT_TIEU_DE = ?
           AND ND_MA = ?`,
        [
          `${marker12} Single`,
          sidecarUser.id,
        ]
      );

      const backend12Ok =
        rows12.length === 1 &&
        rows12[0].YCHT_MA ===
          support12.supportId;

      // A single API request does not prove
      // the browser's double-click prevention.
      results["T50-44-12"] = "PARTIAL";

      evidence["T50-44-12"] = {
        backendSinglePostVerified: backend12Ok,
        dbRecordCount: rows12.length,
        supportId: support12.supportId,

        missingForFullPass:
          "Real Browser double-click test and " +
          "Network evidence showing exactly one POST",
      };

      // -----------------------------------------
      // T50-44-13: Partial failure and retry
      // -----------------------------------------
      const marker13 =
        `${RUN_MARKER_PREFIX} T50-44-13 ${executionId}`;

      const support13 = await postSupportSafe(
        "T50-44-13",
        `${marker13} Partial`,
        "Noi dung kiem thu partial failure va retry"
      );

      const firstFile = await postAttachmentSafe(
        "T50-44-13-file1",
        support13.supportId,
        makeJpg(),
        "file1.jpg",
        "image/jpeg"
      );

      // Snapshot DB and storage before
      // the intentionally invalid upload.
      const rowsBeforeInvalid =
        await getSupportAttachments(
          support13.supportId
        );

      const filesBeforeInvalid = (
        await fs.readdir(uploadDir)
      ).sort();

      // Invalid file masquerading as JPG.
      const invalidFile =
        Buffer.from(
          "INVALID_T50_ATTACHMENT_MAGIC_BYTES"
        );

      const invalidAttempt =
        await postAttachmentSafe(
          "T50-44-13-invalid",
          support13.supportId,
          invalidFile,
          "file2.jpg",
          "image/jpeg"
        );

      const rowsAfterInvalid =
        await getSupportAttachments(
          support13.supportId
        );

      const filesAfterInvalid = (
        await fs.readdir(uploadDir)
      ).sort();

      const invalidRejected =
        invalidAttempt.httpStatus === 400 &&
        invalidAttempt.errorCode ===
          "ATTACHMENT_TYPE_INVALID";

      const dbUnchangedAfterInvalid =
        rowsAfterInvalid.length ===
          rowsBeforeInvalid.length &&
        rowsBeforeInvalid.every((before) =>
          rowsAfterInvalid.some(
            (after) =>
              after.TEP_MA === before.TEP_MA
          )
        );

      const storageUnchangedAfterInvalid =
        JSON.stringify(filesBeforeInvalid) ===
        JSON.stringify(filesAfterInvalid);

      // Retry with a valid PNG.
      const retriedFile = await postAttachmentSafe(
        "T50-44-13-file2-retry",
        support13.supportId,
        makePng(),
        "file2.png",
        "image/png"
      );

      // Third valid attachment.
      const thirdFile = await postAttachmentSafe(
        "T50-44-13-file3",
        support13.supportId,
        makePdf(),
        "file3.pdf",
        "application/pdf"
      );

      const finalRows13 =
        await getSupportAttachments(
          support13.supportId
        );

      const expected13 = [
        {
          id: firstFile.attachmentId,
          mime: "image/jpeg",
        },
        {
          id: retriedFile.attachmentId,
          mime: "image/png",
        },
        {
          id: thirdFile.attachmentId,
          mime: "application/pdf",
        },
      ];

      const case13Pass =
        invalidRejected &&
        dbUnchangedAfterInvalid &&
        storageUnchangedAfterInvalid &&
        verifyAttachmentSet(
          finalRows13,
          expected13
        );

      results["T50-44-13"] = case13Pass;

      evidence["T50-44-13"] = {
        supportId: support13.supportId,
        invalidUploadHttpStatus:
          invalidAttempt.httpStatus,

        invalidErrorCode:
          invalidAttempt.errorCode,

        dbUnchangedAfterInvalid,
        storageUnchangedAfterInvalid,

        finalAttachmentIds: [
          firstFile.attachmentId,
          retriedFile.attachmentId,
          thirdFile.attachmentId,
        ],

        finalDbCount: finalRows13.length,
        passed: case13Pass,
      };

      // -----------------------------------------
      // T50-44-14: Uncertain response handling
      // -----------------------------------------
      const marker14 =
        `${RUN_MARKER_PREFIX} T50-44-14 ${executionId}`;

      const support14 = await postSupportSafe(
        "T50-44-14",
        `${marker14} TimeoutCheck`,
        "Noi dung kiem thu DB lookup khi " +
        "client khong biet ket qua"
      );

      const [rows14] = await connection.execute(
        `SELECT
           YCHT_MA,
           YCHT_TRANG_THAI
         FROM YEU_CAU_HT
         WHERE YCHT_TIEU_DE = ?
           AND ND_MA = ?`,
        [
          `${marker14} TimeoutCheck`,
          sidecarUser.id,
        ]
      );

      const db14Ok =
        rows14.length === 1 &&
        rows14[0].YCHT_MA ===
          support14.supportId &&
        rows14[0].YCHT_TRANG_THAI ===
          "CHO_XU_LY";

      // This verifies DB lookup only.
      // It does not inject a browser timeout.
      results["T50-44-14"] = "PARTIAL";

      evidence["T50-44-14"] = {
        backendDbLookupVerified: db14Ok,
        supportId: support14.supportId,
        dbRecordCount: rows14.length,

        missingForFullPass:
          "Browser timeout/fault injection, " +
          "uncertain notification, and proof " +
          "that no automatic retry POST occurs",
      };

      // -----------------------------------------
      // Final integrity verification
      // -----------------------------------------
      const protectedIntegrity =
        await verifyProtectedFiles(
          uploadDir,
          protectedFileHashes
        );

      if (!protectedIntegrity.valid) {
        throw new Error(
          "Protected physical files changed: " +
          JSON.stringify(
            protectedIntegrity.changed
          )
        );
      }

      const finalFileEntries =
        await fs.readdir(uploadDir, {
          withFileTypes: true,
        });

      const allPhysicalFiles =
        finalFileEntries
          .filter((entry) => entry.isFile())
          .map((entry) => entry.name);

      const newPhysicalFiles =
        allPhysicalFiles.filter(
          (name) =>
            !protectedFileNames.includes(name)
        );

      if (
        newPhysicalFiles.length >
        WRITE_CAPS.maxPhysicalFiles
      ) {
        throw new Error(
          "New physical file count exceeds cap"
        );
      }

      const finalManifest =
        await readJson(
          sidecarPaths.manifestPath
        );

      const finalJournal =
        await loadJournal();

      const finalCounts = {
        supports:
          finalManifest.resources?.supports
            ?.length || 0,

        attachments:
          finalManifest.resources?.attachments
            ?.length || 0,

        newPhysicalFiles:
          newPhysicalFiles.length,

        totalPhysicalFiles:
          allPhysicalFiles.length,
      };

      if (
        finalCounts.supports >
          WRITE_CAPS.maxSupports ||
        finalCounts.attachments >
          WRITE_CAPS.maxAttachments
      ) {
        throw new Error(
          "Final Sidecar resource caps exceeded"
        );
      }

      const unresolvedOps =
        finalJournal.entries.filter(
          (entry) =>
            entry.status === OP.INTENT ||
            entry.status === OP.UNCERTAIN
        );

      const summary = {
        executed: true,
        database: actualDatabase,
        executionId,

        results,
        evidence,
        actualResources: finalCounts,

        journal: {
          totalEntries:
            finalJournal.entries.length,
          unresolvedCount:
            unresolvedOps.length,
        },

        protectedFileIntegrity:
          protectedIntegrity,

        notes: {
          "T50-44-07":
            "Backend integration verdict only",
          "T50-44-12":
            "PARTIAL: Browser evidence missing",
          "T50-44-13":
            "Backend integration verdict only",
          "T50-44-14":
            "PARTIAL: Fault-injection evidence missing",
        },
      };

      console.log(
        JSON.stringify(
          summary,
          null,
          2
        )
      );

      if (unresolvedOps.length > 0) {
        throw new Error(
          "Execution ended with unresolved " +
          "journal operations"
        );
      }

      if (
        results["T50-44-07"] !== true ||
        results["T50-44-13"] !== true
      ) {
        process.exitCode = 1;
      }

    } finally {
      // Close the local HTTP server.
      await new Promise((resolve) => {
        server.close(() => resolve());
      });
    }

  } finally {
    // Close the MySQL connection.
    await connection.end();
  }
};

// Execute only when called directly.
// Importing this file must not start T50 writes.
if (require.main === module) {
  run().catch((error) => {
    console.error(
      "T44 integration error:",
      error.message
    );

    process.exitCode = 1;
  });
}
