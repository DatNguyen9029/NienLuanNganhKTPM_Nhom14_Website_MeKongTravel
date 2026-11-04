const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const db = require("../../config/db");

const request = async (baseUrl, path, options = {}) => {
  const { headers = {}, ...requestOptions } = options;
  const response = await fetch(`${baseUrl}${path}`, {
    ...requestOptions,
    headers: { "content-type": "application/json", ...headers },
  });
  return { status: response.status, body: await response.json() };
};

const registerUser = async (baseUrl, email) => {
  const response = await request(baseUrl, "/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      hoTen: "Itinerary Integration User",
      email,
      matKhau: "Password123",
      xacNhanMatKhau: "Password123",
    }),
  });
  assert.equal(response.status, 201);

  const login = await request(baseUrl, "/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, matKhau: "Password123" }),
  });
  assert.equal(login.status, 200);
  return {
    id: response.body.data.user.ND_MA,
    authorization: `Bearer ${login.body.data.accessToken}`,
  };
};

const runItineraryIntegration = async (baseUrl) => {
  const [destinations] = await db.execute(
    `SELECT dd.DD_MA, dd.TT_MA
       FROM DIA_DIEM dd
       JOIN TINH_THANH tt ON tt.TT_MA = dd.TT_MA
      WHERE dd.DD_TRANG_THAI = 'HOAT_DONG'
        AND tt.TT_TRANG_THAI = 'HOAT_DONG'
      ORDER BY dd.DD_NGAY_TAO
      LIMIT 1`,
  );
  assert.ok(destinations.length > 0, "Cần ít nhất một địa điểm mẫu đang hoạt động");
  const destination = destinations[0];
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const userIds = [];

  try {
    const owner = await registerUser(baseUrl, `itinerary-owner-${suffix}@example.com`);
    userIds.push(owner.id);
    const otherUser = await registerUser(baseUrl, `itinerary-other-${suffix}@example.com`);
    userIds.push(otherUser.id);

    const createInput = {
      ten: `Lịch trình test ${suffix}`,
      soNgay: 1,
      nganSach: 150000,
      deXuatMa: crypto.randomUUID(),
      tinhThanhIds: [destination.TT_MA],
      ngayLichTrinh: [{
        soThuTu: 1,
        diemThamQuan: [{
          diaDiemMa: destination.DD_MA,
          gioBatDau: "08:00",
          gioKetThuc: "09:00",
          lyDo: "Kiểm thử tích hợp",
        }],
      }],
    };
    const created = await request(baseUrl, "/api/itineraries", {
      method: "POST",
      headers: { authorization: owner.authorization },
      body: JSON.stringify(createInput),
    });
    assert.equal(created.status, 201);
    const itineraryId = created.body.data.LT_MA;
    assert.ok(itineraryId);
    assert.equal(created.body.data.ND_MA, owner.id);
    assert.equal(created.body.data.ngayLichTrinh[0].diemThamQuan[0].diaDiem.DD_MA, destination.DD_MA);

    const duplicateSuggestion = await request(baseUrl, "/api/itineraries", {
      method: "POST",
      headers: { authorization: owner.authorization },
      body: JSON.stringify(createInput),
    });
    assert.equal(duplicateSuggestion.status, 409);
    assert.equal(duplicateSuggestion.body.error.code, "DE_XUAT_DA_LUU");

    const list = await request(baseUrl, "/api/itineraries", {
      headers: { authorization: owner.authorization },
    });
    assert.equal(list.status, 200);
    assert.ok(list.body.data.some((item) => item.LT_MA === itineraryId));

    const ownerDetail = await request(baseUrl, `/api/itineraries/${itineraryId}`, {
      headers: { authorization: owner.authorization },
    });
    assert.equal(ownerDetail.status, 200);

    const otherDetail = await request(baseUrl, `/api/itineraries/${itineraryId}`, {
      headers: { authorization: otherUser.authorization },
    });
    assert.equal(otherDetail.status, 403);
    assert.equal(otherDetail.body.error.code, "ITINERARY_FORBIDDEN");

    const otherUpdate = await request(baseUrl, `/api/itineraries/${itineraryId}`, {
      method: "PATCH",
      headers: { authorization: otherUser.authorization },
      body: JSON.stringify({ ten: "Không được phép" }),
    });
    assert.equal(otherUpdate.status, 403);
    assert.equal(otherUpdate.body.error.code, "ITINERARY_FORBIDDEN");

    const metadataUpdate = await request(baseUrl, `/api/itineraries/${itineraryId}`, {
      method: "PATCH",
      headers: { authorization: owner.authorization },
      body: JSON.stringify({ ten: "Lịch trình đã cập nhật", nganSach: 200000 }),
    });
    assert.equal(metadataUpdate.status, 200);
    assert.equal(metadataUpdate.body.data.LT_TEN, "Lịch trình đã cập nhật");
    assert.equal(metadataUpdate.body.data.LT_NGAN_SACH, 200000);
    assert.equal(metadataUpdate.body.data.tinhThanh.length, 1);
    assert.equal(metadataUpdate.body.data.ngayLichTrinh.length, 1);

    const failedDayUpdate = await request(baseUrl, `/api/itineraries/${itineraryId}`, {
      method: "PATCH",
      headers: { authorization: owner.authorization },
      body: JSON.stringify({
        ten: "Tên phải rollback",
        ngayLichTrinh: [{
          soThuTu: 1,
          diemThamQuan: [
            { diaDiemMa: destination.DD_MA, gioBatDau: "08:00", gioKetThuc: "09:00" },
            { diaDiemMa: destination.DD_MA, gioBatDau: "10:00", gioKetThuc: "11:00" },
          ],
        }],
      }),
    });
    assert.equal(failedDayUpdate.status, 400);
    assert.equal(failedDayUpdate.body.error.code, "VALIDATION_ERROR");

    const afterRollback = await request(baseUrl, `/api/itineraries/${itineraryId}`, {
      headers: { authorization: owner.authorization },
    });
    assert.equal(afterRollback.status, 200);
    assert.equal(afterRollback.body.data.LT_TEN, "Lịch trình đã cập nhật");
    assert.equal(afterRollback.body.data.ngayLichTrinh.length, 1);
    assert.equal(afterRollback.body.data.ngayLichTrinh[0].diemThamQuan.length, 1);
    assert.equal(afterRollback.body.data.ngayLichTrinh[0].diemThamQuan[0].diaDiem.DD_MA, destination.DD_MA);
  } finally {
    if (userIds.length > 0) {
      await db.execute(
        `DELETE FROM NGUOI_DUNG WHERE ND_MA IN (${userIds.map(() => "?").join(",")})`,
        userIds,
      );
    }
  }
};

module.exports = runItineraryIntegration;
