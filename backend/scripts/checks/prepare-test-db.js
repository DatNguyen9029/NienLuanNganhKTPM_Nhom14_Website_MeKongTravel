const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");

const backendRoot = path.resolve(__dirname, "..", "..");
const envPath = path.join(backendRoot, ".env.test.local");

const fail = (message, hint) => {
  console.error(`❌ ${message}`);
  if (hint) console.error(hint);
  process.exitCode = 1;
};

const run = async () => {
  if (!fs.existsSync(envPath)) {
    fail(
      "Không tìm thấy backend/.env.test.local.",
      "Hãy copy backend/.env.test.local.example thành backend/.env.test.local và điền thông tin MySQL test.",
    );
    return;
  }

  // Chỉ nạp file test, không dùng .env phát triển để tránh xoá nhầm dữ liệu thật.
  require("dotenv").config({ path: envPath, override: true });

  if (process.env.NODE_ENV !== "test") {
    fail("NODE_ENV trong .env.test.local phải là test.");
    return;
  }
  if (!/_test$/.test(process.env.DB_NAME || "")) {
    fail(`DB_NAME phải kết thúc bằng _test (hiện tại: ${process.env.DB_NAME || "trống"}).`);
    return;
  }
  if (!["127.0.0.1", "localhost", "::1"].includes(process.env.DB_HOST)) {
    fail("DB_HOST của môi trường test phải là localhost/127.0.0.1/::1.");
    return;
  }
  if (!process.env.DB_USER?.trim()) {
    fail("Thiếu DB_USER trong .env.test.local.");
    return;
  }

  let connection;
  try {
    connection = await mysql.createConnection({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD || "",
      database: process.env.DB_NAME,
      connectTimeout: 5000,
    });
    const [[databaseRow]] = await connection.query("SELECT DATABASE() AS name");
    if (databaseRow?.name !== process.env.DB_NAME) {
      fail("Không chọn đúng database test sau khi kết nối.");
      return;
    }
    const [tables] = await connection.query(
      "SELECT COUNT(*) AS total FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?",
      [process.env.DB_NAME],
    );
    if (Number(tables[0]?.total || 0) === 0) {
      fail(
        `Database ${process.env.DB_NAME} chưa có schema.`,
        "Chạy: npm run db:init:test",
      );
      return;
    }
    console.log(`✅ MySQL test sẵn sàng: ${process.env.DB_NAME} (${tables[0].total} bảng).`);
  } catch (error) {
    fail(
      `Không kết nối được MySQL test ${process.env.DB_HOST}:${process.env.DB_PORT || 3306} (${error.code || error.message}).`,
      [
        "1. Bật MySQL local (ví dụ XAMPP) và kiểm tra cổng trong backend/.env.test.local.",
        "2. Chạy: npm run db:init:test",
        "3. Chạy lại: npm run test:integration",
      ].join("\n"),
    );
  } finally {
    await connection?.end().catch(() => {});
  }
};

run().catch((error) => {
  console.error("❌ Kiểm tra môi trường test thất bại:", error.message);
  process.exitCode = 1;
});