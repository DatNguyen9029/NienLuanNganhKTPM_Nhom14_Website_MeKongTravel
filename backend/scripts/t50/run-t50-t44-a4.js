const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
require("dotenv").config();

const db = require("../../config/db");
const {
  assertT50Environment,
  assertT50DatabaseConnection,
  assertT50UploadPathSafety,
} = require("../../config/test-safety");
const {
  assertRunId,
  decryptLocalCredentials,
  getRunPaths,
  readJson,
} = require("./t50-run-files");

const RUN_ID = "t50-20261103t065352z-e392ef26";
const BASE_URL = "http://127.0.0.1:3001";
const MODES = new Set(["negative", "title-min", "content-min", "max", "upload-5mib", "verify-existing"]);

const getOptions = () => {
  const values = Object.fromEntries(process.argv.slice(2).map((item) => {
    const [key, ...rest] = item.split("=");
    return [key, rest.join("=")];
  }));
  const runId = assertRunId(values["--run-id"]);
  const mode = values["--mode"];
  if (runId !== RUN_ID || !MODES.has(mode)) throw new Error("Invalid A4 RUN_ID or mode");
  return { runId, mode };
};

const readBody = async (response) => {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return { nonJsonBody: true }; }
};

const sha256 = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

const snapshotFiles = async (uploadDirectory) => {
  const entries = await fs.readdir(uploadDirectory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) throw new Error("Unexpected non-file upload entry");
    const absolutePath = path.join(uploadDirectory, entry.name);
    const stats = await fs.lstat(absolutePath);
    if (stats.isSymbolicLink()) throw new Error("Upload entry must not be a symbolic link");
    const buffer = await fs.readFile(absolutePath);
    files.push({ name: entry.name, size: buffer.length, sha256: sha256(buffer) });
  }
  return files.sort((left, right) => left.name.localeCompare(right.name));
};

