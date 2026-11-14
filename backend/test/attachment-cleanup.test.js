const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const {
  MAX_ATTACHMENTS_PER_REQUEST_LIMIT,
  MAX_ATTACHMENT_SIZE_MB,
  parseAttachmentConfig,
} = require("../config/upload");
const {
  cleanupOrphanAttachments,
  collectDatabaseAttachments,
  parseOlderThanHours,
} = require("../scripts/cleanup-orphan-attachments");
const { createAttachmentRepository } = require("../repositories/attachment.repository");
const { createAttachmentService } = require("../services/attachment.service");

const HOUR_MS = 60 * 60 * 1000;
const REFERENCED_NAME = "11111111-1111-4111-8111-111111111111.png";
const ORPHAN_OLD_NAME = "22222222-2222-4222-8222-222222222222.jpg";
const ORPHAN_RECENT_NAME = "33333333-3333-4333-8333-333333333333.pdf";
const MISSING_NAME = "44444444-4444-4444-8444-444444444444.png";
const pngBuffer = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("quota-test"),
]);

test("parseAttachmentConfig đọc env, dùng mặc định và chặn giá trị quá lớn", () => {
  assert.deepEqual(parseAttachmentConfig({}), {
    maxFileSizeBytes: 5 * 1024 * 1024,
    maxFileSizeMb: 5,
    maxAttachmentsPerRequest: 3,
  });
  assert.deepEqual(parseAttachmentConfig({
    MAX_ATTACHMENT_SIZE_MB: "2",
    MAX_ATTACHMENTS_PER_REQUEST: "5",
  }), {
    maxFileSizeBytes: 2 * 1024 * 1024,
    maxFileSizeMb: 2,
    maxAttachmentsPerRequest: 5,
  });

  for (const invalid of ["abc", "0", "-1", "1.5"]) {
    const config = parseAttachmentConfig({ MAX_ATTACHMENT_SIZE_MB: invalid });
    assert.equal(config.maxFileSizeMb, 5);
  }

  assert.equal(
    parseAttachmentConfig({ MAX_ATTACHMENT_SIZE_MB: "999" }).maxFileSizeMb,
    MAX_ATTACHMENT_SIZE_MB,
  );
  assert.equal(
    parseAttachmentConfig({ MAX_ATTACHMENTS_PER_REQUEST: "999" }).maxAttachmentsPerRequest,
    MAX_ATTACHMENTS_PER_REQUEST_LIMIT,
  );
});

test("repository dùng giới hạn tệp cấu hình được", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => calls.push("begin"),
    execute: async (sql) => {
      if (sql.includes("FROM YEU_CAU_HT")) return [[{ YCHT_MA: "support-1", ND_MA: "user-1" }]];
      if (sql.includes("COUNT(*)")) return [[{ total: 2 }]];
      throw new Error(`unexpected SQL: ${sql}`);
    },
    rollback: async () => calls.push("rollback"),
    commit: async () => calls.push("commit"),
    release: () => calls.push("release"),
  };
  const repository = createAttachmentRepository(
    { getConnection: async () => connection },
    { maxAttachmentsPerRequest: 2 },
  );

  const result = await repository.createWithLimit({
    userId: "user-1",
    supportRequestId: "support-1",
    originalName: "photo.png",
    storedName: REFERENCED_NAME,
    mimeType: "image/png",
    size: 10,
  });

  assert.equal(result.reason, "limit");
  assert.equal(calls.includes("rollback"), true);
  assert.equal(calls.includes("commit"), false);
  assert.equal(calls.includes("release"), true);
});

test("service từ chối upload khi đạt giới hạn cấu hình và không ghi tệp", async () => {
  let saveCalls = 0;
  const service = createAttachmentService({
    supportRepository: {
      findById: async () => ({ YCHT_MA: "support-1", ND_MA: "user-1" }),
    },
    attachmentRepository: {
      countBySupportRequestId: async () => 2,
      createWithLimit: async () => {
        throw new Error("không được gọi khi đã đạt giới hạn");
      },
    },
    storage: {
      save: async () => {
        saveCalls += 1;
        return { storedName: REFERENCED_NAME };
      },
      remove: async () => {},
    },
    maxAttachmentsPerRequest: 2,
  });

  await assert.rejects(
    service.upload("user-1", "support-1", { buffer: pngBuffer, originalname: "photo.png" }),
    (error) => error.statusCode === 409
      && error.code === "ATTACHMENT_LIMIT_EXCEEDED"
      && error.message.includes("tối đa 2 tệp"),
  );
  assert.equal(saveCalls, 0);
});

