const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");
require("dotenv").config();
const { migrateItineraryRouteEndpoints } = require("../migrate-itinerary-route-endpoints");

const {
  TEST_DATABASE_NAME,
  assertT50Environment,
} = require("../../config/test-safety");

const shouldReset = process.argv.includes("--reset");

const run = async () => {
  assertT50Environment();

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    multipleStatements: true,
  });

  try {
    if (shouldReset) {
      await connection.query(`DROP DATABASE IF EXISTS \`${TEST_DATABASE_NAME}\``);
      console.log(`♻️ Đã xoá database test ${TEST_DATABASE_NAME}.`);
    }
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${TEST_DATABASE_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await connection.changeUser({ database: TEST_DATABASE_NAME });

    const [databaseRows] = await connection.query(
      "SELECT DATABASE() AS databaseName",
    );
    if (databaseRows[0]?.databaseName !== TEST_DATABASE_NAME) {
      throw new Error("T50 safety check failed after selecting the test database");
    }

    const schema = await fs.readFile(
      path.join(__dirname, "..", "..", "database", "schema.sql"),
      "utf8",
    );
    await connection.query(schema);
    await migrateItineraryRouteEndpoints(connection);

    console.log(`Initialized official schema in ${TEST_DATABASE_NAME}`);
  } finally {
    await connection.end();
  }
};

run().catch((error) => {
  console.error("Test database initialization failed:", error.message);
  process.exitCode = 1;
});
