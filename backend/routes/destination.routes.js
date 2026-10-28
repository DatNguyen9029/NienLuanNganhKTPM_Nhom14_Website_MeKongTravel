const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { optionalAuth } = require("../middleware/optional-auth.middleware");
const { idParamSchema, listDestinationsQuerySchema } = require("../validators/destination.validator");
const controller = require("../controllers/destination.controller");

const router = express.Router();

// Guest/User xem địa điểm đang hoạt động; gửi kèm token Admin để xem cả địa điểm NGUNG_SU_DUNG.
router.get("/", optionalAuth, validate(listDestinationsQuerySchema, "query"), asyncHandler(controller.listDestinations));
router.get("/:id", optionalAuth, validate(idParamSchema, "params"), asyncHandler(controller.getDestination));

module.exports = router;
