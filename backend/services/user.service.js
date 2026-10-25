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

  async listUsers({ search, status, page, pageSize }) {
    const offset = (page - 1) * pageSize;
    const { users, total } = await userRepository.findAll({
      search,
      status,
      limit: pageSize,
      offset,
    });

    return {
      users: users.map(toSafeUser),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      },
    };
  },

  async updateStatus(currentAdminId, targetUserId, { trangThai }) {
    if (trangThai === "DA_KHOA" && String(currentAdminId) === String(targetUserId)) {
      throw new AppError(
        "Quản trị viên không thể tự khóa tài khoản đang đăng nhập",
        400,
        "ADMIN_SELF_LOCK_FORBIDDEN",
      );
    }

    const user = await userRepository.updateStatus(targetUserId, trangThai);
    if (!user) {
      throw new AppError("Không tìm thấy người dùng", 404, "RESOURCE_NOT_FOUND");
    }

    return toSafeUser(user);
  },
});

module.exports = { createUserService };
