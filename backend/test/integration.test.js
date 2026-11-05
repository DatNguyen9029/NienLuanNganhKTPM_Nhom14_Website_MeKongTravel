const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
require("dotenv").config();

const app = require("../app");
const db = require("../config/db");
const {
  assertT50DatabaseConnection,
  isT50StrictMode,
} = require("../config/test-safety");
const attachmentStorage = require("../utils/attachment-storage");
const runItineraryIntegration = require("./helpers/itinerary.integration");

const request = async (baseUrl, path, options = {}) => {
  const { headers = {}, responseType = "json", ...requestOptions } = options;
  const defaultHeaders = requestOptions.body instanceof FormData ? {} : { "content-type": "application/json" };
  const response = await fetch(`${baseUrl}${path}`, {
    ...requestOptions,
    headers: { ...defaultHeaders, ...headers },
  });
  const body = responseType === "buffer"
    ? Buffer.from(await response.arrayBuffer())
    : await response.json();
  return { status: response.status, body, headers: response.headers };
};

const pdfBuffer = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF", "ascii");

const createPdfForm = () => {
  const form = new FormData();
  form.append(
    "file",
    new Blob([pdfBuffer], { type: "text/plain" }),
    "integration-document.pdf",
  );
  return form;
};

test("Auth/User flow với MySQL", async (t) => {
  try {
    await db.testConnection();
    await assertT50DatabaseConnection(db);
  } catch (error) {
    if (isT50StrictMode()) {
      await db.end();
      throw error;
    }
    t.skip(`MySQL chưa sẵn sàng: ${error.code || error.message}`);
    return;
  }

  process.env.JWT_SECRET ||= "integration-test-secret";
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const email = `integration-${Date.now()}@example.com`;
  const adminEmail = `integration-admin-${Date.now()}@example.com`;
  const otherUserEmail = `integration-other-${Date.now()}@example.com`;
  let userId;
  let adminId;
  let otherUserId;
  let supportRequestId;
  let attachmentId;
  let historyId;
  let storedAttachmentName;

  try {
    const register = await request(baseUrl, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ hoTen: "Integration User", email, matKhau: "Password123", xacNhanMatKhau: "Password123" }),
    });
    assert.equal(register.status, 201);
    userId = register.body.data.user.ND_MA;

    const login = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, matKhau: "Password123" }),
    });
    assert.equal(login.status, 200);
    const token = login.body.data.accessToken;
    assert.equal(login.body.data.tokenType, "Bearer");

    const noToken = await request(baseUrl, "/api/users/me");
    assert.equal(noToken.status, 401);

    const profile = await request(baseUrl, "/api/users/me", {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(profile.status, 200);
    assert.equal(profile.body.data.user.ND_EMAIL, email);

    const update = await request(baseUrl, "/api/users/me", {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ hoTen: "Integration Updated" }),
    });
    assert.equal(update.status, 200);
    assert.equal(update.body.data.user.ND_HO_TEN, "Integration Updated");

    const logout = await request(baseUrl, "/api/auth/logout", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(logout.status, 200);

    const registerAdmin = await request(baseUrl, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        hoTen: "Integration Admin",
        email: adminEmail,
        matKhau: "Password123",
        xacNhanMatKhau: "Password123",
      }),
    });
    assert.equal(registerAdmin.status, 201);
    adminId = registerAdmin.body.data.user.ND_MA;
    await db.execute("UPDATE NGUOI_DUNG SET ND_VAI_TRO = 'ADMIN' WHERE ND_MA = ?", [adminId]);

    const registerOtherUser = await request(baseUrl, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        hoTen: "Integration Other User",
        email: otherUserEmail,
        matKhau: "Password123",
        xacNhanMatKhau: "Password123",
      }),
    });
    assert.equal(registerOtherUser.status, 201);
    otherUserId = registerOtherUser.body.data.user.ND_MA;

    const loginAdmin = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: adminEmail, matKhau: "Password123" }),
    });
    assert.equal(loginAdmin.status, 200);
    const adminToken = loginAdmin.body.data.accessToken;

    const userUsersList = await request(
      baseUrl,
      `/api/admin/users?search=${encodeURIComponent(email)}&page=1&pageSize=20`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    assert.equal(userUsersList.status, 403);
    assert.equal(userUsersList.body.error.code, "AUTH_ADMIN_REQUIRED");

    const adminUsersList = await request(
      baseUrl,
      `/api/admin/users?search=${encodeURIComponent(email)}&page=1&pageSize=20`,
      { headers: { authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(adminUsersList.status, 200);
    assert.equal(adminUsersList.body.data.users.length, 1);
    assert.equal(adminUsersList.body.data.users[0].ND_MA, userId);
    assert.equal("ND_MAT_KHAU_HASH" in adminUsersList.body.data.users[0], false);
    assert.equal(adminUsersList.body.data.pagination.pageSize, 20);

    const noAuthSupport = await request(baseUrl, "/api/support", {
      method: "POST",
      body: JSON.stringify({
        tieuDe: "Khong the dang nhap",
        noiDung: "Toi khong the dang nhap vao tai khoan.",
      }),
    });
    assert.equal(noAuthSupport.status, 401);

    const adminSupport = await request(baseUrl, "/api/support", {
      method: "POST",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        tieuDe: "Khong the dang nhap",
        noiDung: "Toi khong the dang nhap vao tai khoan.",
      }),
    });
    assert.equal(adminSupport.status, 403);
    assert.equal(adminSupport.body.error.code, "AUTH_USER_REQUIRED");

    const invalidSupport = await request(baseUrl, "/api/support", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ tieuDe: "Ngan", noiDung: "Qua ngan" }),
    });
    assert.equal(invalidSupport.status, 400);
    assert.equal(invalidSupport.body.error.code, "VALIDATION_ERROR");

    const spoofedSupport = await request(baseUrl, "/api/support", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({
        tieuDe: "Khong the dang nhap",
        noiDung: "Toi khong the dang nhap vao tai khoan.",
        ND_MA: "spoofed-user",
      }),
    });
    assert.equal(spoofedSupport.status, 400);
    assert.equal(spoofedSupport.body.error.code, "VALIDATION_ERROR");

    const createdSupport = await request(baseUrl, "/api/support", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({
        tieuDe: "Khong the dang nhap",
        noiDung: "Toi khong the dang nhap vao tai khoan.",
      }),
    });
    assert.equal(createdSupport.status, 201);
    supportRequestId = createdSupport.body.data.supportRequest.YCHT_MA;
    assert.equal(createdSupport.body.data.supportRequest.ND_MA, userId);
    assert.equal(createdSupport.body.data.supportRequest.YCHT_TRANG_THAI, "CHO_XU_LY");

    const [supportRows] = await db.execute(
      `SELECT ND_MA, YCHT_TRANG_THAI
         FROM YEU_CAU_HT
        WHERE YCHT_MA = ?`,
      [supportRequestId],
    );
    assert.equal(supportRows.length, 1);
    assert.equal(supportRows[0].ND_MA, userId);
    assert.equal(supportRows[0].YCHT_TRANG_THAI, "CHO_XU_LY");

    const otherUserToken = jwt.sign({ sub: otherUserId, role: "USER" }, process.env.JWT_SECRET);
    const forbiddenAttachment = await request(baseUrl, `/api/support/${supportRequestId}/attachments`, {
      method: "POST",
      headers: { authorization: `Bearer ${otherUserToken}` },
      body: createPdfForm(),
    });
    assert.equal(forbiddenAttachment.status, 403);
    assert.equal(forbiddenAttachment.body.error.code, "SUPPORT_REQUEST_FORBIDDEN");

    const missingAttachment = await request(
      baseUrl,
      "/api/support/00000000-0000-4000-8000-000000000000/attachments",
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: createPdfForm(),
      },
    );
    assert.equal(missingAttachment.status, 404);
    assert.equal(missingAttachment.body.error.code, "RESOURCE_NOT_FOUND");

    const uploadedAttachment = await request(baseUrl, `/api/support/${supportRequestId}/attachments`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: createPdfForm(),
    });
    assert.equal(uploadedAttachment.status, 201);
    attachmentId = uploadedAttachment.body.data.attachment.TEP_MA;
    assert.equal(uploadedAttachment.body.data.attachment.TEP_LOAI_MIME, "application/pdf");
    assert.equal(uploadedAttachment.body.data.attachment.YCHT_MA, supportRequestId);
    assert.equal("TEP_DUONG_DAN" in uploadedAttachment.body.data.attachment, false);

    const [attachmentRows] = await db.execute(
      `SELECT TEP_DUONG_DAN, TEP_LOAI_MIME, TEP_DUNG_LUONG, YCHT_MA
         FROM TEP_DINH_KEM
        WHERE TEP_MA = ?`,
      [attachmentId],
    );
    assert.equal(attachmentRows.length, 1);
    storedAttachmentName = attachmentRows[0].TEP_DUONG_DAN;
    assert.equal(attachmentRows[0].TEP_LOAI_MIME, "application/pdf");
    assert.equal(attachmentRows[0].YCHT_MA, supportRequestId);
    assert.ok(attachmentRows[0].TEP_DUNG_LUONG > 0);

    const userSupportList = await request(baseUrl, "/api/support?page=1&pageSize=10", {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(userSupportList.status, 200);
    assert.equal(userSupportList.body.data.supportRequests.length, 1);
    assert.equal(userSupportList.body.data.supportRequests[0].YCHT_MA, supportRequestId);
    assert.equal("YCHT_NOI_DUNG" in userSupportList.body.data.supportRequests[0], false);

    const userSupportDetail = await request(baseUrl, `/api/support/${supportRequestId}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(userSupportDetail.status, 200);
    assert.equal(userSupportDetail.body.data.supportRequest.YCHT_NOI_DUNG, "Toi khong the dang nhap vao tai khoan.");
    assert.equal(userSupportDetail.body.data.supportRequest.attachments.length, 1);
    assert.deepEqual(userSupportDetail.body.data.supportRequest.history, []);

    const otherUserSupportDetail = await request(baseUrl, `/api/support/${supportRequestId}`, {
      headers: { authorization: `Bearer ${otherUserToken}` },
    });
    assert.equal(otherUserSupportDetail.status, 404);
    assert.equal(otherUserSupportDetail.body.error.code, "RESOURCE_NOT_FOUND");

    const adminAsUserSupportList = await request(baseUrl, "/api/support", {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminAsUserSupportList.status, 403);
    assert.equal(adminAsUserSupportList.body.error.code, "AUTH_USER_REQUIRED");

    const userAdminList = await request(baseUrl, "/api/admin/support", {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(userAdminList.status, 403);
    assert.equal(userAdminList.body.error.code, "AUTH_ADMIN_REQUIRED");

    const adminList = await request(
      baseUrl,
      `/api/admin/support?search=${encodeURIComponent(email)}&status=CHO_XU_LY&page=1&pageSize=10`,
      { headers: { authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(adminList.status, 200);
    assert.equal(adminList.body.data.supportRequests.length, 1);
    assert.equal(adminList.body.data.supportRequests[0].YCHT_MA, supportRequestId);
    assert.equal("YCHT_NOI_DUNG" in adminList.body.data.supportRequests[0], false);
    assert.equal("ND_MAT_KHAU_HASH" in adminList.body.data.supportRequests[0].sender, false);

    const emptyAdminList = await request(
      baseUrl,
      "/api/admin/support?search=definitely-missing-support&page=1&pageSize=10",
      { headers: { authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(emptyAdminList.status, 200);
    assert.deepEqual(emptyAdminList.body.data.supportRequests, []);

    const adminDetail = await request(baseUrl, `/api/admin/support/${supportRequestId}`, {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminDetail.status, 200);
    assert.equal(adminDetail.body.data.supportRequest.YCHT_NOI_DUNG, "Toi khong the dang nhap vao tai khoan.");
    assert.equal(adminDetail.body.data.supportRequest.attachments.length, 1);
    assert.equal("TEP_DUONG_DAN" in adminDetail.body.data.supportRequest.attachments[0], false);
    assert.deepEqual(adminDetail.body.data.supportRequest.history, []);

    const missingAdminDetail = await request(
      baseUrl,
      "/api/admin/support/00000000-0000-4000-8000-000000000000",
      { headers: { authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(missingAdminDetail.status, 404);
    assert.equal(missingAdminDetail.body.error.code, "RESOURCE_NOT_FOUND");

    const invalidAdminUpdate = await request(baseUrl, `/api/admin/support/${supportRequestId}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ trangThai: "KHONG_HOP_LE" }),
    });
    assert.equal(invalidAdminUpdate.status, 400);
    assert.equal(invalidAdminUpdate.body.error.code, "VALIDATION_ERROR");

    const rejectionWithoutReason = await request(baseUrl, `/api/admin/support/${supportRequestId}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ trangThai: "TU_CHOI" }),
    });
    assert.equal(rejectionWithoutReason.status, 400);
    assert.equal(rejectionWithoutReason.body.error.code, "VALIDATION_ERROR");

    const adminUpdate = await request(baseUrl, `/api/admin/support/${supportRequestId}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ trangThai: "DANG_XU_LY", noiDung: "Dang kiem tra yeu cau" }),
    });
    assert.equal(adminUpdate.status, 200);
    assert.equal(adminUpdate.body.data.supportRequest.YCHT_TRANG_THAI, "DANG_XU_LY");
    assert.equal(adminUpdate.body.data.historyEntry.LSHT_NOI_DUNG, "Dang kiem tra yeu cau");
    assert.equal(adminUpdate.body.data.historyEntry.admin.ND_MA, adminId);
    historyId = adminUpdate.body.data.historyEntry.LSHT_MA;

    const updatedUserSupportDetail = await request(baseUrl, `/api/support/${supportRequestId}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(updatedUserSupportDetail.status, 200);
    assert.equal(updatedUserSupportDetail.body.data.supportRequest.YCHT_TRANG_THAI, "DANG_XU_LY");
    assert.equal(updatedUserSupportDetail.body.data.supportRequest.history.length, 1);
    assert.equal(updatedUserSupportDetail.body.data.supportRequest.history[0].LSHT_NOI_DUNG, "Dang kiem tra yeu cau");
    assert.deepEqual(updatedUserSupportDetail.body.data.supportRequest.history[0].admin, {
      ND_HO_TEN: "Integration Admin",
    });

    const [updatedSupportRows] = await db.execute(
      "SELECT YCHT_TRANG_THAI FROM YEU_CAU_HT WHERE YCHT_MA = ?",
      [supportRequestId],
    );
    const [historyRows] = await db.execute(
      `SELECT LSHT_TRANG_THAI_CU, LSHT_TRANG_THAI_MOI, LSHT_NOI_DUNG, ND_MA
         FROM LICH_SU_HT
        WHERE LSHT_MA = ?`,
      [historyId],
    );
    assert.equal(updatedSupportRows[0].YCHT_TRANG_THAI, "DANG_XU_LY");
    assert.equal(historyRows.length, 1);
    assert.equal(historyRows[0].LSHT_TRANG_THAI_CU, "CHO_XU_LY");
    assert.equal(historyRows[0].LSHT_TRANG_THAI_MOI, "DANG_XU_LY");
    assert.equal(historyRows[0].ND_MA, adminId);

    const ownerDownload = await request(baseUrl, `/api/support/attachments/${attachmentId}/download`, {
      headers: { authorization: `Bearer ${token}` },
      responseType: "buffer",
    });
    assert.equal(ownerDownload.status, 200);
    assert.deepEqual(ownerDownload.body, pdfBuffer);
    assert.match(ownerDownload.headers.get("content-disposition"), /integration-document\.pdf/);

    const adminDownload = await request(baseUrl, `/api/support/attachments/${attachmentId}/download`, {
      headers: { authorization: `Bearer ${adminToken}` },
      responseType: "buffer",
    });
    assert.equal(adminDownload.status, 200);
    assert.deepEqual(adminDownload.body, pdfBuffer);

    const forbiddenDownload = await request(baseUrl, `/api/support/attachments/${attachmentId}/download`, {
      headers: { authorization: `Bearer ${otherUserToken}` },
    });
    assert.equal(forbiddenDownload.status, 403);
    assert.equal(forbiddenDownload.body.error.code, "ATTACHMENT_FORBIDDEN");

    if (process.env.T50_SCOPE !== "admin-support") {
      await runItineraryIntegration(baseUrl);
    }

    const selfLock = await request(baseUrl, `/api/admin/users/${adminId}/status`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ trangThai: "DA_KHOA" }),
    });
    assert.equal(selfLock.status, 400);
    assert.equal(selfLock.body.error.code, "ADMIN_SELF_LOCK_FORBIDDEN");

    const missingUser = await request(
      baseUrl,
      "/api/admin/users/00000000-0000-4000-8000-000000000000/status",
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ trangThai: "DA_KHOA" }),
      },
    );
    assert.equal(missingUser.status, 404);
    assert.equal(missingUser.body.error.code, "RESOURCE_NOT_FOUND");

    const lockUser = await request(baseUrl, `/api/admin/users/${userId}/status`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ trangThai: "DA_KHOA" }),
    });
    assert.equal(lockUser.status, 200);
    assert.equal(lockUser.body.data.user.ND_TRANG_THAI, "DA_KHOA");
    assert.equal("ND_MAT_KHAU_HASH" in lockUser.body.data.user, false);

    const lockedLogin = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, matKhau: "Password123" }),
    });
    assert.equal(lockedLogin.status, 401);
    assert.equal(lockedLogin.body.error.code, "AUTH_ACCOUNT_LOCKED");

    const oldTokenAfterLock = await request(baseUrl, "/api/users/me", {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(oldTokenAfterLock.status, 401);
    assert.equal(oldTokenAfterLock.body.error.code, "AUTH_ACCOUNT_LOCKED");

    const expiredToken = jwt.sign({ sub: userId, role: "USER" }, process.env.JWT_SECRET, { expiresIn: -1 });
    const expired = await request(baseUrl, "/api/users/me", {
      headers: { authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(expired.status, 401);
    assert.equal(expired.body.error.code, "AUTH_TOKEN_EXPIRED");

    const unlockUser = await request(baseUrl, `/api/admin/users/${userId}/status`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ trangThai: "HOAT_DONG" }),
    });
    assert.equal(unlockUser.status, 200);
    assert.equal(unlockUser.body.data.user.ND_TRANG_THAI, "HOAT_DONG");
    const unlockedLogin = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, matKhau: "Password123" }),
    });
    assert.equal(unlockedLogin.status, 200);
  } finally {
    try {
      if (historyId) {
        await db.execute("DELETE FROM LICH_SU_HT WHERE LSHT_MA = ?", [historyId]);
      }
      if (attachmentId) {
        await db.execute("DELETE FROM TEP_DINH_KEM WHERE TEP_MA = ?", [attachmentId]);
      }
      if (storedAttachmentName) await attachmentStorage.remove(storedAttachmentName);
      if (supportRequestId) {
        await db.execute("DELETE FROM YEU_CAU_HT WHERE YCHT_MA = ?", [supportRequestId]);
      }
      if (userId) await db.execute("DELETE FROM NGUOI_DUNG WHERE ND_MA = ?", [userId]);
      if (adminId) await db.execute("DELETE FROM NGUOI_DUNG WHERE ND_MA = ?", [adminId]);
      if (otherUserId) await db.execute("DELETE FROM NGUOI_DUNG WHERE ND_MA = ?", [otherUserId]);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await db.end();
    }
  }
});
