const express = require("express");

const asyncHandler = require("../utils/async-handler");
const controller = require("../controllers/province.controller");

const router = express.Router();

router.get("/", asyncHandler(controller.listProvinces));

module.exports = router;
