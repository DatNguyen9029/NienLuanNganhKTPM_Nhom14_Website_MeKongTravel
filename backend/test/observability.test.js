const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { EventEmitter } = require("node:events");
const express = require("express");

const { createLogger, parseLogLevel, serializeError } = require("../utils/logger");
const {
  REQUEST_ID_HEADER,
  requestId,
  resolveRequestId,
} = require("../middleware/request-id.middleware");
const {
  createRequestLogger,
  shouldLogRequests,
} = require("../middleware/request-logger.middleware");
const {
  createShutdown,
  registerShutdownHandlers,
} = require("../utils/graceful-shutdown");
const { notFoundHandler, errorHandler } = require("../middleware/error.middleware");
const app = require("../app");

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const listen = (handler) => new Promise((resolve) => {
  const server = http.createServer(handler);
  server.listen(0, "127.0.0.1", () => resolve(server));
});

const closeServer = (server) => new Promise((resolve) => server.close(resolve));

test("request id chấp nhận header hợp lệ và thay header không an toàn bằng UUID", () => {
  assert.equal(resolveRequestId("trace-123.abc"), "trace-123.abc");
  assert.match(resolveRequestId(undefined), UUID_PATTERN);
  assert.match(resolveRequestId(123), UUID_PATTERN);
  for (const invalid of ["bad id", "line\nbreak", "a".repeat(129), ""]) {
    assert.match(resolveRequestId(invalid), UUID_PATTERN);
  }
});

test("middleware request id gắn header và req.id cho request/response", async () => {
  const mini = express();
  mini.use(requestId);
  mini.get("/echo", (req, res) => res.json({ requestId: req.id }));
  mini.use(notFoundHandler);
  const server = await listen(mini);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const provided = await fetch(`${baseUrl}/echo`, {
      headers: { [REQUEST_ID_HEADER]: "trace-provided-1" },
    });
    assert.equal(provided.headers.get("x-request-id"), "trace-provided-1");
    assert.deepEqual(await provided.json(), { requestId: "trace-provided-1" });

    const generated = await fetch(`${baseUrl}/echo`);
    const generatedId = generated.headers.get("x-request-id");
    assert.match(generatedId, UUID_PATTERN);
    assert.deepEqual(await generated.json(), { requestId: generatedId });

    const unsafe = await fetch(`${baseUrl}/echo`, {
      headers: { [REQUEST_ID_HEADER]: "unsafe id" },
    });
    assert.match(unsafe.headers.get("x-request-id"), UUID_PATTERN);

    const missing = await fetch(`${baseUrl}/missing`);
    const body = await missing.json();
    assert.equal(body.error.code, "RESOURCE_NOT_FOUND");
    assert.equal(body.error.requestId, missing.headers.get("x-request-id"));
  } finally {
    await closeServer(server);
  }
});

test("logger xuất JSON một dòng, lọc theo level và hỗ trợ child bindings", () => {
  const stdout = [];
  const stderr = [];
  const logger = createLogger({
    level: "info",
    stream: { write: (line) => stdout.push(line) },
    errorStream: { write: (line) => stderr.push(line) },
    now: () => new Date("2026-11-14T10:00:00.000Z"),
  });

  logger.debug("ẩn");
  logger.info("bắt đầu", { requestId: "req-1" });
  logger.warn("cảnh báo");
  logger.error("lỗi", {
    requestId: "req-2",
    error: serializeError(Object.assign(new Error("db down"), { code: "ECONNREFUSED" })),
  });
  logger.child({ requestId: "req-child" }).info("con");

  assert.equal(stdout.length, 2);
  assert.equal(stderr.length, 2);

  const info = JSON.parse(stdout[0]);
  assert.deepEqual(info, {
    timestamp: "2026-11-14T10:00:00.000Z",
    level: "info",
    message: "bắt đầu",
    requestId: "req-1",
  });

  const warning = JSON.parse(stderr[0]);
  assert.equal(warning.level, "warn");
  assert.equal(warning.message, "cảnh báo");

  const error = JSON.parse(stderr[1]);
  assert.equal(error.level, "error");
  assert.equal(error.error.code, "ECONNREFUSED");
  assert.equal(error.error.message, "db down");
  assert.equal(error.error.stack, undefined);

  const child = JSON.parse(stdout[1]);
  assert.equal(child.requestId, "req-child");
  assert.equal(child.message, "con");

  assert.equal(parseLogLevel("DEBUG"), "debug");
  assert.equal(parseLogLevel("không-hợp-lệ"), "info");
  assert.equal(parseLogLevel(undefined), "info");
});

test("logger cấp silent không ghi gì", () => {
  const stdout = [];
  const stderr = [];
  const logger = createLogger({
    level: "silent",
    stream: { write: (line) => stdout.push(line) },
    errorStream: { write: (line) => stderr.push(line) },
  });

  logger.debug("a");
  logger.info("b");
  logger.warn("c");
  logger.error("d");

  assert.deepEqual(stdout, []);
  assert.deepEqual(stderr, []);
});

