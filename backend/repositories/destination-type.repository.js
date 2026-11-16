const crypto = require("node:crypto");

const db = require("../config/db");

const destinationTypeSelect = `
  SELECT
    ldd.LDD_MA,
    ldd.LDD_TEN,
    ldd.LDD_MO_TA,
    ldd.LDD_NGAY_TAO,
    ldd.LDD_NGAY_CAP_NHAT,
    COUNT(dd.DD_MA) AS SO_DIA_DIEM
  FROM LOAI_DIA_DIEM ldd
  LEFT JOIN DIA_DIEM dd ON dd.LDD_MA = ldd.LDD_MA
`;

const toDestinationType = (row) => (row ? { ...row, SO_DIA_DIEM: Number(row.SO_DIA_DIEM) } : null);

const list = async () => {
  const [rows] = await db.execute(`${destinationTypeSelect} GROUP BY ldd.LDD_MA ORDER BY ldd.LDD_TEN ASC`);
  return rows.map(toDestinationType);
};

const findById = async (typeId) => {
  const [rows] = await db.execute(`${destinationTypeSelect} WHERE ldd.LDD_MA = ? GROUP BY ldd.LDD_MA`, [typeId]);
  return toDestinationType(rows[0]);
};

const findByName = async (name) => {
  const [rows] = await db.execute(`${destinationTypeSelect} WHERE ldd.LDD_TEN = ? GROUP BY ldd.LDD_MA`, [name]);
  return toDestinationType(rows[0]);
};

const create = async ({ ten, moTa = null }) => {
  const typeId = crypto.randomUUID();

  await db.execute(
    `INSERT INTO LOAI_DIA_DIEM (LDD_MA, LDD_TEN, LDD_MO_TA, LDD_NGAY_TAO)
     VALUES (?, ?, ?, NOW())`,
    [typeId, ten, moTa],
  );

  return findById(typeId);
};

const update = async (typeId, { ten, moTa }) => {
  const assignments = [];
  const params = [];

  if (ten !== undefined) {
    assignments.push("LDD_TEN = ?");
    params.push(ten);
  }

  if (moTa !== undefined) {
    assignments.push("LDD_MO_TA = ?");
    params.push(moTa);
  }

  const [result] = await db.execute(
    `UPDATE LOAI_DIA_DIEM
        SET ${[...assignments, "LDD_NGAY_CAP_NHAT = NOW()"].join(", ")}
      WHERE LDD_MA = ?`,
    [...params, typeId],
  );

  if (result.affectedRows === 0) return null;
  return findById(typeId);
};

// Khóa dòng loại trong transaction: INSERT/UPDATE DIA_DIEM tham chiếu tới loại này phải chờ tới khi commit.
const lockById = async (typeId, executor) => {
  const [rows] = await executor.execute("SELECT LDD_MA, LDD_TEN FROM LOAI_DIA_DIEM WHERE LDD_MA = ? FOR UPDATE", [typeId]);
  return rows[0] || null;
};

// Khóa chia sẻ cho giao dịch tham chiếu: nhiều địa điểm cùng kiểm tra một loại vẫn
// chạy tiếp, chỉ giao dịch xóa loại (cần khóa độc quyền) phải chờ.
const findByIdForShare = async (typeId, executor) => {
  const [rows] = await executor.execute(
    "SELECT LDD_MA, LDD_TEN FROM LOAI_DIA_DIEM WHERE LDD_MA = ? FOR SHARE",
    [typeId],
  );
  return rows[0] || null;
};

const countDestinations = async (typeId, executor = db) => {
  const [[{ total }]] = await executor.execute("SELECT COUNT(*) AS total FROM DIA_DIEM WHERE LDD_MA = ?", [typeId]);
  return Number(total);
};

const remove = async (typeId, executor = db) => {
  const [result] = await executor.execute("DELETE FROM LOAI_DIA_DIEM WHERE LDD_MA = ?", [typeId]);
  return result.affectedRows > 0;
};

module.exports = { list, findById, findByName, create, update, lockById, findByIdForShare, countDestinations, remove };
