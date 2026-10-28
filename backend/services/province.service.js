const defaultProvinceRepository = require("../repositories/province.repository");

const createProvinceService = ({ provinceRepository = defaultProvinceRepository } = {}) => ({
  async listActive() {
    return provinceRepository.listActive();
  },
});

module.exports = { createProvinceService };