test("request logger ghi method, path, status, duration và requestId", async () => {
  const entries = [];
  let clock = 1000;
  const fakeLogger = {
    info: (message, meta) => entries.push({ message, meta }),
  };
  const mini = express();
  mini.use(requestId);
  mini.use(createRequestLogger({
    logger: fakeLogger,
    enabled: true,
    now: () => {
      clock += 25;
      return clock;
    },
  }));
  mini.get("/ping", (req, res) => res.json({ ok: true }));
  const server = await listen(mini);

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/ping?token=secret`, {
      headers: { [REQUEST_ID_HEADER]: "trace-log-1" },
    });
    assert.equal(response.status, 200);
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(entries.length, 1);
    assert.equal(entries[0].message, "HTTP request hoàn tất");
    assert.deepEqual(entries[0].meta, {
      requestId: "trace-log-1",
      method: "GET",
      path: "/ping",
      status: 200,
      durationMs: 25,
    });
    assert.equal(JSON.stringify(entries[0]).includes("secret"), false);
  } finally {
    await closeServer(server);
  }
});

test("request logging mặc định tắt trong test và có thể tắt bằng env", () => {
  assert.equal(shouldLogRequests({ NODE_ENV: "test" }), false);
  assert.equal(shouldLogRequests({ NODE_ENV: "production", REQUEST_LOG_DISABLED: "true" }), false);
  assert.equal(shouldLogRequests({ NODE_ENV: "production" }), true);
  assert.equal(shouldLogRequests({ NODE_ENV: "development" }), true);
});

test("error handler trả requestId, giữ message an toàn và không lộ chi tiết 500", async () => {
  const mini = express();
  mini.use(requestId);
  mini.get("/boom", () => {
    throw new Error("secret internal detail");
  });
  mini.use(errorHandler);
  const server = await listen(mini);

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/boom`, {
      headers: { [REQUEST_ID_HEADER]: "trace-error-1" },
    });
    assert.equal(response.status, 500);
    assert.equal(response.headers.get("x-request-id"), "trace-error-1");
    const body = await response.json();
    assert.equal(body.error.code, "INTERNAL_SERVER_ERROR");
    assert.equal(body.error.message, "Đã xảy ra lỗi máy chủ");
    assert.equal(body.error.requestId, "trace-error-1");
    assert.equal(response.statusText.includes("secret internal detail"), false);
  } finally {
    await closeServer(server);
  }
});

test("app thật gắn X-Request-ID cho health check và 404", async () => {
  const server = await listen(app);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const health = await fetch(`${baseUrl}/api/health`, {
      headers: { [REQUEST_ID_HEADER]: "trace-health-1" },
    });
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("x-request-id"), "trace-health-1");

    const missing = await fetch(`${baseUrl}/api/khong-ton-tai`);
    const body = await missing.json();
    assert.equal(missing.status, 404);
    assert.equal(body.error.code, "RESOURCE_NOT_FOUND");
    assert.equal(body.error.requestId, missing.headers.get("x-request-id"));
  } finally {
    await closeServer(server);
  }
});

test("graceful shutdown đóng HTTP server, giải phóng tài nguyên và idempotent", async () => {
  const events = [];
  const fakeServer = {
    listening: true,
    close(callback) {
      events.push("server.close");
      callback();
    },
    closeIdleConnections() {
      events.push("server.closeIdleConnections");
    },
  };
  let resourcesClosed = 0;
  const fakeLogger = {
    info: (message, meta) => events.push(`info:${message}:${meta?.signal ?? ""}`),
    error: (message) => events.push(`error:${message}`),
  };
  const shutdown = createShutdown({
    server: fakeServer,
    closeResources: async () => { resourcesClosed += 1; },
    logger: fakeLogger,
    timeoutMs: 1000,
  });

  assert.equal(await shutdown("SIGTERM"), true);
  assert.equal(await shutdown("SIGTERM"), false);
  assert.equal(resourcesClosed, 1);
  assert.equal(events.includes("server.close"), true);
  assert.equal(events.includes("info:Đã tắt máy chủ an toàn:SIGTERM"), true);
});

test("graceful shutdown buộc thoát khi quá thời gian", async () => {
  let exitCode = null;
  const fakeProcess = {
    exitCode: 0,
    exit(code) {
      exitCode = code;
    },
  };
  const shutdown = createShutdown({
    server: { listening: true, close() {} },
    closeResources: async () => {},
    logger: { info() {}, error() {} },
    processRef: fakeProcess,
    timeoutMs: 20,
  });

  assert.equal(await shutdown("SIGTERM"), false);
  assert.equal(exitCode, 1);
  assert.equal(fakeProcess.exitCode, 1);
});

test("đăng ký signal handler nhận SIGTERM/SIGINT và gỡ được khi dispose", () => {
  const fakeProcess = new EventEmitter();
  const received = [];
  const dispose = registerShutdownHandlers({
    shutdown: (signal) => received.push(signal),
    processRef: fakeProcess,
  });

  fakeProcess.emit("SIGTERM");
  fakeProcess.emit("SIGINT");
  assert.deepEqual(received, ["SIGTERM", "SIGINT"]);

  dispose();
  fakeProcess.emit("SIGTERM");
  assert.deepEqual(received, ["SIGTERM", "SIGINT"]);
  assert.equal(fakeProcess.listenerCount("SIGTERM"), 0);
  assert.equal(fakeProcess.listenerCount("SIGINT"), 0);
});