require("dotenv").config();

const app = require("./app");
const db = require("./config/db");

const PORT = process.env.PORT || 3000;

const startServer = async () => {
  try {
    await db.testConnection();
    console.log("✅ Kết nối đến cơ sở dữ liệu MySQL thành công!");
  } catch (error) {
    console.error("❌ Không thể kết nối MySQL:", error.message);
    process.exitCode = 1;
    return;
  }

  app.listen(PORT, () => {
    console.log(`🚀 Backend đang chạy tại http://localhost:${PORT}`);
  });
};

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };
