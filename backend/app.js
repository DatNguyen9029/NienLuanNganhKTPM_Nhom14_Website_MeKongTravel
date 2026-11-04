const express = require("express");
const cors = require("cors");

const db = require("./config/db");
const { notFoundHandler, errorHandler } = require("./middleware/error.middleware");
const authRoutes = require("./routes/auth.routes");
const userRoutes = require("./routes/user.routes");
const provinceRoutes = require("./routes/province.routes");
const destinationRoutes = require("./routes/destination.routes");
const destinationTypeRoutes = require("./routes/destination-type.routes");
const adminDestinationRoutes = require("./routes/admin-destination.routes");
const adminDestinationTypeRoutes = require("./routes/admin-destination-type.routes");
const adminRoutes = require("./routes/admin.routes");
const supportRoutes = require("./routes/support.routes");
const aiRoutes = require("./routes/ai.routes");
const itineraryRoutes = require("./routes/itinerary.routes");
const notificationRoutes = require("./routes/notification.routes");
const { destinationImageDirectory, DESTINATION_IMAGE_PUBLIC_PATH } = require("./config/destination-image");

const app = express();

app.disable("x-powered-by");
app.use(cors());
app.use(express.json({ limit: "1mb" }));
// Ảnh địa điểm là dữ liệu công khai (T42); tên tệp là UUID do server sinh.
app.use(
  DESTINATION_IMAGE_PUBLIC_PATH,
  express.static(destinationImageDirectory, {
    index: false,
    setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
  }),
);

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/provinces", provinceRoutes);
app.use("/api/destinations", destinationRoutes);
app.use("/api/destination-types", destinationTypeRoutes);
app.use("/api/admin/destinations", adminDestinationRoutes);
app.use("/api/admin/destination-types", adminDestinationTypeRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/itineraries", itineraryRoutes);
app.use("/api/notifications", notificationRoutes);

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
