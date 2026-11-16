const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

// P3: kiểm tra đúng hành vi khi nhiều request ghi cùng lúc trên MySQL thật.
// P4: Idempotency-Key giữ đúng một bản ghi khi client gửi lặp cùng khóa.
// Chỉ chạy trên database cách ly T51 (instance vứt đi), khác với mọi database dev/prod.
// Các fixture đều được xóa trong finally; xác nhận lại sau khi xóa.
const validateConfig = (env) => {
  assert.match(env.T51_DB_NAME || "", /^t51_security_test(?:_[a-z0-9]+)*$/);
  assert.ok(["127.0.0.1", "localhost", "::1"].includes(env.T51_DB_HOST));
  assert.ok(env.T51_DB_USER?.trim(), "Explicit T51_DB_USER required");
  assert.notEqual(env.T51_DB_PASSWORD, undefined, "Explicit T51_DB_PASSWORD required");
  assert.match(env.T51_DB_PORT || "", /^\d+$/);
  assert.ok(Number(env.T51_DB_PORT) > 0 && Number(env.T51_DB_PORT) <= 65535);
};

const SKIP = process.env.T51_MYSQL !== "1"
  ? "BLOCKED: explicit isolated T51_MYSQL/T51_DB_* configuration required"
  : false;

test("P3 concurrency safety guards reject unsafe configuration", () => {
  const valid = {
    T51_DB_NAME: "t51_security_test", T51_DB_HOST: "127.0.0.1",
    T51_DB_USER: "t51_test", T51_DB_PASSWORD: "", T51_DB_PORT: "3306",
  };
  assert.doesNotThrow(() => validateConfig(valid));
  for (const override of [{ T51_DB_NAME: "dulich_dbsc" }, { T51_DB_HOST: "remote.example.com" }]) {
    assert.throws(() => validateConfig({ ...valid, ...override }));
  }
});

const withIsolatedFixtures = (description, scenario) => test(description, { skip: SKIP }, async (t) => {
  validateConfig(process.env);
  for (const key of ["HOST", "PORT", "NAME", "USER", "PASSWORD"]) {
    process.env[`DB_${key}`] = process.env[`T51_DB_${key}`];
  }
  process.env.JWT_SECRET = "t51-concurrency-test-key";

  const mysql = require("mysql2/promise");
  const connection = await mysql.createConnection({
    host: process.env.T51_DB_HOST,
    port: Number(process.env.T51_DB_PORT),
    database: process.env.T51_DB_NAME,
    user: process.env.T51_DB_USER,
    password: process.env.T51_DB_PASSWORD,
    timezone: "Z",
    connectTimeout: 5000,
  });
  t.after(() => connection.end());
  const [[selected]] = await connection.query("SELECT DATABASE() AS name");
  assert.equal(selected.name, process.env.T51_DB_NAME);

  const ids = {
    userIds: [], stationIds: [], placeTypeIds: [], destinationIds: [],
    itineraryIds: [], supportIds: [], notificationCutoff: new Date(),
  };

  const createUser = async (role) => {
    const id = randomUUID();
    await connection.execute(
      `INSERT INTO NGUOI_DUNG (ND_MA, ND_HO_TEN, ND_EMAIL, ND_MAT_KHAU_HASH, ND_VAI_TRO, ND_TRANG_THAI, ND_NGAY_TAO)
       VALUES (?, ?, ?, 'unused-test-hash', ?, 'HOAT_DONG', NOW())`,
      [id, `T51 ${role} fixture`, `t51-${id}@example.invalid`, role],
    );
    ids.userIds.push(id);
    return id;
  };

  const createProvince = async () => {
    const id = randomUUID();
    await connection.execute(
      "INSERT INTO TINH_THANH (TT_MA, TT_TEN, TT_MA_HC, TT_TRANG_THAI, TT_NGAY_TAO) VALUES (?, ?, ?, 'HOAT_DONG', NOW())",
      [id, `T51 ${id}`, `T51-${id}`],
    );
    ids.stationIds.push(id);
    return id;
  };

  const createType = async () => {
    const id = randomUUID();
    await connection.execute(
      "INSERT INTO LOAI_DIA_DIEM (LDD_MA, LDD_TEN, LDD_NGAY_TAO) VALUES (?, ?, NOW())",
      [id, `T51 ${id}`],
    );
    ids.placeTypeIds.push(id);
    return id;
  };

  const deleteIn = async (table, column, values) => {
    if (values.length === 0) return;
    const placeholders = values.map(() => "?").join(",");
    await connection.execute(`DELETE FROM ${table} WHERE ${column} IN (${placeholders})`, values);
  };

  try {
    await scenario({ connection, ids, createUser, createProvince, createType });
  } finally {
    // Xóa theo thứ tự phụ thuộc; các thao tác đã commit nên không rollback được ở đây.
    await deleteIn("LICH_TRINH", "LT_MA", ids.itineraryIds);
    await deleteIn("LICH_SU_HT", "YCHT_MA", ids.supportIds);
    await deleteIn("TEP_DINH_KEM", "YCHT_MA", ids.supportIds);
    await deleteIn("YEU_CAU_HT", "YCHT_MA", ids.supportIds);
    await connection.execute("DELETE FROM THONG_BAO WHERE TB_NGAY_TAO >= ?", [ids.notificationCutoff]);
    await deleteIn("DIEM_THAM_QUAN", "DD_MA", ids.destinationIds);
    await deleteIn("DIA_DIEM_HINH_ANH", "DD_MA", ids.destinationIds);
    await deleteIn("DIA_DIEM", "DD_MA", ids.destinationIds);
    await deleteIn("LOAI_DIA_DIEM", "LDD_MA", ids.placeTypeIds);
    await deleteIn("LICH_TRINH_TINH_THANH", "TT_MA", ids.stationIds);
    await deleteIn("TINH_THANH", "TT_MA", ids.stationIds);
    await deleteIn("IDEMPOTENCY_KEYS", "ND_MA", ids.userIds);
    await deleteIn("NGUOI_DUNG", "ND_MA", ids.userIds);
    for (const [label, table, column, values] of [
      ["LICH_TRINH", "LICH_TRINH", "LT_MA", ids.itineraryIds],
      ["YEU_CAU_HT", "YEU_CAU_HT", "YCHT_MA", ids.supportIds],
      ["DIA_DIEM", "DIA_DIEM", "DD_MA", ids.destinationIds],
      ["TINH_THANH", "TINH_THANH", "TT_MA", ids.stationIds],
      ["LOAI_DIA_DIEM", "LOAI_DIA_DIEM", "LDD_MA", ids.placeTypeIds],
      ["NGUOI_DUNG", "NGUOI_DUNG", "ND_MA", ids.userIds],
    ]) {
      if (values.length === 0) continue;
      const placeholders = values.map(() => "?").join(",");
      const [[row]] = await connection.execute(
        `SELECT COUNT(*) AS count FROM ${table} WHERE ${column} IN (${placeholders})`,
        values,
      );
      assert.equal(Number(row.count), 0, `${label} fixture còn sót sau khi cleanup`);
    }
  }
});

