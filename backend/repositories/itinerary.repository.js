const crypto = require("node:crypto");

const db = require("../config/db");

const lichTrinhColumns = `
  lt.LT_MA,
  lt.LT_TEN,
  lt.LT_SO_NGAY,
  lt.LT_NGAN_SACH,
  lt.LT_DE_XUAT_MA,
  lt.LT_DIEM_XUAT_PHAT_TT_MA,
  lt.LT_DIEM_KET_THUC_TT_MA,
  lt.LT_GIO_KHOI_HANH,
  lt.LT_GIO_VE_MUON_NHAT,
  lt.LT_NGAY_TAO,
  lt.LT_NGAY_CAP_NHAT,
  lt.LT_PHIEN_BAN,
  lt.ND_MA
`;

const fromLichTrinh = `FROM LICH_TRINH lt`;

const toLichTrinh = (row) => ({
  ...row,
  LT_NGAN_SACH: row.LT_NGAN_SACH === null ? null : Number(row.LT_NGAN_SACH),
});

const findById = async (ltMa, executor = db) => {
  const [rows] = await executor.execute(
    `SELECT ${lichTrinhColumns} ${fromLichTrinh} WHERE lt.LT_MA = ? LIMIT 1`,
    [ltMa],
  );
  return rows[0] ? toLichTrinh(rows[0]) : null;
};

const findByIdAndUser = async (ltMa, ndMa, executor = db) => {
  const [rows] = await executor.execute(
    `SELECT ${lichTrinhColumns} ${fromLichTrinh} WHERE lt.LT_MA = ? AND lt.ND_MA = ? LIMIT 1`,
    [ltMa, ndMa],
  );
  return rows[0] ? toLichTrinh(rows[0]) : null;
};

const deleteByIdAndUser = async (ltMa, ndMa, executor = db) => {
  const [result] = await executor.execute(
    `DELETE FROM LICH_TRINH WHERE LT_MA = ? AND ND_MA = ?`,
    [ltMa, ndMa],
  );
  return result.affectedRows > 0;
};

const listByUser = async (ndMa, executor = db) => {
  const [rows] = await executor.execute(
    `SELECT ${lichTrinhColumns} ${fromLichTrinh} WHERE lt.ND_MA = ? ORDER BY lt.LT_NGAY_TAO DESC, lt.LT_MA DESC`,
    [ndMa],
  );
  return rows.map(toLichTrinh);
};

const existsDeXuatMa = async (deXuatMa, executor = db) => {
  const existing = await findByDeXuatMa(deXuatMa, executor);
  return Boolean(existing);
};

const findByDeXuatMa = async (deXuatMa, executor = db) => {
  const [rows] = await executor.execute(
    `SELECT LT_MA FROM LICH_TRINH WHERE LT_DE_XUAT_MA = ? LIMIT 1`,
    [deXuatMa],
  );
  return rows[0] || null;
};

const findNameConflict = async (ten, ndMa, excludeLtMa = null, executor = db) => {
  const [rows] = excludeLtMa === null
    ? await executor.execute(
      `SELECT LT_MA FROM LICH_TRINH WHERE ND_MA = ? AND LT_TEN = ? LIMIT 1`,
      [ndMa, ten],
    )
    : await executor.execute(
      `SELECT LT_MA FROM LICH_TRINH WHERE ND_MA = ? AND LT_TEN = ? AND LT_MA <> ? LIMIT 1`,
      [ndMa, ten, excludeLtMa],
    );
  return rows[0] || null;
};

const existsNameByUser = async (ten, ndMa, excludeLtMa = null, executor = db) => {
  const existing = await findNameConflict(ten, ndMa, excludeLtMa, executor);
  return Boolean(existing);
};

const findTinhThanhByLtMa = async (ltMa, executor = db) => {
  const [rows] = await executor.execute(
    `SELECT tt.TT_MA, tt.TT_TEN
     FROM LICH_TRINH_TINH_THANH lttt
     JOIN TINH_THANH tt ON tt.TT_MA = lttt.TT_MA
     WHERE lttt.LT_MA = ?
     ORDER BY tt.TT_TEN ASC`,
    [ltMa],
  );
  return rows;
};

