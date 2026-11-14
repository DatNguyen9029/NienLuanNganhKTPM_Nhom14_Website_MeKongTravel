const LEVEL_PRIORITY = Object.freeze({
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
});

const parseLogLevel = (value) => {
  const normalized = String(value ?? "").trim().toLowerCase();
  return Object.hasOwn(LEVEL_PRIORITY, normalized) ? normalized : "info";
};

const serializeError = (error) => {
  if (!error) return undefined;
  if (typeof error === "string") return { message: error };

  const serialized = {
    name: error.name,
    code: error.code,
    statusCode: error.statusCode,
    message: error.message,
  };
  return Object.fromEntries(
    Object.entries(serialized).filter(([, value]) => value !== undefined && value !== null),
  );
};

// Logger một dòng JSON để dễ thu thập bằng journald/CloudWatch/Loki và không
// làm lộ stack hoặc dữ liệu nhạy cảm vào response.
const createLogger = ({
  level = process.env.LOG_LEVEL,
  stream = process.stdout,
  errorStream = process.stderr,
  now = () => new Date(),
  bindings = {},
} = {}) => {
  const normalizedLevel = parseLogLevel(level);
  const threshold = LEVEL_PRIORITY[normalizedLevel];

  const write = (entryLevel, message, meta = {}) => {
    if (LEVEL_PRIORITY[entryLevel] < threshold) return;
    const entry = {
      timestamp: now().toISOString(),
      level: entryLevel,
      message,
      ...bindings,
      ...meta,
    };
    const line = `${JSON.stringify(entry)}\n`;
    if (entryLevel === "error" || entryLevel === "warn") {
      errorStream.write(line);
    } else {
      stream.write(line);
    }
  };

  return {
    level: normalizedLevel,
    debug: (message, meta) => write("debug", message, meta),
    info: (message, meta) => write("info", message, meta),
    warn: (message, meta) => write("warn", message, meta),
    error: (message, meta) => write("error", message, meta),
    child: (extraBindings = {}) => createLogger({
      level: normalizedLevel,
      stream,
      errorStream,
      now,
      bindings: { ...bindings, ...extraBindings },
    }),
  };
};

const logger = createLogger();

module.exports = {
  LEVEL_PRIORITY,
  createLogger,
  logger,
  parseLogLevel,
  serializeError,
};