withIsolatedFixtures("P3 hai request cùng chuyển yêu cầu hỗ trợ: một người thắng, một người nhận xung đột phiên bản", async ({ connection, ids, createUser }) => {
  const ownerId = await createUser("USER");
  const adminId = await createUser("ADMIN");
  const supportId = randomUUID();
  ids.supportIds.push(supportId);
  await connection.execute(
    "INSERT INTO YEU_CAU_HT (YCHT_MA, YCHT_TIEU_DE, YCHT_NOI_DUNG, YCHT_TRANG_THAI, YCHT_NGAY_TAO, ND_MA) VALUES (?, ?, ?, 'CHO_XU_LY', NOW(), ?)",
    [supportId, "T51 concurrency support", "Nội dung yêu cầu kiểm thử đồng thời đủ dài.", ownerId],
  );

  const { createSupportRepository } = require("../repositories/support.repository");
  const repository = createSupportRepository();
  const results = await Promise.all([
    repository.updateForAdmin({ supportRequestId: supportId, adminId, status: "DANG_XU_LY", content: "A", expectedVersion: 1 }),
    repository.updateForAdmin({ supportRequestId: supportId, adminId, status: "DANG_XU_LY", content: "B", expectedVersion: 1 }),
  ]);

  const winners = results.filter((result) => result?.supportRequest);
  const conflicts = results.filter((result) => result?.conflict);
  assert.equal(winners.length, 1, "đúng một giao dịch cập nhật thành công");
  assert.equal(conflicts.length, 1, "giao dịch thua nhận xung đột phiên bản");
  assert.equal(conflicts[0].currentVersion, 2);

  const [[row]] = await connection.execute(
    "SELECT YCHT_TRANG_THAI, YCHT_PHIEN_BAN FROM YEU_CAU_HT WHERE YCHT_MA = ?",
    [supportId],
  );
  assert.equal(row.YCHT_TRANG_THAI, "DANG_XU_LY");
  assert.equal(row.YCHT_PHIEN_BAN, 2);
  const [[historyCount]] = await connection.execute(
    "SELECT COUNT(*) AS count FROM LICH_SU_HT WHERE YCHT_MA = ?",
    [supportId],
  );
  assert.equal(Number(historyCount.count), 1, "chỉ ghi đúng một lịch sử thao tác");
});

