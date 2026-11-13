const http = require("node:http");
const path = require("node:path");
const mysql = require("mysql2/promise");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const {
  TEST_DATABASE_NAME,
  assertT50Environment,
  assertT50DatabaseConnection,
  assertT50UploadPathSafety,
} = require("../../config/test-safety");
const { readJson, decryptLocalCredentials } = require("./t50-run-files");
const { getSidecarPaths } = require("./manage-t50-extension");

const run = async () => {
  assertT50Environment();
  await assertT50UploadPathSafety();

  const paths = getSidecarPaths();
  const manifest = await readJson(paths.manifestPath);
  const encryptedCreds = await readJson(paths.credentialPath);
  const decryptedCreds = decryptLocalCredentials(encryptedCreds);

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: TEST_DATABASE_NAME,
  });

  await assertT50DatabaseConnection(connection);

  const app = require("../../app");
  const testPort = 3105;
  const server = http.createServer(app);

  await new Promise((resolve, reject) => {
    server.listen(testPort, "127.0.0.1", resolve);
    server.once("error", reject);
  });

  const baseUrl = `http://127.0.0.1:${testPort}`;
  const results = {};
  const evidence = {};

  const request = async (method, route, { token, body } = {}) => {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body) headers["content-type"] = "application/json";
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    let data;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { status: res.status, body: data };
  };

  try {
    const adminCred = decryptedCreds.accounts.admin;
    const userCred = decryptedCreds.accounts.user;
    const lockedCred = decryptedCreds.accounts["page-1"];

    // Login Admin
    const adminLogin = await request("POST", "/api/auth/login", {
      body: { email: adminCred.email, matKhau: adminCred.password },
    });
    if (adminLogin.status !== 200 || !adminLogin.body?.data?.accessToken) {
      throw new Error("Admin login failed: " + JSON.stringify(adminLogin.body));
    }
    const adminToken = adminLogin.body.data.accessToken;

    // Login User
    const userLogin = await request("POST", "/api/auth/login", {
      body: { email: userCred.email, matKhau: userCred.password },
    });
    if (userLogin.status !== 200 || !userLogin.body?.data?.accessToken) {
      throw new Error("User login failed: " + JSON.stringify(userLogin.body));
    }
    const userToken = userLogin.body.data.accessToken;

    // Login Locked User
    const lockedLogin = await request("POST", "/api/auth/login", {
      body: { email: lockedCred.email, matKhau: lockedCred.password },
    });
    const lockedRejected = (lockedLogin.status === 401 || lockedLogin.status === 403)
      && (lockedLogin.body?.error?.code === "AUTH_ACCOUNT_LOCKED" || lockedLogin.body?.error?.code === "ACCOUNT_LOCKED");

    // --- T50-41-05: Lọc trạng thái tài khoản ---
    const listLocked = await request("GET", "/api/admin/users?status=DA_KHOA", { token: adminToken });
    const hasLockedPage1 = listLocked.status === 200
      && listLocked.body?.data?.users?.some((u) => u.ND_MA === lockedCred.id && u.ND_TRANG_THAI === "DA_KHOA");

    const listActive = await request("GET", "/api/admin/users?status=HOAT_DONG", { token: adminToken });
    const noLockedInActive = listActive.status === 200
      && !listActive.body?.data?.users?.some((u) => u.ND_MA === lockedCred.id);

    const listInvalidStatus = await request("GET", "/api/admin/users?status=UNKNOWN", { token: adminToken });
    const invalidStatusRejected = listInvalidStatus.status === 400;

    results["T50-41-05"] = lockedRejected && hasLockedPage1 && noLockedInActive && invalidStatusRejected;
    evidence["T50-41-05"] = {
      loginLockedStatus: lockedLogin.status,
      lockedUsersFound: listLocked.body?.data?.users?.length,
      activeUsersFound: listActive.body?.data?.users?.length,
    };

    // --- T50-41-06: Phân trang server-side ---
    const page1 = await request("GET", "/api/admin/users?page=1&pageSize=10", { token: adminToken });
    const page2 = await request("GET", "/api/admin/users?page=2&pageSize=10", { token: adminToken });
    const pageLimit101 = await request("GET", "/api/admin/users?pageSize=101", { token: adminToken });

    const p1Users = page1.body?.data?.users || [];
    const p2Users = page2.body?.data?.users || [];
    const p1Ids = new Set(p1Users.map((u) => u.ND_MA));
    const noOverlap = p2Users.length > 0 && p2Users.every((u) => !p1Ids.has(u.ND_MA));

    results["T50-41-06"] = page1.status === 200
      && page2.status === 200
      && p1Users.length === 10
      && p2Users.length === 1
      && page1.body?.data?.pagination?.total === 11
      && page1.body?.data?.pagination?.totalPages === 2
      && noOverlap
      && pageLimit101.status === 400;
    evidence["T50-41-06"] = {
      p1Count: p1Users.length,
      p2Count: p2Users.length,
      total: page1.body?.data?.pagination?.total,
      totalPages: page1.body?.data?.pagination?.totalPages,
    };

    // --- T50-42-01: Phân quyền quản lý địa điểm ---
    const guestDestPost = await request("POST", "/api/admin/destinations", { body: { ten: "test" } });
    const userDestPost = await request("POST", "/api/admin/destinations", { token: userToken, body: { ten: "test" } });
    const adminDestList = await request("GET", "/api/destinations?status=NGUNG_SU_DUNG", { token: adminToken });
    const guestDestInactive = await request("GET", "/api/destinations?status=NGUNG_SU_DUNG");

    results["T50-42-01"] = guestDestPost.status === 401
      && userDestPost.status === 403
      && adminDestList.status === 200
      && guestDestInactive.status === 403;
    evidence["T50-42-01"] = {
      guestPost: guestDestPost.status,
      userPost: userDestPost.status,
      adminInactiveList: adminDestList.status,
      guestInactiveList: guestDestInactive.status,
    };

    // --- T50-42-02: Danh sách địa điểm ---
    const publicDest = await request("GET", "/api/destinations?pageSize=50");
    const pubList = publicDest.body?.data?.destinations || [];
    const allActive = pubList.length === 20 && pubList.every((d) => d.DD_TRANG_THAI === "HOAT_DONG");
    const adminInactiveItems = adminDestList.body?.data?.destinations || [];

    results["T50-42-02"] = publicDest.status === 200
      && allActive
      && adminInactiveItems.length === 1
      && adminInactiveItems[0].DD_TRANG_THAI === "NGUNG_SU_DUNG";
    evidence["T50-42-02"] = {
      publicActiveCount: pubList.length,
      adminInactiveCount: adminInactiveItems.length,
    };

    // --- T50-42-03: Tìm kiếm, lọc và phân trang địa điểm ---
    const targetProvId = manifest.resources.provinces[0].id;
    const targetTypeId = manifest.resources.types[0].id;

    const filterProv = await request("GET", `/api/destinations?provinceId=${targetProvId}&pageSize=50`);
    const filterType = await request("GET", `/api/destinations?typeId=${targetTypeId}&pageSize=50`);
    const searchName = await request("GET", `/api/destinations?keyword=destination-2&pageSize=50`);
    const destP1 = await request("GET", `/api/destinations?page=1&pageSize=10`);
    const destP2 = await request("GET", `/api/destinations?page=2&pageSize=10`);

    const destP1List = destP1.body?.data?.destinations || [];
    const destP2List = destP2.body?.data?.destinations || [];
    const destP1Ids = new Set(destP1List.map((d) => d.DD_MA));
    const destNoOverlap = destP2List.length === 10 && destP2List.every((d) => !destP1Ids.has(d.DD_MA));

    results["T50-42-03"] = filterProv.status === 200
      && filterType.status === 200
      && searchName.status === 200
      && destP1List.length === 10
      && destNoOverlap;
    evidence["T50-42-03"] = {
      provCount: filterProv.body?.data?.destinations?.length,
      typeCount: filterType.body?.data?.destinations?.length,
      searchCount: searchName.body?.data?.destinations?.length,
      page1Count: destP1List.length,
      page2Count: destP2List.length,
    };

    // --- T50-42-04: Tạo địa điểm hợp lệ (thử nghiệm và dọn sạch ngay) ---
    const tempDestName = `[T50 temp ${Date.now()}] destination-temp`;
    const createValidDest = await request("POST", "/api/admin/destinations", {
      token: adminToken,
      body: {
        ten: tempDestName,
        diaChi: "123 Duong Test Chuc Nang",
        moTa: "Mo ta chi tiet cho dia diem hop le tren 10 ky tu",
        tinhThanhMa: targetProvId,
        loaiMa: targetTypeId,
        gioMo: "08:00",
        gioDong: "17:00",
        chiPhiThamKhao: 25000,
        thoiGianThamQuan: 1.5,
      },
    });
    const createdDestId = createValidDest.body?.data?.destination?.DD_MA || createValidDest.body?.data?.destination?.maDiaDiem;
    results["T50-42-04"] = createValidDest.status === 201 && Boolean(createdDestId);
    evidence["T50-42-04"] = {
      createStatus: createValidDest.status,
      createdId: createdDestId,
    };
    if (createdDestId) {
      await connection.execute("DELETE FROM DIA_DIEM WHERE DD_MA = ?", [createdDestId]);
    }

    // --- T50-42-05: Validation và tham chiếu địa điểm ---
    const invalidFkCreate = await request("POST", "/api/admin/destinations", {
      token: adminToken,
      body: {
        ten: "Dia Diem FK Sai",
        diaChi: "123 Duong Hop Le",
        moTa: "Mo ta chi tiet cho dia diem hop le dai tren 10 ky tu",
        tinhThanhMa: "00000000-0000-0000-0000-000000000000",
        loaiMa: targetTypeId,
      },
    });
    const missingFieldCreate = await request("POST", "/api/admin/destinations", {
      token: adminToken,
      body: { ten: "" },
    });

    results["T50-42-05"] = invalidFkCreate.status === 400
      && invalidFkCreate.body?.error?.code === "VALIDATION_ERROR"
      && missingFieldCreate.status === 400
      && missingFieldCreate.body?.error?.code === "VALIDATION_ERROR";
    evidence["T50-42-05"] = {
      invalidFkStatus: invalidFkCreate.status,
      invalidFkCode: invalidFkCreate.body?.error?.code,
      missingFieldStatus: missingFieldCreate.status,
      missingFieldCode: missingFieldCreate.body?.error?.code,
    };

    // --- T50-42-06: Trùng tên địa điểm trong cùng tỉnh ---
    const existingDest = manifest.resources.destinations[1]; // active destination
    const duplicateNameCreate = await request("POST", "/api/admin/destinations", {
      token: adminToken,
      body: {
        ten: existingDest.name,
        diaChi: "123 Duong Khac",
        moTa: "Mo ta chi tiet cho dia diem hop le dai tren 10 ky tu",
        tinhThanhMa: existingDest.provinceId,
        loaiMa: existingDest.typeId,
      },
    });

    results["T50-42-06"] = duplicateNameCreate.status === 409
      && duplicateNameCreate.body?.error?.code === "DESTINATION_EXISTS";
    evidence["T50-42-06"] = {
      duplicateStatus: duplicateNameCreate.status,
      duplicateCode: duplicateNameCreate.body?.error?.code,
    };

    // --- T50-42-07: Cập nhật địa điểm ---
    const targetUpdateDest = manifest.resources.destinations[5];
    const updateDestRes = await request("PATCH", `/api/admin/destinations/${targetUpdateDest.id}`, {
      token: adminToken,
      body: { moTa: "Mo ta da duoc cap nhat thanh cong trong kiem thu T50" },
    });
    const updatedOk = updateDestRes.status === 200;
    // Revert back
    await connection.execute("UPDATE DIA_DIEM SET DD_MO_TA = ? WHERE DD_MA = ?", [
      `Mô tả chi tiết ${targetUpdateDest.name}`,
      targetUpdateDest.id,
    ]);
    results["T50-42-07"] = updatedOk;
    evidence["T50-42-07"] = {
      updateStatus: updateDestRes.status,
    };

    // --- T50-42-08: Ẩn địa điểm (soft-delete) ---
    const targetHideDest = manifest.resources.destinations[10];
    const hideDestRes = await request("DELETE", `/api/admin/destinations/${targetHideDest.id}`, {
      token: adminToken,
    });
    const [hiddenRow] = await connection.execute("SELECT DD_TRANG_THAI FROM DIA_DIEM WHERE DD_MA = ?", [targetHideDest.id]);
    const hiddenOk = hideDestRes.status === 200 && hiddenRow[0]?.DD_TRANG_THAI === "NGUNG_SU_DUNG";
    // Revert back
    await connection.execute("UPDATE DIA_DIEM SET DD_TRANG_THAI = 'HOAT_DONG' WHERE DD_MA = ?", [targetHideDest.id]);
    results["T50-42-08"] = hiddenOk;
    evidence["T50-42-08"] = {
      hideStatus: hideDestRes.status,
      dbStatusAfterHide: hiddenRow[0]?.DD_TRANG_THAI,
    };

    // --- T50-42-09: Quyền xem địa điểm ẩn ---
    const inactiveDest = manifest.resources.destinations[0]; // status: NGUNG_SU_DUNG
    const guestViewInactive = await request("GET", `/api/destinations/${inactiveDest.id}`);
    const userViewInactive = await request("GET", `/api/destinations/${inactiveDest.id}`, { token: userToken });
    const adminViewInactive = await request("GET", `/api/destinations/${inactiveDest.id}`, { token: adminToken });

    results["T50-42-09"] = guestViewInactive.status === 404
      && userViewInactive.status === 404
      && adminViewInactive.status === 200
      && (adminViewInactive.body?.data?.destination?.DD_MA === inactiveDest.id || adminViewInactive.body?.data?.destination?.maDiaDiem === inactiveDest.id || adminViewInactive.body?.data?.DD_MA === inactiveDest.id);
    evidence["T50-42-09"] = {
      guestInactiveView: guestViewInactive.status,
      userInactiveView: userViewInactive.status,
      adminInactiveView: adminViewInactive.status,
    };

    // --- T50-43-01: Danh sách loại địa điểm ---
    const listTypes = await request("GET", "/api/destination-types");
    const typesData = listTypes.body?.data?.destinationTypes || listTypes.body?.data || [];
    const validFields = Array.isArray(typesData) && typesData.every((t) => (t.LDD_MA || t.maLoai) && (t.LDD_TEN || t.tenLoai));

    results["T50-43-01"] = listTypes.status === 200 && typesData.length === 2 && validFields;
    evidence["T50-43-01"] = {
      typesCount: typesData.length,
      sampleType: typesData[0],
    };

    // --- T50-43-02: Tạo và cập nhật loại địa điểm ---
    const tempTypeName = `[T50 temp ${Date.now()}] type-temp`;
    const createTypeRes = await request("POST", "/api/admin/destination-types", {
      token: adminToken,
      body: { ten: tempTypeName, moTa: "Mo ta loai tam thoi" },
    });
    const createdTypeId = createTypeRes.body?.data?.destinationType?.LDD_MA || createTypeRes.body?.data?.destinationType?.maLoai;
    let updateTypeOk = false;
    if (createdTypeId) {
      const updateTypeRes = await request("PATCH", `/api/admin/destination-types/${createdTypeId}`, {
        token: adminToken,
        body: { moTa: "Mo ta da sua" },
      });
      updateTypeOk = updateTypeRes.status === 200;
      await connection.execute("DELETE FROM LOAI_DIA_DIEM WHERE LDD_MA = ?", [createdTypeId]);
    }
    results["T50-43-02"] = createTypeRes.status === 201 && updateTypeOk;
    evidence["T50-43-02"] = {
      createTypeStatus: createTypeRes.status,
      updateTypeStatus: updateTypeOk ? 200 : "FAIL",
    };

    // --- T50-43-03: Từ chối loại trùng tên ---
    const existingType = manifest.resources.types[0];
    const duplicateTypeCreate = await request("POST", "/api/admin/destination-types", {
      token: adminToken,
      body: { ten: existingType.name },
    });

    results["T50-43-03"] = duplicateTypeCreate.status === 409
      && duplicateTypeCreate.body?.error?.code === "DESTINATION_TYPE_EXISTS";
    evidence["T50-43-03"] = {
      duplicateTypeStatus: duplicateTypeCreate.status,
      duplicateTypeCode: duplicateTypeCreate.body?.error?.code,
    };

    // --- T50-43-04: Xóa loại đang được dùng bị từ chối ---
    const usedType = manifest.resources.types[0]; // has 21 destinations
    const deleteUsedType = await request("DELETE", `/api/admin/destination-types/${usedType.id}`, {
      token: adminToken,
    });

    results["T50-43-04"] = deleteUsedType.status === 409
      && deleteUsedType.body?.error?.code === "DESTINATION_TYPE_IN_USE";
    evidence["T50-43-04"] = {
      deleteUsedTypeStatus: deleteUsedType.status,
      deleteUsedTypeCode: deleteUsedType.body?.error?.code,
    };

    console.log(JSON.stringify({
      success: true,
      allPassed: Object.values(results).every(Boolean),
      results,
      evidence,
    }, null, 2));
  } finally {
    server.close();
    await connection.end();
  }
};

run().catch((error) => {
  console.error("Test execution failed:", error.message);
  process.exitCode = 1;
});
