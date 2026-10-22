const express = require("express");
const cors = require("cors");
require("dotenv").config();

// Import kết nối DB (để nó tự động chạy testConnection khi khởi động)
const db = require("./config/db");

const app = express();

// Middleware
app.use(cors()); // Cho phép Frontend gọi API
app.use(express.json()); // Đọc dữ liệu JSON từ request body

// --- TEST API KẾT NỐI DB ---
app.get("/api/test-db", async (req, res) => {
  try {
    // Thử truy vấn lấy danh sách tỉnh thành
    const [rows] = await db.query("SELECT * FROM TINH_THANH");
    res.status(200).json({
      message: "Lấy dữ liệu từ Database thành công!",
      data: rows,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Lỗi truy vấn Database", error: error.message });
  }
});

// Khởi động server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Server Backend đang chạy tại http://localhost:${PORT}`);
});