withIsolatedFixtures("P3 hai request cùng tạo địa điểm trùng tên trong một tỉnh: unique index chặn một bản ghi", async ({ connection, ids, createProvince, createType }) => {
  const provinceId = await createProvince();
  const typeId = await createType();
  const name = `T51 Concurrency ${randomUUID()}`;
  const { createDestinationService } = require("../services/destination.service");
  const service = createDestinationService();
  const payload = {
    ten: name,
    diaChi: "Địa chỉ kiểm thử đồng thời số 1",
    moTa: "Mô tả địa điểm dùng để kiểm thử tạo trùng đồng thời.",
    loaiMa: typeId,
    tinhThanhMa: provinceId,
  };

  const results = await Promise.allSettled([service.create(payload), service.create(payload)]);
  const fulfilled = results.filter((result) => result.status === "fulfilled");
  const rejections = results.filter((result) => result.status === "rejected");
  assert.equal(fulfilled.length, 1, "đúng một địa điểm được tạo");
  assert.equal(rejections.length, 1, "request còn lại nhận lỗi nghiệp vụ");
  assert.equal(rejections[0].reason.code, "DESTINATION_EXISTS");
  ids.destinationIds.push(fulfilled[0].value.DD_MA);

  const [[count]] = await connection.execute(
    "SELECT COUNT(*) AS count FROM DIA_DIEM WHERE DD_TEN = ? AND TT_MA = ?",
    [name, provinceId],
  );
  assert.equal(Number(count.count), 1);
});

withIsolatedFixtures("P3 hai request cùng lưu lịch trình trùng tên: đúng một bản ghi được tạo", async ({ connection, ids, createUser, createProvince, createType }) => {
  const ndMa = await createUser("USER");
  const provinceId = await createProvince();
  const typeId = await createType();
  const { createDestinationService } = require("../services/destination.service");
  const destination = await createDestinationService().create({
    ten: `T51 Concurrency Itinerary ${randomUUID()}`,
    diaChi: "Địa chỉ kiểm thử lịch trình đồng thời",
    moTa: "Mô tả địa điểm dùng để kiểm thử lịch trình đồng thời.",
    loaiMa: typeId,
    tinhThanhMa: provinceId,
  });
  ids.destinationIds.push(destination.DD_MA);

  const name = `T51 Concurrency ${randomUUID()}`;
  const payload = {
    ten: name,
    soNgay: 1,
    tinhThanhIds: [provinceId],
    ngayLichTrinh: [{
      soThuTu: 1,
      diemThamQuan: [{ diaDiemMa: destination.DD_MA, gioBatDau: "08:00", gioKetThuc: "09:00" }],
    }],
  };
  const { createItineraryService } = require("../services/itinerary.service");
  const service = createItineraryService();
  const results = await Promise.allSettled([
    service.createItinerary(ndMa, payload),
    service.createItinerary(ndMa, payload),
  ]);
  const fulfilled = results.filter((result) => result.status === "fulfilled");
  const rejections = results.filter((result) => result.status === "rejected");
  assert.equal(fulfilled.length, 1, "đúng một lịch trình được tạo");
  assert.equal(rejections.length, 1, "request còn lại nhận lỗi nghiệp vụ");
  assert.equal(rejections[0].reason.code, "ITINERARY_NAME_EXISTS");
  ids.itineraryIds.push(...fulfilled.map((result) => result.value.LT_MA));

  const [[count]] = await connection.execute(
    "SELECT COUNT(*) AS count FROM LICH_TRINH WHERE ND_MA = ? AND LT_TEN = ?",
    [ndMa, name],
  );
  assert.equal(Number(count.count), 1);
});

withIsolatedFixtures("P4 hai request tạo yêu cầu hỗ trợ cùng Idempotency-Key: đúng một bản ghi, cả hai nhận cùng YCHT_MA", async ({ connection, ids, createUser }) => {
  const ownerId = await createUser("USER");
  const { createSupportRepository } = require("../repositories/support.repository");
  const repository = createSupportRepository();
  const key = "t51-idempotency-support-1";

  const results = await Promise.all([
    repository.create({ userId: ownerId, tieuDe: "T51 idempotency support", noiDung: "Nội dung kiểm thử idempotency đủ dài.", idempotencyKey: key }),
    repository.create({ userId: ownerId, tieuDe: "T51 idempotency support", noiDung: "Nội dung kiểm thử idempotency đủ dài.", idempotencyKey: key }),
  ]);

  ids.supportIds.push(...results.map((result) => result.YCHT_MA));
  assert.equal(new Set(results.map((result) => result.YCHT_MA)).size, 1, "cả hai response trả về cùng một yêu cầu");
  const [[rows]] = await connection.execute(
    `SELECT COUNT(*) AS count FROM YEU_CAU_HT WHERE ND_MA = ? AND YCHT_TIEU_DE = ?`,
    [ownerId, "T51 idempotency support"],
  );
  assert.equal(Number(rows.count), 1, "không có bản ghi yêu cầu lặp trong CSDL");
  const [[keyCount]] = await connection.execute(
    `SELECT COUNT(*) AS count FROM IDEMPOTENCY_KEYS WHERE ND_MA = ? AND IDEMPOTENCY_KEY = ?`,
    [ownerId, key],
  );
  assert.equal(Number(keyCount.count), 1);
});

