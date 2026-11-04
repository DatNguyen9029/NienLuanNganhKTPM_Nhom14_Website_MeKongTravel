const { createNotificationService } = require("../services/notification.service");

const notificationService = createNotificationService();

const listNotifications = async (req, res) => {
  const result = await notificationService.listForRecipient(
    req.user.sub,
    req.user.role,
    req.query,
  );
  res.status(200).json({ success: true, data: result });
};

const markNotificationAsRead = async (req, res) => {
  const result = await notificationService.markAsRead(
    req.user.sub,
    req.user.role,
    req.params.id,
  );
  res.status(200).json({ success: true, data: result });
};

const markAllNotificationsAsRead = async (req, res) => {
  const result = await notificationService.markAllAsRead(req.user.sub, req.user.role);
  res.status(200).json({ success: true, data: result });
};

const deleteNotification = async (req, res) => {
  const result = await notificationService.deleteForRecipient(
    req.user.sub,
    req.user.role,
    req.params.id,
  );
  res.status(200).json({ success: true, data: result });
};

module.exports = {
  listNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
};
