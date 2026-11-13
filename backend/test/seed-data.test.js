const test = require("node:test");
const assert = require("node:assert/strict");

const { provinces, destinations } = require("../database/seed-data");

test("mỗi địa điểm seed có tên duy nhất và mô tả chi tiết", () => {
  const names = destinations.map(({ ten }) => ten);

  assert.equal(new Set(names).size, names.length);
  assert.ok(destinations.length >= 37);
  for (const destination of destinations) {
    assert.ok(
      destination.moTa.trim().length >= 180,
      `${destination.ten} cần có mô tả chi tiết (ít nhất 180 ký tự)`,
    );
    assert.ok(
      destination.chiPhiThamKhao === null
        || (Number.isFinite(destination.chiPhiThamKhao) && destination.chiPhiThamKhao >= 0),
      `${destination.ten} cần có giá tham khảo không âm hoặc để null nếu chưa xác minh`,
    );
    assert.ok(
      destination.thoiGianThamQuan === null
        || (Number.isFinite(destination.thoiGianThamQuan) && destination.thoiGianThamQuan > 0),
      `${destination.ten} cần có thời lượng tham quan hợp lệ hoặc để null`,
    );
    assert.ok(
      (destination.gioMo === null && destination.gioDong === null)
        || (
          /^\d{2}:\d{2}$/.test(destination.gioMo)
          && /^\d{2}:\d{2}$/.test(destination.gioDong)
          && destination.gioMo < destination.gioDong
        ),
      `${destination.ten} cần có cặp giờ mở/đóng hợp lệ hoặc để null`,
    );
  }
});

test("13 khu vực theo tỉnh cũ đều ghi rõ tỉnh/thành sau sắp xếp 1/7/2025", () => {
  assert.equal(provinces.length, 13);
  assert.equal(new Set(provinces.map(({ ten }) => ten)).size, provinces.length);
  assert.equal(new Set(provinces.map(({ maHc }) => maHc)).size, provinces.length);
  for (const province of provinces) {
    assert.ok(province.moTa.length <= 254, `${province.ten}: mô tả vượt 254 ký tự (TT_MO_TA)`);
    assert.match(province.moTa, /Từ 1\/7\/2025 thuộc (tỉnh|TP\.) /, `${province.ten}: thiếu ghi chú tỉnh/thành mới`);
  }
  const names = new Set(provinces.map(({ ten }) => ten));
  for (const destination of destinations) {
    assert.ok(names.has(destination.tinhThanh), `${destination.ten}: khu vực ${destination.tinhThanh} không có trong seed`);
  }
});
