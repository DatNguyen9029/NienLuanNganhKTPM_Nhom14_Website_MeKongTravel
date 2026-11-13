const bcrypt = require("bcryptjs");
const mysql = require("mysql2/promise");
require("dotenv").config();

const {
  TEST_DATABASE_NAME,
  assertT50Environment,
  assertT50DatabaseConnection,
} = require("../../config/test-safety");
const { readJson, decryptLocalCredentials } = require("./t50-run-files");
const { getSidecarPaths } = require("./manage-t50-extension");
const { placeholders } = require("./t50-fixture-accounts");

const run = async () => {
  assertT50Environment();

  const paths = getSidecarPaths();
  const manifest = await readJson(paths.manifestPath);
  const encryptedCreds = await readJson(paths.credentialPath);
  const decryptedCreds = decryptLocalCredentials(encryptedCreds);

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: TEST_DATABASE_NAME,
  });

  try {
    const actualDatabase = await assertT50DatabaseConnection(connection);

    // 1. Verify counts in DB
    const [counts] = await connection.query(`
      SELECT
        (SELECT COUNT(*) FROM NGUOI_DUNG) AS totalUsers,
        (SELECT COUNT(*) FROM TINH_THANH) AS totalProvinces,
        (SELECT COUNT(*) FROM LOAI_DIA_DIEM) AS totalTypes,
        (SELECT COUNT(*) FROM DIA_DIEM) AS totalDestinations,
        (SELECT COUNT(*) FROM DIA_DIEM_HINH_ANH) AS totalImages,
        (SELECT COUNT(*) FROM YEU_CAU_HT) AS totalSupports,
        (SELECT COUNT(*) FROM TEP_DINH_KEM) AS totalAttachments,
        (SELECT COUNT(*) FROM LICH_SU_HT) AS totalHistories
    `);

    const c = counts[0];
    if (c.totalUsers !== 11) throw new Error(`Expected 11 users, found ${c.totalUsers}`);
    if (c.totalProvinces !== 2) throw new Error(`Expected 2 provinces, found ${c.totalProvinces}`);
    if (c.totalTypes !== 2) throw new Error(`Expected 2 types, found ${c.totalTypes}`);
    if (c.totalDestinations !== 21) throw new Error(`Expected 21 destinations, found ${c.totalDestinations}`);
    if (c.totalSupports !== 14 || c.totalAttachments !== 8 || c.totalHistories !== 5) {
      throw new Error(`Legacy support fixtures modified!`);
    }

    // 2. Verify exact accounts
    const accountIds = manifest.resources.accounts.map((a) => a.id);
    const [accountRows] = await connection.execute(
      `SELECT ND_MA, ND_EMAIL, ND_VAI_TRO, ND_TRANG_THAI, ND_MAT_KHAU_HASH
         FROM NGUOI_DUNG WHERE ND_MA IN (${placeholders(accountIds)})`,
      accountIds
    );

    if (accountRows.length !== 8) throw new Error(`Expected 8 sidecar accounts in DB`);

    const passwordsValid = {};
    for (const [key, cred] of Object.entries(decryptedCreds.accounts)) {
      const dbRow = accountRows.find((r) => r.ND_MA === cred.id);
      if (!dbRow) throw new Error(`Account ${key} (${cred.id}) not in DB`);
      if (dbRow.ND_EMAIL !== cred.email) throw new Error(`Email mismatch for ${key}`);
      if (dbRow.ND_VAI_TRO !== cred.role) throw new Error(`Role mismatch for ${key}`);
      if (dbRow.ND_TRANG_THAI !== cred.status) throw new Error(`Status mismatch for ${key}`);
      const valid = await bcrypt.compare(cred.password, dbRow.ND_MAT_KHAU_HASH);
      if (!valid) throw new Error(`Password mismatch for ${key}`);
      passwordsValid[key] = true;
    }

    // 3. Verify provinces, types, destinations markers
    const [destRows] = await connection.execute(
      `SELECT COUNT(*) AS activeCount FROM DIA_DIEM WHERE DD_TRANG_THAI = 'HOAT_DONG'`
    );
    const [lockedUsers] = await connection.execute(
      `SELECT COUNT(*) AS lockedCount FROM NGUOI_DUNG WHERE ND_TRANG_THAI = 'DA_KHOA'`
    );

    console.log(JSON.stringify({
      verified: true,
      database: actualDatabase,
      extensionId: manifest.extensionId,
      status: manifest.status,
      counts: {
        totalUsers: c.totalUsers,
        totalProvinces: c.totalProvinces,
        totalTypes: c.totalTypes,
        totalDestinations: c.totalDestinations,
        totalSupports: c.totalSupports,
        totalAttachments: c.totalAttachments,
        totalHistories: c.totalHistories,
        activeDestinations: destRows[0].activeCount,
        lockedUsers: lockedUsers[0].lockedCount,
      },
      credentialsDecrypted: true,
      passwordsVerified: passwordsValid,
    }, null, 2));
  } finally {
    await connection.end();
  }
};

run().catch((error) => {
  console.error("Sidecar verification error:", error.message);
  process.exitCode = 1;
});
