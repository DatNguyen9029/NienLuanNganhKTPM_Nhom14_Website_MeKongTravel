const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { createAttachmentRepository } = require("../repositories/attachment.repository");
const { createAttachmentService } = require("../services/attachment.service");
const { createAttachmentStorage } = require("../utils/attachment-storage");

const pngBuffer = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("test-image"),
]);

const ownedSupportRequest = {
  YCHT_MA: "support-1",
  ND_MA: "user-1",
};

const databaseAttachment = {
  TEP_MA: "attachment-1",
  TEP_TEN: "photo.png",
  TEP_DUONG_DAN: "random-name.png",
  TEP_LOAI_MIME: "image/png",
  TEP_DUNG_LUONG: pngBuffer.length,
  TEP_NGAY_TAI_LEN: "2026-10-25 12:00:00",
  YCHT_MA: "support-1",
};

const createService = ({
  supportRequest = ownedSupportRequest,
  count = 0,
  createResult = { attachment: databaseAttachment },
  storage,
} = {}) => {
  const savedFiles = [];
  const removedFiles = [];
  const selectedStorage = storage || {
    save: async (buffer, extension) => {
      savedFiles.push({ buffer, extension });
      return { storedName: `random-name${extension}` };
    },
    remove: async (storedName) => removedFiles.push(storedName),
  };

  return {
    savedFiles,
    removedFiles,
    service: createAttachmentService({
      supportRepository: { findById: async () => supportRequest },
      attachmentRepository: {
        countBySupportRequestId: async () => count,
        createWithLimit: async () => createResult,
      },
      storage: selectedStorage,
    }),
  };
};

test("T10 upload PNG hop le, khong tin MIME client va khong lo duong dan", async () => {
  let createArgs;
  const storage = {
    save: async (buffer, extension) => {
      assert.equal(buffer, pngBuffer);
      assert.equal(extension, ".png");
      return { storedName: "random-name.png" };
    },
    remove: async () => {},
  };
  const service = createAttachmentService({
    supportRepository: { findById: async () => ownedSupportRequest },
    attachmentRepository: {
      countBySupportRequestId: async () => 0,
      createWithLimit: async (args) => {
        createArgs = args;
        return { attachment: databaseAttachment };
      },
    },
    storage,
  });

  const attachment = await service.upload("user-1", "support-1", {
    buffer: pngBuffer,
    originalname: "../../photo.png",
    mimetype: "application/x-msdownload",
  });

  assert.equal(createArgs.originalName, "photo.png");
  assert.equal(createArgs.storedName, "random-name.png");
  assert.equal(createArgs.mimeType, "image/png");
  assert.equal(createArgs.userId, "user-1");
  assert.equal("TEP_DUONG_DAN" in attachment, false);
});

test("T10 tu choi file sai magic bytes", async () => {
  const context = createService();

  await assert.rejects(
    context.service.upload("user-1", "support-1", {
      buffer: Buffer.from("not-a-real-pdf"),
      originalname: "fake.pdf",
      mimetype: "application/pdf",
    }),
    (error) => error.statusCode === 400 && error.code === "ATTACHMENT_TYPE_INVALID",
  );
  assert.equal(context.savedFiles.length, 0);
});

test("T10 tu choi khi yeu cau da co 3 file", async () => {
  const context = createService({ count: 3 });

  await assert.rejects(
    context.service.upload("user-1", "support-1", {
      buffer: pngBuffer,
      originalname: "photo.png",
    }),
    (error) => error.statusCode === 409 && error.code === "ATTACHMENT_LIMIT_EXCEEDED",
  );
  assert.equal(context.savedFiles.length, 0);
});

test("T10 tu choi user khong so huu yeu cau", async () => {
  const context = createService({
    supportRequest: { ...ownedSupportRequest, ND_MA: "other-user" },
  });

  await assert.rejects(
    context.service.upload("user-1", "support-1", { buffer: pngBuffer, originalname: "photo.png" }),
    (error) => error.statusCode === 403 && error.code === "SUPPORT_REQUEST_FORBIDDEN",
  );
  assert.equal(context.savedFiles.length, 0);
});

test("T10 tra RESOURCE_NOT_FOUND khi yeu cau khong ton tai", async () => {
  const context = createService({ supportRequest: null });

  await assert.rejects(
    context.service.upload("user-1", "missing-support", { buffer: pngBuffer, originalname: "photo.png" }),
    (error) => error.statusCode === 404 && error.code === "RESOURCE_NOT_FOUND",
  );
  assert.equal(context.savedFiles.length, 0);
});

