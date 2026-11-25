const crypto = require("node:crypto");

const db = require("../config/db");

const destinationColumns = `
  dd.DD_MA,
  dd.DD_TEN,
  dd.DD_DIA_CHI,
  dd.DD_DIA_CHI_MOI,
  dd.DD_MO_TA,
  dd.DD_HINH_ANH_URL,
  dd.DD_GIO_MO,
  dd.DD_GIO_DONG,
  dd.DD_CHI_PHI_THAM_KHAO,
  dd.DD_THOI_GIAN_THAM_QUAN,
  dd.DD_TRANG_THAI,
  dd.DD_NGAY_TAO,
  dd.DD_NGAY_CAP_NHAT,
  dd.DD_PHIEN_BAN,
  dd.LDD_MA,
  ldd.LDD_TEN,
  dd.TT_MA,
  tt.TT_TEN,
  tt.TT_TRANG_THAI
`;

const fromDestinations = `
  FROM DIA_DIEM dd
  JOIN LOAI_DIA_DIEM ldd ON ldd.LDD_MA = dd.LDD_MA
  JOIN TINH_THANH tt ON tt.TT_MA = dd.TT_MA
`;

// Tên field trong API (camelCase tiếng Việt) → cột DIA_DIEM.
const fieldColumns = {
  ten: "DD_TEN",
  diaChi: "DD_DIA_CHI",
  diaChiMoi: "DD_DIA_CHI_MOI",
  moTa: "DD_MO_TA",
  hinhAnhUrl: "DD_HINH_ANH_URL",
  gioMo: "DD_GIO_MO",
  gioDong: "DD_GIO_DONG",
  chiPhiThamKhao: "DD_CHI_PHI_THAM_KHAO",
  thoiGianThamQuan: "DD_THOI_GIAN_THAM_QUAN",
  trangThai: "DD_TRANG_THAI",
  loaiMa: "LDD_MA",
  tinhThanhMa: "TT_MA",
};

// mysql2 trả DECIMAL dạng chuỗi; đổi sang number để frontend/AI dùng trực tiếp.
const toDestination = (row) => {
  if (!row) return null;

  return {
    ...row,
    DD_CHI_PHI_THAM_KHAO: row.DD_CHI_PHI_THAM_KHAO === null ? null : Number(row.DD_CHI_PHI_THAM_KHAO),
  };
};

// utf8mb4_unicode_ci đã bỏ qua dấu thanh nhưng coi "đ" khác "d", nên chuẩn hóa thêm
// để người dùng gõ không dấu ("dong thap") vẫn tìm được "Đồng Tháp".
const foldD = (expression) => `REPLACE(REPLACE(${expression}, 'đ', 'd'), 'Đ', 'D')`;

const escapeLike = (value) => value.replace(/[\\%_]/g, "\\$&");

const buildFilters = ({ keyword, provinceId, typeId, status, activeProvinceOnly }) => {
  const conditions = [];
  const params = [];

  // UC-06: tìm theo tên hoặc địa chỉ (cả địa chỉ cũ lẫn địa chỉ mới sau 1/7/2025).
  if (keyword) {
    const pattern = `%${escapeLike(keyword.replace(/đ/g, "d").replace(/Đ/g, "D"))}%`;
    conditions.push(
      `(${foldD("dd.DD_TEN")} LIKE ? OR ${foldD("dd.DD_DIA_CHI")} LIKE ? OR ${foldD("dd.DD_DIA_CHI_MOI")} LIKE ?)`,
    );
    params.push(pattern, pattern, pattern);
  }

  if (provinceId) {
    conditions.push("dd.TT_MA = ?");
    params.push(provinceId);
  }

  if (typeId) {
    conditions.push("dd.LDD_MA = ?");
    params.push(typeId);
  }

  if (status) {
    conditions.push("dd.DD_TRANG_THAI = ?");
    params.push(status);
  }

  if (activeProvinceOnly) {
    conditions.push("tt.TT_TRANG_THAI = 'HOAT_DONG'");
  }

  return {
    where: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
    params,
  };
};

