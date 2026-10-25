const path = require("node:path");

const detectedTypes = [
  {
    extension: ".png",
    mimeType: "image/png",
    signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  {
    extension: ".jpg",
    mimeType: "image/jpeg",
    signature: Buffer.from([0xff, 0xd8, 0xff]),
  },
  {
    extension: ".pdf",
    mimeType: "application/pdf",
    signature: Buffer.from("%PDF-", "ascii"),
  },
];

const detectAttachmentType = (buffer) => {
  if (!Buffer.isBuffer(buffer)) return null;
  return detectedTypes.find(({ signature }) => buffer.subarray(0, signature.length).equals(signature)) || null;
};

const sanitizeOriginalName = (originalName) => {
  const normalized = String(originalName || "").replace(/\\/g, "/");
  const baseName = path.posix.basename(normalized).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (baseName || "attachment").slice(0, 255);
};

module.exports = { detectAttachmentType, sanitizeOriginalName };
