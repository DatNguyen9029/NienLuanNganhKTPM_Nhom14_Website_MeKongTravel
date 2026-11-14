const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");
const { uploadLimiter } = require("../middleware/rate-limit.middleware");
const { uploadDestinationImage, uploadDestinationImages } = require("../middleware/destination-image-upload.middleware");
const {
  idParamSchema,
  destinationImageParamSchema,
  destinationImageOrderSchema,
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
  uploadLimiter,
  uploadDestinationImage,
  asyncHandler(controller.uploadDestinationImage),
);
router.post(
  "/:id/images",
  validate(idParamSchema, "params"),
  uploadLimiter,
  uploadDestinationImages,
  asyncHandler(controller.uploadDestinationImages),
);
router.delete(
  "/:id/images/:imageId",
  validate(destinationImageParamSchema, "params"),
  asyncHandler(controller.deleteDestinationImage),
);
router.put(
  "/:id/images/order",
  validate(idParamSchema, "params"),
  validate(destinationImageOrderSchema),
  asyncHandler(controller.reorderDestinationImages),
);
router.put(
  "/:id/images/:imageId",
  validate(destinationImageParamSchema, "params"),
  uploadLimiter,
  uploadDestinationImage,
  asyncHandler(controller.replaceDestinationImage),
);
router.post(
  "/:id/images/:imageId/primary",
  validate(destinationImageParamSchema, "params"),
  asyncHandler(controller.setPrimaryDestinationImage),
);
router.delete("/:id", validate(idParamSchema, "params"), asyncHandler(controller.hideDestination));

module.exports = router;
