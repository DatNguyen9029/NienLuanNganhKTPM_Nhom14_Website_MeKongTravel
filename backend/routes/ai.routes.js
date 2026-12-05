const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");
const { requireUser } = require("../middleware/role.middleware");
const { aiLimiter } = require("../middleware/rate-limit.middleware");
const {
  classifySchema,
  draftReplySchema,
  itinerarySuggestionSchema,
  itineraryRefineSchema,
} = require("../validators/ai.validator");
const controller = require("../controllers/ai.controller");

const router = express.Router();

router.use(aiLimiter);

router.post(
  "/classify",
  requireAuth,
  requireAdmin,
  validate(classifySchema),
  asyncHandler(controller.classifyRequest),
);

router.post(
  "/draft-reply",
  requireAuth,
  requireAdmin,
  validate(draftReplySchema),
  asyncHandler(controller.draftReply),
);

router.post(
  "/itineraries/suggestions",
  requireAuth,
  requireUser,
  validate(itinerarySuggestionSchema),
  asyncHandler(controller.createItinerarySuggestion),
);

router.post(
  "/itineraries/refine",
  requireAuth,
  requireUser,
  validate(itineraryRefineSchema),
  asyncHandler(controller.refineItinerarySuggestion),
);

module.exports = router;