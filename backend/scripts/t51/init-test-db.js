const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");

const backendRoot = path.resolve(__dirname, "..", "..");
const envPath = path.join(backendRoot, ".env.test.local");

require("dotenv").config({ path: envPath });

const { migrateItineraryRouteEndpoints } = require("../migrate-itinerary-route-endpoints");

const shouldReset = process.argv.includes("--reset");
const databaseName = process.env.T51_DB_NAME || "";
const host = process.env.T51_DB_HOST;

const fail = (message) => {
  console.error(`❌ ${message}`);
  process.exitCode = 1;
};

const validateConfig = () => {
  if (!/^t51_security_test(?:_[a-z0-9]+)*$/.test(databaseName)) {
    fail("T51_DB_NAME phải khớp t51_security_test[_hậu_tố].");
    return false;
  }
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
    fail("T51_DB_HOST phải là localhost/127.0.0.1/::1.");
    return false;
  }
  if (!process.env.T51_DB_USER?.trim()) {
    fail("Thiếu T51_DB_USER.");
    return false;
  }
  const port = Number(process.env.T51_DB_PORT);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    fail("T51_DB_PORT không hợp lệ.");
    return false;
  }
  return true;
};

const run = async () => {
  if (!validateConfig()) return;

  const connection = await mysql.createConnection({
    host,
    port: Number(process.env.T51_DB_PORT),
    user: process.env.T51_DB_USER,
    password: process.env.T51_DB_PASSWORD || "",
    multipleStatements: true,
    connectTimeout: 5000,
  });

  try {
    if (shouldReset) {
      await connection.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
      console.log(`♻️ Đã xoá database test cách ly ${databaseName}.`);
    }
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await connection.changeUser({ database: databaseName });

    const [[selected]] = await connection.query("SELECT DATABASE() AS name");
    if (selected?.name !== databaseName) {
      throw new Error("Không chọn đúng database T51 sau khi kết nối");
    }

    const schema = await fs.readFile(path.join(backendRoot, "database", "schema.sql"), "utf8");
    await connection.query(schema);
    await migrateItineraryRouteEndpoints(connection);

    console.log(`✅ Schema T51 sẵn sàng trong ${databaseName}.`);
    console.log("   Chạy test: npm run test:integration:t51");
  } finally {
    await connection.end();
  }
};

run().catch((error) => {
  console.error("❌ Khởi tạo database T51 thất bại:", error.message);
  console.error("   Kiểm tra backend/.env.test.local và đảm bảo MySQL đang chạy.");
  process.exitCode = 1;
});