const { GoogleGenAI } = require("@google/genai");
const AppError = require("../utils/app-error");
const { GEMINI_API_KEY, GEMINI_MODEL, AI_TIMEOUT_MS } = require("../config/ai.config");

const VALID_OUTPUTS = ["DU_LICH", "THANH_TOAN", "KHAC"];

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

class AIQuotaError extends AIError {
  constructor() {
    super("Hạn mức sử dụng AI đã đạt giới hạn. Vui lòng thử lại sau.", 429, "AI_QUOTA_EXCEEDED");
  }
}

class AIParseError extends AIError {
  constructor() {
    super("AI trả về dữ liệu không hợp lệ", 502, "AI_PARSE_ERROR");
  }
}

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
      name: error?.name,
      code: error?.code,
      statusCode: error?.statusCode,
    };
    console.error(`[AI] ${message}`, JSON.stringify(safeError));
  },
};

const createAIClient = (timeoutMs = AI_TIMEOUT_MS) => {
  return new GoogleGenAI({
    apiKey: GEMINI_API_KEY,
    httpOptions: { timeout: timeoutMs + 1000 },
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

    const providerStatus = error?.status || error?.statusCode || error?.response?.status;
    const providerMessage = String(error?.message || "").toLowerCase();
    const providerCode = String(error?.code || error?.error?.status || "").toUpperCase();
    if (providerCode.includes("QUOTA") || providerMessage.includes("quota")) {
      throw new AIQuotaError();
    }
    if (providerStatus === 429 || providerMessage.includes("rate limit") || providerCode.includes("RESOURCE_EXHAUSTED")) {
      throw new AIRateLimitError();
    }

    logger.error("Gemini provider request failed", {
      name: error?.name || error?.constructor?.name,
      code: error?.code || error?.error?.code,
      statusCode: providerStatus,
    });

    throw new AIError("Không thể gọi AI. Vui lòng thử lại sau.", 502, "AI_PROVIDER_ERROR", {
      provider: "google-gemini",
      model: GEMINI_MODEL,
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
} = {}) => {
  const _createAIClient = customCreateAIClient || createAIClient;

  return {
    async classifyRequest(tieuDe, noiDung) {
      const prompt = classifyPrompt(tieuDe.trim(), noiDung.trim());
      let attempt = 0;
      const maxAttempts = 2;

      while (attempt < maxAttempts) {
        attempt++;
        try {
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
        } catch (error) {
          if (error instanceof AITimeoutError || error instanceof AIRateLimitError) {
            throw error;
          }
          throw error;
        }
      }

      throw new AIParseError();
    },

    async draftReply(tieuDe, noiDung) {
      const prompt = draftReplyPrompt(tieuDe.trim(), noiDung.trim());
      let attempt = 0;
      const maxAttempts = 2;

      while (attempt < maxAttempts) {
        attempt++;
        try {
          const output = await callGemini(
            prompt,
            _createAIClient,
            { timeoutMs }
          );

          if (output && typeof output === "string" && output.trim().length > 0) {
            logger.info("Soạn trả lời thành công", {
              inputLength: prompt.length,
              outputLength: output.length,
            });
            return { reply: output.trim() };
          }

          if (attempt < maxAttempts) {
            logger.info("Output không hợp lệ, đang thử lại", { attempt });
            continue;
          }

          throw new AIParseError();
        } catch (error) {
          if (error instanceof AITimeoutError || error instanceof AIRateLimitError) {
            throw error;
          }
          throw error;
        }
      }

      throw new AIParseError();
    },
  };
};

module.exports = {
  createAIService,
  AIError,
  AITimeoutError,
  AIRateLimitError,
  AIQuotaError,
  AIParseError,
  VALID_OUTPUTS,
  callGemini,
  createAIClient,
  logger,
};
