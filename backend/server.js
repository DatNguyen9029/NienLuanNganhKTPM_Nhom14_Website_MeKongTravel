require("dotenv").config();

const app = require("./app");
const db = require("./config/db");
const { migrateItineraryRouteEndpoints } = require("./scripts/migrate-itinerary-route-endpoints");

const PORT = process.env.PORT || 3000;

const startServer = async () => {
  try {
    await db.testConnection();
    // Tự cập nhật các cột tuyến đường cho database cũ sau khi thành viên git pull.
    // Database mới vẫn được khởi tạo đầy đủ bằng npm run db:init.
    const connection = await db.getConnection();
    try {
      await migrateItineraryRouteEndpoints(connection);
    } finally {
      connection.release();
    }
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
