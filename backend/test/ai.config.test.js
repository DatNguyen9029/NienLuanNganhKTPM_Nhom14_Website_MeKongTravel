const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const {
  parseAIConfiguration,
  DEFAULT_AI_TIMEOUT_MS,
  DEFAULT_GEMINI_MODEL,
} = require("../config/ai.config");
const { createAIService, AIConfigurationError } = require("../services/ai.service");
const { createAIItineraryService } = require("../services/ai.itinerary.service");
const { errorHandler } = require("../middleware/error.middleware");

const missingKeyProblem = {
  code: "AI_CONFIGURATION_ERROR",
  message: "Tính năng AI chưa được cấu hình.",
};

test("parseAIConfiguration không throw khi thiếu GEMINI_API_KEY", () => {
  const config = parseAIConfiguration({});
  assert.equal(config.configured, false);
  assert.equal(config.apiKey, "");
  assert.equal(config.problem.code, "AI_CONFIGURATION_ERROR");
  assert.match(config.problem.message, /GEMINI_API_KEY/);
  assert.equal(config.timeoutMs, DEFAULT_AI_TIMEOUT_MS);
  assert.equal(config.model, DEFAULT_GEMINI_MODEL);

  const whitespace = parseAIConfiguration({ GEMINI_API_KEY: "   " });
  assert.equal(whitespace.configured, false);
});

test("parseAIConfiguration chấp nhận key hợp lệ và cấu hình timeout/model", () => {
  const config = parseAIConfiguration({
    GEMINI_API_KEY: "  test-key  ",
    AI_TIMEOUT_MS: "45000",
    GEMINI_MODEL: "gemini-test",
  });
  assert.deepEqual(config, {
    apiKey: "test-key",
    model: "gemini-test",
    timeoutMs: 45000,
    configured: true,
    problem: null,
  });
});

test("parseAIConfiguration báo lỗi AI_TIMEOUT_MS không hợp lệ", () => {
  for (const value of ["0", "-1", "abc", "Infinity"]) {
    const config = parseAIConfiguration({ GEMINI_API_KEY: "key", AI_TIMEOUT_MS: value });
    assert.equal(config.configured, false);
    assert.equal(config.problem.code, "AI_CONFIGURATION_ERROR");
    assert.match(config.problem.message, /AI_TIMEOUT_MS/);
  }
});

test("AI service trả 503 AI_CONFIGURATION_ERROR trước khi gọi provider", async () => {
  const guardedService = createAIService({
    getConfigurationProblem: () => missingKeyProblem,
  });

  await assert.rejects(
    guardedService.classifyRequest("Tiêu đề", "Nội dung"),
    (error) => error instanceof AIConfigurationError
      && error.statusCode === 503
      && error.code === "AI_CONFIGURATION_ERROR"
      && error.expose === true,
  );
  await assert.rejects(
    guardedService.draftReply("Tiêu đề", "Nội dung"),
    (error) => error.code === "AI_CONFIGURATION_ERROR" && error.statusCode === 503,
  );
});

test("AI itinerary service trả 503 AI_CONFIGURATION_ERROR trước khi truy vấn DB", async () => {
  let repositoryCalls = 0;
  const service = createAIItineraryService({
    getConfigurationProblem: () => missingKeyProblem,
    destinationRepository: {
      findForItinerarySuggestion: async () => {
        repositoryCalls += 1;
        return [];
      },
    },
    provinceRepository: {
      findById: async () => {
        repositoryCalls += 1;
        return null;
      },
    },
  });

  await assert.rejects(
    service.createItinerarySuggestion({ tinhThanhIds: ["tt-1"], soNgay: 2 }),
    (error) => error.code === "AI_CONFIGURATION_ERROR" && error.statusCode === 503,
  );
  assert.equal(repositoryCalls, 0);
});

test("error handler trả message cụ thể cho lỗi cấu hình AI đã expose", async () => {
  const app = express();
  app.get("/config-error", (req, res, next) => {
    next(new AIConfigurationError(missingKeyProblem.message));
  });
  app.get("/internal-error", (req, res, next) => {
    next(new Error("secret internal detail"));
  });
  app.use(errorHandler);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  try {
    const configResponse = await fetch(`http://127.0.0.1:${server.address().port}/config-error`);
    assert.equal(configResponse.status, 503);
    const configBody = await configResponse.json();
    assert.equal(configBody.error.code, "AI_CONFIGURATION_ERROR");
    assert.equal(configBody.error.message, missingKeyProblem.message);

    const internalResponse = await fetch(`http://127.0.0.1:${server.address().port}/internal-error`);
    assert.equal(internalResponse.status, 500);
    const internalBody = await internalResponse.json();
    assert.equal(internalBody.error.message, "Đã xảy ra lỗi máy chủ");
    assert.equal(internalBody.error.message.includes("secret internal detail"), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});