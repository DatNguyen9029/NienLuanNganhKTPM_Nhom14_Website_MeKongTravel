const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET ||= "app-smoke-test-secret";

const app = require("../app");
const userRepository = require("../repositories/user.repository");
const supportRepository = require("../repositories/support.repository");
const attachmentRepository = require("../repositories/attachment.repository");
const attachmentStorage = require("../utils/attachment-storage");

const startServer = () =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, () => resolve(server));
  });

const request = async (server, path, options = {}) => {
  const { headers = {}, ...requestOptions } = options;
  const defaultHeaders = requestOptions.body instanceof FormData ? {} : { "content-type": "application/json" };
  const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    ...requestOptions,
    headers: { ...defaultHeaders, ...headers },
  });
  return { status: response.status, body: await response.json() };
};

const pngBuffer = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("test-image"),
]);

const createFileForm = (buffer = pngBuffer, fileName = "photo.png", mimeType = "application/octet-stream") => {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mimeType }), fileName);
  return form;
};

test("app tích hợp health, validation và auth route", async (t) => {
  let receivedFilters;
  const statusUpdates = [];
  const createdSupportRequests = [];
  const userSupportLookups = [];
  const createdAttachments = [];
  const removedFiles = [];
  t.mock.method(userRepository, "findAuthById", async (userId) => ({
    ND_MA: userId,
    ND_VAI_TRO: userId === "admin-1" ? "ADMIN" : "USER",
    ND_TRANG_THAI: "HOAT_DONG",
  }));
  t.mock.method(userRepository, "findById", async (userId) => (
    userId === "missing-user"
      ? null
      : {
        ND_MA: userId,
        ND_HO_TEN: "Nguyen Van A",
        ND_EMAIL: "user@example.com",
        ND_VAI_TRO: "USER",
        ND_TRANG_THAI: "HOAT_DONG",
        ND_NGAY_TAO: "2026-10-25 10:00:00",
        ND_NGAY_CAP_NHAT: null,
        ND_PHIEN_BAN: 1,
        ND_MAT_KHAU_HASH: "must-not-leak",
      }
  ));
  t.mock.method(userRepository, "findAll", async (filters) => {
    receivedFilters = filters;
    return {
      users: [{
        ND_MA: "user-1",
        ND_HO_TEN: "Nguyen Van A",
        ND_EMAIL: "user@example.com",
        ND_VAI_TRO: "USER",
        ND_TRANG_THAI: "HOAT_DONG",
        ND_NGAY_TAO: "2026-10-25 10:00:00",
        ND_NGAY_CAP_NHAT: null,
        ND_MAT_KHAU_HASH: "must-not-leak",
      }],
      total: 1,
    };
  });
  t.mock.method(userRepository, "updateStatus", async (userId, status) => {
    statusUpdates.push({ userId, status });
    if (userId === "missing-user") return null;
    return {
      ND_MA: userId,
      ND_HO_TEN: "Nguyen Van A",
      ND_EMAIL: "user@example.com",
      ND_VAI_TRO: "USER",
      ND_TRANG_THAI: status,
      ND_NGAY_TAO: "2026-10-25 10:00:00",
      ND_NGAY_CAP_NHAT: "2026-10-25 11:00:00",
      ND_MAT_KHAU_HASH: "must-not-leak",
    };
  });
  t.mock.method(supportRepository, "create", async (data) => {
    createdSupportRequests.push(data);
    return {
      YCHT_MA: "support-1",
      YCHT_TIEU_DE: data.tieuDe,
      YCHT_NOI_DUNG: data.noiDung,
      YCHT_TRANG_THAI: "CHO_XU_LY",
      YCHT_NGAY_TAO: "2026-10-25 12:00:00",
      YCHT_NGAY_CAP_NHAT: null,
      ND_MA: data.userId,
    };
  });
  t.mock.method(supportRepository, "findById", async (supportRequestId) => {
    if (supportRequestId === "missing-support") return null;
    return {
      YCHT_MA: supportRequestId,
      ND_MA: supportRequestId === "other-support" ? "other-user" : "user-1",
    };
  });
  t.mock.method(supportRepository, "findAllForUser", async (filters) => ({
    supportRequests: [{
      YCHT_MA: "support-1",
      YCHT_TIEU_DE: "Khong the dang nhap",
      YCHT_TRANG_THAI: "CHO_XU_LY",
      YCHT_NGAY_TAO: "2026-10-25 12:00:00",
      YCHT_NGAY_CAP_NHAT: null,
      NGUOI_GUI_MA: filters.userId,
      NGUOI_GUI_HO_TEN: "Nguyen Van A",
      NGUOI_GUI_EMAIL: "user@example.com",
    }],
    total: 11,
  }));
  t.mock.method(supportRepository, "findDetailForUser", async (supportRequestId, userId) => {
    userSupportLookups.push({ supportRequestId, userId });
    if (supportRequestId !== "support-1" || userId !== "user-1") return null;
    return {
      supportRequest: {
        YCHT_MA: "support-1",
        YCHT_TIEU_DE: "Khong the dang nhap",
        YCHT_NOI_DUNG: "Toi khong the dang nhap vao tai khoan.",
        YCHT_TRANG_THAI: "CHO_XU_LY",
        YCHT_NGAY_TAO: "2026-10-25 12:00:00",
        YCHT_NGAY_CAP_NHAT: null,
        NGUOI_GUI_MA: userId,
        NGUOI_GUI_HO_TEN: "Nguyen Van A",
        NGUOI_GUI_EMAIL: "user@example.com",
      },
      attachments: [],
      history: [],
    };
  });
  t.mock.method(attachmentRepository, "countBySupportRequestId", async (supportRequestId) => (
    supportRequestId === "full-support" ? 3 : 0
  ));
  t.mock.method(attachmentRepository, "createWithLimit", async (data) => {
    createdAttachments.push(data);
    return {
      attachment: {
        TEP_MA: "attachment-1",
        TEP_TEN: data.originalName,
        TEP_DUONG_DAN: data.storedName,
        TEP_LOAI_MIME: data.mimeType,
        TEP_DUNG_LUONG: data.size,
        TEP_NGAY_TAI_LEN: "2026-10-25 13:00:00",
        YCHT_MA: data.supportRequestId,
      },
    };
  });
  t.mock.method(attachmentStorage, "save", async (buffer, extension) => ({
    storedName: `random-upload${extension}`,
  }));
  t.mock.method(attachmentStorage, "remove", async (storedName) => removedFiles.push(storedName));
  const server = await startServer();

  try {
    const health = await request(server, "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.success, true);

    const invalidRegister = await request(server, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email: "invalid" }),
    });
    assert.equal(invalidRegister.status, 400);
    assert.equal(invalidRegister.body.error.code, "VALIDATION_ERROR");
    assert.ok(Array.isArray(invalidRegister.body.error.details));

    const missingToken = await request(server, "/api/users/me");
    assert.equal(missingToken.status, 401);
    assert.equal(missingToken.body.error.code, "AUTH_TOKEN_MISSING");

    const adminToken = jwt.sign({ sub: "admin-1", role: "ADMIN" }, process.env.JWT_SECRET);
    const adminUsers = await request(
      server,
      "/api/admin/users?search=user&status=hoat_dong&page=2&pageSize=1",
      { headers: { authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(adminUsers.status, 200);
    assert.deepEqual(receivedFilters, {
      search: "user",
      status: "HOAT_DONG",
      limit: 1,
      offset: 1,
    });
    assert.equal(adminUsers.body.data.users.length, 1);
    assert.equal("ND_MAT_KHAU_HASH" in adminUsers.body.data.users[0], false);

    const lockedUser = await request(server, "/api/admin/users/user-1/status", {
      method: "PATCH",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ trangThai: "DA_KHOA" }),
    });
    assert.equal(lockedUser.status, 200);
    assert.deepEqual(statusUpdates[0], { userId: "user-1", status: "DA_KHOA" });
    assert.equal(lockedUser.body.data.user.ND_TRANG_THAI, "DA_KHOA");
    assert.equal("ND_MAT_KHAU_HASH" in lockedUser.body.data.user, false);

    const selfLock = await request(server, "/api/admin/users/admin-1/status", {
      method: "PATCH",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ trangThai: "DA_KHOA" }),
    });
    assert.equal(selfLock.status, 400);
    assert.equal(selfLock.body.error.code, "ADMIN_SELF_LOCK_FORBIDDEN");
    assert.equal(statusUpdates.length, 1);

    const missingUser = await request(server, "/api/admin/users/missing-user/status", {
      method: "PATCH",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ trangThai: "DA_KHOA" }),
    });
    assert.equal(missingUser.status, 404);
    assert.equal(missingUser.body.error.code, "RESOURCE_NOT_FOUND");

    const userToken = jwt.sign({ sub: "user-1", role: "USER" }, process.env.JWT_SECRET);

    const forbiddenAiDraft = await request(server, "/api/ai/draft-reply", {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        tieuDe: "Không thể đăng nhập",
        noiDung: "Tôi không thể đăng nhập vào tài khoản của mình.",
      }),
    });
    assert.equal(forbiddenAiDraft.status, 403);
    assert.equal(forbiddenAiDraft.body.error.code, "AUTH_ADMIN_REQUIRED");

    const adminAiDraftValidation = await request(server, "/api/ai/draft-reply", {
      method: "POST",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(adminAiDraftValidation.status, 400);
    assert.equal(adminAiDraftValidation.body.error.code, "VALIDATION_ERROR");

    const adminAiClassifyValidation = await request(server, "/api/ai/classify", {
      method: "POST",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(adminAiClassifyValidation.status, 400);
    assert.equal(adminAiClassifyValidation.body.error.code, "VALIDATION_ERROR");

    const noAuthSupportHistory = await request(server, "/api/support");
    assert.equal(noAuthSupportHistory.status, 401);

    const adminSupportHistory = await request(server, "/api/support", {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminSupportHistory.status, 403);
    assert.equal(adminSupportHistory.body.error.code, "AUTH_USER_REQUIRED");

    const invalidSupportHistoryQuery = await request(server, "/api/support?page=0", {
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(invalidSupportHistoryQuery.status, 400);
    assert.equal(invalidSupportHistoryQuery.body.error.code, "VALIDATION_ERROR");

    const supportHistory = await request(server, "/api/support?page=2&pageSize=5", {
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(supportHistory.status, 200);
    assert.equal(supportHistory.body.data.supportRequests[0].YCHT_MA, "support-1");
    assert.deepEqual(supportHistory.body.data.pagination, {
      page: 2,
      pageSize: 5,
      total: 11,
      totalPages: 3,
    });

    const supportDetail = await request(server, "/api/support/support-1", {
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(supportDetail.status, 200);
    assert.equal(supportDetail.body.data.supportRequest.YCHT_NOI_DUNG, "Toi khong the dang nhap vao tai khoan.");

    const otherUsersSupportDetail = await request(server, "/api/support/other-support", {
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(otherUsersSupportDetail.status, 404);
    assert.equal(otherUsersSupportDetail.body.error.code, "RESOURCE_NOT_FOUND");
    assert.deepEqual(userSupportLookups, [
      { supportRequestId: "support-1", userId: "user-1" },
      { supportRequestId: "other-support", userId: "user-1" },
    ]);

    const noAuthSupport = await request(server, "/api/support", {
      method: "POST",
      body: JSON.stringify({
        tieuDe: "Khong the dang nhap",
        noiDung: "Toi khong the dang nhap vao tai khoan.",
      }),
    });
    assert.equal(noAuthSupport.status, 401);

    const adminSupport = await request(server, "/api/support", {
      method: "POST",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        tieuDe: "Khong the dang nhap",
        noiDung: "Toi khong the dang nhap vao tai khoan.",
      }),
    });
    assert.equal(adminSupport.status, 403);
    assert.equal(adminSupport.body.error.code, "AUTH_USER_REQUIRED");

    const invalidSupport = await request(server, "/api/support", {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ tieuDe: "Ngan", noiDung: "Qua ngan" }),
    });
    assert.equal(invalidSupport.status, 400);
    assert.equal(invalidSupport.body.error.code, "VALIDATION_ERROR");

    const spoofedSupport = await request(server, "/api/support", {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        tieuDe: "Khong the dang nhap",
        noiDung: "Toi khong the dang nhap vao tai khoan.",
        ND_MA: "another-user",
      }),
    });
    assert.equal(spoofedSupport.status, 400);
    assert.equal(spoofedSupport.body.error.code, "VALIDATION_ERROR");

    const createdSupport = await request(server, "/api/support", {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        tieuDe: "Khong the dang nhap",
        noiDung: "Toi khong the dang nhap vao tai khoan.",
      }),
    });
    assert.equal(createdSupport.status, 201);
    assert.equal(createdSupport.body.data.supportRequest.YCHT_TRANG_THAI, "CHO_XU_LY");
    assert.equal(createdSupport.body.data.supportRequest.ND_MA, "user-1");
    assert.deepEqual(createdSupportRequests, [{
      userId: "user-1",
      tieuDe: "Khong the dang nhap",
      noiDung: "Toi khong the dang nhap vao tai khoan.",
    }]);

    const noAuthAttachment = await request(server, "/api/support/support-1/attachments", {
      method: "POST",
      body: createFileForm(),
    });
    assert.equal(noAuthAttachment.status, 401);

    const adminAttachment = await request(server, "/api/support/support-1/attachments", {
      method: "POST",
      headers: { authorization: `Bearer ${adminToken}` },
      body: createFileForm(),
    });
    assert.equal(adminAttachment.status, 403);
    assert.equal(adminAttachment.body.error.code, "AUTH_USER_REQUIRED");

    const invalidTypeAttachment = await request(server, "/api/support/support-1/attachments", {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
      body: createFileForm(Buffer.from("not-a-real-pdf"), "fake.pdf", "application/pdf"),
    });
    assert.equal(invalidTypeAttachment.status, 400);
    assert.equal(invalidTypeAttachment.body.error.code, "ATTACHMENT_TYPE_INVALID");

    const oversizedBuffer = Buffer.alloc((5 * 1024 * 1024) + 1);
    pngBuffer.copy(oversizedBuffer, 0, 0, Math.min(pngBuffer.length, oversizedBuffer.length));
    const oversizedAttachment = await request(server, "/api/support/support-1/attachments", {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
      body: createFileForm(oversizedBuffer),
    });
    assert.equal(oversizedAttachment.status, 413);
    assert.equal(oversizedAttachment.body.error.code, "ATTACHMENT_TOO_LARGE");

    const fullAttachment = await request(server, "/api/support/full-support/attachments", {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
      body: createFileForm(),
    });
    assert.equal(fullAttachment.status, 409);
    assert.equal(fullAttachment.body.error.code, "ATTACHMENT_LIMIT_EXCEEDED");

    const forbiddenAttachment = await request(server, "/api/support/other-support/attachments", {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
      body: createFileForm(),
    });
    assert.equal(forbiddenAttachment.status, 403);
    assert.equal(forbiddenAttachment.body.error.code, "SUPPORT_REQUEST_FORBIDDEN");

    const missingAttachment = await request(server, "/api/support/missing-support/attachments", {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
      body: createFileForm(),
    });
    assert.equal(missingAttachment.status, 404);
    assert.equal(missingAttachment.body.error.code, "RESOURCE_NOT_FOUND");

    const uploadedAttachment = await request(server, "/api/support/support-1/attachments", {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
      body: createFileForm(pngBuffer, "../../photo.png", "application/x-msdownload"),
    });
    assert.equal(uploadedAttachment.status, 201);
    assert.equal(uploadedAttachment.body.data.attachment.TEP_LOAI_MIME, "image/png");
    assert.equal(uploadedAttachment.body.data.attachment.YCHT_MA, "support-1");
    assert.equal("TEP_DUONG_DAN" in uploadedAttachment.body.data.attachment, false);
    assert.equal(createdAttachments.length, 1);
    assert.equal(createdAttachments[0].userId, "user-1");
    assert.deepEqual(removedFiles, []);

    const forbiddenAdminUsers = await request(server, "/api/admin/users", {
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(forbiddenAdminUsers.status, 403);
    assert.equal(forbiddenAdminUsers.body.error.code, "AUTH_ADMIN_REQUIRED");

    const forbiddenStatusUpdate = await request(server, "/api/admin/users/user-1/status", {
      method: "PATCH",
      headers: { authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ trangThai: "DA_KHOA" }),
    });
    assert.equal(forbiddenStatusUpdate.status, 403);
    assert.equal(forbiddenStatusUpdate.body.error.code, "AUTH_ADMIN_REQUIRED");
    assert.equal(statusUpdates.length, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
