const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const bcrypt = require("bcryptjs");
require("dotenv").config();

const db = require("../../config/db");
const { registerSchema } = require("../../validators/auth.validator");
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
  encryptLocalCredentials,
  decryptLocalCredentials,
} = require("./t50-run-files");
const {
  getManagedAccounts,
  assertCredentialAccount,
} = require("./t50-fixture-accounts");

const EXPECTED_RUN_ID = "t50-20261103t065352z-e392ef26";
const EXPECTED_BUSINESS_COUNTS = {
  supportRequests: 6,
  attachments: 7,
  historyEntries: 4,
};

const getOptions = () => {
  const args = process.argv.slice(2);
  const value = (name) => args.find((item) => item.startsWith(`${name}=`))?.slice(name.length + 1);
  const runId = assertRunId(value("--run-id"));
  const execute = args.includes("--execute");
  if (runId !== EXPECTED_RUN_ID) {
    throw new Error(`This outsider fixture script is scoped only to ${EXPECTED_RUN_ID}`);
  }
  if (execute && value("--confirm-run-id") !== runId) {
    throw new Error("Creating or recovering an outsider requires --confirm-run-id with the exact RUN_ID");
  }
  return { runId, execute };
};

const createPassword = () => `T50!o9${crypto.randomBytes(24).toString("base64url")}`;

const validateGeneratedInput = (runId, password) => {
  const input = {
    hoTen: `T50 Outsider ${runId.slice(-8)}`,
    email: `t50-outsider-${runId}@example.com`,
    matKhau: password,
    xacNhanMatKhau: password,
  };
  const { error, value } = registerSchema.validate(input, { abortEarly: false });
  if (error) throw new Error(`Generated outsider fixture is invalid: ${error.message}`);
  return value;
};

