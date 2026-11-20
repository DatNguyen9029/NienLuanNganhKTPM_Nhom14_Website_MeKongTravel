const { destinations } = require("../seed-data");
const { hasColumn } = require("./003-optimistic-concurrency");

// Thêm địa chỉ mới (sau sắp xếp đơn vị hành chính 1/7/2025) bên cạnh địa chỉ cũ DD_DIA_CHI.
// Chỉ điền cho địa điểm seed đang để trống, không ghi đè địa chỉ Admin đã nhập.
const fillSeedAddresses = async (connection) => {
  let filled = 0;
  for (const { ten, tinhThanh, diaChiMoi } of destinations) {
    if (!diaChiMoi) continue;
    const [result] = await connection.query(
      `UPDATE DIA_DIEM dd
         JOIN TINH_THANH tt ON tt.TT_MA = dd.TT_MA
          SET dd.DD_DIA_CHI_MOI = ?
        WHERE dd.DD_TEN = ? AND tt.TT_TEN = ? AND dd.DD_DIA_CHI_MOI IS NULL`,
      [diaChiMoi, ten, tinhThanh],
    );
    filled += result.affectedRows || 0;
  }
  return filled;
};

module.exports = {
  id: "005_destination_new_address",
  description: "Thêm cột địa chỉ mới DD_DIA_CHI_MOI cho địa điểm và điền sẵn cho dữ liệu seed",
  fillSeedAddresses,
  async up(connection) {
    if (!(await hasColumn(connection, "DIA_DIEM", "DD_DIA_CHI_MOI"))) {
      await connection.query(
        `ALTER TABLE DIA_DIEM
           ADD COLUMN DD_DIA_CHI_MOI VARCHAR(254) NULL AFTER DD_DIA_CHI`,
      );
    }
    await fillSeedAddresses(connection);
  },
};
