// T48: chuẩn bị dữ liệu cho E2E tài khoản và khám phá (UC01–UC07) trên database test T50.
// Chỉ chạy được khi qua cùng guard an toàn của T50 (NODE_ENV=test, DB dulich_t50_test trên 127.0.0.1).
require("dotenv").config();

const bcrypt = require("bcryptjs");
const { assertT50Environment, assertT50DatabaseConnection } = require("../../config/test-safety");
const { T48_ACCOUNTS, T48_EMAIL_PREFIX } = require("./t48-fixture-accounts");

const run = async () => {
  assertT50Environment();
  const db = require("../../config/db");
  try {
    await assertT50DatabaseConnection(db);

    const [[{ total }]] = await db.query(
      "SELECT COUNT(*) AS total FROM DIA_DIEM WHERE DD_TRANG_THAI = 'HOAT_DONG'",
    );
    if (Number(total) < 13) {
      throw new Error("Cần seed địa điểm trước: node --env-file=.env.test.local scripts/seed-db.js");
    }

    // Xóa tài khoản do lần chạy trước đăng ký qua UI (email t48-register-*) để UC01 chạy lại được.
    await db.execute("DELETE FROM NGUOI_DUNG WHERE ND_EMAIL LIKE ?", [`${T48_EMAIL_PREFIX}register-%`]);

    for (const account of Object.values(T48_ACCOUNTS)) {
      const passwordHash = await bcrypt.hash(account.password, 10);
      await db.execute(
        `INSERT INTO NGUOI_DUNG
           (ND_MA, ND_HO_TEN, ND_EMAIL, ND_MAT_KHAU_HASH, ND_VAI_TRO, ND_TRANG_THAI, ND_NGAY_TAO)
         VALUES (UUID(), ?, ?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE
           ND_HO_TEN = VALUES(ND_HO_TEN),
           ND_MAT_KHAU_HASH = VALUES(ND_MAT_KHAU_HASH),
           ND_VAI_TRO = VALUES(ND_VAI_TRO),
           ND_TRANG_THAI = VALUES(ND_TRANG_THAI)`,
        [account.name, account.email, passwordHash, account.role, account.status],
      );
    }
    console.log(`T48 fixture sẵn sàng: ${total} địa điểm hoạt động, ${Object.keys(T48_ACCOUNTS).length} tài khoản.`);
  } finally {
    await db.end().catch(() => {});
  }
};

run().catch((error) => {
  console.error("T48 fixture thất bại:", error.message);
  process.exitCode = 1;
});