const snapshot = async (uploadDirectory) => {
  const [rows] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM NGUOI_DUNG) AS accounts,
      (SELECT COUNT(*) FROM YEU_CAU_HT) AS supportRequests,
      (SELECT COUNT(*) FROM TEP_DINH_KEM) AS attachments,
      (SELECT COUNT(*) FROM LICH_SU_HT) AS historyEntries
  `);
  const files = await fs.readdir(uploadDirectory, { withFileTypes: true });
  if (files.some((entry) => !entry.isFile() || entry.isSymbolicLink())) {
    throw new Error("Unexpected non-file entry in the T50 upload directory");
  }
  return {
    accounts: Number(rows[0].accounts),
    supportRequests: Number(rows[0].supportRequests),
    attachments: Number(rows[0].attachments),
    historyEntries: Number(rows[0].historyEntries),
    physicalFiles: files.length,
  };
};

const assertBusinessBaseline = (current) => {
  if (current.supportRequests !== EXPECTED_BUSINESS_COUNTS.supportRequests
      || current.attachments !== EXPECTED_BUSINESS_COUNTS.attachments
      || current.historyEntries !== EXPECTED_BUSINESS_COUNTS.historyEntries
      || current.physicalFiles !== EXPECTED_BUSINESS_COUNTS.attachments) {
    throw new Error("T50 business data no longer matches the approved outsider baseline");
  }
};

const assertOutsiderRow = (row, account) => {
  if (!row
      || row.ND_MA !== account.id
      || row.ND_EMAIL !== account.email
      || row.ND_VAI_TRO !== "USER"
      || row.ND_TRANG_THAI !== "HOAT_DONG") {
    throw new Error("Outsider database row does not match the staged fixture identity");
  }
};

const run = async () => {
  const { runId, execute } = getOptions();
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
      || manifest.databaseName !== TEST_DATABASE_NAME
      || credentials.databaseName !== TEST_DATABASE_NAME
      || databaseName !== TEST_DATABASE_NAME
      || manifest.cleanup?.status !== "ACTIVE") {
    throw new Error("RUN_ID, database, credentials, or ACTIVE manifest status mismatch");
  }

  const managed = getManagedAccounts(manifest, { allowPending: true });
  assertCredentialAccount(credentials, "user", managed.user);
  assertCredentialAccount(credentials, "admin", managed.admin);

  let candidate = managed.outsider || managed.pendingOutsider || null;
  if (credentials.outsider) {
    const credentialCandidate = {
      id: credentials.outsider.id,
      email: credentials.outsider.email,
      role: "USER",
    };
    const candidateManifest = {
      ...manifest,
      pendingOutsider: undefined,
      accounts: { ...manifest.accounts, outsider: credentialCandidate },
    };
    const validatedCandidate = getManagedAccounts(candidateManifest).outsider;
    if (candidate
        && (candidate.id !== validatedCandidate.id || candidate.email !== validatedCandidate.email)) {
      throw new Error("Outsider identity differs between manifest and encrypted credentials");
    }
    candidate = validatedCandidate;
    assertCredentialAccount(credentials, "outsider", candidate);
  } else if (candidate) {
    throw new Error("Manifest contains outsider state without recoverable encrypted credentials");
  }

  const before = await snapshot(environment.uploadDirectory);
  assertBusinessBaseline(before);
  const outsiderEmailPattern = `t50-outsider-${runId}@%`;
  const [knownOutsiders] = await db.execute(
    `SELECT ND_MA, ND_EMAIL, ND_VAI_TRO, ND_TRANG_THAI
       FROM NGUOI_DUNG
      WHERE ND_EMAIL LIKE ?`,
    [outsiderEmailPattern],
  );
  if (!candidate && knownOutsiders.length > 0) {
    throw new Error("An unmanaged outsider-like account already exists; automatic adoption is refused");
  }
  if (candidate && knownOutsiders.length > 1) {
    throw new Error("More than one outsider-like account exists; recovery is refused");
  }
  if (candidate && knownOutsiders.length === 1) {
    assertOutsiderRow(knownOutsiders[0], candidate);
  }
  const expectedAccountCount = 2 + knownOutsiders.length;
  if (before.accounts !== expectedAccountCount) {
    throw new Error("Database contains an account outside the managed T50 fixture");
  }

  if (!candidate && !execute) {
    console.log(JSON.stringify({
      runId,
      dryRun: true,
      databaseName,
      manifestStatus: manifest.cleanup.status,
      recoveryState: "READY_TO_STAGE",
      currentAccountCount: before.accounts,
      businessCountsUnchanged: true,
      credentialOrManifestChanged: false,
    }, null, 2));
    return;
  }

  let workingManifest = manifest;
  let workingCredentials = credentials;
  if (!candidate) {
    const password = createPassword();
    const input = validateGeneratedInput(runId, password);
    candidate = {
      id: crypto.randomUUID(),
      email: input.email,
      role: "USER",
    };
    workingCredentials = {
      ...credentials,
      outsider: { id: candidate.id, email: candidate.email, password },
    };
    await replaceJsonSecure(credentialPath, encryptLocalCredentials(workingCredentials));
  }

  if (!workingManifest.pendingOutsider && !workingManifest.accounts.outsider) {
    workingManifest = {
      ...workingManifest,
      pendingOutsider: {
        ...candidate,
        stagedAt: new Date().toISOString(),
      },
    };
    await replaceJsonSecure(manifestPath, workingManifest);
  }

  candidate = { id: candidate.id, email: candidate.email, role: "USER" };

  const [candidateRows] = await db.execute(
    `SELECT ND_MA, ND_EMAIL, ND_VAI_TRO, ND_TRANG_THAI
       FROM NGUOI_DUNG
      WHERE ND_MA = ? OR ND_EMAIL = ?`,
    [candidate.id, candidate.email],
  );
  if (candidateRows.length === 0) {
    const passwordHash = await bcrypt.hash(workingCredentials.outsider.password, 12);
    const connection = await db.getConnection();
    let transactionStarted = false;
    try {
      await assertT50DatabaseConnection(connection);
      await connection.beginTransaction();
      transactionStarted = true;
      const [collisionRows] = await connection.execute(
        "SELECT ND_MA FROM NGUOI_DUNG WHERE ND_MA = ? OR ND_EMAIL = ? FOR UPDATE",
        [candidate.id, candidate.email],
      );
      if (collisionRows.length > 0) throw new Error("Outsider UUID or email collision detected");
      await connection.execute(
        `INSERT INTO NGUOI_DUNG
          (ND_MA, ND_HO_TEN, ND_EMAIL, ND_MAT_KHAU_HASH, ND_VAI_TRO, ND_TRANG_THAI, ND_NGAY_TAO)
         VALUES (?, ?, ?, ?, 'USER', 'HOAT_DONG', NOW())`,
        [candidate.id, `T50 Outsider ${runId.slice(-8)}`, candidate.email, passwordHash],
      );
      await connection.commit();
      transactionStarted = false;
    } catch (error) {
      if (transactionStarted) await connection.rollback().catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  } else {
    if (candidateRows.length !== 1) throw new Error("Outsider identity collision detected");
    assertOutsiderRow(candidateRows[0], candidate);
  }

  const [createdRows] = await db.execute(
    `SELECT ND_MA, ND_EMAIL, ND_VAI_TRO, ND_TRANG_THAI
       FROM NGUOI_DUNG
      WHERE ND_MA = ? AND ND_EMAIL = ?`,
    [candidate.id, candidate.email],
  );
  if (createdRows.length !== 1) throw new Error("Outsider creation could not be verified");
  assertOutsiderRow(createdRows[0], candidate);

  const finalizedManifest = {
    ...workingManifest,
    accounts: { ...workingManifest.accounts, outsider: candidate },
  };
  delete finalizedManifest.pendingOutsider;
  await replaceJsonSecure(manifestPath, finalizedManifest);

  const after = await snapshot(environment.uploadDirectory);
  assertBusinessBaseline(after);
  if (after.accounts !== 3) throw new Error("Final outsider account count is not three");
  console.log(JSON.stringify({
    runId,
    createdOrRecovered: true,
    outsiderId: candidate.id,
    manifestStatus: finalizedManifest.cleanup.status,
    accountCountBefore: before.accounts,
    accountCountAfter: after.accounts,
    businessCountsUnchanged: true,
    credentialStoredEncrypted: true,
  }, null, 2));
};

run()
  .catch((error) => {
    console.error("T50 outsider fixture preparation failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