test("T10 xoa file vat ly neu database that bai", async () => {
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "mekong-attachment-test-"));
  const storage = createAttachmentStorage(temporaryDirectory);
  const service = createAttachmentService({
    supportRepository: { findById: async () => ownedSupportRequest },
    attachmentRepository: {
      countBySupportRequestId: async () => 0,
      createWithLimit: async () => {
        throw new Error("simulated database failure");
      },
    },
    storage,
  });

  try {
    await assert.rejects(
      service.upload("user-1", "support-1", { buffer: pngBuffer, originalname: "photo.png" }),
      /simulated database failure/,
    );
    assert.deepEqual(await fs.readdir(temporaryDirectory), []);
  } finally {
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test("T10 xoa file neu transaction phat hien vuot gioi han do upload dong thoi", async () => {
  const context = createService({ createResult: { reason: "limit" } });

  await assert.rejects(
    context.service.upload("user-1", "support-1", { buffer: pngBuffer, originalname: "photo.png" }),
    (error) => error.statusCode === 409 && error.code === "ATTACHMENT_LIMIT_EXCEEDED",
  );
  assert.equal(context.savedFiles.length, 1);
  assert.deepEqual(context.removedFiles, ["random-name.png"]);
});

test("T10 transaction dung parameterized SQL va khoa gioi han file", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => calls.push({ method: "begin" }),
    execute: async (sql, params) => {
      calls.push({ method: "execute", sql, params });
      const executeCalls = calls.filter((call) => call.method === "execute").length;
      if (executeCalls === 1) return [[ownedSupportRequest]];
      if (executeCalls === 2) return [[{ total: 0 }]];
      if (executeCalls === 3) return [{ affectedRows: 1 }];
      return [[databaseAttachment]];
    },
    commit: async () => calls.push({ method: "commit" }),
    rollback: async () => calls.push({ method: "rollback" }),
    release: () => calls.push({ method: "release" }),
  };
  const repository = createAttachmentRepository({ getConnection: async () => connection });

  const result = await repository.createWithLimit({
    userId: "user-1",
    supportRequestId: "support-1",
    originalName: "photo.png",
    storedName: "random-name.png",
    mimeType: "image/png",
    size: pngBuffer.length,
  });

  const sqlCalls = calls.filter((call) => call.method === "execute");
  assert.deepEqual(sqlCalls[0].params, ["support-1"]);
  assert.ok(sqlCalls[0].sql.includes("FOR UPDATE"));
  assert.deepEqual(sqlCalls[1].params, ["support-1"]);
  assert.deepEqual(sqlCalls[2].params.slice(1), [
    "photo.png",
    "random-name.png",
    "image/png",
    pngBuffer.length,
    "support-1",
  ]);
  assert.equal(sqlCalls[2].sql.includes("random-name.png"), false);
  assert.equal(result.attachment.TEP_MA, "attachment-1");
  assert.ok(calls.some((call) => call.method === "commit"));
  assert.ok(calls.some((call) => call.method === "release"));
});

test("T11 chi Admin hoac User so huu duoc tai file", async () => {
  const fileBuffer = Buffer.from("%PDF-test", "ascii");
  const service = createAttachmentService({
    attachmentRepository: {
      findForDownload: async () => ({
        ...databaseAttachment,
        TEP_TEN: "document.pdf",
        TEP_DUONG_DAN: "00000000-0000-4000-8000-000000000001.pdf",
        TEP_LOAI_MIME: "application/pdf",
        OWNER_ID: "user-1",
      }),
    },
    supportRepository: {},
    storage: { read: async () => fileBuffer },
  });

  const adminDownload = await service.download({ sub: "admin-1", role: "ADMIN" }, "attachment-1");
  assert.equal(adminDownload.buffer, fileBuffer);
  assert.equal(adminDownload.fileName, "document.pdf");

  const ownerDownload = await service.download({ sub: "user-1", role: "USER" }, "attachment-1");
  assert.equal(ownerDownload.buffer, fileBuffer);

  await assert.rejects(
    service.download({ sub: "other-user", role: "USER" }, "attachment-1"),
    (error) => error.statusCode === 403 && error.code === "ATTACHMENT_FORBIDDEN",
  );
});

test("T11 không biến lỗi lưu trữ ngoài dự kiến thành lỗi không tìm thấy", async () => {
  const storageError = Object.assign(new Error("storage unavailable"), { code: "EACCES" });
  const service = createAttachmentService({
    attachmentRepository: {
      findForDownload: async () => ({
        ...databaseAttachment,
        OWNER_ID: "user-1",
      }),
    },
    storage: { read: async () => { throw storageError; } },
  });

  await assert.rejects(
    service.download({ sub: "user-1", role: "USER" }, "attachment-1"),
    (error) => error === storageError,
  );
});

test("T11 storage tu choi path traversal khi doc file", async () => {
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "mekong-download-test-"));
  const storage = createAttachmentStorage(temporaryDirectory);

  try {
    await assert.rejects(
      storage.read("../outside.pdf"),
      (error) => error.code === "INVALID_STORED_FILE_NAME",
    );
  } finally {
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
  }
});
