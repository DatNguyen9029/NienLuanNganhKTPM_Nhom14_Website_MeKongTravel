require("dotenv").config();

const app = require("./app");
const db = require("./config/db");
const { logger, serializeError } = require("./utils/logger");
const { createShutdown, registerShutdownHandlers } = require("./utils/graceful-shutdown");

const PORT = process.env.PORT || 3000;
const SHUTDOWN_TIMEOUT_MS = Number(process.env.SHUTDOWN_TIMEOUT_MS) || 10000;

const startServer = async () => {
  try {
    await db.testConnection();
    // Schema không còn được tự cập nhật lúc khởi động. Sau khi git pull có thay
    // đổi database, chạy `npm run db:migrate` trước khi start server.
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