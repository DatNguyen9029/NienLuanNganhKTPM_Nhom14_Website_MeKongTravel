const db = require("../config/db");

// Mỗi bảng chỉ quét một lần bằng conditional aggregation thay vì nhiều query đếm
// riêng lẻ. Các cột trạng thái đều có index nên chi phí thấp ở quy mô hiện tại.
const createAdminStatsRepository = (database = db) => {
  const getStats = async () => {
    const [
      [userRows],
      [destinationRows],
      [itineraryRows],
      [supportRows],
    ] = await Promise.all([
      database.execute(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(ND_TRANG_THAI = 'HOAT_DONG'), 0) AS active,
           COALESCE(SUM(ND_TRANG_THAI = 'DA_KHOA'), 0) AS locked,
           COALESCE(SUM(ND_VAI_TRO = 'ADMIN'), 0) AS admins,
           COALESCE(SUM(ND_NGAY_TAO >= DATE_SUB(NOW(), INTERVAL 30 DAY)), 0) AS newLast30Days
         FROM NGUOI_DUNG`,
      ),
      database.execute(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(DD_TRANG_THAI = 'HOAT_DONG'), 0) AS active,
           COALESCE(SUM(DD_TRANG_THAI = 'NGUNG_SU_DUNG'), 0) AS suspended
         FROM DIA_DIEM`,
      ),
      database.execute(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(LT_NGAY_TAO >= DATE_SUB(NOW(), INTERVAL 30 DAY)), 0) AS createdLast30Days
         FROM LICH_TRINH`,
      ),
      database.execute(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(YCHT_TRANG_THAI = 'CHO_XU_LY'), 0) AS pending,
           COALESCE(SUM(YCHT_TRANG_THAI = 'DANG_XU_LY'), 0) AS inProgress,
           COALESCE(SUM(YCHT_TRANG_THAI = 'DA_XU_LY'), 0) AS resolved,
           COALESCE(SUM(YCHT_TRANG_THAI = 'TU_CHOI'), 0) AS rejected
         FROM YEU_CAU_HT`,
      ),
    ]);

    return {
      users: userRows[0] || {},
      destinations: destinationRows[0] || {},
      itineraries: itineraryRows[0] || {},
      supportRequests: supportRows[0] || {},
    };
  };

  return { getStats };
};

module.exports = { ...createAdminStatsRepository(), createAdminStatsRepository };