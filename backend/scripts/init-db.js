const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");
require("dotenv").config();
const { migrateItineraryRouteEndpoints } = require("./migrate-itinerary-route-endpoints");

const dbName = process.env.DB_NAME || "dulich_dbsc";

if (!/^[A-Za-z0-9_$]+$/.test(dbName)) {
  throw new Error("DB_NAME chỉ được chứa chữ cái, chữ số, dấu gạch dưới hoặc $");
}

const run = async () => {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    multipleStatements: true,
  });

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await connection.changeUser({ database: dbName });

    const schema = await fs.readFile(path.join(__dirname, "..", "database", "schema.sql"), "utf8");
    await connection.query(schema);
    await migrateItineraryRouteEndpoints(connection);
    console.log(`✅ Đã khởi tạo/cập nhật schema cho database ${dbName}`);
  } finally {
    await connection.end();
  }
};

run().catch((error) => {
  console.error("❌ Khởi tạo database thất bại:", error.message);
  process.exitCode = 1;
});
