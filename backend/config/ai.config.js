require("dotenv").config();

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const AI_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 30000;

if (!GEMINI_API_KEY || GEMINI_API_KEY.trim() === "") {
  throw new Error(
    "Thiếu biến môi trường GEMINI_API_KEY. Vui lòng tạo file .env và thêm API key."
  );
}

if (AI_TIMEOUT_MS <= 0) {
  throw new Error("AI_TIMEOUT_MS phải lớn hơn 0");
}

module.exports = {
  GEMINI_API_KEY,
  GEMINI_MODEL,
  AI_TIMEOUT_MS,
};
