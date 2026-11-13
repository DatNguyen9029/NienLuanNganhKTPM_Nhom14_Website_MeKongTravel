const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const bcrypt = require("bcryptjs");
require("dotenv").config();

const db = require("../../config/db");
const { createUserRepository } = require("../../repositories/user.repository");
const { registerSchema } = require("../../validators/auth.validator");
const {
  TEST_DATABASE_NAME,
  assertT50Environment,
  assertT50DatabaseConnection,
  assertT50UploadPathSafety,
} = require("../../config/test-safety");
const {
  getRunPaths,
  ensureRunDirectory,
  writeJsonNew,
  listRunArtifacts,
  encryptLocalCredentials,
} = require("./t50-run-files");

const createRunId = () => {
  const timestamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "z").toLowerCase();
  return `t50-${timestamp}-${crypto.randomBytes(4).toString("hex")}`;
};

const createPassword = () => `T50!a9${crypto.randomBytes(24).toString("base64url")}`;

const validateRegistration = (input) => {
  const { error, value } = registerSchema.validate({
    ...input,
    xacNhanMatKhau: input.matKhau,
  }, { abortEarly: false });
  if (error) throw new Error(`Generated fixture is invalid: ${error.message}`);
  return value;
};

const run = async () => {
  assertT50Environment();
  await assertT50UploadPathSafety();
  await ensureRunDirectory();

  const artifacts = await listRunArtifacts();
  if (artifacts.some((name) => /^(manifest|credentials)-t50-.*\.json$/.test(name))) {
    throw new Error("A T50 run artifact already exists; inspect it before creating another fixture");
  }

  const runId = createRunId();
  const userInput = validateRegistration({
    hoTen: `T50 Manual User ${runId.slice(-8)}`,
    email: `t50-user-${runId}@example.com`,
    matKhau: createPassword(),
  });
  const adminInput = validateRegistration({
    hoTen: `T50 Manual Admin ${runId.slice(-8)}`,
    email: `t50-admin-${runId}@example.com`,
    matKhau: createPassword(),
  });
  const { manifestPath, credentialPath } = getRunPaths(runId);

  const connection = await db.getConnection();
  let transactionStarted = false;
  let committed = false;
  let credentialWritten = false;
  let manifestWritten = false;

  try {
    await assertT50DatabaseConnection(connection);
    const [existingT50Users] = await connection.execute(
      "SELECT ND_MA FROM NGUOI_DUNG WHERE ND_EMAIL LIKE ? LIMIT 1",
      ["t50-%@example.com"],
    );
    if (existingT50Users.length > 0) {
      throw new Error("A T50 account already exists; fixture creation refused");
    }

    const userPasswordHash = await bcrypt.hash(userInput.matKhau, 12);
    const adminPasswordHash = await bcrypt.hash(adminInput.matKhau, 12);

    await connection.beginTransaction();
    transactionStarted = true;
    const repository = createUserRepository(connection);
    const user = await repository.create({
      hoTen: userInput.hoTen,
      email: userInput.email,
      passwordHash: userPasswordHash,
    });
    const admin = await repository.create({
      hoTen: adminInput.hoTen,
      email: adminInput.email,
      passwordHash: adminPasswordHash,
    });

    const [promotion] = await connection.execute(
      `UPDATE NGUOI_DUNG
          SET ND_VAI_TRO = ?, ND_NGAY_CAP_NHAT = NOW()
        WHERE ND_MA = ? AND ND_EMAIL = ? AND ND_VAI_TRO = ? AND ND_TRANG_THAI = ?`,
      ["ADMIN", admin.ND_MA, adminInput.email, "USER", "HOAT_DONG"],
    );
    if (promotion.affectedRows !== 1) throw new Error("Admin promotion did not affect exactly one fixture account");

    const [createdRows] = await connection.execute(
      `SELECT ND_MA, ND_EMAIL, ND_VAI_TRO, ND_TRANG_THAI, ND_MAT_KHAU_HASH
         FROM NGUOI_DUNG
        WHERE ND_MA IN (?, ?)
        ORDER BY ND_MA`,
      [user.ND_MA, admin.ND_MA],
    );
    if (createdRows.length !== 2) throw new Error("Fixture verification did not find exactly two accounts");

    const createdUser = createdRows.find((row) => row.ND_MA === user.ND_MA);
    const createdAdmin = createdRows.find((row) => row.ND_MA === admin.ND_MA);
    const validFixture = createdUser?.ND_VAI_TRO === "USER"
      && createdAdmin?.ND_VAI_TRO === "ADMIN"
      && createdUser.ND_TRANG_THAI === "HOAT_DONG"
      && createdAdmin.ND_TRANG_THAI === "HOAT_DONG"
      && await bcrypt.compare(userInput.matKhau, createdUser.ND_MAT_KHAU_HASH)
      && await bcrypt.compare(adminInput.matKhau, createdAdmin.ND_MAT_KHAU_HASH);
    if (!validFixture) throw new Error("Fixture role, status, or password hash verification failed");

    const createdAt = new Date().toISOString();
    const manifest = {
      version: 1,
      runId,
      databaseName: TEST_DATABASE_NAME,
      createdAt,
      accounts: {
        user: { id: user.ND_MA, email: userInput.email, role: "USER" },
        admin: { id: admin.ND_MA, email: adminInput.email, role: "ADMIN" },
      },
      supportRequestIds: [],
      attachmentIds: [],
      historyIds: [],
      userStatusObservations: [],
      lastCapturedAt: null,
      cleanup: { status: "ACTIVE", cleanedAt: null },
    };
    const credentials = {
      version: 1,
      runId,
      databaseName: TEST_DATABASE_NAME,
      createdAt,
      user: { email: userInput.email, password: userInput.matKhau },
      admin: { email: adminInput.email, password: adminInput.matKhau },
    };

    await writeJsonNew(credentialPath, encryptLocalCredentials(credentials));
    credentialWritten = true;
    await writeJsonNew(manifestPath, manifest);
    manifestWritten = true;
    await connection.commit();
    committed = true;

    console.log(JSON.stringify({
      created: true,
      runId,
      userId: user.ND_MA,
      adminId: admin.ND_MA,
      manifestFile: `backend/.t50/manifest-${runId}.json`,
      credentialFile: `backend/.t50/credentials-${runId}.json`,
    }, null, 2));
  } catch (error) {
    if (transactionStarted && !committed) await connection.rollback().catch(() => {});
    if (!committed) {
      if (manifestWritten) await fs.unlink(manifestPath).catch(() => {});
      if (credentialWritten) await fs.unlink(credentialPath).catch(() => {});
    }
    throw error;
  } finally {
    connection.release();
    await db.end();
  }
};

run().catch((error) => {
  console.error("T50 fixture creation failed:", error.message);
  process.exitCode = 1;
});
