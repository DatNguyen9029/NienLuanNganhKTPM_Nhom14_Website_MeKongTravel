const defaultAdminStatsRepository = require("../repositories/admin-stats.repository");

const toCount = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
};

const createAdminStatsService = ({
  adminStatsRepository = defaultAdminStatsRepository,
  now = () => new Date(),
} = {}) => ({
  async getDashboardStats() {
    const stats = await adminStatsRepository.getStats();

    return {
      users: {
        total: toCount(stats.users.total),
        active: toCount(stats.users.active),
        locked: toCount(stats.users.locked),
        admins: toCount(stats.users.admins),
        newLast30Days: toCount(stats.users.newLast30Days),
      },
      destinations: {
        total: toCount(stats.destinations.total),
        active: toCount(stats.destinations.active),
        suspended: toCount(stats.destinations.suspended),
      },
      itineraries: {
        total: toCount(stats.itineraries.total),
        createdLast30Days: toCount(stats.itineraries.createdLast30Days),
      },
      supportRequests: {
        total: toCount(stats.supportRequests.total),
        pending: toCount(stats.supportRequests.pending),
        inProgress: toCount(stats.supportRequests.inProgress),
        resolved: toCount(stats.supportRequests.resolved),
        rejected: toCount(stats.supportRequests.rejected),
      },
      generatedAt: now().toISOString(),
    };
  },
});

module.exports = { createAdminStatsService };