// Chi phí trống xếp cuối; DD_MA làm khóa phụ để phân trang ổn định.
const orderByClauses = {
  name_asc: "dd.DD_TEN ASC, dd.DD_MA ASC",
  cost_asc: "dd.DD_CHI_PHI_THAM_KHAO IS NULL, dd.DD_CHI_PHI_THAM_KHAO ASC, dd.DD_TEN ASC, dd.DD_MA ASC",
  updated_desc: "COALESCE(dd.DD_NGAY_CAP_NHAT, dd.DD_NGAY_TAO) DESC, dd.DD_TEN ASC, dd.DD_MA ASC",
};

const buildOrderBy = (sort) => orderByClauses[sort] || orderByClauses.name_asc;

const list = async ({ page, pageSize, sort, ...filters }) => {
  const { where, params } = buildFilters(filters);

  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${fromDestinations} ${where}`, params);

  // Dùng query thay cho execute vì prepared statement của MySQL 8 không nhận LIMIT/OFFSET dạng tham số số.
  const [rows] = await db.query(
    `SELECT ${destinationColumns} ${fromDestinations} ${where}
      ORDER BY ${buildOrderBy(sort)}
      LIMIT ? OFFSET ?`,
    [...params, pageSize, (page - 1) * pageSize],
  );

  const items = rows.map(toDestination);
  if (items.length > 0) {
    const placeholders = items.map(() => "?").join(",");
    const destinationIds = items.map(({ DD_MA }) => DD_MA);
    const [images] = await db.query(
      `SELECT DD_MA, DDHA_MA, DDHA_URL, DDHA_THU_TU
         FROM DIA_DIEM_HINH_ANH
        WHERE DD_MA IN (${placeholders})
        ORDER BY DD_MA ASC, DDHA_THU_TU ASC, DDHA_MA ASC`,
      destinationIds,
    );
    const imagesByDestination = new Map(destinationIds.map((id) => [id, []]));
    for (const { DD_MA, ...image } of images) imagesByDestination.get(DD_MA)?.push(image);

    for (const destination of items) {
      destination.DD_HINH_ANH_LIST = [
        ...(destination.DD_HINH_ANH_URL
          ? [{ DDHA_MA: null, DDHA_URL: destination.DD_HINH_ANH_URL, DDHA_THU_TU: 0 }]
          : []),
        ...(imagesByDestination.get(destination.DD_MA) ?? []),
      ];
    }
  }

  return { items, total: Number(total) };
};

const findById = async (destinationId, executor = db) => {
  const [rows] = await executor.execute(
    `SELECT ${destinationColumns} ${fromDestinations} WHERE dd.DD_MA = ? LIMIT 1`,
    [destinationId],
  );
  const destination = toDestination(rows[0]);
  if (!destination) return null;

  const [images] = await executor.execute(
    `SELECT DDHA_MA, DDHA_URL, DDHA_THU_TU
       FROM DIA_DIEM_HINH_ANH
      WHERE DD_MA = ?
      ORDER BY DDHA_THU_TU ASC, DDHA_MA ASC`,
    [destinationId],
  );
  destination.DD_HINH_ANH_LIST = [
    ...(destination.DD_HINH_ANH_URL
      ? [{ DDHA_MA: null, DDHA_URL: destination.DD_HINH_ANH_URL, DDHA_THU_TU: 0 }]
      : []),
    ...images,
  ];
  return destination;
};

// Khóa dòng địa điểm trong transaction (ví dụ khi thay ảnh bìa) để hai giao dịch
// cùng sửa DD_HINH_ANH_URL không chồng lấn; trả về hàng đã khóa.
const lockById = async (destinationId, executor = db) => {
  const [rows] = await executor.execute(
    `SELECT DD_MA, DD_HINH_ANH_URL, DD_PHIEN_BAN, DD_TRANG_THAI
       FROM DIA_DIEM
      WHERE DD_MA = ?
      LIMIT 1
      FOR UPDATE`,
    [destinationId],
  );
  return rows[0] || null;
};

const addGalleryImages = async (destinationId, imageUrls, executor = db) => {
  const [[destination]] = await executor.execute(
    "SELECT DD_MA FROM DIA_DIEM WHERE DD_MA = ? FOR UPDATE",
    [destinationId],
  );
  if (!destination) return null;

  const [[{ nextOrder }]] = await executor.execute(
    "SELECT COALESCE(MAX(DDHA_THU_TU), 0) + 1 AS nextOrder FROM DIA_DIEM_HINH_ANH WHERE DD_MA = ?",
    [destinationId],
  );
  for (const [index, imageUrl] of imageUrls.entries()) {
    await executor.execute(
      `INSERT INTO DIA_DIEM_HINH_ANH (DDHA_MA, DDHA_URL, DDHA_THU_TU, DDHA_NGAY_TAO, DD_MA)
       VALUES (?, ?, ?, NOW(), ?)`,
      [crypto.randomUUID(), imageUrl, Number(nextOrder) + index, destinationId],
    );
  }
  return findById(destinationId, executor);
};

const removeGalleryImage = async (destinationId, imageId, executor = db) => {
  const [rows] = await executor.execute(
    `SELECT i.DDHA_URL, i.DDHA_THU_TU, d.DD_HINH_ANH_URL
       FROM DIA_DIEM_HINH_ANH i JOIN DIA_DIEM d ON d.DD_MA = i.DD_MA
      WHERE i.DD_MA = ? AND i.DDHA_MA = ? LIMIT 1 FOR UPDATE`,
    [destinationId, imageId],
  );
  if (!rows[0]) return null;

  await executor.execute(
    "DELETE FROM DIA_DIEM_HINH_ANH WHERE DD_MA = ? AND DDHA_MA = ?",
    [destinationId, imageId],
  );
  if (rows[0].DD_HINH_ANH_URL === rows[0].DDHA_URL) {
    const [next] = await executor.execute(
      "SELECT DDHA_URL FROM DIA_DIEM_HINH_ANH WHERE DD_MA = ? ORDER BY DDHA_THU_TU ASC, DDHA_MA ASC LIMIT 1",
      [destinationId],
    );
    await executor.execute(
      "UPDATE DIA_DIEM SET DD_HINH_ANH_URL = ?, DD_NGAY_CAP_NHAT = NOW() WHERE DD_MA = ?",
      [next[0]?.DDHA_URL ?? null, destinationId],
    );
  }
  const [[{ offset }]] = await executor.execute(
    "SELECT COALESCE(MAX(DDHA_THU_TU), 0) + 1 AS offset FROM DIA_DIEM_HINH_ANH WHERE DD_MA = ?",
    [destinationId],
  );
  await executor.execute("UPDATE DIA_DIEM_HINH_ANH SET DDHA_THU_TU = DDHA_THU_TU + ? WHERE DD_MA = ?", [offset, destinationId]);
  const [remaining] = await executor.execute(
    "SELECT DDHA_MA FROM DIA_DIEM_HINH_ANH WHERE DD_MA = ? ORDER BY DDHA_THU_TU ASC, DDHA_MA ASC",
    [destinationId],
  );
  for (const [index, image] of remaining.entries()) {
    await executor.execute("UPDATE DIA_DIEM_HINH_ANH SET DDHA_THU_TU = ? WHERE DD_MA = ? AND DDHA_MA = ?", [index + 1, destinationId, image.DDHA_MA]);
  }
  return rows[0].DDHA_URL;
};

const removePrimaryImage = async (destinationId, executor = db) => {
  const [[destination]] = await executor.execute(
    "SELECT DD_HINH_ANH_URL FROM DIA_DIEM WHERE DD_MA = ? FOR UPDATE", [destinationId],
  );
  if (!destination?.DD_HINH_ANH_URL) return null;
  const [next] = await executor.execute(
    "SELECT DDHA_URL FROM DIA_DIEM_HINH_ANH WHERE DD_MA = ? ORDER BY DDHA_THU_TU ASC, DDHA_MA ASC LIMIT 1",
    [destinationId],
  );
  await executor.execute(
    "UPDATE DIA_DIEM SET DD_HINH_ANH_URL = ?, DD_NGAY_CAP_NHAT = NOW() WHERE DD_MA = ?",
    [next[0]?.DDHA_URL ?? null, destinationId],
  );
  return destination.DD_HINH_ANH_URL;
};

const findGalleryImage = async (destinationId, imageId, executor = db, { forUpdate = false } = {}) => {
  const [rows] = await executor.execute(
    `SELECT DDHA_MA, DDHA_URL, DDHA_THU_TU FROM DIA_DIEM_HINH_ANH
      WHERE DD_MA = ? AND DDHA_MA = ? LIMIT 1${forUpdate ? " FOR UPDATE" : ""}`,
    [destinationId, imageId],
  );
  return rows[0] || null;
};

const replaceGalleryImage = async (destinationId, imageId, imageUrl, executor = db) => {
  const current = await findGalleryImage(destinationId, imageId, executor, { forUpdate: true });
  if (!current) return null;
  await executor.execute(
    "UPDATE DIA_DIEM_HINH_ANH SET DDHA_URL = ? WHERE DD_MA = ? AND DDHA_MA = ?",
    [imageUrl, destinationId, imageId],
  );
  await executor.execute(
    "UPDATE DIA_DIEM SET DD_HINH_ANH_URL = ?, DD_NGAY_CAP_NHAT = NOW() WHERE DD_MA = ? AND DD_HINH_ANH_URL = ?",
    [imageUrl, destinationId, current.DDHA_URL],
  );
  return current.DDHA_URL;
};

const setPrimaryGalleryImage = async (destinationId, imageId, executor = db) => {
  const [[destination]] = await executor.execute(
    "SELECT DD_HINH_ANH_URL FROM DIA_DIEM WHERE DD_MA = ? FOR UPDATE", [destinationId],
  );
  if (!destination) return null;
  const image = await findGalleryImage(destinationId, imageId, executor, { forUpdate: true });
  if (!image) return null;

  const currentPrimary = destination.DD_HINH_ANH_URL;
  if (currentPrimary && currentPrimary !== image.DDHA_URL) {
    const [[{ existingCount }]] = await executor.execute(
      "SELECT COUNT(*) AS existingCount FROM DIA_DIEM_HINH_ANH WHERE DD_MA = ? AND DDHA_URL = ?",
      [destinationId, currentPrimary],
    );
    if (Number(existingCount) === 0) {
      const [[{ nextOrder }]] = await executor.execute(
        "SELECT COALESCE(MAX(DDHA_THU_TU), 0) + 1 AS nextOrder FROM DIA_DIEM_HINH_ANH WHERE DD_MA = ?",
        [destinationId],
      );
      await executor.execute(
        `INSERT INTO DIA_DIEM_HINH_ANH (DDHA_MA, DDHA_URL, DDHA_THU_TU, DDHA_NGAY_TAO, DD_MA)
         VALUES (?, ?, ?, NOW(), ?)`,
        [crypto.randomUUID(), currentPrimary, nextOrder, destinationId],
      );
    }
  }
  await executor.execute(
    "UPDATE DIA_DIEM SET DD_HINH_ANH_URL = ?, DD_NGAY_CAP_NHAT = NOW() WHERE DD_MA = ?",
    [image.DDHA_URL, destinationId],
  );
  return findById(destinationId, executor);
};

const reorderGalleryImages = async (destinationId, imageIds, executor = db) => {
  const [[destination]] = await executor.execute("SELECT DD_MA FROM DIA_DIEM WHERE DD_MA = ? FOR UPDATE", [destinationId]);
  if (!destination) return null;
  const [rows] = await executor.execute(
    "SELECT DDHA_MA, DDHA_THU_TU FROM DIA_DIEM_HINH_ANH WHERE DD_MA = ? ORDER BY DDHA_THU_TU ASC, DDHA_MA ASC FOR UPDATE",
    [destinationId],
  );
  const currentIds = rows.map(({ DDHA_MA }) => DDHA_MA);
  if (imageIds.length !== currentIds.length || new Set(imageIds).size !== imageIds.length ||
      imageIds.some((id) => !currentIds.includes(id))) return false;

  // Move to a disjoint range first; the unique (DD_MA, DDHA_THU_TU) key then cannot collide.
  const offset = rows.reduce((max, row) => Math.max(max, Number(row.DDHA_THU_TU) || 0), 0) + 1;
  await executor.execute("UPDATE DIA_DIEM_HINH_ANH SET DDHA_THU_TU = DDHA_THU_TU + ? WHERE DD_MA = ?", [offset, destinationId]);
  for (const [index, imageId] of imageIds.entries()) {
    await executor.execute(
      "UPDATE DIA_DIEM_HINH_ANH SET DDHA_THU_TU = ? WHERE DD_MA = ? AND DDHA_MA = ?",
      [index + 1, destinationId, imageId],
    );
  }
  return findById(destinationId, executor);
};

const isImageUrlReferenced = async (imageUrl, executor = db) => {
  const [[{ total }]] = await executor.execute(
    `SELECT (SELECT COUNT(*) FROM DIA_DIEM WHERE DD_HINH_ANH_URL = ?) +
            (SELECT COUNT(*) FROM DIA_DIEM_HINH_ANH WHERE DDHA_URL = ?) AS total`,
    [imageUrl, imageUrl],
  );
  return Number(total) > 0;
};

// Địa điểm liên quan: cùng tỉnh/thành, ưu tiên cùng loại, chỉ lấy địa điểm đang hoạt động.
const findRelated = async ({ DD_MA, TT_MA, LDD_MA }, limit = 4) => {
  const [rows] = await db.query(
    `SELECT ${destinationColumns} ${fromDestinations}
      WHERE dd.TT_MA = ? AND dd.DD_MA <> ? AND dd.DD_TRANG_THAI = 'HOAT_DONG'
      ORDER BY (dd.LDD_MA = ?) DESC, dd.DD_TEN ASC
      LIMIT ?`,
    [TT_MA, DD_MA, LDD_MA, limit],
  );
  return rows.map(toDestination);
};

// Kiểm tra trùng tên trong cùng tỉnh/thành (so sánh theo collation của cột, không phân biệt hoa thường/dấu thanh).
// FOR UPDATE khóa khoảng chỉ mục IDX_DD_TEN trong transaction để hai request đồng thời không cùng chèn được.
// Số lịch trình đang có điểm tham quan dùng địa điểm này (để Admin biết trước khi ngừng sử dụng).
const countItineraries = async (destinationId) => {
  const [[{ total }]] = await db.execute(
    `SELECT COUNT(DISTINCT nlt.LT_MA) AS total
       FROM DIEM_THAM_QUAN dtq
       JOIN NGAY_LICH_TRINH nlt ON nlt.NLT_MA = dtq.NLT_MA
      WHERE dtq.DD_MA = ?`,
    [destinationId],
  );
  return Number(total);
};

const findDuplicateName = async (
  { ten, tinhThanhMa, excludeId = null, forUpdate = true },
  executor = db,
) => {
  const [rows] = await executor.execute(
    `SELECT DD_MA, DD_TEN, DD_TRANG_THAI
       FROM DIA_DIEM
      WHERE DD_TEN = ? AND TT_MA = ? AND (? IS NULL OR DD_MA <> ?)
      LIMIT 1${forUpdate ? "\n      FOR UPDATE" : ""}`,
    [ten, tinhThanhMa, excludeId, excludeId],
  );
  return rows[0] || null;
};

const create = async (data, executor = db) => {
  const destinationId = crypto.randomUUID();
  const fields = Object.keys(fieldColumns).filter((field) => data[field] !== undefined);
  const columns = fields.map((field) => fieldColumns[field]);

  await executor.execute(
    `INSERT INTO DIA_DIEM (DD_MA, ${columns.join(", ")}, DD_NGAY_TAO)
     VALUES (?, ${columns.map(() => "?").join(", ")}, NOW())`,
    [destinationId, ...fields.map((field) => data[field])],
  );

  return findById(destinationId, executor);
};

const update = async (destinationId, data, executor = db, { expectedVersion } = {}) => {
  const fields = Object.keys(fieldColumns).filter((field) => data[field] !== undefined);
  const assignments = fields.map((field) => `${fieldColumns[field]} = ?`);
  const hasVersionCondition = expectedVersion !== undefined && expectedVersion !== null;
  const params = [...fields.map((field) => data[field]), destinationId];
  if (hasVersionCondition) params.push(expectedVersion);

  const [result] = await executor.execute(
    `UPDATE DIA_DIEM
        SET ${[...assignments, "DD_NGAY_CAP_NHAT = NOW()", "DD_PHIEN_BAN = DD_PHIEN_BAN + 1"].join(", ")}
      WHERE DD_MA = ?${hasVersionCondition ? " AND DD_PHIEN_BAN = ?" : ""}`,
    params,
  );

  if (result.affectedRows === 0) return null;
  return findById(destinationId, executor);
};

const findDestinationIdsByProvinces = async (provinceIds) => {
  if (!provinceIds || provinceIds.length === 0) return [];
  const placeholders = provinceIds.map(() => "?").join(",");
  const [rows] = await db.execute(
    `SELECT dd.DD_MA
     FROM DIA_DIEM dd
     JOIN TINH_THANH tt ON tt.TT_MA = dd.TT_MA
     WHERE dd.DD_TRANG_THAI = 'HOAT_DONG'
       AND tt.TT_TRANG_THAI = 'HOAT_DONG'
       AND dd.TT_MA IN (${placeholders})`,
    provinceIds,
  );
  return rows.map((row) => row.DD_MA);
};

const findDestinationsByProvinces = async (provinceIds) => {
  if (!provinceIds || provinceIds.length === 0) return [];
  const placeholders = provinceIds.map(() => "?").join(",");
  const [rows] = await db.execute(
    `SELECT ${destinationColumns}
     FROM DIA_DIEM dd
     JOIN LOAI_DIA_DIEM ldd ON ldd.LDD_MA = dd.LDD_MA
     JOIN TINH_THANH tt ON tt.TT_MA = dd.TT_MA
     WHERE dd.DD_TRANG_THAI = 'HOAT_DONG'
       AND tt.TT_TRANG_THAI = 'HOAT_DONG'
       AND dd.TT_MA IN (${placeholders})
     ORDER BY dd.DD_TEN ASC`,
    provinceIds,
  );
  return rows.map(toDestination);
};

const findAllActive = async () => {
  const [rows] = await db.execute(
    `SELECT ${destinationColumns}
     FROM DIA_DIEM dd
     JOIN LOAI_DIA_DIEM ldd ON ldd.LDD_MA = dd.LDD_MA
     JOIN TINH_THANH tt ON tt.TT_MA = dd.TT_MA
     WHERE dd.DD_TRANG_THAI = 'HOAT_DONG'
       AND tt.TT_TRANG_THAI = 'HOAT_DONG'
     ORDER BY dd.DD_TEN ASC`,
  );
  return rows.map(toDestination);
};

module.exports = {
  list,
  findById,
  lockById,
  addGalleryImages,
  removeGalleryImage,
  removePrimaryImage,
  findGalleryImage,
  replaceGalleryImage,
  setPrimaryGalleryImage,
  reorderGalleryImages,
  isImageUrlReferenced,
  findRelated,
  countItineraries,
  findDuplicateName,
  create,
  update,
  buildFilters,
  buildOrderBy,
  findDestinationIdsByProvinces,
  findDestinationsByProvinces,
  findAllActive,
};
