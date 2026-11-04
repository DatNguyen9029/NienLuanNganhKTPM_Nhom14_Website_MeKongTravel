const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
require("dotenv").config();

const app = require("../app");
const db = require("../config/db");
const {
  assertT50DatabaseConnection,
  isT50StrictMode,
} = require("../config/test-safety");

const request = async (baseUrl, path, options = {}) => {
  const { headers = {}, ...requestOptions } = options;
  const response = await fetch(`${baseUrl}${path}`, {
    ...requestOptions,
    headers: { "content-type": "application/json", ...headers },
  });
  return { status: response.status, body: await response.json() };
};

// Đóng pool để tiến trình test tự thoát khi đã kết nối MySQL. Khi chạy chung với
// test/integration.test.js (file đó tự gọi db.end()), pool có thể đã đóng sẵn.
test.after(async () => {
  try {
    await db.end();
  } catch (error) {
    if (!/closed state/i.test(error.message)) throw error;
  }
});

test("Địa điểm & loại địa điểm với MySQL", async (t) => {
  try {
    await db.testConnection();
    await assertT50DatabaseConnection(db);
  } catch (error) {
    if (isT50StrictMode()) throw error;
    t.skip(`MySQL chưa sẵn sàng: ${error.code || error.message}`);
    return;
  }

  process.env.JWT_SECRET ||= "integration-test-secret";
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const suffix = Date.now();
  const adminEmail = `integration-destination-admin-${suffix}@example.com`;
  let adminId;
  let typeId;
  let destinationId;

  try {
    const registeredAdmin = await request(baseUrl, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        hoTen: "Destination Integration Admin",
        email: adminEmail,
        matKhau: "Password123",
        xacNhanMatKhau: "Password123",
      }),
    });
    assert.equal(registeredAdmin.status, 201);
    adminId = registeredAdmin.body.data.user.ND_MA;
    await db.execute("UPDATE NGUOI_DUNG SET ND_VAI_TRO = 'ADMIN' WHERE ND_MA = ?", [adminId]);

    const adminLogin = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: adminEmail, matKhau: "Password123" }),
    });
    assert.equal(adminLogin.status, 200);
    const admin = { authorization: `Bearer ${adminLogin.body.data.accessToken}` };

    const provinces = await request(baseUrl, "/api/provinces");
    assert.equal(provinces.status, 200);
    const province = provinces.body.data.provinces[0];
    if (!province) {
      t.skip("Chưa có tỉnh/thành, hãy chạy npm run db:seed");
      return;
    }

    // T16: tạo loại mới, trùng tên bị từ chối
    const createdType = await request(baseUrl, "/api/admin/destination-types", {
      method: "POST",
      headers: admin,
      body: JSON.stringify({ ten: `Loại test ${suffix}`, moTa: "Tạo bởi integration test" }),
    });
    assert.equal(createdType.status, 201);
    typeId = createdType.body.data.destinationType.LDD_MA;

    const duplicateType = await request(baseUrl, "/api/admin/destination-types", {
      method: "POST",
      headers: admin,
      body: JSON.stringify({ ten: `Loại test ${suffix}` }),
    });
    assert.equal(duplicateType.status, 409);

    // T15: tạo địa điểm, sai tham chiếu bị từ chối
    const invalidReference = await request(baseUrl, "/api/admin/destinations", {
      method: "POST",
      headers: admin,
      body: JSON.stringify({
        ten: "Không hợp lệ",
        diaChi: "Không có thật",
        moTa: "Tham chiếu loại không tồn tại",
        loaiMa: "khong-ton-tai",
        tinhThanhMa: province.TT_MA,
      }),
    });
    assert.equal(invalidReference.status, 400);
    assert.equal(invalidReference.body.error.details[0].field, "loaiMa");

    const created = await request(baseUrl, "/api/admin/destinations", {
      method: "POST",
      headers: admin,
      body: JSON.stringify({
        ten: `Địa điểm test ${suffix}`,
        diaChi: "Ấp test, xã test",
        moTa: "Địa điểm tạo bởi integration test",
        gioMo: "07:00",
        gioDong: "17:00",
        chiPhiThamKhao: 25000,
        thoiGianThamQuan: 1.5,
        loaiMa: typeId,
        tinhThanhMa: province.TT_MA,
      }),
    });
    assert.equal(created.status, 201);
    destinationId = created.body.data.destination.DD_MA;
    assert.equal(created.body.data.destination.DD_CHI_PHI_THAM_KHAO, 25000);
    assert.equal(created.body.data.destination.TT_TEN, province.TT_TEN);

    // T15: trùng tên trong cùng tỉnh/thành (không phân biệt hoa thường)
    const duplicateName = await request(baseUrl, "/api/admin/destinations", {
      method: "POST",
      headers: admin,
      body: JSON.stringify({
        ten: `ĐỊA ĐIỂM TEST ${suffix}`,
        diaChi: "Địa chỉ khác",
        moTa: "Trùng tên với địa điểm vừa tạo",
        loaiMa: typeId,
        tinhThanhMa: province.TT_MA,
      }),
    });
    assert.equal(duplicateName.status, 409);
    assert.equal(duplicateName.body.error.code, "DESTINATION_EXISTS");

    // T13: tìm kiếm + lọc
    const search = await request(
      baseUrl,
      `/api/destinations?keyword=${encodeURIComponent(`dia diem test ${suffix}`)}&typeId=${typeId}`,
    );
    assert.equal(search.status, 200);
    assert.equal(search.body.data.pagination.totalItems, 1);
    assert.equal(search.body.data.pagination.pageSize, 20);
    assert.equal(search.body.data.destinations[0].DD_MA, destinationId);

    const byProvince = await request(baseUrl, `/api/destinations?provinceId=${province.TT_MA}&pageSize=100`);
    assert.ok(byProvince.body.data.destinations.length > 0);
    assert.ok(byProvince.body.data.destinations.every((item) => item.TT_MA === province.TT_MA));

    // T14: chi tiết
    const detail = await request(baseUrl, `/api/destinations/${destinationId}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.destination.LDD_TEN, `Loại test ${suffix}`);
    assert.ok(Array.isArray(detail.body.data.relatedDestinations));

    const updated = await request(baseUrl, `/api/admin/destinations/${destinationId}`, {
      method: "PATCH",
      headers: admin,
      body: JSON.stringify({ moTa: "Mô tả đã cập nhật bởi test", hinhAnhUrl: "https://example.com/a.jpg" }),
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.destination.DD_HINH_ANH_URL, "https://example.com/a.jpg");

    // Loại đang được dùng thì không xóa được
    const typeInUse = await request(baseUrl, `/api/admin/destination-types/${typeId}`, {
      method: "DELETE",
      headers: admin,
    });
    assert.equal(typeInUse.status, 409);
    assert.equal(typeInUse.body.error.code, "DESTINATION_TYPE_IN_USE");

    // Ẩn địa điểm: người dùng không thấy nữa, admin vẫn thấy
    const hidden = await request(baseUrl, `/api/admin/destinations/${destinationId}`, {
      method: "DELETE",
      headers: admin,
    });
    assert.equal(hidden.status, 200);
    assert.equal(hidden.body.data.destination.DD_TRANG_THAI, "NGUNG_SU_DUNG");

    const publicHidden = await request(baseUrl, `/api/destinations/${destinationId}`);
    assert.equal(publicHidden.status, 404);
    assert.equal(publicHidden.body.error.code, "RESOURCE_NOT_FOUND");

    const publicList = await request(baseUrl, `/api/destinations?typeId=${typeId}`);
    assert.equal(publicList.body.data.pagination.totalItems, 0);

    const adminHidden = await request(baseUrl, `/api/destinations?status=NGUNG_SU_DUNG&typeId=${typeId}`, {
      headers: admin,
    });
    assert.equal(adminHidden.status, 200);
    assert.equal(adminHidden.body.data.pagination.totalItems, 1);

    const adminDetail = await request(baseUrl, `/api/destinations/${destinationId}`, { headers: admin });
    assert.equal(adminDetail.status, 200);
    assert.equal(adminDetail.body.data.destination.DD_TRANG_THAI, "NGUNG_SU_DUNG");
  } finally {
    if (destinationId) await db.execute("DELETE FROM DIA_DIEM WHERE DD_MA = ?", [destinationId]);
    if (typeId) await db.execute("DELETE FROM LOAI_DIA_DIEM WHERE LDD_MA = ?", [typeId]);
    if (adminId) await db.execute("DELETE FROM NGUOI_DUNG WHERE ND_MA = ?", [adminId]);
    await new Promise((resolve) => server.close(resolve));
  }
});
