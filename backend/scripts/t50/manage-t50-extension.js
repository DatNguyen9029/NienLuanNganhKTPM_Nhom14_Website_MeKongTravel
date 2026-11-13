const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const mysql = require("mysql2/promise");
require("dotenv").config();

const {
  TEST_DATABASE_NAME,
  assertT50Environment,
  assertT50DatabaseConnection,
} = require("../../config/test-safety");
const {
  getRunPaths,
  readJson,
  writeJsonNew,
  replaceJsonSecure,
  encryptLocalCredentials,
  runDirectory,
} = require("./t50-run-files");
const {
  proposeExtension,
  validateSidecar,
  previewCleanup,
} = require("./t50-extension-plan");
const { placeholders } = require("./t50-fixture-accounts");

const SIDECAR_EXTENSION_ID = "completion-20261105";

const getSidecarPaths = (extensionId = SIDECAR_EXTENSION_ID) => ({
  manifestPath: path.join(runDirectory, `manifest-sidecar-${extensionId}.json`),
  credentialPath: path.join(runDirectory, `credentials-sidecar-${extensionId}.json`),
});

const getCliOptions = () => {
  const args = process.argv.slice(2);
  const getValue = (name) => args.find((item) => item.startsWith(`${name}=`))?.slice(name.length + 1);
  const action = args.includes("--cleanup") ? "cleanup" : "create";
  const execute = args.includes("--execute");
  const extensionId = getValue("--extension-id") || SIDECAR_EXTENSION_ID;
  const confirmExtensionId = getValue("--confirm-extension-id");
  const parentRunId = getValue("--parent-run-id") || "t50-20261103t065352z-e392ef26";

  if (execute && confirmExtensionId !== extensionId) {
    throw new Error(`Real execution requires --confirm-extension-id=${extensionId}`);
  }

  return { action, execute, extensionId, parentRunId };
};

const createRandomPassword = () => `T50!ext${crypto.randomBytes(18).toString("base64url")}`;

