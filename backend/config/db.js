const mysql = require("mysql2/promise");
require("dotenv").config();

const port = Number(process.env.DB_PORT || 3306);

// Dùng connection pool để tái sử dụng kết nối và giới hạn số kết nối đồng thời.
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "dulich_dbsc",
  port,
  timezone: "Z",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// Có thể gọi khi khởi động server hoặc trong health check; không chạy side-effect
// ngay lúc import module để app/test có thể khởi động độc lập với MySQL.
const testConnection = async () => {
  const connection = await pool.getConnection();
  connection.release();
  return true;
};

module.exports = pool;
module.exports.testConnection = testConnection;
