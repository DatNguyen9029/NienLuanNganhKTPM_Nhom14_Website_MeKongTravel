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

module.exports = { listActive, findById };
