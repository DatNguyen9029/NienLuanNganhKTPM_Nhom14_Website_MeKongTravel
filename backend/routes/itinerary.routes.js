const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAuth } = require("../middleware/auth.middleware");
const { requireUser } = require("../middleware/role.middleware");
const {
  idParamSchema,
  createItinerarySchema,
  updateItinerarySchema,
} = require("../validators/itinerary.validator");
const controller = require("../controllers/itinerary.controller");

const router = express.Router();

// Chính sách thống nhất với /api/ai và /api/support: lịch trình là tính năng
// của tài khoản USER. ADMIN quản trị dữ liệu qua khu vực /admin.
router.use(requireAuth, requireUser);

router.post(
  "/",
  validate(createItinerarySchema),
  asyncHandler(controller.createItinerary),
);

router.get("/", asyncHandler(controller.getItineraries));

router.get(
  "/:id",
  validate(idParamSchema, "params"),
  asyncHandler(controller.getItinerary),
);

router.delete(
  "/:id",
  validate(idParamSchema, "params"),
  asyncHandler(controller.deleteItinerary),
);

router.patch(
  "/:id",
  validate(idParamSchema, "params"),
  validate(updateItinerarySchema),
  asyncHandler(controller.updateItinerary),
);

module.exports = router;