require("dotenv").config();

const {
  assertT50Environment,
  assertT50DatabaseConnection,
  assertT50UploadPathSafety,
} = require("../../config/test-safety");

const startTestServer = async () => {
  assertT50Environment();
  await assertT50UploadPathSafety();

  // Import app and pool only after the environment and upload path pass the guard.
  const app = require("../../app");
  const db = require("../../config/db");
  try {
    await assertT50DatabaseConnection(db);

    const port = Number(process.env.PORT || 3001);
    return await new Promise((resolve, reject) => {
      const server = app.listen(port, () => {
        console.log(`T50 backend is running at http://localhost:${port}`);
        resolve({ server, db });
      });
      server.once("error", reject);
    });
  } catch (error) {
    await db.end().catch(() => {});
    throw error;
  }
};

if (require.main === module) {
  startTestServer().catch((error) => {
    console.error("T50 backend startup refused:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { startTestServer };
