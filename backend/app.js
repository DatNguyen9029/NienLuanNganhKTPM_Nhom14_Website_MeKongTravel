const express = require("express");
const cors = require("cors");

const db = require("./config/db");
const { notFoundHandler, errorHandler } = require("./middleware/error.middleware");
const authRoutes = require("./routes/auth.routes");
const userRoutes = require("./routes/user.routes");
const adminRoutes = require("./routes/admin.routes");
const supportRoutes = require("./routes/support.routes");
const aiRoutes = require("./routes/ai.routes");

const app = express();

app.disable("x-powered-by");
app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/ai", aiRoutes);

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