const handleCreate = async (connection, options, parentManifest) => {
  const { execute, extensionId } = options;
  const { manifestPath, credentialPath } = getSidecarPaths(extensionId);

  // Check if sidecar manifest already exists
  try {
    await fs.access(manifestPath);
    throw new Error(`Sidecar manifest already exists at ${manifestPath}. Run cleanup first if recreating.`);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  const plan = proposeExtension(parentManifest);
  validateSidecar(plan, parentManifest);

  const rawCredentials = {
    version: 1,
    extensionId: plan.extensionId,
    parentRunId: plan.parentRunId,
    databaseName: TEST_DATABASE_NAME,
    createdAt: new Date().toISOString(),
    accounts: {},
  };

  const accountPasswords = {};
  for (const acc of plan.resources.accounts) {
    const pwd = createRandomPassword();
    accountPasswords[acc.id] = pwd;
    rawCredentials.accounts[acc.key] = {
      id: acc.id,
      email: acc.email,
      role: acc.role,
      status: acc.status,
      password: pwd,
    };
  }

  if (!execute) {
    console.log(JSON.stringify({
      dryRun: true,
      action: "create",
      extensionId: plan.extensionId,
      parentRunId: plan.parentRunId,
      databaseName: TEST_DATABASE_NAME,
      marker: plan.marker,
      status: plan.status,
      plannedCounts: plan.plannedCounts,
      order: ["accounts", "provinces", "types", "destinations"],
      note: "No SQL executed, no files written. Provide --execute --confirm-extension-id=" + extensionId + " to apply.",
    }, null, 2));
    return;
  }

  let transactionStarted = false;
  let filesWritten = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    await assertT50DatabaseConnection(connection);

    // 1. Insert Accounts
    for (const acc of plan.resources.accounts) {
      const pwdHash = await bcrypt.hash(accountPasswords[acc.id], 12);
      await connection.execute(
        `INSERT INTO NGUOI_DUNG (ND_MA, ND_HO_TEN, ND_EMAIL, ND_MAT_KHAU_HASH, ND_VAI_TRO, ND_TRANG_THAI, ND_NGAY_TAO, ND_NGAY_CAP_NHAT)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [acc.id, acc.name, acc.email, pwdHash, acc.role, acc.status]
      );
    }

    // 2. Insert Provinces
    for (const prov of plan.resources.provinces) {
      const adminCode = `HC-${prov.id.slice(0, 14)}`;
      await connection.execute(
        `INSERT INTO TINH_THANH (TT_MA, TT_TEN, TT_MA_HC, TT_MO_TA, TT_TRANG_THAI, TT_NGAY_TAO, TT_NGAY_CAP_NHAT)
         VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
        [prov.id, prov.name, adminCode, `Mô tả ${prov.name}`, prov.status]
      );
    }

    // 3. Insert Types
    for (const typ of plan.resources.types) {
      await connection.execute(
        `INSERT INTO LOAI_DIA_DIEM (LDD_MA, LDD_TEN, LDD_MO_TA, LDD_NGAY_TAO, LDD_NGAY_CAP_NHAT)
         VALUES (?, ?, ?, NOW(), NOW())`,
        [typ.id, typ.name, `Mô tả ${typ.name}`]
      );
    }

    // 4. Insert Destinations
    for (const dest of plan.resources.destinations) {
      await connection.execute(
        `INSERT INTO DIA_DIEM (DD_MA, DD_TEN, DD_DIA_CHI, DD_MO_TA, DD_HINH_ANH_URL, DD_GIO_MO, DD_GIO_DONG, DD_CHI_PHI_THAM_KHAO, DD_THOI_GIAN_THAM_QUAN, DD_TRANG_THAI, DD_NGAY_TAO, DD_NGAY_CAP_NHAT, LDD_MA, TT_MA)
         VALUES (?, ?, ?, ?, NULL, '08:00', '17:00', 50000.00, 2.0, ?, NOW(), NOW(), ?, ?)`,
        [
          dest.id,
          dest.name,
          `Địa chỉ ${dest.name}`,
          `Mô tả chi tiết ${dest.name}`,
          dest.status,
          dest.typeId,
          dest.provinceId,
        ]
      );
    }

    const activeSidecar = {
      ...plan,
      status: "ACTIVE",
      activatedAt: new Date().toISOString(),
    };

    const encryptedCredentials = encryptLocalCredentials(rawCredentials);
    await writeJsonNew(credentialPath, encryptedCredentials);
    await writeJsonNew(manifestPath, activeSidecar);
    filesWritten = true;

    await connection.commit();
    transactionStarted = false;

    console.log(JSON.stringify({
      executed: true,
      action: "create",
      extensionId: plan.extensionId,
      status: "ACTIVE",
      inserted: {
        accounts: plan.resources.accounts.length,
        provinces: plan.resources.provinces.length,
        types: plan.resources.types.length,
        destinations: plan.resources.destinations.length,
      },
      manifestFile: manifestPath,
      credentialFile: credentialPath,
    }, null, 2));
  } catch (error) {
    if (transactionStarted) await connection.rollback().catch(() => {});
    if (filesWritten) {
      await fs.unlink(manifestPath).catch(() => {});
      await fs.unlink(credentialPath).catch(() => {});
    }
    throw error;
  }
};

