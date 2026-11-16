const crypto = require("node:crypto");

const db = require("../config/db");
const AppError = require("../utils/app-error");
const { isDuplicateEntry } = require("../utils/db-errors");
const {
  completeIdempotencyKey,
  findIdempotencyResource,
  insertIdempotencyKey,
} = require("../utils/idempotency");
const { getSupportTransitionMessage, isSupportTransitionAllowed } = require("../utils/support-transitions");
const defaultNotificationRepository = require("./notification.repository");

const supportRequestColumns = `
  YCHT_MA,
  YCHT_TIEU_DE,
  YCHT_NOI_DUNG,
  YCHT_TRANG_THAI,
  YCHT_NGAY_TAO,
  YCHT_NGAY_CAP_NHAT,
  YCHT_PHIEN_BAN,
  ND_MA
`;

const adminSupportColumns = `
  request.YCHT_MA,
  request.YCHT_TIEU_DE,
  request.YCHT_NOI_DUNG,
  request.YCHT_TRANG_THAI,
  request.YCHT_NGAY_TAO,
  request.YCHT_NGAY_CAP_NHAT,
  request.YCHT_PHIEN_BAN,
  sender.ND_MA AS NGUOI_GUI_MA,
  sender.ND_HO_TEN AS NGUOI_GUI_HO_TEN,
  sender.ND_EMAIL AS NGUOI_GUI_EMAIL
`;

const userSupportColumns = `
  request.YCHT_MA,
  request.YCHT_TIEU_DE,
  request.YCHT_NOI_DUNG,
  request.YCHT_TRANG_THAI,
  request.YCHT_NGAY_TAO,
  request.YCHT_NGAY_CAP_NHAT,
  request.YCHT_PHIEN_BAN,
  request.ND_MA,
  sender.ND_MA AS NGUOI_GUI_MA,
  sender.ND_HO_TEN AS NGUOI_GUI_HO_TEN,
  sender.ND_EMAIL AS NGUOI_GUI_EMAIL
`;

