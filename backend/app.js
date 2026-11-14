const express = require("express");
const cors = require("cors");

const db = require("./config/db");
const { buildCorsOptions, isTestDbEndpointEnabled, parseTrustProxy } = require("./config/security.config");
const asyncHandler = require("./utils/async-handler");
const { securityHeaders } = require("./middleware/security.middleware");
const { requestId } = require("./middleware/request-id.middleware");
const { createRequestLogger } = require("./middleware/request-logger.middleware");
const { requireAdmin } = require("./middleware/auth.middleware");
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
// Request ID được gắn sớm nhất để mọi response (kể cả lỗi/CORS) đều truy vết được.
app.use(requestId);
app.use(createRequestLogger());
app.set("trust proxy", parseTrustProxy(process.env.TRUST_PROXY));
app.use(securityHeaders);
// CORS chỉ cho phép allowlist từ CORS_ALLOWED_ORIGINS; production không có
// biến này thì không origin trình duyệt nào được phép gọi API.
app.use(cors(buildCorsOptions()));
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

// Endpoint kiểm tra kết nối DB chỉ tồn tại ngoài production và phải đăng nhập
// bằng tài khoản ADMIN. Không trả dữ liệu bảng, chỉ trả trạng thái kết nối.
if (isTestDbEndpointEnabled(process.env)) {
  app.get("/api/test-db", requireAdmin, asyncHandler(async (req, res) => {
    const [rows] = await db.query("SELECT NOW() AS serverTime");
    res.status(200).json({
      success: true,
      data: {
        connected: true,
        serverTime: rows[0]?.serverTime ?? null,
      },
    });
  }));
}

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;