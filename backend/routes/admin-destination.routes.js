const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");
const { uploadDestinationImage } = require("../middleware/destination-image-upload.middleware");
const {
  idParamSchema,
  createDestinationSchema,
  updateDestinationSchema,
} = require("../validators/destination.validator");
const controller = require("../controllers/destination.controller");

const router = express.Router();

router.use(requireAuth, requireAdmin);
router.post("/", validate(createDestinationSchema), asyncHandler(controller.createDestination));
router.patch(
  "/:id",
  validate(idParamSchema, "params"),
  validate(updateDestinationSchema),
  asyncHandler(controller.updateDestination),
);
router.post(
  "/:id/image",
  validate(idParamSchema, "params"),
  uploadDestinationImage,
  asyncHandler(controller.uploadDestinationImage),
);
router.delete("/:id", validate(idParamSchema, "params"), asyncHandler(controller.hideDestination));

module.exports = router;