withIsolatedFixtures("P4 hai request lưu cùng đề xuất AI với Idempotency-Key: đúng một lịch trình được tạo", async ({ connection, ids, createUser, createProvince, createType }) => {
  const ndMa = await createUser("USER");
  const provinceId = await createProvince();
  const typeId = await createType();
  const { createDestinationService } = require("../services/destination.service");
  const { createItineraryService } = require("../services/itinerary.service");
  const destination = await createDestinationService().create({
    ten: `T51 Concurrency Idem ${randomUUID()}`,
    diaChi: "Địa chỉ kiểm thử idempotency lịch trình",
    moTa: "Mô tả địa điểm dùng để kiểm thử idempotency lịch trình.",
    loaiMa: typeId,
    tinhThanhMa: provinceId,
  });
  ids.destinationIds.push(destination.DD_MA);

  const name = `T51 Idempotency ${randomUUID()}`;
  const payload = {
    ten: name,
    soNgay: 1,
    tinhThanhIds: [provinceId],
    ngayLichTrinh: [{
      soThuTu: 1,
      diemThamQuan: [{ diaDiemMa: destination.DD_MA, gioBatDau: "08:00", gioKetThuc: "09:00" }],
    }],
  };
  const key = "t51-idempotency-itinerary-1";
  const results = await Promise.allSettled([
    createItineraryService().createItinerary(ndMa, payload, { idempotencyKey: key }),
    createItineraryService().createItinerary(ndMa, payload, { idempotencyKey: key }),
  ]);
  const fulfilled = results.filter((result) => result.status === "fulfilled");
  assert.equal(fulfilled.length, 2, "cả hai request đều thành công (request lặp trả lại kết quả cũ)");
  ids.itineraryIds.push(...fulfilled.map((result) => result.value.LT_MA));
  assert.equal(new Set(fulfilled.map((result) => result.value.LT_MA)).size, 1, "chỉ một lịch trình tồn tại cho cùng khóa");
  const [[rows]] = await connection.execute(
    `SELECT COUNT(*) AS count FROM LICH_TRINH WHERE ND_MA = ? AND LT_TEN = ?`,
    [ndMa, name],
  );
  assert.equal(Number(rows.count), 1);
});

withIsolatedFixtures("P3 hai request cập nhật địa điểm với cùng If-Match: một người thắng, một người nhận 412", async ({ connection, ids, createProvince, createType }) => {
  const provinceId = await createProvince();
  const typeId = await createType();
  const { createDestinationService } = require("../services/destination.service");
  const service = createDestinationService();
  const destination = await service.create({
    ten: `T51 Concurrency CAS ${randomUUID()}`,
    diaChi: "Địa chỉ kiểm thử so sánh phiên bản đồng thời",
    moTa: "Mô tả địa điểm dùng để kiểm thử If-Match đồng thời.",
    loaiMa: typeId,
    tinhThanhMa: provinceId,
  });
  ids.destinationIds.push(destination.DD_MA);
  assert.equal(destination.DD_PHIEN_BAN, 1);

  const { parseIfMatch } = require("../utils/version");
  const results = await Promise.allSettled([
    service.update(destination.DD_MA, { moTa: "Mô tả thứ nhất đủ dài để hợp lệ cập nhật." }, { ifMatch: parseIfMatch('"1"') }),
    service.update(destination.DD_MA, { moTa: "Mô tả thứ hai đủ dài để hợp lệ cập nhật." }, { ifMatch: parseIfMatch('"1"') }),
  ]);
  const fulfilled = results.filter((result) => result.status === "fulfilled");
  const rejections = results.filter((result) => result.status === "rejected");
  assert.equal(fulfilled.length, 1, "đúng một cập nhật thành công");
  assert.equal(rejections.length, 1, "cập nhật còn lại nhận VERSION_CONFLICT");
  assert.equal(rejections[0].reason.code, "VERSION_CONFLICT");

  const [[row]] = await connection.execute(
    "SELECT DD_PHIEN_BAN FROM DIA_DIEM WHERE DD_MA = ?",
    [destination.DD_MA],
  );
  assert.equal(row.DD_PHIEN_BAN, 2);
});
