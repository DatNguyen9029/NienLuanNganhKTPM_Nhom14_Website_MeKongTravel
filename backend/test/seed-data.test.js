const test = require("node:test");
const assert = require("node:assert/strict");

const { destinations } = require("../database/seed-data");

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
