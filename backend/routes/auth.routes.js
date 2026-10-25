const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAuth } = require("../middleware/auth.middleware");
const { registerSchema, loginSchema } = require("../validators/auth.validator");
const controller = require("../controllers/auth.controller");

const router = express.Router();

router.post("/register", validate(registerSchema), asyncHandler(controller.register));
router.post("/login", validate(loginSchema), asyncHandler(controller.login));
router.post("/logout", requireAuth, asyncHandler(controller.logout));

module.exports = router;
