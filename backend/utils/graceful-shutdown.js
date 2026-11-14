const { serializeError } = require("./logger");

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10000;

const normalizeTimeout = (value) => (
  Number.isFinite(value) && value > 0 ? value : DEFAULT_SHUTDOWN_TIMEOUT_MS
);

const closeHttpServer = (server) => {
  if (!server?.listening) return Promise.resolve();
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    // Đóng các kết nối keep-alive đang rảnh để không phải chờ timeout của client.
    server.closeIdleConnections?.();
  });
};

// Trả về hàm shutdown idempotent: lần gọi sau không chạy lại quy trình.
const createShutdown = ({
  server,
  closeResources = async () => {},
  logger,
  processRef = process,
  timeoutMs = DEFAULT_SHUTDOWN_TIMEOUT_MS,
} = {}) => {
  const effectiveTimeout = normalizeTimeout(timeoutMs);
  let shuttingDown = false;

  return async (signal = "SIGTERM") => {
    if (shuttingDown) return false;
    shuttingDown = true;
    logger?.info?.("Bắt đầu tắt máy chủ", { signal });

    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => {
        logger?.error?.("Tắt máy chủ quá thời gian, buộc thoát", {
          signal,
          timeoutMs: effectiveTimeout,
        });
        processRef.exitCode = 1;
        processRef.exit?.(1);
        resolve(false);
      }, effectiveTimeout);
      timer.unref?.();
    });

    const gracefulClose = (async () => {
      await closeHttpServer(server);
      await closeResources();
      return true;
    })();

    try {
      const closed = await Promise.race([gracefulClose, timeout]);
      if (closed) logger?.info?.("Đã tắt máy chủ an toàn", { signal });
      return closed;
    } catch (error) {
      logger?.error?.("Tắt máy chủ gặp lỗi", {
        signal,
        error: serializeError(error),
      });
      processRef.exitCode = 1;
      return false;
    } finally {
      clearTimeout(timer);
    }
  };
};

const registerShutdownHandlers = ({
  shutdown,
  processRef = process,
  signals = ["SIGTERM", "SIGINT"],
} = {}) => {
  const handlers = new Map();

  signals.forEach((signal) => {
    const handler = () => {
      shutdown(signal);
    };
    handlers.set(signal, handler);
    processRef.on(signal, handler);
  });

  return () => {
    handlers.forEach((handler, signal) => processRef.off(signal, handler));
    handlers.clear();
  };
};

module.exports = {
  DEFAULT_SHUTDOWN_TIMEOUT_MS,
  createShutdown,
  registerShutdownHandlers,
};