const findTinhThanhByLtMas = async (ltMas, executor = db) => {
  if (!Array.isArray(ltMas) || ltMas.length === 0) return [];

  const placeholders = ltMas.map(() => "?").join(", ");
  const [rows] = await executor.execute(
    `SELECT lttt.LT_MA, tt.TT_MA, tt.TT_TEN
     FROM LICH_TRINH_TINH_THANH lttt
     JOIN TINH_THANH tt ON tt.TT_MA = lttt.TT_MA
     WHERE lttt.LT_MA IN (${placeholders})
     ORDER BY lttt.LT_MA ASC, tt.TT_TEN ASC`,
    ltMas,
  );
  return rows;
};

const findDaysAndSpotsByItineraryId = async (ltMa, executor = db) => {
  const [rows] = await executor.execute(
    `SELECT nl.NLT_MA, nl.NLT_SO_THU_TU,
            dtq.DTQ_MA, dtq.DTQ_THU_TU, dtq.DTQ_GIO_BAT_DAU, dtq.DTQ_GIO_KET_THUC, dtq.DTQ_LY_DO,
            dtq.DD_MA, dd.DD_TEN, dd.DD_DIA_CHI, dd.DD_DIA_CHI_MOI, dd.DD_TRANG_THAI
     FROM NGAY_LICH_TRINH nl
     LEFT JOIN DIEM_THAM_QUAN dtq ON dtq.NLT_MA = nl.NLT_MA
     LEFT JOIN DIA_DIEM dd ON dd.DD_MA = dtq.DD_MA
     WHERE nl.LT_MA = ?
     ORDER BY nl.NLT_SO_THU_TU ASC, dtq.DTQ_THU_TU ASC`,
    [ltMa],
  );
  return rows;
};

// Khóa chia sẻ các địa điểm được tham chiếu (theo thứ tự ổn định) trong transaction:
// nhiều lịch trình cùng đọc trạng thái vẫn chạy tiếp, nhưng ẩn một địa điểm sẽ chờ tới khi commit.
const lockDiaDiemStatusesByIds = async (ddMas, executor = db) => {
  const uniqueIds = [...new Set(ddMas)].sort();
  if (uniqueIds.length === 0) return new Map();
  const placeholders = uniqueIds.map(() => "?").join(", ");
  const [rows] = await executor.execute(
    `SELECT DD_MA, DD_TRANG_THAI
       FROM DIA_DIEM
      WHERE DD_MA IN (${placeholders})
      ORDER BY DD_MA ASC
      FOR SHARE`,
    uniqueIds,
  );
  return new Map(rows.map((row) => [row.DD_MA, row]));
};

// Khóa dòng lịch trình (FOR UPDATE) khi cập nhật để giao dịch song song không xen giữa đọc và ghi.
const lockById = async (ltMa, executor = db) => {
  const [rows] = await executor.execute(
    `SELECT LT_MA, ND_MA, LT_PHIEN_BAN
       FROM LICH_TRINH
      WHERE LT_MA = ?
      LIMIT 1
      FOR UPDATE`,
    [ltMa],
  );
  return rows[0] || null;
};

const createLichTrinh = async (data, executor = db) => {
  const ltMa = crypto.randomUUID();
  await executor.execute(
    `INSERT INTO LICH_TRINH (LT_MA, LT_TEN, LT_SO_NGAY, LT_NGAN_SACH, LT_DE_XUAT_MA,
       LT_DIEM_XUAT_PHAT_TT_MA, LT_DIEM_KET_THUC_TT_MA, LT_GIO_KHOI_HANH, LT_GIO_VE_MUON_NHAT,
       ND_MA, LT_NGAY_TAO)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [
      ltMa,
      data.ten,
      data.soNgay,
      data.nganSach,
      data.deXuatMa || null,
      data.diemXuatPhatTinhThanhId || null,
      data.diemKetThucTinhThanhId || null,
      data.gioKhoiHanh || null,
      data.gioVeMuonNhat || null,
      data.ndMa,
    ],
  );
  return findById(ltMa, executor);
};

const createLichTrinhTinhThanh = async (ltMa, ttMa, executor = db) => {
  await executor.execute(
    `INSERT INTO LICH_TRINH_TINH_THANH (LT_MA, TT_MA) VALUES (?, ?)`,
    [ltMa, ttMa],
  );
};

const createNgayLichTrinh = async (nltMa, ltMa, soThuTu, executor = db) => {
  await executor.execute(
    `INSERT INTO NGAY_LICH_TRINH (NLT_MA, NLT_SO_THU_TU, LT_MA) VALUES (?, ?, ?)`,
    [nltMa, soThuTu, ltMa],
  );
};

const createDiemThamQuan = async (
  dtqMa,
  nltMa,
  ddMa,
  thuTu,
  gioBatDau,
  gioKetThuc,
  lyDo,
  executor = db,
) => {
  await executor.execute(
    `INSERT INTO DIEM_THAM_QUAN (DTQ_MA, DTQ_THU_TU, DTQ_GIO_BAT_DAU, DTQ_GIO_KET_THUC, DTQ_LY_DO, NLT_MA, DD_MA)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [dtqMa, thuTu, gioBatDau, gioKetThuc, lyDo || null, nltMa, ddMa],
  );
};

