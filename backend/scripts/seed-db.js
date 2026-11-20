const crypto = require("node:crypto");
const db = require("../config/db");
const { provinces, destinationTypes, destinations } = require("../database/seed-data");

// Seed chạy lại được nhiều lần: cập nhật bản ghi đã có theo khóa tự nhiên
// (tên tỉnh/thành, tên loại, tên địa điểm + tỉnh/thành) và không xóa dữ liệu admin đã tạo.
const seedProvinces = async (connection) => {
  for (const { ten, maHc, moTa } of provinces) {
    await connection.execute(
      `INSERT INTO TINH_THANH (TT_MA, TT_TEN, TT_MA_HC, TT_MO_TA, TT_TRANG_THAI, TT_NGAY_TAO)
       VALUES (?, ?, ?, ?, 'HOAT_DONG', NOW())
       ON DUPLICATE KEY UPDATE TT_MO_TA = VALUES(TT_MO_TA), TT_NGAY_CAP_NHAT = NOW()`,
      [crypto.randomUUID(), ten, maHc, moTa],
    );
  }

  const [rows] = await connection.query("SELECT TT_MA, TT_TEN FROM TINH_THANH");
  return new Map(rows.map((row) => [row.TT_TEN, row.TT_MA]));
};

const seedDestinationTypes = async (connection) => {
  for (const { ten, moTa } of destinationTypes) {
    await connection.execute(
      `INSERT INTO LOAI_DIA_DIEM (LDD_MA, LDD_TEN, LDD_MO_TA, LDD_NGAY_TAO)
       VALUES (?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE LDD_MO_TA = VALUES(LDD_MO_TA), LDD_NGAY_CAP_NHAT = NOW()`,
      [crypto.randomUUID(), ten, moTa],
    );
  }

  const [rows] = await connection.query("SELECT LDD_MA, LDD_TEN FROM LOAI_DIA_DIEM");
  return new Map(rows.map((row) => [row.LDD_TEN, row.LDD_MA]));
};

const seedDestinations = async (connection, provinceIds, typeIds) => {
  let inserted = 0;
  let updated = 0;

  for (const destination of destinations) {
    const provinceId = provinceIds.get(destination.tinhThanh);
    const typeId = typeIds.get(destination.loai);
    if (!provinceId || !typeId) {
      throw new Error(`Seed địa điểm "${destination.ten}" tham chiếu tỉnh/thành hoặc loại không tồn tại`);
    }

    const values = [
      destination.diaChi,
      destination.diaChiMoi ?? null,
      destination.moTa,
      destination.gioMo,
      destination.gioDong,
      destination.chiPhiThamKhao,
      destination.thoiGianThamQuan,
      typeId,
    ];

    const [existing] = await connection.execute(
      "SELECT DD_MA FROM DIA_DIEM WHERE DD_TEN = ? AND TT_MA = ? LIMIT 1",
      [destination.ten, provinceId],
    );

    if (existing.length > 0) {
      await connection.execute(
        `UPDATE DIA_DIEM
            SET DD_DIA_CHI = ?, DD_DIA_CHI_MOI = ?, DD_MO_TA = ?, DD_GIO_MO = ?, DD_GIO_DONG = ?,
                DD_CHI_PHI_THAM_KHAO = ?, DD_THOI_GIAN_THAM_QUAN = ?, LDD_MA = ?, DD_NGAY_CAP_NHAT = NOW()
          WHERE DD_MA = ?`,
        [...values, existing[0].DD_MA],
      );
      updated += 1;
    } else {
      await connection.execute(
        `INSERT INTO DIA_DIEM
          (DD_MA, DD_TEN, DD_DIA_CHI, DD_DIA_CHI_MOI, DD_MO_TA, DD_GIO_MO, DD_GIO_DONG,
           DD_CHI_PHI_THAM_KHAO, DD_THOI_GIAN_THAM_QUAN, LDD_MA, TT_MA, DD_TRANG_THAI, DD_NGAY_TAO)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'HOAT_DONG', NOW())`,
        [crypto.randomUUID(), destination.ten, ...values.slice(0, 7), typeId, provinceId],
      );
      inserted += 1;
    }
  }

  return { inserted, updated };
};

const run = async () => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();
    const provinceIds = await seedProvinces(connection);
    const typeIds = await seedDestinationTypes(connection);
    const result = await seedDestinations(connection, provinceIds, typeIds);
    await connection.commit();

    console.log(
      `✅ Seed xong: ${provinces.length} tỉnh/thành, ${destinationTypes.length} loại địa điểm, ` +
        `${result.inserted} địa điểm mới, ${result.updated} địa điểm cập nhật`,
    );
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await db.end();
  }
};

run().catch((error) => {
  console.error("❌ Seed dữ liệu thất bại:", error.message);
  process.exitCode = 1;
});
