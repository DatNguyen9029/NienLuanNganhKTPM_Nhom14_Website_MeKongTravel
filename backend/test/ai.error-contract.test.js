const test = require("node:test");
const assert = require("node:assert/strict");
const { errorHandler } = require("../middleware/error.middleware");
const { AITimeoutError, AIRateLimitError, AIQuotaError, AIParseError, AIError } = require("../services/ai.service");

test("AI failures preserve stable public codes and safe messages", () => {
  const cases = [
    [new AITimeoutError(), 504, "AI_TIMEOUT"],
    [new AIRateLimitError(), 429, "AI_RATE_LIMIT"],
    [new AIQuotaError(), 429, "AI_QUOTA_EXCEEDED"],
    [new AIParseError(), 502, "AI_PARSE_ERROR"],
    [new AIError("Không thể gọi AI. Vui lòng thử lại sau.", 502, "AI_PROVIDER_ERROR", { provider: "google-gemini" }), 502, "AI_PROVIDER_ERROR"],
  ];

  for (const [error, expectedStatus, expectedCode] of cases) {
    let response;
    const res = {
      headersSent: false,
      status(statusCode) { response = { statusCode }; return this; },
      json(body) { response.body = body; return this; },
    };
    const originalError = console.error;
    console.error = () => {};
    try {
      errorHandler(error, {}, res, (nextError) => { throw nextError; });
    } finally {
      console.error = originalError;
    }

    assert.equal(response.statusCode, expectedStatus);
    assert.equal(response.body.error.code, expectedCode);
    assert.ok(!JSON.stringify(response.body).includes("test-key"));
  }
});