const deleteNgayLichTrinhByLtMa = async (ltMa, executor = db) => {
  await executor.execute(`DELETE FROM NGAY_LICH_TRINH WHERE LT_MA = ?`, [ltMa]);
};

const deleteLichTrinhTinhThanhByLtMa = async (ltMa, executor = db) => {
  await executor.execute(`DELETE FROM LICH_TRINH_TINH_THANH WHERE LT_MA = ?`, [ltMa]);
};

const updateLichTrinh = async (ltMa, data, executor = db, { expectedVersion } = {}) => {
  const fields = [];
  const params = [];

  if (data.ten !== undefined) {
    fields.push("LT_TEN = ?");
    params.push(data.ten);
  }
  if (data.soNgay !== undefined) {
    fields.push("LT_SO_NGAY = ?");
    params.push(data.soNgay);
  }
  if (data.nganSach !== undefined) {
    fields.push("LT_NGAN_SACH = ?");
    params.push(data.nganSach);
  }
  if (data.diemXuatPhatTinhThanhId !== undefined) {
    fields.push("LT_DIEM_XUAT_PHAT_TT_MA = ?");
    params.push(data.diemXuatPhatTinhThanhId || null);
  }
  if (data.diemKetThucTinhThanhId !== undefined) {
    fields.push("LT_DIEM_KET_THUC_TT_MA = ?");
    params.push(data.diemKetThucTinhThanhId || null);
  }
  if (data.gioKhoiHanh !== undefined) {
    fields.push("LT_GIO_KHOI_HANH = ?");
    params.push(data.gioKhoiHanh || null);
  }
  if (data.gioVeMuonNhat !== undefined) {
    fields.push("LT_GIO_VE_MUON_NHAT = ?");
    params.push(data.gioVeMuonNhat || null);
  }

  fields.push("LT_NGAY_CAP_NHAT = NOW()", "LT_PHIEN_BAN = LT_PHIEN_BAN + 1");
  params.push(ltMa);
  const hasVersionCondition = expectedVersion !== undefined && expectedVersion !== null;
  if (hasVersionCondition) params.push(expectedVersion);

  const [result] = await executor.execute(
    `UPDATE LICH_TRINH SET ${fields.join(", ")} WHERE LT_MA = ?${hasVersionCondition ? " AND LT_PHIEN_BAN = ?" : ""}`,
    params,
  );
  if (result.affectedRows === 0) return null;
  return findById(ltMa, executor);
};

module.exports = {
  findById,
  findByIdAndUser,
  deleteByIdAndUser,
  listByUser,
  existsDeXuatMa,
  findByDeXuatMa,
  findNameConflict,
  existsNameByUser,
  findTinhThanhByLtMa,
  findTinhThanhByLtMas,
  findDaysAndSpotsByItineraryId,
  lockDiaDiemStatusesByIds,
  lockById,
  createLichTrinh,
  createLichTrinhTinhThanh,
  createNgayLichTrinh,
  createDiemThamQuan,
  deleteNgayLichTrinhByLtMa,
  deleteLichTrinhTinhThanhByLtMa,
  updateLichTrinh,
};
