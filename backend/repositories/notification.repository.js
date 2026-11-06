const crypto = require("node:crypto");

const db = require("../config/db");

const createNotificationRepository = (database = db) => {
  // Tránh thông báo trùng:
  // - Gửi cho một người dùng: nếu đã có thông báo y hệt (cùng loại, tiêu đề, nội dung, đường dẫn)
  //   mà người đó chưa đọc và chưa xóa thì chỉ đẩy thời gian lên đầu, không chèn bản ghi mới.
  // - Gửi theo vai trò (dedupeWindowMinutes > 0): bỏ qua nếu thông báo y hệt đã được gửi trong khoảng thời gian đó.
  const create = async ({
    recipientUserId = null,
    recipientRole = null,
    type,
    title,
    message,
    url,
    dedupeWindowMinutes = 0,
  }, executor = database) => {
    if (Boolean(recipientUserId) === Boolean(recipientRole)) {
      throw new TypeError("Thông báo phải có đúng một đối tượng nhận");
    }

    if (recipientUserId) {
      const [unreadRows] = await executor.execute(
        `SELECT notification.TB_MA
           FROM THONG_BAO notification
          WHERE notification.TB_ND_MA = ?
            AND notification.TB_LOAI = ?
            AND notification.TB_TIEU_DE = ?
            AND notification.TB_NOI_DUNG = ?
            AND notification.TB_DUONG_DAN = ?
            AND NOT EXISTS (
              SELECT 1 FROM THONG_BAO_DA_XEM readState
               WHERE readState.TB_MA = notification.TB_MA AND readState.ND_MA = ?
            )
            AND NOT EXISTS (
              SELECT 1 FROM THONG_BAO_DA_AN hiddenState
               WHERE hiddenState.TB_MA = notification.TB_MA AND hiddenState.ND_MA = ?
            )
          ORDER BY notification.TB_NGAY_TAO DESC
          LIMIT 1`,
        [recipientUserId, type, title, message, url, recipientUserId, recipientUserId],
      );
      const existingId = unreadRows?.[0]?.TB_MA;
      if (existingId) {
        await executor.execute(
          "UPDATE THONG_BAO SET TB_NGAY_TAO = NOW() WHERE TB_MA = ?",
          [existingId],
        );
        return existingId;
      }
    } else if (dedupeWindowMinutes > 0) {
      const [recentRows] = await executor.execute(
        `SELECT TB_MA
           FROM THONG_BAO
          WHERE TB_ND_MA IS NULL
            AND TB_VAI_TRO_NHAN = ?
            AND TB_LOAI = ?
            AND TB_TIEU_DE = ?
            AND TB_NOI_DUNG = ?
            AND TB_DUONG_DAN = ?
            AND TB_NGAY_TAO >= NOW() - INTERVAL ? MINUTE
          ORDER BY TB_NGAY_TAO DESC
          LIMIT 1`,
        [recipientRole, type, title, message, url, Number(dedupeWindowMinutes)],
      );
      if (recentRows?.[0]?.TB_MA) return recentRows[0].TB_MA;
    }

    const notificationId = crypto.randomUUID();
    await executor.execute(
      `INSERT INTO THONG_BAO
        (TB_MA, TB_ND_MA, TB_VAI_TRO_NHAN, TB_LOAI, TB_TIEU_DE, TB_NOI_DUNG, TB_DUONG_DAN, TB_NGAY_TAO)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
      [notificationId, recipientUserId, recipientRole, type, title, message, url],
    );
    return notificationId;
  };

  const listForRecipient = async ({ userId, role, limit, offset }) => {
    const [countRows] = await database.execute(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(readState.ND_MA IS NULL), 0) AS unreadCount
         FROM THONG_BAO notification
         LEFT JOIN THONG_BAO_DA_XEM readState
           ON readState.TB_MA = notification.TB_MA AND readState.ND_MA = ?
         LEFT JOIN THONG_BAO_DA_AN hiddenState
           ON hiddenState.TB_MA = notification.TB_MA AND hiddenState.ND_MA = ?
        WHERE (notification.TB_ND_MA = ?
           OR (notification.TB_ND_MA IS NULL AND notification.TB_VAI_TRO_NHAN = ?))
          AND hiddenState.ND_MA IS NULL`,
      [userId, userId, userId, role],
    );
    const [notifications] = await database.execute(
      `SELECT notification.TB_MA,
              notification.TB_LOAI,
              notification.TB_TIEU_DE,
              notification.TB_NOI_DUNG,
              notification.TB_DUONG_DAN,
              notification.TB_NGAY_TAO,
              (readState.ND_MA IS NOT NULL) AS DA_XEM
         FROM THONG_BAO notification
         LEFT JOIN THONG_BAO_DA_XEM readState
           ON readState.TB_MA = notification.TB_MA AND readState.ND_MA = ?
         LEFT JOIN THONG_BAO_DA_AN hiddenState
           ON hiddenState.TB_MA = notification.TB_MA AND hiddenState.ND_MA = ?
        WHERE (notification.TB_ND_MA = ?
           OR (notification.TB_ND_MA IS NULL AND notification.TB_VAI_TRO_NHAN = ?))
          AND hiddenState.ND_MA IS NULL
        ORDER BY notification.TB_NGAY_TAO DESC, notification.TB_MA DESC
        LIMIT ? OFFSET ?`,
      [userId, userId, userId, role, limit, offset],
    );

    return {
      notifications,
      total: Number(countRows[0]?.total || 0),
      unreadCount: Number(countRows[0]?.unreadCount || 0),
    };
  };

  const markAsRead = async ({ notificationId, userId, role }) => {
    const [visibleRows] = await database.execute(
      `SELECT notification.TB_MA
         FROM THONG_BAO notification
        WHERE notification.TB_MA = ?
          AND (notification.TB_ND_MA = ?
               OR (notification.TB_ND_MA IS NULL AND notification.TB_VAI_TRO_NHAN = ?))
          AND NOT EXISTS (
            SELECT 1
              FROM THONG_BAO_DA_AN hiddenState
             WHERE hiddenState.TB_MA = notification.TB_MA AND hiddenState.ND_MA = ?
          )
        LIMIT 1`,
      [notificationId, userId, role, userId],
    );
    if (!visibleRows[0]) return false;

    await database.execute(
      `INSERT IGNORE INTO THONG_BAO_DA_XEM (TB_MA, ND_MA, TBX_NGAY_XEM)
       VALUES (?, ?, NOW())`,
      [notificationId, userId],
    );
    return true;
  };

  const markAllAsRead = async ({ userId, role }) => {
    const [result] = await database.execute(
      `INSERT IGNORE INTO THONG_BAO_DA_XEM (TB_MA, ND_MA, TBX_NGAY_XEM)
       SELECT notification.TB_MA, ?, NOW()
         FROM THONG_BAO notification
        WHERE (notification.TB_ND_MA = ?
           OR (notification.TB_ND_MA IS NULL AND notification.TB_VAI_TRO_NHAN = ?))
          AND NOT EXISTS (
            SELECT 1
              FROM THONG_BAO_DA_AN hiddenState
             WHERE hiddenState.TB_MA = notification.TB_MA AND hiddenState.ND_MA = ?
          )`,
      [userId, userId, role, userId],
    );
    return Number(result.affectedRows || 0);
  };

  const deleteForRecipient = async ({ notificationId, userId, role }) => {
    const [result] = await database.execute(
      `INSERT INTO THONG_BAO_DA_AN (TB_MA, ND_MA, TBA_NGAY_AN)
       SELECT notification.TB_MA, ?, NOW()
         FROM THONG_BAO notification
        WHERE notification.TB_MA = ?
          AND (notification.TB_ND_MA = ?
               OR (notification.TB_ND_MA IS NULL AND notification.TB_VAI_TRO_NHAN = ?))
          AND NOT EXISTS (
            SELECT 1
              FROM THONG_BAO_DA_AN hiddenState
             WHERE hiddenState.TB_MA = notification.TB_MA AND hiddenState.ND_MA = ?
          )`,
      [userId, notificationId, userId, role, userId],
    );
    return Number(result.affectedRows || 0) > 0;
  };

  return { create, listForRecipient, markAsRead, markAllAsRead, deleteForRecipient };
};

module.exports = { ...createNotificationRepository(), createNotificationRepository };
