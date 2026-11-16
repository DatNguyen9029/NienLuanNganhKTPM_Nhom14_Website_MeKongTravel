const defaultUserRepository = require("../repositories/user.repository");
const AppError = require("../utils/app-error");
const { toSafeUser } = require("./auth.service");
const {
  assertIfMatchRequirement,
  resolveExpectedVersion,
  staleWriteError,
  versionConflictError,
} = require("../utils/version");

const notFound = () => new AppError("Không tìm thấy người dùng", 404, "RESOURCE_NOT_FOUND");

const createUserService = ({ userRepository = defaultUserRepository } = {}) => ({
  async getProfile(userId) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw notFound();
    }

    return toSafeUser(user);
  },

  async updateProfile(userId, { hoTen }, { ifMatch } = {}) {
    assertIfMatchRequirement(ifMatch);
    const current = await userRepository.findById(userId);
    if (!current) {
      throw notFound();
    }
    const expectedVersion = resolveExpectedVersion(current.ND_PHIEN_BAN, ifMatch);
    const user = await userRepository.updateName(userId, hoTen.trim(), { expectedVersion });
    if (!user) {
      const latest = await userRepository.findById(userId).catch(() => null);
      if (latest) throw (ifMatch?.provided ? versionConflictError(latest.ND_PHIEN_BAN) : staleWriteError());
      throw notFound();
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

  async updateStatus(currentAdminId, targetUserId, { trangThai }, { ifMatch } = {}) {
    assertIfMatchRequirement(ifMatch);
    if (trangThai === "DA_KHOA" && String(currentAdminId) === String(targetUserId)) {
      throw new AppError(
        "Quản trị viên không thể tự khóa tài khoản đang đăng nhập",
        400,
        "ADMIN_SELF_LOCK_FORBIDDEN",
      );
    }

    const current = await userRepository.findById(targetUserId);
    if (!current) {
      throw notFound();
    }
    const expectedVersion = resolveExpectedVersion(current.ND_PHIEN_BAN, ifMatch);
    const user = await userRepository.updateStatus(targetUserId, trangThai, { expectedVersion });
    if (!user) {
      const latest = await userRepository.findById(targetUserId).catch(() => null);
      if (latest) throw (ifMatch?.provided ? versionConflictError(latest.ND_PHIEN_BAN) : staleWriteError());
      throw notFound();
    }

    return toSafeUser(user);
  },
});

module.exports = { createUserService };
