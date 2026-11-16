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
  ND_PHIEN_BAN,
  ND_MAT_KHAU_HASH
`;

const safeUserColumns = `
  ND_MA,
  ND_HO_TEN,
  ND_EMAIL,
  ND_VAI_TRO,
  ND_TRANG_THAI,
  ND_NGAY_TAO,
  ND_NGAY_CAP_NHAT,
  ND_PHIEN_BAN
`;

const createUserRepository = (database = db) => {
  const findByEmail = async (email) => {
    const [rows] = await database.execute(
      `SELECT ${userColumns} FROM NGUOI_DUNG WHERE ND_EMAIL = ? LIMIT 1`,
      [email],
    );
    return rows[0] || null;
  };

  const findById = async (userId) => {
    const [rows] = await database.execute(
      `SELECT ${userColumns} FROM NGUOI_DUNG WHERE ND_MA = ? LIMIT 1`,
      [userId],
    );
    return rows[0] || null;
  };

  const findAuthById = async (userId) => {
    const [rows] = await database.execute(
      `SELECT ND_MA, ND_VAI_TRO, ND_TRANG_THAI
         FROM NGUOI_DUNG
        WHERE ND_MA = ?
        LIMIT 1`,
      [userId],
    );
    return rows[0] || null;
  };

  const create = async ({ hoTen, email, passwordHash }) => {
    const userId = crypto.randomUUID();

    await database.execute(
      `INSERT INTO NGUOI_DUNG
        (ND_MA, ND_HO_TEN, ND_EMAIL, ND_MAT_KHAU_HASH, ND_VAI_TRO, ND_TRANG_THAI, ND_NGAY_TAO)
       VALUES (?, ?, ?, ?, 'USER', 'HOAT_DONG', NOW())`,
      [userId, hoTen, email, passwordHash],
    );

    return findById(userId);
  };

  const updateName = async (userId, hoTen, { expectedVersion } = {}) => {
    const hasVersionCondition = expectedVersion !== undefined && expectedVersion !== null;
    const params = [hoTen, userId];
    if (hasVersionCondition) params.push(expectedVersion);
    const [result] = await database.execute(
      `UPDATE NGUOI_DUNG
          SET ND_HO_TEN = ?, ND_NGAY_CAP_NHAT = NOW(), ND_PHIEN_BAN = ND_PHIEN_BAN + 1
        WHERE ND_MA = ?${hasVersionCondition ? " AND ND_PHIEN_BAN = ?" : ""}`,
      params,
    );

    if (result.affectedRows === 0) return null;
    return findById(userId);
  };

  const updateStatus = async (userId, status, { expectedVersion } = {}) => {
    const hasVersionCondition = expectedVersion !== undefined && expectedVersion !== null;
    const params = [status, userId];
    if (hasVersionCondition) params.push(expectedVersion);
    const [result] = await database.execute(
      `UPDATE NGUOI_DUNG
          SET ND_TRANG_THAI = ?, ND_NGAY_CAP_NHAT = NOW(), ND_PHIEN_BAN = ND_PHIEN_BAN + 1
        WHERE ND_MA = ?${hasVersionCondition ? " AND ND_PHIEN_BAN = ?" : ""}`,
      params,
    );

    if (result.affectedRows === 0) return null;
    return findById(userId);
  };

  const findAll = async ({ search, status, limit, offset }) => {
    const conditions = [];
    const filterParams = [];

    if (search) {
      conditions.push("(ND_HO_TEN LIKE ? OR ND_EMAIL LIKE ?)");
      const keyword = `%${search}%`;
      filterParams.push(keyword, keyword);
    }

    if (status) {
      conditions.push("ND_TRANG_THAI = ?");
      filterParams.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const [countRows] = await database.execute(
      `SELECT COUNT(*) AS total FROM NGUOI_DUNG ${whereClause}`,
      filterParams,
    );
    const [users] = await database.execute(
      `SELECT ${safeUserColumns}
         FROM NGUOI_DUNG
         ${whereClause}
        ORDER BY ND_NGAY_TAO DESC, ND_MA ASC
        LIMIT ? OFFSET ?`,
      [...filterParams, limit, offset],
    );

    return { users, total: Number(countRows[0]?.total || 0) };
  };

  return { findByEmail, findById, findAuthById, create, updateName, updateStatus, findAll };
};

module.exports = { ...createUserRepository(), createUserRepository };