test("collectDatabaseAttachments gom tên tệp tham chiếu từ DB", async () => {
  const database = {
    async query(sql) {
      assert.match(sql, /FROM TEP_DINH_KEM/);
      return [[
        { TEP_MA: "a1", TEP_DUONG_DAN: REFERENCED_NAME },
        { TEP_MA: "a2", TEP_DUONG_DAN: null },
        { TEP_MA: "a3", TEP_DUONG_DAN: ORPHAN_OLD_NAME },
      ]];
    },
  };

  const result = await collectDatabaseAttachments(database);

  assert.deepEqual([...result.referencedNames], [REFERENCED_NAME, ORPHAN_OLD_NAME]);
  assert.equal(result.rows.length, 3);
});

test("cleanupOrphanAttachments dry-run chỉ báo cáo, không xóa tệp", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mekong-orphan-dry-"));
  const now = Date.now();
  const oldDate = new Date(now - 48 * HOUR_MS);
  const recentDate = new Date(now - 1 * HOUR_MS);

  try {
    await fs.writeFile(path.join(directory, REFERENCED_NAME), "referenced");
    await fs.writeFile(path.join(directory, ORPHAN_OLD_NAME), "orphan-old");
    await fs.writeFile(path.join(directory, ORPHAN_RECENT_NAME), "orphan-recent");
    await fs.writeFile(path.join(directory, "note.txt"), "ignore-me");
    await fs.utimes(path.join(directory, ORPHAN_OLD_NAME), oldDate, oldDate);
    await fs.utimes(path.join(directory, ORPHAN_RECENT_NAME), recentDate, recentDate);
    await fs.mkdir(path.join(directory, "nested"));

    const result = await cleanupOrphanAttachments({
      uploadDirectory: directory,
      attachments: [
        { TEP_MA: "a1", TEP_DUONG_DAN: REFERENCED_NAME },
        { TEP_MA: "a2", TEP_DUONG_DAN: MISSING_NAME },
      ],
      olderThanMs: 24 * HOUR_MS,
      now,
      dryRun: true,
    });

    assert.deepEqual(result.orphanFiles, [ORPHAN_OLD_NAME]);
    assert.deepEqual(result.recentFiles, [ORPHAN_RECENT_NAME]);
    assert.equal(result.ignoredFiles.includes("note.txt"), true);
    assert.equal(result.ignoredFiles.includes("nested"), true);
    assert.deepEqual(result.deletedFiles, []);
    assert.deepEqual(result.missingDatabaseFiles, [{ id: "a2", storedName: MISSING_NAME }]);
    assert.equal(result.dryRun, true);
    assert.equal(result.olderThanHours, 24);
    await assert.doesNotReject(fs.access(path.join(directory, ORPHAN_OLD_NAME)));
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("cleanupOrphanAttachments --apply xóa tệp mồ côi cũ, giữ tệp còn dùng", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mekong-orphan-apply-"));
  const now = Date.now();
  const oldDate = new Date(now - 72 * HOUR_MS);

  try {
    await fs.writeFile(path.join(directory, REFERENCED_NAME), "keep");
    await fs.writeFile(path.join(directory, ORPHAN_OLD_NAME), "delete");
    await fs.utimes(path.join(directory, ORPHAN_OLD_NAME), oldDate, oldDate);

    const result = await cleanupOrphanAttachments({
      uploadDirectory: directory,
      referencedNames: new Set([REFERENCED_NAME]),
      olderThanMs: 24 * HOUR_MS,
      now,
      dryRun: false,
    });

    assert.deepEqual(result.deletedFiles, [ORPHAN_OLD_NAME]);
    const remaining = await fs.readdir(directory);
    assert.deepEqual(remaining, [REFERENCED_NAME]);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("cleanupOrphanAttachments bỏ qua thư mục chưa tồn tại", async () => {
  const result = await cleanupOrphanAttachments({
    uploadDirectory: path.join(os.tmpdir(), `mekong-khong-ton-tai-${Date.now()}`),
    dryRun: true,
  });

  assert.deepEqual(result.orphanFiles, []);
  assert.equal(result.scannedFiles, 0);
});

test("parseOlderThanHours đọc tham số dòng lệnh an toàn", () => {
  assert.equal(parseOlderThanHours([]), 24);
  assert.equal(parseOlderThanHours(["--older-than-hours=6"]), 6);
  assert.equal(parseOlderThanHours(["--older-than-hours=0"]), 0);
  assert.equal(parseOlderThanHours(["--older-than-hours=abc"]), 24);
  assert.equal(parseOlderThanHours(["--older-than-hours=-2"]), 24);
});