const snapshotDatabase = async () => {
  const [rows] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM NGUOI_DUNG) AS accounts,
      (SELECT COUNT(*) FROM YEU_CAU_HT) AS supports,
      (SELECT COUNT(*) FROM TEP_DINH_KEM) AS attachments,
      (SELECT COUNT(*) FROM LICH_SU_HT) AS histories
  `);
  return Object.fromEntries(Object.entries(rows[0]).map(([key, value]) => [key, Number(value)]));
};

const exactIds = async (manifest) => {
  const [supports] = await db.query("SELECT YCHT_MA, ND_MA FROM YEU_CAU_HT ORDER BY YCHT_MA");
  const [attachments] = await db.query("SELECT TEP_MA, YCHT_MA FROM TEP_DINH_KEM ORDER BY TEP_MA");
  const [histories] = await db.query("SELECT LSHT_MA, YCHT_MA FROM LICH_SU_HT ORDER BY LSHT_MA");
  const compare = (actual, expected, label) => {
    const left = [...actual].sort();
    const right = [...expected].sort();
    if (JSON.stringify(left) !== JSON.stringify(right)) throw new Error(`${label} does not match manifest`);
  };
  compare(supports.map((row) => row.YCHT_MA), manifest.supportRequestIds, "Support IDs");
  compare(attachments.map((row) => row.TEP_MA), manifest.attachmentIds, "Attachment IDs");
  compare(histories.map((row) => row.LSHT_MA), manifest.historyIds, "History IDs");
  if (supports.some((row) => row.ND_MA !== manifest.accounts.user.id)) {
    throw new Error("A support is not owned by the fixture USER");
  }
  return { supports, attachments, histories };
};

const verifyPhysicalMapping = async (uploadDirectory) => {
  const [rows] = await db.query(
    `SELECT TEP_MA, TEP_DUONG_DAN, TEP_DUNG_LUONG, TEP_LOAI_MIME, YCHT_MA
       FROM TEP_DINH_KEM ORDER BY TEP_MA`,
  );
  const files = await snapshotFiles(uploadDirectory);
  const fileByName = new Map(files.map((file) => [file.name, file]));
  if (rows.length !== files.length) throw new Error("DB/file attachment counts differ");
  for (const row of rows) {
    if (path.basename(row.TEP_DUONG_DAN) !== row.TEP_DUONG_DAN) {
      throw new Error("Unsafe stored file name in DB");
    }
    const file = fileByName.get(row.TEP_DUONG_DAN);
    if (!file || file.size !== Number(row.TEP_DUNG_LUONG)) {
      throw new Error("Attachment metadata does not match its physical file");
    }
  }
  return {
    attachmentCount: rows.length,
    mimeCounts: Object.fromEntries([...new Set(rows.map((row) => row.TEP_LOAI_MIME))]
      .map((mime) => [mime, rows.filter((row) => row.TEP_LOAI_MIME === mime).length])),
    aggregateSha256: sha256(Buffer.from(files.map((file) => `${file.name}:${file.size}:${file.sha256}`).join("\n"))),
  };
};

const login = async (credentials, expected) => {
  const response = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: credentials.email, matKhau: credentials.password }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await readBody(response);
  if (response.status !== 200 || body?.data?.user?.ND_MA !== expected.id || !body?.data?.accessToken) {
    throw new Error("Fixture USER login failed");
  }
  return body.data.accessToken;
};

const postSupport = async (token, body) => {
  const response = await fetch(`${BASE_URL}/api/support`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  return { response, body: await readBody(response) };
};

const postAttachment = async (token, supportId, buffer, fileName, mimeType) => {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mimeType }), fileName);
  const response = await fetch(`${BASE_URL}/api/support/${encodeURIComponent(supportId)}/attachments`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
    signal: AbortSignal.timeout(45_000),
  });
  return { response, body: await readBody(response) };
};

const assertRejected = ({ id, result, status, code }) => {
  const actualCode = result.body?.error?.code;
  if (result.response.status !== status || actualCode !== code) {
    const createdId = result.body?.data?.supportRequest?.YCHT_MA || result.body?.data?.attachment?.TEP_MA;
    throw new Error(`${id} unexpected ${result.response.status}/${actualCode || "NO_CODE"}${createdId ? `; created=${createdId}` : ""}`);
  }
  return { id, status: result.response.status, code: actualCode, result: "PASS" };
};

const createBoundarySupport = async (token, mode, expectedUserId) => {
  const definitions = {
    "title-min": { tieuDe: " 12345 ", noiDung: `[T50 ${RUN_ID}] A4 title-min Backend trim evidence.` },
    "content-min": { tieuDe: `[T50 ${RUN_ID}] A4 content-min`, noiDung: " 1234567890 " },
    max: {
      tieuDe: (`[T50 ${RUN_ID}] A4 MAX ` + "T".repeat(200)).slice(0, 200),
      noiDung: (`[T50 ${RUN_ID}] A4 MAX CONTENT ` + "N".repeat(1000)).slice(0, 1000),
    },
  };
  const request = definitions[mode];
  const result = await postSupport(token, request);
  const support = result.body?.data?.supportRequest;
  if (result.response.status !== 201 || !support?.YCHT_MA) {
    throw new Error(`${mode} was not accepted: ${result.response.status}/${result.body?.error?.code || "NO_CODE"}`);
  }
  const [rows] = await db.execute(
    `SELECT YCHT_MA, ND_MA, YCHT_TIEU_DE, YCHT_NOI_DUNG, YCHT_TRANG_THAI
       FROM YEU_CAU_HT WHERE YCHT_MA = ?`,
    [support.YCHT_MA],
  );
  const row = rows[0];
  const expectedTitle = request.tieuDe.trim();
  const expectedContent = request.noiDung.trim();
  if (!row || row.ND_MA !== expectedUserId || row.YCHT_TIEU_DE !== expectedTitle
      || row.YCHT_NOI_DUNG !== expectedContent || row.YCHT_TRANG_THAI !== "CHO_XU_LY") {
    throw new Error(`${mode} DB verification failed; created=${support.YCHT_MA}`);
  }
  return {
    mode,
    status: result.response.status,
    supportId: support.YCHT_MA,
    storedTitleLength: row.YCHT_TIEU_DE.length,
    storedContentLength: row.YCHT_NOI_DUNG.length,
    initialStatus: row.YCHT_TRANG_THAI,
  };
};

const uploadExactLimit = async (token, manifest, uploadDirectory) => {
  const placeholders = manifest.supportRequestIds.map(() => "?").join(",");
  const [targets] = await db.execute(
    `SELECT request.YCHT_MA, COUNT(attachment.TEP_MA) AS attachment_count
       FROM YEU_CAU_HT request
       LEFT JOIN TEP_DINH_KEM attachment ON attachment.YCHT_MA = request.YCHT_MA
      WHERE request.YCHT_MA IN (${placeholders})
      GROUP BY request.YCHT_MA
      HAVING COUNT(attachment.TEP_MA) = 0
      ORDER BY request.YCHT_MA`,
    manifest.supportRequestIds,
  );
  const target = targets[0]?.YCHT_MA;
  if (!target) throw new Error("No manifest support without attachments is available");
  const buffer = Buffer.alloc(5 * 1024 * 1024, 0x20);
  Buffer.from("%PDF-1.7\n").copy(buffer);
  const result = await postAttachment(token, target, buffer, "t50-a4-exact-5mib.pdf", "image/jpeg");
  const attachment = result.body?.data?.attachment;
  if (result.response.status !== 201 || !attachment?.TEP_MA) {
    throw new Error(`Exact 5 MiB upload failed: ${result.response.status}/${result.body?.error?.code || "NO_CODE"}`);
  }
  const [rows] = await db.execute(
    `SELECT TEP_MA, TEP_DUONG_DAN, TEP_LOAI_MIME, TEP_DUNG_LUONG, YCHT_MA
       FROM TEP_DINH_KEM WHERE TEP_MA = ?`,
    [attachment.TEP_MA],
  );
  const row = rows[0];
  if (!row || row.YCHT_MA !== target || row.TEP_LOAI_MIME !== "application/pdf"
      || Number(row.TEP_DUNG_LUONG) !== buffer.length || path.basename(row.TEP_DUONG_DAN) !== row.TEP_DUONG_DAN) {
    throw new Error(`Exact 5 MiB metadata verification failed; created=${attachment.TEP_MA}`);
  }
  const physical = await fs.readFile(path.join(uploadDirectory, row.TEP_DUONG_DAN));
  if (physical.length !== buffer.length || sha256(physical) !== sha256(buffer)) {
    throw new Error(`Exact 5 MiB physical verification failed; created=${attachment.TEP_MA}`);
  }
  return {
    mode: "upload-5mib",
    status: result.response.status,
    supportId: target,
    attachmentId: attachment.TEP_MA,
    bytes: buffer.length,
    detectedMimeType: row.TEP_LOAI_MIME,
    clientMimeIgnored: row.TEP_LOAI_MIME !== "image/jpeg",
    sha256: sha256(buffer),
  };
};

const runNegative = async (token, manifest, uploadDirectory) => {
  const beforeDb = await snapshotDatabase();
  const beforeFiles = await snapshotFiles(uploadDirectory);
  const placeholders = manifest.supportRequestIds.map(() => "?").join(",");
  const [targets] = await db.execute(
    `SELECT request.YCHT_MA
       FROM YEU_CAU_HT request
       LEFT JOIN TEP_DINH_KEM attachment ON attachment.YCHT_MA = request.YCHT_MA
      WHERE request.YCHT_MA IN (${placeholders})
      GROUP BY request.YCHT_MA
      HAVING COUNT(attachment.TEP_MA) < 3
      ORDER BY request.YCHT_MA`,
    manifest.supportRequestIds,
  );
  const target = targets[0]?.YCHT_MA;
  if (!target) throw new Error("No manifest support below the attachment limit is available");
  const checks = [];
  const cases = [
    ["TITLE-WHITESPACE", { tieuDe: "   ", noiDung: "Valid support content." }],
    ["TITLE-TRIM-TO-4", { tieuDe: " abcd ", noiDung: "Valid support content." }],
    ["CONTENT-WHITESPACE", { tieuDe: "Valid title", noiDung: " \t\n " }],
    ["CONTENT-TRIM-TO-9", { tieuDe: "Valid title", noiDung: " 123456789 " }],
  ];
  for (const [id, body] of cases) {
    checks.push(assertRejected({
      id: `T50-44-A4-${id}`,
      result: await postSupport(token, body),
      status: 400,
      code: "VALIDATION_ERROR",
    }));
  }
  checks.push(assertRejected({
    id: "T50-44-A4-FAKE-PDF",
    result: await postAttachment(token, target, Buffer.from("not a pdf"), "fake.pdf", "application/pdf"),
    status: 400,
    code: "ATTACHMENT_TYPE_INVALID",
  }));
  checks.push(assertRejected({
    id: "T50-44-A4-FAKE-JPG",
    result: await postAttachment(token, target, Buffer.from("not a jpeg"), "fake.jpg", "image/jpeg"),
    status: 400,
    code: "ATTACHMENT_TYPE_INVALID",
  }));
  const over = Buffer.alloc((5 * 1024 * 1024) + 1, 0x20);
  Buffer.from("%PDF-1.7\n").copy(over);
  checks.push(assertRejected({
    id: "T50-44-A4-5MIB-PLUS-1",
    result: await postAttachment(token, target, over, "over.pdf", "application/pdf"),
    status: 413,
    code: "ATTACHMENT_TOO_LARGE",
  }));
  const afterDb = await snapshotDatabase();
  const afterFiles = await snapshotFiles(uploadDirectory);
  if (JSON.stringify(beforeDb) !== JSON.stringify(afterDb)
      || JSON.stringify(beforeFiles) !== JSON.stringify(afterFiles)) {
    throw new Error("A rejected A4 request changed DB or upload files");
  }
  return { mode: "negative", checks, beforeDb, afterDb, physicalFiles: afterFiles.length, unchanged: true };
};

const run = async () => {
  const { runId, mode } = getOptions();
  if (Number(process.env.PORT) !== 3001) throw new Error("A4 requires Backend test port 3001");
  const environment = assertT50Environment();
  const uploadDirectory = await assertT50UploadPathSafety({ requireLeaf: true });
  const databaseName = await assertT50DatabaseConnection(db);
  const { manifestPath, credentialPath } = getRunPaths(runId);
  const [manifest, encrypted] = await Promise.all([readJson(manifestPath), readJson(credentialPath)]);
  const credentials = decryptLocalCredentials(encrypted);
  if (manifest.runId !== runId || manifest.databaseName !== databaseName
      || manifest.cleanup?.status !== "ACTIVE" || manifest.pendingOutsider
      || credentials.runId !== runId || !manifest.accounts?.outsider) {
    throw new Error("A4 manifest, credentials, outsider, or cleanup status mismatch");
  }
  await exactIds(manifest);
  const health = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(10_000) });
  if (health.status !== 200) throw new Error("Backend test health check failed");
  const token = await login(credentials.user, manifest.accounts.user);
  let result;
  if (mode === "negative") result = await runNegative(token, manifest, uploadDirectory);
  else if (["title-min", "content-min", "max"].includes(mode)) {
    result = await createBoundarySupport(token, mode, manifest.accounts.user.id);
  }
  else if (mode === "upload-5mib") result = await uploadExactLimit(token, manifest, uploadDirectory);
  else result = { mode, ...(await verifyPhysicalMapping(uploadDirectory)) };
  console.log(JSON.stringify({ runId, databaseName, result }, null, 2));
};

run().catch((error) => {
  console.error("T50 T44 A4 aborted:", error.message);
  process.exitCode = 1;
}).finally(async () => db.end());
