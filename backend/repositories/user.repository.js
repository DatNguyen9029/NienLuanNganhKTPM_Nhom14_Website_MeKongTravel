const crypto = require("node:crypto");

const db = require("../config/db");

const userColumns = `
  ND_MA,
  ND_HO_TEN,
  ND_EMAIL,
  ND_VAI_TRO,
  ND_TRANG_THAI,
  ND_NGAY_TAO,
  ND_NGAY_CAP_NHAT,
  ND_MAT_KHAU_HASH
`;

const findByEmail = async (email) => {
  const [rows] = await db.execute(
    `SELECT ${userColumns} FROM NGUOI_DUNG WHERE ND_EMAIL = ? LIMIT 1`,
    [email],
  );
  return rows[0] || null;
};

const findById = async (userId) => {
  const [rows] = await db.execute(
    `SELECT ${userColumns} FROM NGUOI_DUNG WHERE ND_MA = ? LIMIT 1`,
    [userId],
  );
  return rows[0] || null;
};

const create = async ({ hoTen, email, passwordHash }) => {
  const userId = crypto.randomUUID();

  await db.execute(
    `INSERT INTO NGUOI_DUNG
      (ND_MA, ND_HO_TEN, ND_EMAIL, ND_MAT_KHAU_HASH, ND_VAI_TRO, ND_TRANG_THAI, ND_NGAY_TAO)
     VALUES (?, ?, ?, ?, 'USER', 'HOAT_DONG', NOW())`,
    [userId, hoTen, email, passwordHash],
  );

  return findById(userId);
};

const updateName = async (userId, hoTen) => {
  const [result] = await db.execute(
    `UPDATE NGUOI_DUNG
        SET ND_HO_TEN = ?, ND_NGAY_CAP_NHAT = NOW()
      WHERE ND_MA = ?`,
    [hoTen, userId],
  );

  if (result.affectedRows === 0) return null;
  return findById(userId);
};

module.exports = { findByEmail, findById, create, updateName };
