const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAuth } = require("../middleware/auth.middleware");
const { updateProfileSchema } = require("../validators/user.validator");
const controller = require("../controllers/user.controller");

const router = express.Router();

router.use(requireAuth);
router.get("/me", asyncHandler(controller.getProfile));
router.patch("/me", validate(updateProfileSchema), asyncHandler(controller.updateProfile));

module.exports = router;
