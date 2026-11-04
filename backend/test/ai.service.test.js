const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");

describe("AI Service", () => {
  before(() => {
    process.env.GEMINI_API_KEY = "test-key-123";
    process.env.GEMINI_MODEL = "gemini-3.8-flash";
    process.env.AI_TIMEOUT_MS = "100";
  });

  after(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
    delete process.env.AI_TIMEOUT_MS;
  });

  function makeClient(generateContentImpl) {
    return {
      models: {
        generateContent: generateContentImpl,
      },
    };
  }

  function makeService(client, options = {}) {
    const { createAIService } = require("../services/ai.service");
    return createAIService({ createAIClient: () => client, timeoutMs: 100, ...options });
  }

  it("should throw AITimeoutError when request times out", async () => {
    const { AITimeoutError } = require("../services/ai.service");
    const client = makeClient(() =>
      new Promise(() => {
        // never resolve -> timeout
      })
    );
    const aiService = makeService(client);

    await assert.rejects(
      aiService.classifyRequest("Vé máy bay", "Nội dung test"),
      (err) => err instanceof AITimeoutError && err.statusCode === 504
    );
  });

  it("should abort the provider request and clear its timeout when the deadline expires", async () => {
    const { AITimeoutError } = require("../services/ai.service");
    let requestSignal;
    const client = makeClient(({ config }) => {
      requestSignal = config.abortSignal;
      return new Promise((resolve, reject) => {
        requestSignal.addEventListener("abort", () => reject(new Error("request aborted")), { once: true });
      });
    });
    const aiService = makeService(client, { timeoutMs: 20 });

    await assert.rejects(
      aiService.classifyRequest("Vé máy bay", "Nội dung test"),
      (error) => error instanceof AITimeoutError,
    );
    assert.equal(requestSignal.aborted, true);
  });

  it("should classify valid request into DU_LICH", async () => {
    const client = makeClient(async () => ({ text: "DU_LICH" }));
    const aiService = makeService(client);

    const result = await aiService.classifyRequest(
      "Vé máy bay",
      "Tôi muốn đặt vé đi Đà Lạt"
    );
    assert.strictEqual(result.category, "DU_LICH");
  });

  it("should pass the configured deadline and short-task token limit to Gemini", async () => {
    let clientTimeout;
    let generationRequest;
    const client = makeClient(async (request) => {
      generationRequest = request;
      return { text: "DU_LICH" };
    });
    const { createAIService } = require("../services/ai.service");
    const aiService = createAIService({
      createAIClient: (timeoutMs) => {
        clientTimeout = timeoutMs;
        return client;
      },
      timeoutMs: 1234,
    });

    await aiService.classifyRequest("Vé máy bay", "Nội dung test");

    assert.strictEqual(clientTimeout, 1234);
    assert.strictEqual(generationRequest.config.maxOutputTokens, 100);
    assert.ok(generationRequest.config.abortSignal instanceof AbortSignal);
  });

  it("should retry transient provider errors once without retrying rate limits", () => {
    const { GEMINI_HTTP_RETRY_OPTIONS } = require("../services/ai.service");

    assert.deepEqual(GEMINI_HTTP_RETRY_OPTIONS, {
      attempts: 2,
      initialDelay: 1,
      maxDelay: 1,
      jitter: 0,
      httpStatusCodes: [408, 500, 502, 503, 504],
    });
  });

  it("should retry once when output is invalid", async () => {
    const responses = [{ text: "invalid" }, { text: "THANH_TOAN" }];
    let callCount = 0;
    const client = makeClient(async () => {
      callCount++;
      return responses[callCount - 1];
    });
    const aiService = makeService(client);

    const result = await aiService.classifyRequest(
      "Thanh toán",
      "Tôi muốn hoàn tiền"
    );
    assert.strictEqual(result.category, "THANH_TOAN");
    assert.strictEqual(callCount, 2);
  });

  it("should throw AIRateLimitError on 429", async () => {
    const { AIRateLimitError } = require("../services/ai.service");
    for (const error of [
      { response: { status: 429 }, message: "quota exceeded" },
      { status: 429, message: "RESOURCE_EXHAUSTED" },
      { statusCode: 429, message: "quota exceeded" },
    ]) {
      const aiService = makeService(makeClient(async () => { throw error; }));

      await assert.rejects(
        aiService.classifyRequest("Vé máy bay", "Nội dung test"),
        (err) => err instanceof AIRateLimitError && err.statusCode === 429,
      );
    }
  });

  it("should report authentication and permission errors without exposing provider details", async () => {
    const { AIError } = require("../services/ai.service");
    for (const status of [401, 403]) {
      const aiService = makeService(
        makeClient(async () => {
          const error = new Error("sensitive provider response");
          error.status = status;
          throw error;
        }),
      );

      await assert.rejects(
        aiService.classifyRequest("Vé máy bay", "Nội dung test"),
        (error) =>
          error instanceof AIError &&
          error.code === "AI_CONFIGURATION_ERROR" &&
          error.statusCode === 502 &&
          error.details.providerStatus === status &&
          !error.message.includes("sensitive provider response"),
      );
    }
  });

  it("should log safe Gemini status metadata without logging provider messages or API keys", async () => {
    const { AIError } = require("../services/ai.service");
    const { GEMINI_API_KEY } = require("../config/ai.config");
    const providerError = new Error("sensitive provider response");
    providerError.statusCode = 502;
    providerError.error = { status: "UNAVAILABLE", message: "private upstream response" };
    providerError.headers = new Headers({ "x-goog-request-id": "request-123" });
    const service = makeService(makeClient(async () => { throw providerError; }));
    const originalError = console.error;
    const logged = [];
    console.error = (...args) => logged.push(args.join(" "));

    try {
      await assert.rejects(
        service.classifyRequest("private prompt", "private content"),
        (error) =>
          error instanceof AIError &&
          error.code === "AI_PROVIDER_ERROR" &&
          error.details.providerStatus === 502 &&
          error.details.providerCode === "UNAVAILABLE" &&
          error.details.providerRequestId === "request-123",
      );
    } finally {
      console.error = originalError;
    }

    const log = logged.join(" ");
    assert.match(log, /request-123/);
    assert.match(log, /UNAVAILABLE/);
    assert.doesNotMatch(log, /sensitive provider response|private upstream response|private prompt|private content/);
    assert.equal(log.includes(GEMINI_API_KEY), false);
  });

  it("should throw AIError on provider error", async () => {
    const { AIError } = require("../services/ai.service");
    const error = { message: "Internal server error" };
    const client = makeClient(async () => {
      throw error;
    });
    const aiService = makeService(client);

    await assert.rejects(
      aiService.classifyRequest("Vé máy bay", "Nội dung test"),
      (err) => err instanceof AIError && err.statusCode === 502
    );
  });

  it("should draft reply successfully", async () => {
    const client = makeClient(async () => ({
      text: "Xin chào, chúng tôi sẽ hỗ trợ bạn.",
    }));
    const aiService = makeService(client);

    const result = await aiService.draftReply("Vé máy bay", "Tôi muốn đổi vé");
    assert.ok(result.reply.length > 0);
  });

  it("should not log API key", async () => {
    const { GEMINI_API_KEY } = require("../config/ai.config");
    const client = makeClient(async () => ({ text: "DU_LICH" }));
    const aiService = makeService(client);
    const logStub = [];
    const errorStub = [];

    const origLog = console.log;
    const origError = console.error;
    console.log = (...args) => logStub.push(args);
    console.error = (...args) => errorStub.push(args);

    await aiService.classifyRequest("Vé máy bay", "Nội dung test");

    console.log = origLog;
    console.error = origError;

    const logged = [...logStub, ...errorStub].flat().join(" ");
    assert.ok(!logged.includes(GEMINI_API_KEY));
  });
});