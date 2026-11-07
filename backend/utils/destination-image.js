const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const { destinationImageDirectory, DESTINATION_IMAGE_PUBLIC_PATH } = require("../config/destination-image");

const storedNamePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?:--[^/\\]{1,240})?\.(jpe?g|png|webp)$/i;

// Nhận diện định dạng theo nội dung tệp (magic bytes), không tin MIME/đuôi tệp do client gửi.
const detectDestinationImageType = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return { extension: ".jpg", mimeType: "image/jpeg" };
  }
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { extension: ".png", mimeType: "image/png" };
  }
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") {
    return { extension: ".webp", mimeType: "image/webp" };
  }
  return null;
};

// Lấy tên tệp đã lưu từ URL ảnh nếu URL đó trỏ tới thư mục ảnh địa điểm của hệ thống.
const getStoredNameFromUrl = (imageUrl) => {
  if (!imageUrl) return null;
  try {
    const { pathname } = new URL(imageUrl);
    const prefix = `${DESTINATION_IMAGE_PUBLIC_PATH}/`;
    if (!pathname.startsWith(prefix)) return null;
    const storedName = decodeURIComponent(pathname.slice(prefix.length));
    return storedNamePattern.test(storedName) ? storedName : null;
  } catch {
    return null;
  }
};

const createDestinationImageStorage = (directory = destinationImageDirectory) => {
  const save = async (buffer, extension) => {
    await fs.mkdir(directory, { recursive: true });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const storedName = `${crypto.randomUUID()}${extension}`;
      try {
        await fs.writeFile(path.join(directory, storedName), buffer, { flag: "wx" });
        return { storedName };
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
    }

    throw new Error("Không thể tạo tên tệp ảnh duy nhất");
  };

  const remove = async (storedName) => {
    if (!storedNamePattern.test(storedName) || path.basename(storedName) !== storedName) return;
    await fs.unlink(path.join(directory, storedName)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  };

  return { save, remove };
};

module.exports = {
  ...createDestinationImageStorage(),
  createDestinationImageStorage,
  detectDestinationImageType,
  getStoredNameFromUrl,
};
