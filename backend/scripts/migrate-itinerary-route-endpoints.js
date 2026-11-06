const mysql = require("mysql2/promise");
require("dotenv").config();

const columnDefinitions = {
  LT_DIEM_XUAT_PHAT_TT_MA: "VARCHAR(36) NULL",
  LT_DIEM_KET_THUC_TT_MA: "VARCHAR(36) NULL",
  LT_GIO_KHOI_HANH: "TIME NULL",
  LT_GIO_VE_MUON_NHAT: "TIME NULL",
};

const indexDefinitions = {
  IDX_LT_DIEM_XUAT_PHAT: "(LT_DIEM_XUAT_PHAT_TT_MA)",
  IDX_LT_DIEM_KET_THUC: "(LT_DIEM_KET_THUC_TT_MA)",
};

const foreignKeyDefinitions = {
  FK_LT_DIEM_XUAT_PHAT_TT: "FOREIGN KEY (LT_DIEM_XUAT_PHAT_TT_MA) REFERENCES TINH_THANH(TT_MA) ON DELETE SET NULL",
  FK_LT_DIEM_KET_THUC_TT: "FOREIGN KEY (LT_DIEM_KET_THUC_TT_MA) REFERENCES TINH_THANH(TT_MA) ON DELETE SET NULL",
};

const hasColumn = async (connection, columnName) => {
  const [rows] = await connection.query(
    `SELECT 1
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'LICH_TRINH'
       AND COLUMN_NAME = ?
     LIMIT 1`,
    [columnName],
  );
  return rows.length > 0;
};

const hasIndex = async (connection, indexName) => {
  const [rows] = await connection.query(
    `SELECT 1
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'LICH_TRINH'
       AND INDEX_NAME = ?
     LIMIT 1`,
    [indexName],
  );
  return rows.length > 0;
};

const hasForeignKey = async (connection, constraintName) => {
  const [rows] = await connection.query(
    `SELECT 1
     FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = DATABASE()
       AND TABLE_NAME = 'LICH_TRINH'
       AND CONSTRAINT_NAME = ?
       AND CONSTRAINT_TYPE = 'FOREIGN KEY'
     LIMIT 1`,
    [constraintName],
  );
  return rows.length > 0;
};

const migrateItineraryRouteEndpoints = async (connection) => {
  for (const [columnName, definition] of Object.entries(columnDefinitions)) {
    if (!(await hasColumn(connection, columnName))) {
      await connection.query(`ALTER TABLE LICH_TRINH ADD COLUMN ${columnName} ${definition}`);
    }
  }

  for (const [indexName, definition] of Object.entries(indexDefinitions)) {
    if (!(await hasIndex(connection, indexName))) {
      await connection.query(`ALTER TABLE LICH_TRINH ADD INDEX ${indexName} ${definition}`);
    }
  }

  for (const [constraintName, definition] of Object.entries(foreignKeyDefinitions)) {
    if (!(await hasForeignKey(connection, constraintName))) {
      await connection.query(`ALTER TABLE LICH_TRINH ADD CONSTRAINT ${constraintName} ${definition}`);
    }
  }
};

const run = async () => {
  const dbName = process.env.DB_NAME || "dulich_dbsc";
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: dbName,
  });

  try {
    await migrateItineraryRouteEndpoints(connection);
    console.log(`✅ Đã cập nhật cột tuyến đường cho database ${dbName}`);
  } finally {
    await connection.end();
  }
};

if (require.main === module) {
  run().catch((error) => {
    console.error("❌ Cập nhật cột tuyến đường thất bại:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { migrateItineraryRouteEndpoints };
