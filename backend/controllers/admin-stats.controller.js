const { createAdminStatsService } = require("../services/admin-stats.service");

const adminStatsService = createAdminStatsService();

const getDashboardStats = async (req, res) => {
  const stats = await adminStatsService.getDashboardStats();
  res.status(200).json({ success: true, data: stats });
};

module.exports = { getDashboardStats };