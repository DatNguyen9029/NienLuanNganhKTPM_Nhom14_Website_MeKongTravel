const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAuth } = require("../middleware/auth.middleware");
const {
  notificationParamsSchema,
  notificationQuerySchema,
} = require("../validators/notification.validator");
const controller = require("../controllers/notification.controller");

const router = express.Router();

router.use(requireAuth);
router.get(
  "/",
  validate(notificationQuerySchema, "query"),
  asyncHandler(controller.listNotifications),
);
router.patch(
  "/read-all",
  asyncHandler(controller.markAllNotificationsAsRead),
);
router.patch(
  "/:id/read",
  validate(notificationParamsSchema, "params"),
  asyncHandler(controller.markNotificationAsRead),
);
router.delete(
  "/:id",
  validate(notificationParamsSchema, "params"),
  asyncHandler(controller.deleteNotification),
);

module.exports = router;
