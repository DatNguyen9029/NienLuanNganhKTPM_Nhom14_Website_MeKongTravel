const defaultUserRepository = require("../repositories/user.repository");
const AppError = require("../utils/app-error");
const { toSafeUser } = require("./auth.service");

const createUserService = ({ userRepository = defaultUserRepository } = {}) => ({
  async getProfile(userId) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new AppError("Không tìm thấy người dùng", 404, "RESOURCE_NOT_FOUND");
    }

    return toSafeUser(user);
  },

  async updateProfile(userId, { hoTen }) {
    const user = await userRepository.updateName(userId, hoTen.trim());
    if (!user) {
      throw new AppError("Không tìm thấy người dùng", 404, "RESOURCE_NOT_FOUND");
    }

    return toSafeUser(user);
  },
});

module.exports = { createUserService };
