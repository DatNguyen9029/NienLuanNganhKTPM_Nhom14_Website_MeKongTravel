const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAdmin } = require("../middleware/auth.middleware");
const {
  listUsersQuerySchema,
  updateUserStatusParamsSchema,
  updateUserStatusBodySchema,
} = require("../validators/user.validator");
const {
  adminSupportQuerySchema,
  supportRequestParamsSchema,
  updateSupportRequestSchema,
} = require("../validators/support.validator");
const userController = require("../controllers/user.controller");
const supportController = require("../controllers/support.controller");
const adminStatsController = require("../controllers/admin-stats.controller");

const router = express.Router();

router.use(requireAdmin);
router.get("/stats", asyncHandler(adminStatsController.getDashboardStats));
router.get("/users", validate(listUsersQuerySchema, "query"), asyncHandler(userController.listUsers));
router.patch(
  "/users/:id/status",
  validate(updateUserStatusParamsSchema, "params"),
  validate(updateUserStatusBodySchema),
  asyncHandler(userController.updateUserStatus),
);
router.get(
  "/support",
  validate(adminSupportQuerySchema, "query"),
  asyncHandler(supportController.listSupportRequestsForAdmin),
);
router.get(
  "/support/:id",
  validate(supportRequestParamsSchema, "params"),
  asyncHandler(supportController.getSupportRequestForAdmin),
);
router.patch(
  "/support/:id",
  validate(supportRequestParamsSchema, "params"),
  validate(updateSupportRequestSchema),
  asyncHandler(supportController.updateSupportRequestForAdmin),
);

module.exports = router;
