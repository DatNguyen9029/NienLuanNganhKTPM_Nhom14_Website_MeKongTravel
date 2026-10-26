const db = require("../config/db");

// Chạy nhiều thao tác trên cùng một connection; lỗi ở bất kỳ bước nào sẽ rollback toàn bộ.
const withTransaction = async (work, pool = db) => {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

module.exports = withTransaction;
