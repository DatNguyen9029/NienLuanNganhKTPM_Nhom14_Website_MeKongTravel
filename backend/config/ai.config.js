require("dotenv").config();

const DEFAULT_AI_TIMEOUT_MS = 30000;
const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

// Hàm thuần để test được các tổ hợp cấu hình mà không cần nạp lại module.
const parseAIConfiguration = (env = {}) => {
  const apiKey = typeof env.GEMINI_API_KEY === "string" ? env.GEMINI_API_KEY.trim() : "";
  const rawTimeout = env.AI_TIMEOUT_MS;
  const timeoutMs = rawTimeout === undefined || rawTimeout === ""
    ? DEFAULT_AI_TIMEOUT_MS
    : Number(rawTimeout);
  const model = env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const timeoutValid = Number.isFinite(timeoutMs) && timeoutMs > 0;

  let problem = null;
  if (!apiKey) {
    problem = {
      code: "AI_CONFIGURATION_ERROR",
      message:
        "Tính năng AI chưa được cấu hình. Vui lòng đặt GEMINI_API_KEY trong file .env của backend.",
    };
  } else if (!timeoutValid) {
    problem = {
      code: "AI_CONFIGURATION_ERROR",
      message: "AI_TIMEOUT_MS phải là số lớn hơn 0.",
    };
  }

  return {
    apiKey,
    model,
    timeoutMs,
    configured: problem === null,
    problem,
  };
};

const configuration = parseAIConfiguration(process.env);

// Không throw lúc require: backend vẫn phải khởi động và phục vụ các API khác
// khi chưa cấu hình Gemini. Chỉ các endpoint AI trả 503 AI_CONFIGURATION_ERROR.
module.exports = {
  GEMINI_API_KEY: configuration.apiKey,
  GEMINI_MODEL: configuration.model,
  AI_TIMEOUT_MS: configuration.timeoutMs,
  isGeminiConfigured: configuration.apiKey.length > 0,
  isAIConfigured: configuration.configured,
  parseAIConfiguration,
  getAIConfigurationProblem: () => configuration.problem,
  DEFAULT_AI_TIMEOUT_MS,
  DEFAULT_GEMINI_MODEL,
};