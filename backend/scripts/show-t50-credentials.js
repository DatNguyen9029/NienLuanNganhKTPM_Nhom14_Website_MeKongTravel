require("dotenv").config();

const {
  assertRunId,
  getRunPaths,
  readJson,
  decryptLocalCredentials,
} = require("./t50-run-files");

const argument = process.argv.slice(2).find((item) => item.startsWith("--run-id="));
const runId = assertRunId(argument?.slice("--run-id=".length));

readJson(getRunPaths(runId).credentialPath)
  .then(decryptLocalCredentials)
  .then((credentials) => {
    if (credentials.runId !== runId) throw new Error("Credential RUN_ID mismatch");
    console.log(JSON.stringify({
      runId,
      user: credentials.user,
      admin: credentials.admin,
    }, null, 2));
  })
  .catch((error) => {
    console.error("Cannot read local T50 credentials:", error.message);
    process.exitCode = 1;
  });
