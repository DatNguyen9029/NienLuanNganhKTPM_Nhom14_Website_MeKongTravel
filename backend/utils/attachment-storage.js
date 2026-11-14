const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const { attachmentConfig } = require("../config/upload");
const {
  assertT50UploadPathSafety,
  isT50StrictMode,
} = require("../config/test-safety");

const storedNamePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|pdf)$/i;

const createAttachmentStorage = (uploadDirectory = attachmentConfig.uploadDirectory) => {
  const save = async (buffer, extension) => {
    if (isT50StrictMode()) {
      await assertT50UploadPathSafety({ uploadDirectory });
    }
    await fs.mkdir(uploadDirectory, { recursive: true, mode: 0o700 });
    if (isT50StrictMode()) {
      await assertT50UploadPathSafety({ uploadDirectory, requireLeaf: true });
    }

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const storedName = `${crypto.randomUUID()}${extension}`;
      const absolutePath = path.join(uploadDirectory, storedName);

      try {
        await fs.writeFile(absolutePath, buffer, { flag: "wx" });
        return { storedName };
      } catch (error) {
        if (error.code === "EEXIST") continue;
        await fs.unlink(absolutePath).catch(() => {});
        throw error;
      }
    }

    throw new Error("Không thể tạo tên tệp đính kèm duy nhất");
  };

  const remove = async (storedName) => {
    if (!storedNamePattern.test(storedName) || path.basename(storedName) !== storedName) return;
    if (isT50StrictMode()) {
      await assertT50UploadPathSafety({ uploadDirectory });
    }
    await fs.unlink(path.join(uploadDirectory, storedName)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  };

  const read = async (storedName) => {
    if (!storedNamePattern.test(storedName) || path.basename(storedName) !== storedName) {
      const error = new Error("Tên tệp lưu trữ không hợp lệ");
      error.code = "INVALID_STORED_FILE_NAME";
      throw error;
    }

    if (isT50StrictMode()) {
      await assertT50UploadPathSafety({ uploadDirectory });
    }

    const uploadRoot = path.resolve(uploadDirectory);
    const absolutePath = path.resolve(uploadRoot, storedName);
    if (path.dirname(absolutePath) !== uploadRoot) {
      const error = new Error("Đường dẫn tệp lưu trữ không hợp lệ");
      error.code = "INVALID_STORED_FILE_PATH";
      throw error;
    }

    return fs.readFile(absolutePath);
  };

  return { save, remove, read };
};

module.exports = {
  ...createAttachmentStorage(),
  createAttachmentStorage,
  storedNamePattern,
};
