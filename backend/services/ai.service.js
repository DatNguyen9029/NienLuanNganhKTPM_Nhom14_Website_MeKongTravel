const { GoogleGenAI } = require("@google/genai");
const AppError = require("../utils/app-error");
const { GEMINI_API_KEY, GEMINI_MODEL, AI_TIMEOUT_MS, getAIConfigurationProblem } = require("../config/ai.config");

const VALID_OUTPUTS = ["DU_LICH", "THANH_TOAN", "KHAC"];
const GEMINI_HTTP_RETRY_OPTIONS = Object.freeze({
  attempts: 2,
  initialDelay: 1,
  maxDelay: 1,
  jitter: 0,
  httpStatusCodes: Object.freeze([408, 500, 502, 503, 504]),
});

class AIError extends AppError {
  constructor(message, statusCode = 500, code = "AI_ERROR", details) {
    super(message, statusCode, code, details);
    this.name = "AIError";
  }
}

class AITimeoutError extends AIError {
  constructor() {
    super("Yêu cầu AI đã hết thời gian chờ (timeout)", 504, "AI_TIMEOUT");
  }
}

class AIRateLimitError extends AIError {
  constructor() {
    super("Tỉ lệ yêu cầu vượt quá giới hạn (rate limit). Vui lòng thử lại sau.", 429, "AI_RATE_LIMIT");
  }
}

class AIParseError extends AIError {
  constructor() {
    super("AI trả về dữ liệu không hợp lệ", 502, "AI_PARSE_ERROR");
  }
}

class AIConfigurationError extends AIError {
  constructor(message) {
    super(
      message || "Tính năng AI chưa được cấu hình. Vui lòng kiểm tra GEMINI_API_KEY.",
      503,
      "AI_CONFIGURATION_ERROR",
    );
    // Lỗi cấu hình là lỗi vận hành đã biết, được phép trả message cụ thể cho client.
    this.expose = true;
  }
}

const assertAIConfiguration = (getConfigurationProblem = getAIConfigurationProblem) => {
  const problem = getConfigurationProblem();
  if (problem) throw new AIConfigurationError(problem.message);
};

const logger = {
  info(message, meta = {}) {
    const safeMeta = {
      timestamp: new Date().toISOString(),
      inputLength: meta.inputLength,
      outputLength: meta.outputLength,
      ...meta,
    };
    console.log(`[AI] ${message}`, JSON.stringify(safeMeta));
  },
  error(message, error) {
    const safeError = {
      code: error?.code,
      statusCode: error?.statusCode,
      message: error?.message,
    };
    console.error(`[AI] ${message}`, JSON.stringify(safeError));
  },
  providerError({ status, code, requestId }) {
    console.error("[AI] Gemini provider request failed", JSON.stringify({
      timestamp: new Date().toISOString(),
      provider: "google-gemini",
      model: GEMINI_MODEL,
      providerStatus: status,
      providerCode: code,
      providerRequestId: requestId,
    }));
  },
};

const getProviderRequestId = (headers) => {
  const value = headers?.get?.("x-goog-request-id")
    ?? headers?.get?.("x-request-id")
    ?? headers?.["x-goog-request-id"]
    ?? headers?.["x-request-id"];
  return typeof value === "string" && /^[\w.-]{1,128}$/.test(value) ? value : undefined;
};

const getProviderErrorCode = (error) => {
  const value = error?.error?.status ?? error?.code;
  return typeof value === "string" && /^[A-Z][A-Z0-9_]{0,79}$/.test(value)
    ? value
    : undefined;
};

const createAIClient = (timeoutMs = AI_TIMEOUT_MS) => {
  // Phòng thủ nhiều lớp: service đã kiểm tra trước khi gọi, nhưng client cũng
  // không được khởi tạo với API key rỗng.
  assertAIConfiguration();
  return new GoogleGenAI({
    apiKey: GEMINI_API_KEY,
    httpOptions: {
      timeout: timeoutMs + 1000,
      retryOptions: GEMINI_HTTP_RETRY_OPTIONS,
    },
  });
};

const classifyPrompt = (tieuDe, noiDung) => `
Bạn là trợ lý AI phân loại yêu cầu hỗ trợ của khách hàng.
Hãy phân loại yêu cầu sau vào một trong ba nhóm: DU_LICH, THANH_TOAN, KHAC.

Yêu cầu:
- Tiêu đề: ${tieuDe}
- Nội dung: ${noiDung}

Chỉ trả về đúng một trong ba giá trị: DU_LICH, THANH_TOAN, KHAC.
Không giải thích, không thêm ký tự khác.
`;

const draftReplyPrompt = (tieuDe, noiDung) => `
Bạn là trợ lý AI hỗ trợ nhân viên chăm sóc khách hàng soạn câu trả lời.
Hãy soạn một câu trả lời lịch sự, ngắn gọn (dưới 200 từ) cho yêu cầu hỗ trợ sau.

Yêu cầu:
- Tiêu đề: ${tieuDe}
- Nội dung: ${noiDung}

Trả về bằng tiếng Việt, chỉ trả về nội dung câu trả lời, không thêm tiêu đề hay giải thích.
`;

