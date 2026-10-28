const { createProvinceService } = require("../services/province.service");

const provinceService = createProvinceService();

const listProvinces = async (req, res) => {
  const provinces = await provinceService.listActive();
  res.status(200).json({ success: true, data: { provinces } });
};

module.exports = { listProvinces };