const handleCleanup = async (connection, options, parentManifest) => {
  const { execute, extensionId } = options;
  const { manifestPath, credentialPath } = getSidecarPaths(extensionId);

  const sidecar = await readJson(manifestPath);
  if (sidecar.extensionId !== extensionId || sidecar.databaseName !== TEST_DATABASE_NAME) {
    throw new Error("Sidecar identity does not match current run/database");
  }

  // Snapshot database rows for sidecar
  const accountIds = sidecar.resources.accounts.map((r) => r.id);
  const provinceIds = sidecar.resources.provinces.map((r) => r.id);
  const typeIds = sidecar.resources.types.map((r) => r.id);
  const destinationIds = sidecar.resources.destinations.map((r) => r.id);
  const supportIds = (sidecar.resources.supports || []).map((r) => r.id);
  const attachmentIds = (sidecar.resources.attachments || []).map((r) => r.id);
  const historyIds = (sidecar.resources.histories || []).map((r) => r.id);

  const [dbDestinations] = destinationIds.length > 0
    ? await connection.execute(
        `SELECT DD_MA AS id, DD_TEN AS name, TT_MA AS provinceId, LDD_MA AS typeId, DD_TRANG_THAI AS status
           FROM DIA_DIEM WHERE DD_MA IN (${placeholders(destinationIds)})`,
        destinationIds
      )
    : [[]];

  const [dbTypes] = typeIds.length > 0
    ? await connection.execute(
        `SELECT LDD_MA AS id, LDD_TEN AS name FROM LOAI_DIA_DIEM WHERE LDD_MA IN (${placeholders(typeIds)})`,
        typeIds
      )
    : [[]];

  const [dbProvinces] = provinceIds.length > 0
    ? await connection.execute(
        `SELECT TT_MA AS id, TT_TEN AS name, TT_TRANG_THAI AS status FROM TINH_THANH WHERE TT_MA IN (${placeholders(provinceIds)})`,
        provinceIds
      )
    : [[]];

  const [dbAccounts] = accountIds.length > 0
    ? await connection.execute(
        `SELECT ND_MA AS id, ND_HO_TEN AS name, ND_EMAIL AS email, ND_VAI_TRO AS role, ND_TRANG_THAI AS status
           FROM NGUOI_DUNG WHERE ND_MA IN (${placeholders(accountIds)})`,
        accountIds
      )
    : [[]];

  const [dbSupports] = supportIds.length > 0
    ? await connection.execute(
        `SELECT YCHT_MA AS id, ND_MA AS userId FROM YEU_CAU_HT WHERE YCHT_MA IN (${placeholders(supportIds)})`,
        supportIds
      )
    : [[]];

  const [dbAttachments] = attachmentIds.length > 0
    ? await connection.execute(
        `SELECT TEP_MA AS id, YCHT_MA AS supportId, TEP_DUONG_DAN AS storedName FROM TEP_DINH_KEM WHERE TEP_MA IN (${placeholders(attachmentIds)})`,
        attachmentIds
      )
    : [[]];

  const [parentAttachments] = parentManifest.attachmentIds?.length > 0
    ? await connection.execute(
        `SELECT TEP_DUONG_DAN AS storedName FROM TEP_DINH_KEM WHERE TEP_MA IN (${placeholders(parentManifest.attachmentIds)})`,
        parentManifest.attachmentIds
      )
    : [[]];
  const protectedStoredNames = parentAttachments.map((r) => r.storedName);

  const { supportUploadDirectory } = require("../../config/upload");
  let physicalNames = [];
  try {
    const uploadEntries = await fs.readdir(supportUploadDirectory, { withFileTypes: true });
    physicalNames = uploadEntries.filter((e) => e.isFile()).map((e) => e.name).sort();
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  // Map to sidecar account format for preview validation
  const mappedAccounts = dbAccounts.map((row) => {
    const reg = sidecar.resources.accounts.find((a) => a.id === row.id);
    return { ...reg };
  });

  const snapshot = {
    accounts: mappedAccounts,
    provinces: dbProvinces.map((row) => ({
      id: row.id,
      name: row.name,
      status: row.status,
    })),
    types: dbTypes.map((row) => ({
      id: row.id,
      name: row.name,
    })),
    destinations: dbDestinations.map((row) => ({
      id: row.id,
      name: row.name,
      provinceId: row.provinceId,
      typeId: row.typeId,
      status: row.status,
    })),
    images: [],
    supports: dbSupports.map((row) => ({
      id: row.id,
      userId: row.userId,
    })),
    attachments: dbAttachments.map((row) => ({
      id: row.id,
      supportId: row.supportId,
      storedName: row.storedName,
    })),
    histories: [],
    outOfScope: [],
    physicalStoredNames: physicalNames,
  };

  const preview = previewCleanup(sidecar, parentManifest, snapshot, protectedStoredNames);

  if (!execute) {
    console.log(JSON.stringify({
      dryRun: true,
      action: "cleanup",
      extensionId,
      parentRunId: sidecar.parentRunId,
      previewOrder: preview.order,
      deletions: {
        attachments: attachmentIds.length,
        supports: supportIds.length,
        destinations: destinationIds.length,
        types: typeIds.length,
        provinces: provinceIds.length,
        accounts: accountIds.length,
        physicalFiles: (sidecar.resources.attachments || []).length,
      },
      note: "No deletions performed. Provide --execute --confirm-extension-id=" + extensionId + " to delete.",
    }, null, 2));
    return;
  }

  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    await assertT50DatabaseConnection(connection);

    // 1. Delete attachments
    if (attachmentIds.length > 0) {
      await connection.execute(
        `DELETE FROM TEP_DINH_KEM WHERE TEP_MA IN (${placeholders(attachmentIds)})`,
        attachmentIds
      );
    }

    // 2. Delete supports
    if (supportIds.length > 0) {
      await connection.execute(
        `DELETE FROM YEU_CAU_HT WHERE YCHT_MA IN (${placeholders(supportIds)})`,
        supportIds
      );
    }

    // 3. Delete destinations
    if (destinationIds.length > 0) {
      await connection.execute(
        `DELETE FROM DIA_DIEM WHERE DD_MA IN (${placeholders(destinationIds)})`,
        destinationIds
      );
    }

    // 4. Delete types
    if (typeIds.length > 0) {
      await connection.execute(
        `DELETE FROM LOAI_DIA_DIEM WHERE LDD_MA IN (${placeholders(typeIds)})`,
        typeIds
      );
    }

    // 5. Delete provinces
    if (provinceIds.length > 0) {
      await connection.execute(
        `DELETE FROM TINH_THANH WHERE TT_MA IN (${placeholders(provinceIds)})`,
        provinceIds
      );
    }

    // 6. Delete accounts
    if (accountIds.length > 0) {
      await connection.execute(
        `DELETE FROM NGUOI_DUNG WHERE ND_MA IN (${placeholders(accountIds)})`,
        accountIds
      );
    }

    await connection.commit();
    transactionStarted = false;

    // Remove physical files belonging to sidecar
    const attachmentStorage = require("../../utils/attachment-storage");
    for (const att of sidecar.resources.attachments || []) {
      if (att.storedName && !protectedStoredNames.includes(att.storedName)) {
        await attachmentStorage.remove(att.storedName);
      }
    }

    // Remove credential file
    await fs.unlink(credentialPath).catch((err) => {
      if (err.code !== "ENOENT") throw err;
    });

    // Update manifest to CLEANED
    await replaceJsonSecure(manifestPath, {
      ...sidecar,
      status: "CLEANED",
      cleanedAt: new Date().toISOString(),
    });

    console.log(JSON.stringify({
      executed: true,
      action: "cleanup",
      extensionId,
      status: "CLEANED",
      deleted: {
        attachments: attachmentIds.length,
        supports: supportIds.length,
        destinations: destinationIds.length,
        types: typeIds.length,
        provinces: provinceIds.length,
        accounts: accountIds.length,
        physicalFiles: (sidecar.resources.attachments || []).length,
      },
    }, null, 2));
  } catch (error) {
    if (transactionStarted) await connection.rollback().catch(() => {});
    throw error;
  }
};

const run = async () => {
  const options = getCliOptions();
  assertT50Environment();

  const { manifestPath: parentManifestPath } = getRunPaths(options.parentRunId);
  const parentManifest = await readJson(parentManifestPath);

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: TEST_DATABASE_NAME,
  });

  try {
    await assertT50DatabaseConnection(connection);
    if (options.action === "create") {
      await handleCreate(connection, options, parentManifest);
    } else {
      await handleCleanup(connection, options, parentManifest);
    }
  } finally {
    await connection.end();
  }
};

if (require.main === module) {
  run().catch((error) => {
    console.error("Extension management error:", error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  SIDECAR_EXTENSION_ID,
  getSidecarPaths,
  handleCreate,
  handleCleanup,
};
