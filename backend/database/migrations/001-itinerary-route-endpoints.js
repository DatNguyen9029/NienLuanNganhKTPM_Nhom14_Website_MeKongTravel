const { migrateItineraryRouteEndpoints } = require("../../scripts/migrate-itinerary-route-endpoints");

module.exports = {
  id: "001_itinerary_route_endpoints",
  description: "Thêm cột, index và khóa ngoại tuyến đường cho bảng LICH_TRINH",
  async up(connection) {
    await migrateItineraryRouteEndpoints(connection);
  },
};