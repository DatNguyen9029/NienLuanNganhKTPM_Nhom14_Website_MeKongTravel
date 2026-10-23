const express = require("express");
const cors = require("cors");

const db = require("./config/db");
const { notFoundHandler, errorHandler } = require("./middleware/error.middleware");

const app = express();

app.disable("x-powered-by");
app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      service: "mekong-travel-backend",
      status: "ok",
      timestamp: new Date().toISOString(),
    },
  });
});

// Giữ endpoint kiểm tra DB hiện có để frontend/nhóm có thể dùng khi tích hợp.
app.get("/api/test-db", async (req, res, next) => {
  try {
    const [rows] = await db.query("SELECT * FROM TINH_THANH");
    res.status(200).json({
      success: true,
      message: "Lấy dữ liệu từ Database thành công!",
      data: rows,
    });
  } catch (error) {
    next(error);
  }
});

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
