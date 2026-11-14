const express = require("express");

const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { requireAuth } = require("../middleware/auth.middleware");
const { authLimiter } = require("../middleware/rate-limit.middleware");
const { registerSchema, loginSchema } = require("../validators/auth.validator");
const controller = require("../controllers/auth.controller");

const router = express.Router();

router.post("/register", authLimiter, validate(registerSchema), asyncHandler(controller.register));
router.post("/login", authLimiter, validate(loginSchema), asyncHandler(controller.login));
router.post("/logout", requireAuth, asyncHandler(controller.logout));

module.exports = router;
