require("dotenv").config();

const app = require("./app");
const db = require("./config/db");
const { logger, serializeError } = require("./utils/logger");
const { createShutdown, registerShutdownHandlers } = require("./utils/graceful-shutdown");
const { migrateItineraryRouteEndpoints } = require("./scripts/migrate-itinerary-route-endpoints");

const PORT = process.env.PORT || 3000;
const SHUTDOWN_TIMEOUT_MS = Number(process.env.SHUTDOWN_TIMEOUT_MS) || 10000;

const startServer = async () => {
  try {
    await db.testConnection();
    // Tự cập nhật các cột tuyến đường cho database cũ sau khi thành viên git pull.
    // Database mới vẫn được khởi tạo đầy đủ bằng npm run db:init.
    const connection = await db.getConnection();
    try {
      await migrateItineraryRouteEndpoints(connection);
    } finally {
      connection.release();
    }
    logger.info("Kết nối cơ sở dữ liệu MySQL thành công");
  } catch (error) {
    logger.error("Không thể kết nối MySQL", { error: serializeError(error) });
    process.exitCode = 1;
    return null;
  }

  const server = app.listen(PORT, () => {
    logger.info("Backend đang chạy", {
      port: Number(PORT),
      url: `http://localhost:${PORT}`,
    });
  });

  const shutdown = createShutdown({
    server,
    closeResources: () => db.end(),
    logger,
    timeoutMs: SHUTDOWN_TIMEOUT_MS,
  });
  registerShutdownHandlers({ shutdown });

  return server;
};

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };