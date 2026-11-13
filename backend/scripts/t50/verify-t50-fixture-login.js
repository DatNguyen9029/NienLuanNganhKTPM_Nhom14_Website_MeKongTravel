require("dotenv").config();

const db = require("../../config/db");
const {
  assertT50Environment,
  assertT50DatabaseConnection,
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

const getRunId = () => {
  const argument = process.argv.slice(2).find((item) => item.startsWith("--run-id="));
  return assertRunId(argument?.slice("--run-id=".length));
};

const login = async (baseUrl, credentials, expected) => {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: credentials.email, matKhau: credentials.password }),
  });
  const body = await response.json();
  if (response.status !== 200
      || body.data?.user?.ND_MA !== expected.id
      || body.data?.user?.ND_VAI_TRO !== expected.role
      || !body.data?.accessToken) {
    throw new Error(`Login verification failed for ${expected.role}`);
  }
};

const run = async () => {
  assertT50Environment();
  await assertT50DatabaseConnection(db);
  const runId = getRunId();
  const { manifestPath, credentialPath } = getRunPaths(runId);
  const [manifest, encryptedCredentials] = await Promise.all([
    readJson(manifestPath),
    readJson(credentialPath),
  ]);
  const credentials = decryptLocalCredentials(encryptedCredentials);
  if (manifest.runId !== runId || credentials.runId !== runId) {
    throw new Error("RUN_ID does not match the local T50 files");
  }
  const managed = getManagedAccounts(manifest);
  assertManagedCredentials(credentials, managed);

  const baseUrl = `http://127.0.0.1:${Number(process.env.PORT || 3001)}`;
  await login(baseUrl, credentials.user, managed.user);
  await login(baseUrl, credentials.admin, managed.admin);
  if (managed.outsider) await login(baseUrl, credentials.outsider, managed.outsider);
  console.log(JSON.stringify({
    runId,
    userLogin: true,
    adminLogin: true,
    outsiderLogin: Boolean(managed.outsider),
  }, null, 2));
};

run()
  .catch((error) => {
    console.error("T50 fixture login verification failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
