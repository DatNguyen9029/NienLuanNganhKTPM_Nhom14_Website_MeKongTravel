const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAuth } = require("../middleware/auth.middleware");
const { requireUser } = require("../middleware/role.middleware");
const { uploadSingleAttachment } = require("../middleware/attachment-upload.middleware");
const {
  createSupportRequestSchema,
  supportRequestParamsSchema,
  attachmentParamsSchema,
} = require("../validators/support.validator");
const controller = require("../controllers/support.controller");

const router = express.Router();

router.post(
  "/",
  requireAuth,
  requireUser,
  validate(createSupportRequestSchema),
  asyncHandler(controller.createSupportRequest),
);

router.post(
  "/:id/attachments",
  requireAuth,
  requireUser,
  validate(supportRequestParamsSchema, "params"),
  uploadSingleAttachment,
  asyncHandler(controller.uploadAttachment),
);

router.get(
  "/attachments/:attachmentId/download",
  requireAuth,
  validate(attachmentParamsSchema, "params"),
  asyncHandler(controller.downloadAttachment),
);

module.exports = router;
