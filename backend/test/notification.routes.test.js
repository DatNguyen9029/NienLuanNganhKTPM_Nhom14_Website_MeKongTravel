const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET ||= "notification-route-test-secret";

const app = require("../app");
const userRepository = require("../repositories/user.repository");
const notificationRepository = require("../repositories/notification.repository");

const startServer = () => new Promise((resolve) => {
  const server = http.createServer(app);
  server.listen(0, () => resolve(server));
});

const tokenFor = (role) => jwt.sign(
  { sub: `${role.toLowerCase()}-notification-test`, role },
  process.env.JWT_SECRET,
  { algorithm: "HS256" },
);

test("notification routes authenticate, validate and pass recipient scope to the service", async (t) => {
  const listCalls = [];
  t.mock.method(userRepository, "findAuthById", async (userId) => ({
    ND_MA: userId,
    ND_VAI_TRO: userId.startsWith("admin-") ? "ADMIN" : "USER",
    ND_TRANG_THAI: "HOAT_DONG",
  }));
  t.mock.method(notificationRepository, "listForRecipient", async (args) => {
    listCalls.push(args);
    return { notifications: [], total: 0, unreadCount: 0 };
  });
  t.mock.method(notificationRepository, "markAsRead", async () => true);
  t.mock.method(notificationRepository, "markAllAsRead", async () => 2);
  const deletedNotifications = [];
  t.mock.method(notificationRepository, "deleteForRecipient", async (args) => {
    deletedNotifications.push(args);
    return true;
  });

  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/notifications`;
  const send = async (path, role, options = {}) => fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(role ? { authorization: `Bearer ${tokenFor(role)}` } : {}),
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...options.headers,
    },
  });

  try {
    const anonymous = await send("", null);
    assert.equal(anonymous.status, 401);

    const userList = await send("?page=1&pageSize=10", "USER");
    assert.equal(userList.status, 200);
    assert.deepEqual(listCalls[0], {
      userId: "user-notification-test",
      role: "USER",
      limit: 10,
      offset: 0,
    });

    const adminList = await send("", "ADMIN");
    assert.equal(adminList.status, 200);
    assert.equal(listCalls[1].role, "ADMIN");

    const invalidQuery = await send("?pageSize=51", "USER");
    assert.equal(invalidQuery.status, 400);

    const invalidId = await send("/invalid/read", "USER", { method: "PATCH" });
    assert.equal(invalidId.status, 400);

    const marked = await send(
      "/b3f09d53-a9ea-4c7a-b95f-768e48ef3bc9/read",
      "USER",
      { method: "PATCH" },
    );
    assert.equal(marked.status, 200);

    const markedAll = await send("/read-all", "USER", { method: "PATCH" });
    assert.equal(markedAll.status, 200);
    assert.deepEqual(await markedAll.json(), {
      success: true,
      data: { updatedCount: 2 },
    });

    const deleted = await send(
      "/b3f09d53-a9ea-4c7a-b95f-768e48ef3bc9",
      "USER",
      { method: "DELETE" },
    );
    assert.equal(deleted.status, 200);
    assert.deepEqual(await deleted.json(), { success: true, data: { deleted: true } });
    assert.deepEqual(deletedNotifications[0], {
      notificationId: "b3f09d53-a9ea-4c7a-b95f-768e48ef3bc9",
      userId: "user-notification-test",
      role: "USER",
    });

    const invalidDeleteId = await send("/not-a-uuid", "USER", { method: "DELETE" });
    assert.equal(invalidDeleteId.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
