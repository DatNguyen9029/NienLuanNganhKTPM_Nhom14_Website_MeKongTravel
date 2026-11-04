const bcrypt = require("bcryptjs");
const db = require("../config/db");

const demoAccounts = [
  {
    name: "Khách demo",
    email: "demo.user@example.com",
    role: "USER",
    password: process.env.DEMO_USER_PASSWORD,
  },
  {
    name: "Quản trị demo",
    email: "demo.admin@example.com",
    role: "ADMIN",
    password: process.env.DEMO_ADMIN_PASSWORD,
  },
];

const validateDemoSetup = () => {
  if (process.env.NODE_ENV === "production" || process.env.ALLOW_LOCAL_DEMO_SEED !== "true") {
    throw new Error("Chỉ chạy seed tài khoản demo local khi ALLOW_LOCAL_DEMO_SEED=true và NODE_ENV không phải production.");
  }

  for (const account of demoAccounts) {
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,72}$/.test(account.password || "")) {
      throw new Error(`${account.role}: đặt biến môi trường DEMO_${account.role}_PASSWORD (8–72 ký tự, gồm chữ và số).`);
    }
  }
};

const run = async () => {
  validateDemoSetup();
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();
    for (const account of demoAccounts) {
      const passwordHash = await bcrypt.hash(account.password, 12);
      await connection.execute(
        `INSERT INTO NGUOI_DUNG
          (ND_MA, ND_HO_TEN, ND_EMAIL, ND_MAT_KHAU_HASH, ND_VAI_TRO, ND_TRANG_THAI, ND_NGAY_TAO)
         VALUES (UUID(), ?, ?, ?, ?, 'HOAT_DONG', NOW())
         ON DUPLICATE KEY UPDATE
           ND_HO_TEN = VALUES(ND_HO_TEN),
           ND_MAT_KHAU_HASH = VALUES(ND_MAT_KHAU_HASH),
           ND_VAI_TRO = VALUES(ND_VAI_TRO),
           ND_TRANG_THAI = 'HOAT_DONG',
           ND_NGAY_CAP_NHAT = NOW()`,
        [account.name, account.email, passwordHash, account.role],
      );
    }
    await connection.commit();
    console.log("Đã tạo/cập nhật tài khoản demo local:");
    for (const account of demoAccounts) console.log(`- ${account.role}: ${account.email}`);
    console.log("Mật khẩu lấy từ biến môi trường và không được in ra.");
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await db.end();
  }
};

run().catch((error) => {
  console.error("Seed tài khoản demo thất bại:", error.message);
  process.exitCode = 1;
});