const createSupportRepository = (
  database = db,
  notificationRepository = defaultNotificationRepository,
) => {
  const findById = async (supportRequestId, executor = database) => {
    const [rows] = await executor.execute(
      `SELECT ${supportRequestColumns}
         FROM YEU_CAU_HT
        WHERE YCHT_MA = ?
        LIMIT 1`,
      [supportRequestId],
    );

    return rows[0] || null;
  };

  const create = async ({ userId, tieuDe, noiDung, idempotencyKey }) => {
    const supportRequestId = crypto.randomUUID();
    const connection = await database.getConnection();
    const endpoint = "POST /api/support";
    let transactionSettled = false;

    try {
      await connection.beginTransaction();
      // Idempotency-Key: request lặp cùng (user, khóa) không tạo bản ghi thứ hai.
      // Ghi khóa trước khi tạo để hai request đồng thời cùng chờ unique index;
      // request thua thấy ER_DUP_ENTRY chỉ khi người thắng đã commit.
      if (idempotencyKey) {
        try {
          await insertIdempotencyKey(connection, { ndMa: userId, key: idempotencyKey, endpoint });
        } catch (insertError) {
          if (isDuplicateEntry(insertError)) {
            await connection.rollback().catch(() => {});
            transactionSettled = true;
            const resourceId = await findIdempotencyResource(database, {
              ndMa: userId,
              key: idempotencyKey,
              endpoint,
            }).catch(() => null);
            const existing = resourceId ? await findById(resourceId) : null;
            if (existing) return existing;
            throw new AppError(
              "Yêu cầu giống nhau đang được xử lý; vui lòng thử lại.",
              409,
              "IDEMPOTENCY_IN_PROGRESS",
            );
          }
          throw insertError;
        }
      }
      await connection.execute(
        `INSERT INTO YEU_CAU_HT
          (YCHT_MA, YCHT_TIEU_DE, YCHT_NOI_DUNG, YCHT_TRANG_THAI, YCHT_NGAY_TAO, ND_MA)
         VALUES (?, ?, ?, 'CHO_XU_LY', NOW(), ?)`,
        [supportRequestId, tieuDe, noiDung, userId],
      );
      await notificationRepository.create({
        recipientRole: "ADMIN",
        type: "SUPPORT",
        title: "Có yêu cầu hỗ trợ mới",
        message: `Người dùng vừa gửi yêu cầu “${tieuDe}”.`,
        url: "/admin/support",
      }, connection);
      if (idempotencyKey) {
        await completeIdempotencyKey(connection, {
          ndMa: userId,
          key: idempotencyKey,
          endpoint,
          resourceId: supportRequestId,
        });
      }
      const supportRequest = await findById(supportRequestId, connection);
      await connection.commit();
      transactionSettled = true;
      return supportRequest;
    } catch (error) {
      if (!transactionSettled) await connection.rollback().catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  };

  const findAllForUser = async ({ userId, limit, offset }) => {
    const [countRows] = await database.execute(
      `SELECT COUNT(*) AS total
         FROM YEU_CAU_HT request
        WHERE request.ND_MA = ?`,
      [userId],
    );
    const [supportRequests] = await database.execute(
      `SELECT ${userSupportColumns}
         FROM YEU_CAU_HT request
         JOIN NGUOI_DUNG sender ON sender.ND_MA = request.ND_MA
        WHERE request.ND_MA = ?
        ORDER BY request.YCHT_NGAY_TAO DESC, request.YCHT_MA ASC
        LIMIT ? OFFSET ?`,
      [userId, limit, offset],
    );

    return { supportRequests, total: Number(countRows[0]?.total || 0) };
  };

  const findDetailForUser = async (supportRequestId, userId) => {
    const [requestRows] = await database.execute(
      `SELECT ${userSupportColumns}
         FROM YEU_CAU_HT request
         JOIN NGUOI_DUNG sender ON sender.ND_MA = request.ND_MA
        WHERE request.YCHT_MA = ? AND request.ND_MA = ?
        LIMIT 1`,
      [supportRequestId, userId],
    );
    if (!requestRows[0]) return null;

    const [attachments] = await database.execute(
      `SELECT TEP_MA, TEP_TEN, TEP_LOAI_MIME, TEP_DUNG_LUONG, TEP_NGAY_TAI_LEN, YCHT_MA
         FROM TEP_DINH_KEM
        WHERE YCHT_MA = ?
        ORDER BY TEP_NGAY_TAI_LEN ASC, TEP_MA ASC`,
      [supportRequestId],
    );
    const [history] = await database.execute(
      `SELECT history.LSHT_MA,
              history.LSHT_LOAI_THAO_TAC,
              history.LSHT_TRANG_THAI_CU,
              history.LSHT_TRANG_THAI_MOI,
              history.LSHT_NOI_DUNG,
              history.LSHT_NGAY_TAO,
              admin.ND_HO_TEN AS ADMIN_HO_TEN
         FROM LICH_SU_HT history
         JOIN NGUOI_DUNG admin ON admin.ND_MA = history.ND_MA
        WHERE history.YCHT_MA = ?
        ORDER BY history.LSHT_NGAY_TAO ASC, history.LSHT_MA ASC`,
      [supportRequestId],
    );

    return { supportRequest: requestRows[0], attachments, history };
  };

  const findAllForAdmin = async ({ search, status, limit, offset }) => {
    const conditions = [];
    const filterParams = [];

    if (search) {
      conditions.push("(request.YCHT_TIEU_DE LIKE ? OR sender.ND_HO_TEN LIKE ? OR sender.ND_EMAIL LIKE ?)");
      const keyword = `%${search}%`;
      filterParams.push(keyword, keyword, keyword);
    }
    if (status) {
      conditions.push("request.YCHT_TRANG_THAI = ?");
      filterParams.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const [countRows] = await database.execute(
      `SELECT COUNT(*) AS total
         FROM YEU_CAU_HT request
         JOIN NGUOI_DUNG sender ON sender.ND_MA = request.ND_MA
         ${whereClause}`,
      filterParams,
    );
    const [supportRequests] = await database.execute(
      `SELECT ${adminSupportColumns}
         FROM YEU_CAU_HT request
         JOIN NGUOI_DUNG sender ON sender.ND_MA = request.ND_MA
         ${whereClause}
        ORDER BY request.YCHT_NGAY_TAO DESC, request.YCHT_MA ASC
        LIMIT ? OFFSET ?`,
      [...filterParams, limit, offset],
    );

    return { supportRequests, total: Number(countRows[0]?.total || 0) };
  };

  const findDetailForAdmin = async (supportRequestId) => {
    const [requestRows] = await database.execute(
      `SELECT ${adminSupportColumns}
         FROM YEU_CAU_HT request
         JOIN NGUOI_DUNG sender ON sender.ND_MA = request.ND_MA
        WHERE request.YCHT_MA = ?
        LIMIT 1`,
      [supportRequestId],
    );
    if (!requestRows[0]) return null;

    const [attachments] = await database.execute(
      `SELECT TEP_MA, TEP_TEN, TEP_LOAI_MIME, TEP_DUNG_LUONG, TEP_NGAY_TAI_LEN, YCHT_MA
         FROM TEP_DINH_KEM
        WHERE YCHT_MA = ?
        ORDER BY TEP_NGAY_TAI_LEN ASC, TEP_MA ASC`,
      [supportRequestId],
    );
    const [history] = await database.execute(
      `SELECT history.LSHT_MA,
              history.LSHT_LOAI_THAO_TAC,
              history.LSHT_TRANG_THAI_CU,
              history.LSHT_TRANG_THAI_MOI,
              history.LSHT_NOI_DUNG,
              history.LSHT_NGAY_TAO,
              admin.ND_MA AS ADMIN_MA,
              admin.ND_HO_TEN AS ADMIN_HO_TEN,
              admin.ND_EMAIL AS ADMIN_EMAIL
         FROM LICH_SU_HT history
         JOIN NGUOI_DUNG admin ON admin.ND_MA = history.ND_MA
        WHERE history.YCHT_MA = ?
        ORDER BY history.LSHT_NGAY_TAO ASC, history.LSHT_MA ASC`,
      [supportRequestId],
    );

    return { supportRequest: requestRows[0], attachments, history };
  };

  const updateForAdmin = async ({ supportRequestId, adminId, status, content, expectedVersion }) => {
    const historyId = crypto.randomUUID();
    const connection = await database.getConnection();
    let transactionSettled = false;

    try {
      await connection.beginTransaction();
      const [currentRows] = await connection.execute(
        `SELECT YCHT_TRANG_THAI, YCHT_PHIEN_BAN, ND_MA, YCHT_TIEU_DE
           FROM YEU_CAU_HT
          WHERE YCHT_MA = ?
          FOR UPDATE`,
        [supportRequestId],
      );
      if (!currentRows[0]) {
        await connection.rollback();
        transactionSettled = true;
        return null;
      }

      const currentVersion = Number(currentRows[0].YCHT_PHIEN_BAN);
      if (
        expectedVersion !== undefined
        && expectedVersion !== null
        && Number.isFinite(currentVersion)
        && currentVersion !== Number(expectedVersion)
      ) {
        await connection.rollback();
        transactionSettled = true;
        return { conflict: true, currentVersion };
      }

      const oldStatus = currentRows[0].YCHT_TRANG_THAI;
      // Máy trạng thái nghiêm ngặt: chỉ cho phép tiến lên, trạng thái kết thúc không đổi được nữa.
      if (status && status !== oldStatus && !isSupportTransitionAllowed(oldStatus, status)) {
        await connection.rollback();
        transactionSettled = true;
        throw new AppError(
          getSupportTransitionMessage(oldStatus, status),
          409,
          "SUPPORT_STATUS_TRANSITION_INVALID",
          [
            { field: "trangThai", message: getSupportTransitionMessage(oldStatus, status) },
          ],
        );
      }
      if (status && status === oldStatus) {
        await connection.rollback();
        transactionSettled = true;
        throw new AppError(
          "Trạng thái yêu cầu không thay đổi. Gửi riêng noiDung nếu chỉ cần phản hồi.",
          409,
          "SUPPORT_STATUS_TRANSITION_INVALID",
          [
            { field: "trangThai", message: "Trạng thái yêu cầu không thay đổi." },
          ],
        );
      }
      const newStatus = status || oldStatus;
      const actionType = status ? "CAP_NHAT_TRANG_THAI" : "PHAN_HOI";
      await connection.execute(
        `UPDATE YEU_CAU_HT
            SET YCHT_TRANG_THAI = ?, YCHT_NGAY_CAP_NHAT = NOW(),
                YCHT_PHIEN_BAN = YCHT_PHIEN_BAN + 1
          WHERE YCHT_MA = ?`,
        [newStatus, supportRequestId],
      );
      await connection.execute(
        `INSERT INTO LICH_SU_HT
          (LSHT_MA, LSHT_LOAI_THAO_TAC, LSHT_TRANG_THAI_CU, LSHT_TRANG_THAI_MOI,
           LSHT_NOI_DUNG, LSHT_NGAY_TAO, YCHT_MA, ND_MA)
         VALUES (?, ?, ?, ?, ?, NOW(), ?, ?)`,
        [
          historyId,
          actionType,
          status ? oldStatus : null,
          status ? newStatus : null,
          content || null,
          supportRequestId,
          adminId,
        ],
      );

      const [updatedRows] = await connection.execute(
        `SELECT ${adminSupportColumns}
           FROM YEU_CAU_HT request
           JOIN NGUOI_DUNG sender ON sender.ND_MA = request.ND_MA
          WHERE request.YCHT_MA = ?
          LIMIT 1`,
        [supportRequestId],
      );
      const [historyRows] = await connection.execute(
        `SELECT history.LSHT_MA,
                history.LSHT_LOAI_THAO_TAC,
                history.LSHT_TRANG_THAI_CU,
                history.LSHT_TRANG_THAI_MOI,
                history.LSHT_NOI_DUNG,
                history.LSHT_NGAY_TAO,
                admin.ND_MA AS ADMIN_MA,
                admin.ND_HO_TEN AS ADMIN_HO_TEN,
                admin.ND_EMAIL AS ADMIN_EMAIL
           FROM LICH_SU_HT history
           JOIN NGUOI_DUNG admin ON admin.ND_MA = history.ND_MA
          WHERE history.LSHT_MA = ?
          LIMIT 1`,
        [historyId],
      );

      await notificationRepository.create({
        recipientUserId: currentRows[0].ND_MA,
        type: "SUPPORT",
        title: "Yêu cầu hỗ trợ đã được cập nhật",
        message: `Đội ngũ đã cập nhật yêu cầu “${currentRows[0].YCHT_TIEU_DE}”.`,
        url: "/support/requests",
      }, connection);

      await connection.commit();
      transactionSettled = true;
      return { supportRequest: updatedRows[0], historyEntry: historyRows[0] };
    } catch (error) {
      if (!transactionSettled) await connection.rollback().catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  };

  return {
    findById,
    create,
    findAllForUser,
    findDetailForUser,
    findAllForAdmin,
    findDetailForAdmin,
    updateForAdmin,
  };
};

module.exports = { ...createSupportRepository(), createSupportRepository };
