const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { idParamSchema } = require("../validators/destination.validator");
const controller = require("../controllers/destination-type.controller");

const router = express.Router();

router.get("/", asyncHandler(controller.listDestinationTypes));
router.get("/:id", validate(idParamSchema, "params"), asyncHandler(controller.getDestinationType));

module.exports = router;
