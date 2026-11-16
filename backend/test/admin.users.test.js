const test = require("node:test");
const assert = require("node:assert/strict");

const { createUserRepository } = require("../repositories/user.repository");
const { createUserService } = require("../services/user.service");
const {
  listUsersQuerySchema,
  updateUserStatusBodySchema,
} = require("../validators/user.validator");

const databaseUser = {
  ND_MA: "user-1",
  ND_HO_TEN: "Nguyen Van A",
  ND_EMAIL: "user@example.com",
  ND_VAI_TRO: "USER",
  ND_TRANG_THAI: "HOAT_DONG",
  ND_NGAY_TAO: "2026-10-25 10:00:00",
  ND_NGAY_CAP_NHAT: null,
  ND_MAT_KHAU_HASH: "must-not-leak",
};

test("T07 tra danh sach phan trang va khong lo password hash", async () => {
  let receivedFilters;
  const service = createUserService({
    userRepository: {
      findAll: async (filters) => {
        receivedFilters = filters;
        return { users: [databaseUser], total: 11 };
      },
    },
  });

  const result = await service.listUsers({
    search: "user",
    status: "HOAT_DONG",
    page: 2,
    pageSize: 10,
  });

  assert.deepEqual(receivedFilters, {
    search: "user",
    status: "HOAT_DONG",
    limit: 10,
    offset: 10,
  });
  assert.equal(result.users.length, 1);
  assert.equal("ND_MAT_KHAU_HASH" in result.users[0], false);
  assert.deepEqual(result.pagination, { page: 2, pageSize: 10, total: 11, totalPages: 2 });
});

test("T07 tra danh sach rong khi khong co ket qua", async () => {
  const service = createUserService({
    userRepository: { findAll: async () => ({ users: [], total: 0 }) },
  });

  const result = await service.listUsers({ search: "missing", page: 1, pageSize: 10 });

  assert.deepEqual(result.users, []);
  assert.deepEqual(result.pagination, { page: 1, pageSize: 10, total: 0, totalPages: 0 });
});

test("T07 dung parameterized SQL cho tim kiem, trang thai va phan trang", async () => {
  const calls = [];
  const repository = createUserRepository({
    async execute(sql, params) {
      calls.push({ sql, params });
      return calls.length === 1 ? [[{ total: "1" }]] : [[databaseUser]];
    },
  });

  const result = await repository.findAll({
    search: "user@example.com",
    status: "DA_KHOA",
    limit: 20,
    offset: 40,
  });

  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].params, ["%user@example.com%", "%user@example.com%", "DA_KHOA"]);
  assert.deepEqual(calls[1].params, ["%user@example.com%", "%user@example.com%", "DA_KHOA", 20, 40]);
  assert.equal(calls[1].sql.includes("user@example.com"), false);
  assert.equal(calls[1].sql.includes("ND_MAT_KHAU_HASH"), false);
  assert.equal(result.total, 1);
});

test("T07 tu choi bo loc trang thai va phan trang khong hop le", () => {
  const { error } = listUsersQuerySchema.validate({ status: "CHO_XU_LY", page: 0, pageSize: 101 }, {
    abortEarly: false,
  });

  assert.ok(error);
  assert.equal(error.details.length, 3);
});

test("T08 cap nhat trang thai va khong tra password hash", async () => {
  let receivedArgs;
  const service = createUserService({
    userRepository: {
      findById: async () => databaseUser,
      updateStatus: async (userId, status) => {
        receivedArgs = { userId, status };
        return { ...databaseUser, ND_TRANG_THAI: status };
      },
    },
  });

  const user = await service.updateStatus("admin-1", "user-1", { trangThai: "DA_KHOA" });

  assert.deepEqual(receivedArgs, { userId: "user-1", status: "DA_KHOA" });
  assert.equal(user.ND_TRANG_THAI, "DA_KHOA");
  assert.equal("ND_MAT_KHAU_HASH" in user, false);
});

test("T08 tu choi admin tu khoa tai khoan dang dang nhap", async () => {
  let repositoryCalled = false;
  const service = createUserService({
    userRepository: {
      updateStatus: async () => {
        repositoryCalled = true;
      },
    },
  });

  await assert.rejects(
    service.updateStatus("admin-1", "admin-1", { trangThai: "DA_KHOA" }),
    (error) => error.statusCode === 400 && error.code === "ADMIN_SELF_LOCK_FORBIDDEN",
  );
  assert.equal(repositoryCalled, false);
});

test("T08 tra RESOURCE_NOT_FOUND khi ID khong ton tai", async () => {
  const service = createUserService({
    userRepository: {
      findById: async () => null,
      updateStatus: async () => null,
    },
  });

  await assert.rejects(
    service.updateStatus("admin-1", "missing-user", { trangThai: "DA_KHOA" }),
    (error) => error.statusCode === 404 && error.code === "RESOURCE_NOT_FOUND",
  );
});

test("T08 dung parameterized SQL khi cap nhat trang thai", async () => {
  const calls = [];
  const repository = createUserRepository({
    async execute(sql, params) {
      calls.push({ sql, params });
      return calls.length === 1 ? [{ affectedRows: 1 }] : [[databaseUser]];
    },
  });

  await repository.updateStatus("user-1", "DA_KHOA");

  assert.deepEqual(calls[0].params, ["DA_KHOA", "user-1"]);
  assert.equal(calls[0].sql.includes("DA_KHOA"), false);
  assert.deepEqual(calls[1].params, ["user-1"]);
});

test("T08 chi chap nhan hai trang thai trong body", () => {
  assert.equal(updateUserStatusBodySchema.validate({ trangThai: "DA_KHOA" }).error, undefined);
  assert.equal(updateUserStatusBodySchema.validate({ trangThai: "HOAT_DONG" }).error, undefined);
  assert.ok(updateUserStatusBodySchema.validate({ trangThai: "CHO_XU_LY" }).error);
  assert.ok(updateUserStatusBodySchema.validate({ trangThai: "da_khoa" }).error);
});
