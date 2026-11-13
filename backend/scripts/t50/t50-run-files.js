const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const backendRoot = path.resolve(__dirname, "../..");
const runDirectory = path.join(backendRoot, ".t50");
const runIdPattern = /^t50-[0-9]{8}t[0-9]{6}z-[0-9a-f]{8}$/;

const assertRunId = (runId) => {
  if (!runIdPattern.test(runId || "")) {
    throw new Error("RUN_ID is missing or invalid");
  }
  return runId;
};

const getRunPaths = (runId) => {
  assertRunId(runId);
  return {
    manifestPath: path.join(runDirectory, `manifest-${runId}.json`),
    credentialPath: path.join(runDirectory, `credentials-${runId}.json`),
  };
};

const ensureRunDirectory = async () => {
  await fs.mkdir(runDirectory, { recursive: true, mode: 0o700 });
  const stats = await fs.lstat(runDirectory);
  if (stats.isSymbolicLink() || !stats.isDirectory()) {
    throw new Error("T50 run directory must be a real directory, not a link");
  }

  const realBackendRoot = await fs.realpath(backendRoot);
  const realRunDirectory = await fs.realpath(runDirectory);
  const relative = path.relative(realBackendRoot, realRunDirectory);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("T50 run directory escapes the backend directory");
  }

  await fs.chmod(runDirectory, 0o700);
  return runDirectory;
};

const writeJsonNew = async (filePath, value) => {
  const serialized = `${JSON.stringify(value, null, 2)}\n`;
  await fs.writeFile(filePath, serialized, { flag: "wx", mode: 0o600 });
  try {
    await fs.chmod(filePath, 0o600);
  } catch (error) {
    await fs.unlink(filePath).catch(() => {});
    throw error;
  }
};

const replaceJsonSecure = async (filePath, value) => {
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  await writeJsonNew(temporaryPath, value);
  try {
    await fs.copyFile(temporaryPath, filePath);
    await fs.chmod(filePath, 0o600);
    await fs.unlink(temporaryPath);
  } catch (error) {
    await fs.unlink(temporaryPath).catch(() => {});
    throw error;
  }
};

const readJson = async (filePath) => JSON.parse(await fs.readFile(filePath, "utf8"));

const deriveCredentialKey = (salt) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is required to protect local T50 credentials");
  return crypto.scryptSync(secret, salt, 32);
};

const encryptLocalCredentials = (credentials) => {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveCredentialKey(salt), iv);
  const plaintext = Buffer.from(JSON.stringify(credentials), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    version: 1,
    algorithm: "aes-256-gcm",
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
};

const decryptLocalCredentials = (encrypted) => {
  if (encrypted?.version !== 1 || encrypted.algorithm !== "aes-256-gcm") {
    throw new Error("Unsupported local T50 credential format");
  }
  const salt = Buffer.from(encrypted.salt, "base64");
  const iv = Buffer.from(encrypted.iv, "base64");
  const tag = Buffer.from(encrypted.tag, "base64");
  const ciphertext = Buffer.from(encrypted.ciphertext, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", deriveCredentialKey(salt), iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plaintext.toString("utf8"));
};

const listRunArtifacts = async () => {
  try {
    return await fs.readdir(runDirectory);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
};

module.exports = {
  runDirectory,
  assertRunId,
  getRunPaths,
  ensureRunDirectory,
  writeJsonNew,
  replaceJsonSecure,
  readJson,
  listRunArtifacts,
  encryptLocalCredentials,
  decryptLocalCredentials,
};
