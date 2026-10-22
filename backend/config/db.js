const mysql = require("mysql2/promise");
require("dotenv").config();

// Tạo connection pool (Giúp tái sử dụng kết nối, tăng hiệu năng)
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: process.env.DB_PORT,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// Hàm kiểm tra kết nối (Chạy thử 1 lần khi khởi động)
const testConnection = async () => {
  try {
    const connection = await pool.getConnection();
    console.log("✅ Kết nối đến cơ sở dữ liệu MySQL thành công!");
    connection.release(); // Trả kết nối về pool
  } catch (error) {
    console.error("❌ Lỗi kết nối MySQL:", error.message);
    process.exit(1); // Dừng ứng dụng nếu không kết nối được DB
  }
};

testConnection();

module.exports = pool; // Export pool để các file khác sử dụng
