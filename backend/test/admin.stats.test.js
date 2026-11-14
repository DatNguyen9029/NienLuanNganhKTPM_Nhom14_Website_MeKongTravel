const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET ||= "admin-stats-test-secret";

const { createAdminStatsRepository } = require("../repositories/admin-stats.repository");
const { createAdminStatsService } = require("../services/admin-stats.service");
const app = require("../app");
const userRepository = require("../repositories/user.repository");
const adminStatsRepository = require("../repositories/admin-stats.repository");

const startServer = () => new Promise((resolve) => {
  const server = http.createServer(app);
  server.listen(0, () => resolve(server));
});

const request = async (server, path, options = {}) => {
  const { headers = {}, ...requestOptions } = options;
  const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    ...requestOptions,
    headers: { "content-type": "application/json", ...headers },
  });
  return { status: response.status, body: await response.json() };
};

const databaseStats = {
  users: {
    total: "10", active: "8", locked: "2", admins: "1", newLast30Days: "3",
  },
  destinations: { total: "40", active: "37", suspended: "3" },
  itineraries: { total: "12", createdLast30Days: "5" },
  supportRequests: {
    total: "7", pending: "2", inProgress: "1", resolved: "3", rejected: "1",
  },
};

test("admin stats repository dùng một aggregate query cho mỗi bảng", async () => {
  const calls = [];
  const repository = createAdminStatsRepository({
    async execute(sql) {
      calls.push(sql);
      if (sql.includes("FROM NGUOI_DUNG")) return [[databaseStats.users]];
      if (sql.includes("FROM DIA_DIEM")) return [[databaseStats.destinations]];
      if (sql.includes("FROM LICH_TRINH")) return [[databaseStats.itineraries]];
      return [[databaseStats.supportRequests]];
    },
  });

  const stats = await repository.getStats();

  assert.equal(calls.length, 4);
  assert.match(calls[0], /COUNT\(\*\) AS total/);
  assert.match(calls[0], /ND_VAI_TRO = 'ADMIN'/);
  assert.match(calls[1], /DD_TRANG_THAI = 'NGUNG_SU_DUNG'/);
  assert.match(calls[2], /INTERVAL 30 DAY/);
  assert.match(calls[3], /YCHT_TRANG_THAI = 'CHO_XU_LY'/);
  assert.deepEqual(stats.users, databaseStats.users);
  assert.deepEqual(stats.supportRequests, databaseStats.supportRequests);
});

test("admin stats service ép số và trả contract ổn định", async () => {
  const service = createAdminStatsService({
    adminStatsRepository: { getStats: async () => databaseStats },
    now: () => new Date("2026-11-14T10:00:00.000Z"),
  });

  const stats = await service.getDashboardStats();

  assert.deepEqual(stats.users, {
    total: 10, active: 8, locked: 2, admins: 1, newLast30Days: 3,
  });
  assert.deepEqual(stats.destinations, { total: 40, active: 37, suspended: 3 });
  assert.deepEqual(stats.itineraries, { total: 12, createdLast30Days: 5 });
  assert.deepEqual(stats.supportRequests, {
    total: 7, pending: 2, inProgress: 1, resolved: 3, rejected: 1,
  });
  assert.equal(stats.generatedAt, "2026-11-14T10:00:00.000Z");
  assert.deepEqual(Object.keys(stats), [
    "users", "destinations", "itineraries", "supportRequests", "generatedAt",
  ]);
});

test("admin stats service trả 0 khi DB không có dòng dữ liệu", async () => {
  const service = createAdminStatsService({
    adminStatsRepository: {
      getStats: async () => ({ users: {}, destinations: {}, itineraries: {}, supportRequests: {} }),
    },
  });

  const stats = await service.getDashboardStats();

  assert.equal(stats.users.total, 0);
  assert.equal(stats.destinations.active, 0);
  assert.equal(stats.itineraries.createdLast30Days, 0);
  assert.equal(stats.supportRequests.pending, 0);
});

test("GET /api/admin/stats chỉ cho ADMIN và trả dữ liệu thật từ repository", async (t) => {
  t.mock.method(userRepository, "findAuthById", async (userId) => ({
    ND_MA: userId,
    ND_VAI_TRO: userId === "admin-1" ? "ADMIN" : "USER",
    ND_TRANG_THAI: "HOAT_DONG",
  }));
  t.mock.method(adminStatsRepository, "getStats", async () => databaseStats);
  const server = await startServer();

  try {
    const missingToken = await request(server, "/api/admin/stats");
    assert.equal(missingToken.status, 401);
    assert.equal(missingToken.body.error.code, "AUTH_TOKEN_MISSING");

    const userToken = jwt.sign({ sub: "user-1", role: "USER" }, process.env.JWT_SECRET);
    const forbidden = await request(server, "/api/admin/stats", {
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.body.error.code, "AUTH_ADMIN_REQUIRED");

    const adminToken = jwt.sign({ sub: "admin-1", role: "ADMIN" }, process.env.JWT_SECRET);
    const response = await request(server, "/api/admin/stats", {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.users.total, 10);
    assert.equal(response.body.data.supportRequests.pending, 2);
    assert.match(response.body.data.generatedAt, /^\d{4}-\d{2}-\d{2}T/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});