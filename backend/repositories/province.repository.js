const db = require("../config/db");

const provinceSelect = `
  SELECT
    tt.TT_MA,
    tt.TT_TEN,
    tt.TT_MA_HC,
    tt.TT_MO_TA,
    tt.TT_TRANG_THAI,
    COUNT(dd.DD_MA) AS SO_DIA_DIEM
  FROM TINH_THANH tt
  LEFT JOIN DIA_DIEM dd ON dd.TT_MA = tt.TT_MA AND dd.DD_TRANG_THAI = 'HOAT_DONG'
`;

const toProvince = (row) => (row ? { ...row, SO_DIA_DIEM: Number(row.SO_DIA_DIEM) } : null);

const listActive = async () => {
  const [rows] = await db.execute(
    `${provinceSelect} WHERE tt.TT_TRANG_THAI = 'HOAT_DONG' GROUP BY tt.TT_MA ORDER BY tt.TT_TEN ASC`,
  );
  return rows.map(toProvince);
};

const findById = async (provinceId) => {
  const [rows] = await db.execute(`${provinceSelect} WHERE tt.TT_MA = ? GROUP BY tt.TT_MA`, [provinceId]);
  return toProvince(rows[0]);
};

// Khóa chia sẻ dòng tỉnh/thành trong transaction khi tạo/sửa địa điểm: nhiều giao
// dịch cùng đọc trạng thái vẫn chạy tiếp, chỉ thao tác ghi của tỉnh/thành phải chờ.
const lockById = async (provinceId, executor) => {
  const [rows] = await executor.execute(
    `SELECT TT_MA, TT_TEN, TT_TRANG_THAI
       FROM TINH_THANH
      WHERE TT_MA = ?
      LIMIT 1
      FOR SHARE`,
    [provinceId],
  );
  return rows[0] || null;
};

module.exports = { listActive, findById, lockById };
