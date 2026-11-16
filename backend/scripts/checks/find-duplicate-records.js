#!/usr/bin/env node
// Kiểm tra chỉ đọc dữ liệu trùng tên trước khi áp dụng unique index.
// Không tự đổi tên, gộp hay xóa bản ghi: Admin phải xử lý thủ công.
//
// Cách dùng:
//   node scripts/checks/find-duplicate-records.js
//   node scripts/checks/find-duplicate-records.js --json
//
// Mã thoát 1 khi còn bản ghi trùng để dùng được trong CI/preflight.

const mysql = require("mysql2/promise");
require("dotenv").config();

const DUPLICATE_QUERIES = {
  destinations: `
    SELECT dd.TT_MA, tt.TT_TEN, dd.DD_TEN, COUNT(*) AS SO_LUONG
      FROM DIA_DIEM dd
      JOIN TINH_THANH tt ON tt.TT_MA = dd.TT_MA
     GROUP BY dd.TT_MA, tt.TT_TEN, dd.DD_TEN
    HAVING COUNT(*) > 1
     ORDER BY tt.TT_TEN ASC, dd.DD_TEN ASC
  `,
  itineraries: `
    SELECT lt.ND_MA, nd.ND_EMAIL, lt.LT_TEN, COUNT(*) AS SO_LUONG
      FROM LICH_TRINH lt
      JOIN NGUOI_DUNG nd ON nd.ND_MA = lt.ND_MA
     GROUP BY lt.ND_MA, nd.ND_EMAIL, lt.LT_TEN
    HAVING COUNT(*) > 1
     ORDER BY nd.ND_EMAIL ASC, lt.LT_TEN ASC
  `,
};

const loadIds = async (connection, table, keyColumns, idColumn, group) => {
  const where = keyColumns.map((column) => `${column} = ?`).join(" AND ");
  const params = keyColumns.map((column) => group[column]);
  const [rows] = await connection.execute(
    `SELECT ${idColumn} FROM ${table} WHERE ${where} ORDER BY ${idColumn} ASC`,
    params,
  );
  return rows.map((row) => row[idColumn]);
};

const findDuplicateRecords = async (connection) => {
  const [destinationRows] = await connection.query(DUPLICATE_QUERIES.destinations);
  const destinations = [];
  for (const row of destinationRows) {
    destinations.push({
      type: "destination",
      provinceId: row.TT_MA,
      provinceName: row.TT_TEN,
      name: row.DD_TEN,
      count: Number(row.SO_LUONG),
      ids: await loadIds(connection, "DIA_DIEM", ["TT_MA", "DD_TEN"], "DD_MA", row),
    });
  }

  const [itineraryRows] = await connection.query(DUPLICATE_QUERIES.itineraries);
  const itineraries = [];
  for (const row of itineraryRows) {
    itineraries.push({
      type: "itinerary",
      userId: row.ND_MA,
      userEmail: row.ND_EMAIL,
      name: row.LT_TEN,
      count: Number(row.SO_LUONG),
      ids: await loadIds(connection, "LICH_TRINH", ["ND_MA", "LT_TEN"], "LT_MA", row),
    });
  }

  return { destinations, itineraries };
};

const formatDuplicateReport = ({ destinations, itineraries }) => {
  const lines = [];
  if (destinations.length > 0) {
    lines.push(`Địa điểm trùng tên trong cùng khu vực (${destinations.length} nhóm):`);
    for (const item of destinations) {
      lines.push(`- "${item.name}" · ${item.provinceName}: ${item.count} bản ghi (${item.ids.join(", ")})`);
    }
  }
  if (itineraries.length > 0) {
    if (lines.length > 0) lines.push("");
    lines.push(`Lịch trình trùng tên trong cùng tài khoản (${itineraries.length} nhóm):`);
    for (const item of itineraries) {
      lines.push(`- "${item.name}" · ${item.userEmail}: ${item.count} bản ghi (${item.ids.join(", ")})`);
    }
  }
  return lines.join("\n");
};

const countDuplicates = ({ destinations, itineraries }) => destinations.length + itineraries.length;

const run = async () => {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "dulich_dbsc",
    connectTimeout: 5000,
  });

  try {
    const duplicates = await findDuplicateRecords(connection);
    const total = countDuplicates(duplicates);
    if (process.argv.includes("--json")) {
      console.log(JSON.stringify(duplicates, null, 2));
    } else if (total === 0) {
      console.log("✅ Không phát hiện bản ghi trùng tên. Có thể chạy migration 002.");
    } else {
      console.log(formatDuplicateReport(duplicates));
      console.log("");
      console.log("⚠️  Hãy đổi tên hoặc xóa thủ công từng bản ghi trên rồi chạy lại. Script này không sửa dữ liệu.");
    }
    if (total > 0) process.exitCode = 1;
  } finally {
    await connection.end();
  }
};

if (require.main === module) {
  run().catch((error) => {
    console.error("❌ Không kiểm tra được bản ghi trùng:", error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  DUPLICATE_QUERIES,
  countDuplicates,
  findDuplicateRecords,
  formatDuplicateReport,
};
