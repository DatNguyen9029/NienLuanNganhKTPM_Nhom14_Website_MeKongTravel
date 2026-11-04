const defaultNotificationRepository = require("../repositories/notification.repository");
const AppError = require("../utils/app-error");

const toNotification = (row) => ({
  id: row.TB_MA,
  type: row.TB_LOAI,
  title: row.TB_TIEU_DE,
  message: row.TB_NOI_DUNG,
  url: row.TB_DUONG_DAN,
  createdAt: row.TB_NGAY_TAO,
  isRead: Boolean(row.DA_XEM),
});

const createNotificationService = ({
  notificationRepository = defaultNotificationRepository,
} = {}) => ({
  async listForRecipient(userId, role, { page, pageSize }) {
    const { notifications, total, unreadCount } = await notificationRepository.listForRecipient({
      userId,
      role: role.toUpperCase(),
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });

    return {
      notifications: notifications.map(toNotification),
      unreadCount,
      pagination: {
        page,
        pageSize,
        totalItems: total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      },
    };
  },

  async markAsRead(userId, role, notificationId) {
    const marked = await notificationRepository.markAsRead({
      notificationId,
      userId,
      role: role.toUpperCase(),
    });
    if (!marked) {
      throw new AppError("Không tìm thấy thông báo", 404, "RESOURCE_NOT_FOUND");
    }
    return { marked: true };
  },

  async markAllAsRead(userId, role) {
    const updatedCount = await notificationRepository.markAllAsRead({
      userId,
      role: role.toUpperCase(),
    });
    return { updatedCount };
  },

  async deleteForRecipient(userId, role, notificationId) {
    const deleted = await notificationRepository.deleteForRecipient({
      notificationId,
      userId,
      role: role.toUpperCase(),
    });
    if (!deleted) {
      throw new AppError("Không tìm thấy thông báo", 404, "RESOURCE_NOT_FOUND");
    }
    return { deleted: true };
  },
});

module.exports = { createNotificationService, toNotification };
