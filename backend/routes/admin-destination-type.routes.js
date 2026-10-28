const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");
const { idParamSchema } = require("../validators/destination.validator");
const {
  createDestinationTypeSchema,
  updateDestinationTypeSchema,
} = require("../validators/destination-type.validator");
const controller = require("../controllers/destination-type.controller");

const router = express.Router();

router.use(requireAuth, requireAdmin);
router.post("/", validate(createDestinationTypeSchema), asyncHandler(controller.createDestinationType));
router.patch(
  "/:id",
  validate(idParamSchema, "params"),
  validate(updateDestinationTypeSchema),
  asyncHandler(controller.updateDestinationType),
);
router.delete("/:id", validate(idParamSchema, "params"), asyncHandler(controller.deleteDestinationType));

module.exports = router;
