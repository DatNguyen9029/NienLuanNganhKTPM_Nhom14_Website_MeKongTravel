const crypto = require("node:crypto");

const db = require("../config/db");
const { attachmentConfig } = require("../config/upload");

const attachmentColumns = `
  TEP_MA,
  TEP_TEN,
  TEP_DUONG_DAN,
  TEP_LOAI_MIME,
  TEP_DUNG_LUONG,
  TEP_NGAY_TAI_LEN,
  YCHT_MA
`;

const createAttachmentRepository = (
  database = db,
  { maxAttachmentsPerRequest = attachmentConfig.maxAttachmentsPerRequest } = {},
) => {
  const countBySupportRequestId = async (supportRequestId) => {
    const [rows] = await database.execute(
      "SELECT COUNT(*) AS total FROM TEP_DINH_KEM WHERE YCHT_MA = ?",
      [supportRequestId],
    );
    return Number(rows[0]?.total || 0);
  };

  const findForDownload = async (attachmentId) => {
    const [rows] = await database.execute(
      `SELECT attachment.TEP_MA,
              attachment.TEP_TEN,
              attachment.TEP_DUONG_DAN,
              attachment.TEP_LOAI_MIME,
              attachment.TEP_DUNG_LUONG,
              attachment.TEP_NGAY_TAI_LEN,
              attachment.YCHT_MA,
              request.ND_MA AS OWNER_ID
         FROM TEP_DINH_KEM attachment
         JOIN YEU_CAU_HT request ON request.YCHT_MA = attachment.YCHT_MA
        WHERE attachment.TEP_MA = ?
        LIMIT 1`,
      [attachmentId],
    );
    return rows[0] || null;
  };

  const createWithLimit = async ({
    userId,
    supportRequestId,
    originalName,
    storedName,
    mimeType,
    size,
  }) => {
    const attachmentId = crypto.randomUUID();
    const connection = await database.getConnection();
    let transactionSettled = false;

    try {
      await connection.beginTransaction();

      const [supportRows] = await connection.execute(
        `SELECT YCHT_MA, ND_MA
           FROM YEU_CAU_HT
          WHERE YCHT_MA = ?
          FOR UPDATE`,
        [supportRequestId],
      );

      if (!supportRows[0]) {
        await connection.rollback();
        transactionSettled = true;
        return { reason: "not_found" };
      }

      if (String(supportRows[0].ND_MA) !== String(userId)) {
        await connection.rollback();
        transactionSettled = true;
        return { reason: "forbidden" };
      }

      const [countRows] = await connection.execute(
        "SELECT COUNT(*) AS total FROM TEP_DINH_KEM WHERE YCHT_MA = ?",
        [supportRequestId],
      );
      if (Number(countRows[0]?.total || 0) >= maxAttachmentsPerRequest) {
        await connection.rollback();
        transactionSettled = true;
        return { reason: "limit" };
      }

      await connection.execute(
        `INSERT INTO TEP_DINH_KEM
          (TEP_MA, TEP_TEN, TEP_DUONG_DAN, TEP_LOAI_MIME, TEP_DUNG_LUONG, TEP_NGAY_TAI_LEN, YCHT_MA)
         VALUES (?, ?, ?, ?, ?, NOW(), ?)`,
        [attachmentId, originalName, storedName, mimeType, size, supportRequestId],
      );

      const [attachmentRows] = await connection.execute(
        `SELECT ${attachmentColumns}
           FROM TEP_DINH_KEM
          WHERE TEP_MA = ?
          LIMIT 1`,
        [attachmentId],
      );

      await connection.commit();
      transactionSettled = true;
      return { attachment: attachmentRows[0] };
    } catch (error) {
      if (!transactionSettled) await connection.rollback().catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  };

  return { countBySupportRequestId, findForDownload, createWithLimit };
};

module.exports = { ...createAttachmentRepository(), createAttachmentRepository };