const callGemini = async (
  prompt,
  createClient,
  { timeoutMs = AI_TIMEOUT_MS, maxOutputTokens = 100, responseMimeType } = {},
) => {
  const client = createClient(timeoutMs);
  const abortController = new AbortController();
  let timeoutId;

  const generatePromise = client.models.generateContent({
    model: GEMINI_MODEL,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      maxOutputTokens,
      ...(responseMimeType ? { responseMimeType } : {}),
      abortSignal: abortController.signal,
    },
  });

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      abortController.abort();
      reject(new AITimeoutError());
    }, timeoutMs);
  });

  let response;
  try {
    response = await Promise.race([generatePromise, timeoutPromise]);
  } catch (error) {
    if (error instanceof AITimeoutError) {
      throw error;
    }
    if (abortController.signal.aborted) throw new AITimeoutError();

    const providerStatus = Number(
      error?.status ?? error?.statusCode ?? error?.response?.status,
    );
    const safeProviderStatus = Number.isInteger(providerStatus) && providerStatus > 0
      ? providerStatus
      : undefined;
    const providerCode = getProviderErrorCode(error);
    const providerRequestId = getProviderRequestId(error?.headers ?? error?.response?.headers);
    logger.providerError({
      status: safeProviderStatus,
      code: providerCode,
      requestId: providerRequestId,
    });

    if (
      providerStatus === 429 ||
      error?.message?.toLowerCase().includes("rate limit") ||
      error?.message?.includes("RESOURCE_EXHAUSTED")
    ) {
      throw new AIRateLimitError();
    }

    if (providerStatus === 401 || providerStatus === 403) {
      throw new AIError(
        "Gemini từ chối xác thực hoặc quyền truy cập. Vui lòng kiểm tra API key và model đã cấu hình.",
        502,
        "AI_CONFIGURATION_ERROR",
        {
          provider: "google-gemini",
          model: GEMINI_MODEL,
          providerStatus: safeProviderStatus,
          ...(providerCode ? { providerCode } : {}),
          ...(providerRequestId ? { providerRequestId } : {}),
        },
      );
    }

    throw new AIError("Không thể gọi AI. Vui lòng thử lại sau.", 502, "AI_PROVIDER_ERROR", {
      provider: "google-gemini",
      model: GEMINI_MODEL,
      ...(safeProviderStatus ? { providerStatus: safeProviderStatus } : {}),
      ...(providerCode ? { providerCode } : {}),
      ...(providerRequestId ? { providerRequestId } : {}),
    });
  } finally {
    clearTimeout(timeoutId);
  }

  const text = response.text;
  if (!text || typeof text !== "string" || text.trim().length === 0) {
    throw new AIParseError();
  }

  return text.trim();
};

const validateOutput = (output) => {
  return VALID_OUTPUTS.includes(output.toUpperCase());
};

const createAIService = ({
  createAIClient: customCreateAIClient,
  timeoutMs = AI_TIMEOUT_MS,
  getConfigurationProblem = getAIConfigurationProblem,
} = {}) => {
  const _createAIClient = customCreateAIClient || createAIClient;
  const ensureConfigured = () => {
    if (!customCreateAIClient) assertAIConfiguration(getConfigurationProblem);
  };

  return {
    async classifyRequest(tieuDe, noiDung) {
      ensureConfigured();
      const prompt = classifyPrompt(tieuDe.trim(), noiDung.trim());
      let attempt = 0;
      const maxAttempts = 2;

      while (attempt < maxAttempts) {
        attempt++;
        const output = await callGemini(
          prompt,
          _createAIClient,
          { timeoutMs }
        );
        const normalized = output.toUpperCase();

        if (validateOutput(normalized)) {
          logger.info("Phân loại thành công", {
            inputLength: prompt.length,
            outputLength: output.length,
            category: normalized,
          });
          return { category: normalized, rawOutput: output };
        }

        if (attempt < maxAttempts) {
          logger.info("Output không hợp lệ, đang thử lại", {
            inputLength: prompt.length,
            rawOutput: output,
            attempt,
          });
          continue;
        }

        throw new AIParseError();
      }

      throw new AIParseError();
    },

    async draftReply(tieuDe, noiDung) {
      ensureConfigured();
      const prompt = draftReplyPrompt(tieuDe.trim(), noiDung.trim());
      const output = await callGemini(prompt, _createAIClient, { timeoutMs });
      logger.info("Soạn trả lời thành công", {
        inputLength: prompt.length,
        outputLength: output.length,
      });
      return { reply: output };
    },
  };
};

module.exports = {
  createAIService,
  AIError,
  AITimeoutError,
  AIRateLimitError,
  AIParseError,
  AIConfigurationError,
  assertAIConfiguration,
  VALID_OUTPUTS,
  callGemini,
  createAIClient,
  logger,
  GEMINI_HTTP_RETRY_OPTIONS,
};
