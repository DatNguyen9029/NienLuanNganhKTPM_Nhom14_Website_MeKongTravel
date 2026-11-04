const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAuth } = require("../middleware/auth.middleware");
const {
  idParamSchema,
  createItinerarySchema,
  updateItinerarySchema,
} = require("../validators/itinerary.validator");
const controller = require("../controllers/itinerary.controller");

const router = express.Router();

router.post(
  "/",
  requireAuth,
  validate(createItinerarySchema),
  asyncHandler(controller.createItinerary),
);

router.get("/", requireAuth, asyncHandler(controller.getItineraries));

router.get(
  "/:id",
  requireAuth,
  validate(idParamSchema, "params"),
  asyncHandler(controller.getItinerary),
);

router.delete(
  "/:id",
  requireAuth,
  validate(idParamSchema, "params"),
  asyncHandler(controller.deleteItinerary),
);

router.patch(
  "/:id",
  requireAuth,
  validate(idParamSchema, "params"),
  validate(updateItinerarySchema),
  asyncHandler(controller.updateItinerary),
);

module.exports = router;
