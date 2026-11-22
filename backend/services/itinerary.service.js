const crypto = require("node:crypto");

const AppError = require("../utils/app-error");
const withTransaction = require("../utils/transaction");
const defaultDb = require("../config/db");
const { getConstraintName, isDuplicateEntry } = require("../utils/db-errors");
const {
  IdempotencyReplay,
  completeIdempotencyKey,
  findIdempotencyResource,
  insertIdempotencyKey,
} = require("../utils/idempotency");
const {
  assertIfMatchRequirement,
  resolveExpectedVersion,
  staleWriteError,
  versionConflictError,
} = require("../utils/version");
const itineraryRepository = require("../repositories/itinerary.repository");
const defaultNotificationRepository = require("../repositories/notification.repository");

const SUSPENDED = "NGUNG_SU_DUNG";
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const formatTimeToMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const createItineraryService = ({
  itineraryRepository = require("../repositories/itinerary.repository"),
  provinceRepository = require("../repositories/province.repository"),
  notificationRepository = defaultNotificationRepository,
  transaction = withTransaction,
  db = defaultDb,
} = {}) => {
  const assertDiaDiemActive = async (diaDiemMais, connection) => {
    const statusById = await itineraryRepository.lockDiaDiemStatusesByIds(diaDiemMais, connection);
    const errors = [];
    for (let i = 0; i < diaDiemMais.length; i++) {
      const ddMa = diaDiemMais[i];
      const dd = statusById.get(ddMa);
      if (!dd) {
        errors.push({ field: `diaDiemMa[${i}]`, message: "Mã địa điểm không tồn tại" });
      } else if (dd.DD_TRANG_THAI === SUSPENDED) {
        errors.push({
          field: `diaDiemMa[${i}]`,
          message: "Địa điểm đã ngừng sử dụng, không thể thêm vào lịch trình mới",
        });
      }
    }
    if (errors.length > 0) {
      throw new AppError("Dữ liệu không hợp lệ", 400, "VALIDATION_ERROR", errors);
    }
  };

  const validateNgayLichTrinhStructure = (ngayLichTrinh, soNgay) => {
    const errors = [];
    if (ngayLichTrinh.length !== soNgay) {
      errors.push({
        field: "ngayLichTrinh",
        message: `Số ngày trong lịch trình (${ngayLichTrinh.length}) phải khớp với soNgay (${soNgay})`,
      });
    }
    const thuThus = new Set();
    ngayLichTrinh.forEach((nl, i) => {
      if (thuThus.has(nl.soThuTu)) {
        errors.push({
          field: `ngayLichTrinh[${i}].soThuTu`,
          message: `số thứ tự ${nl.soThuTu} bị trùng`,
        });
      }
      thuThus.add(nl.soThuTu);
      if (nl.soThuTu < 1 || nl.soThuTu > soNgay) {
        errors.push({
          field: `ngayLichTrinh[${i}].soThuTu`,
          message: "số thứ tự phải nằm trong khoảng 1 đến soNgay",
        });
      }
      nl.diemThamQuan.forEach((dtq, j) => {
        const fieldPrefix = `ngayLichTrinh[${i}].diemThamQuan[${j}]`;
        if (!TIME_PATTERN.test(dtq.gioBatDau)) {
          errors.push({
            field: `${fieldPrefix}.gioBatDau`,
            message: "phải có định dạng HH:mm",
          });
        }
        if (!TIME_PATTERN.test(dtq.gioKetThuc)) {
          errors.push({
            field: `${fieldPrefix}.gioKetThuc`,
            message: "phải có định dạng HH:mm",
          });
        }
        if (
          TIME_PATTERN.test(dtq.gioBatDau) &&
          TIME_PATTERN.test(dtq.gioKetThuc) &&
          formatTimeToMinutes(dtq.gioKetThuc) <= formatTimeToMinutes(dtq.gioBatDau)
        ) {
          errors.push({
            field: `${fieldPrefix}.gioKetThuc`,
            message: "giờ kết thúc phải sau giờ bắt đầu",
          });
        }
        if (
          j > 0 &&
          TIME_PATTERN.test(dtq.gioBatDau) &&
          TIME_PATTERN.test(nl.diemThamQuan[j - 1].gioKetThuc) &&
          formatTimeToMinutes(dtq.gioBatDau) <
            formatTimeToMinutes(nl.diemThamQuan[j - 1].gioKetThuc)
        ) {
          errors.push({
            field: `${fieldPrefix}.gioBatDau`,
            message: "các địa điểm trong ngày không được chồng lấn thời gian",
          });
        }
      });
    });
    return errors;
  };

  const validateRouteInput = async (input) => {
    const routeFields = [
      "diemXuatPhatTinhThanhId",
      "diemKetThucTinhThanhId",
      "gioKhoiHanh",
      "gioVeMuonNhat",
    ];
    const providedRouteFields = routeFields.filter((field) => (
      input[field] !== undefined && input[field] !== null && input[field] !== ""
    ));
    if (providedRouteFields.length === 0) return;
    if (providedRouteFields.length !== routeFields.length) {
      throw new AppError("Dữ liệu tuyến đường chưa đầy đủ", 400, "VALIDATION_ERROR", [
        { field: "route", message: "Phải gửi đủ nơi đi, nơi về, giờ khởi hành và giờ về muộn nhất" },
      ]);
    }

    const routeErrors = [];
    const [startProvince, endProvince] = await Promise.all([
      provinceRepository.findById(input.diemXuatPhatTinhThanhId),
      provinceRepository.findById(input.diemKetThucTinhThanhId),
    ]);
    if (!startProvince || (startProvince.TT_TRANG_THAI && startProvince.TT_TRANG_THAI !== "HOAT_DONG")) {
      routeErrors.push({ field: "diemXuatPhatTinhThanhId", message: "Nơi xuất phát không tồn tại hoặc đã ngừng hoạt động" });
    }
    if (!endProvince || (endProvince.TT_TRANG_THAI && endProvince.TT_TRANG_THAI !== "HOAT_DONG")) {
      routeErrors.push({ field: "diemKetThucTinhThanhId", message: "Nơi kết thúc không tồn tại hoặc đã ngừng hoạt động" });
    }
    for (const field of ["gioKhoiHanh", "gioVeMuonNhat"]) {
      if (!TIME_PATTERN.test(input[field])) {
        routeErrors.push({ field, message: "Giờ phải có định dạng HH:mm" });
        continue;
      }
      const minutes = formatTimeToMinutes(input[field]);
      if (minutes < 5 * 60 || minutes > 21 * 60 + 30) {
        routeErrors.push({ field, message: "Giờ phải nằm trong khoảng 05:00-21:30 để tránh di chuyển ban đêm" });
      }
    }
    if (routeErrors.length > 0) {
      throw new AppError("Dữ liệu tuyến đường không hợp lệ", 400, "VALIDATION_ERROR", routeErrors);
    }
  };

  const buildItineraryDetail = async (ltMa, executor) => {
    const lichTrinh = await itineraryRepository.findById(ltMa, executor);
    if (!lichTrinh) return null;
    const tinhThanh = await itineraryRepository.findTinhThanhByLtMa(ltMa, executor);
    const routeProvinceIds = [
      lichTrinh.LT_DIEM_XUAT_PHAT_TT_MA,
      lichTrinh.LT_DIEM_KET_THUC_TT_MA,
    ];
    const routeProvinces = await Promise.all(routeProvinceIds.map((provinceId) => (
      provinceId ? provinceRepository.findById(provinceId) : null
    )));
    const route = {
      diemXuatPhat: routeProvinces[0]
        ? {
            TT_MA: routeProvinces[0].TT_MA,
            TT_TEN: routeProvinces[0].TT_TEN,
            gio: lichTrinh.LT_GIO_KHOI_HANH,
          }
        : null,
      diemKetThuc: routeProvinces[1]
        ? {
            TT_MA: routeProvinces[1].TT_MA,
            TT_TEN: routeProvinces[1].TT_TEN,
            gio: lichTrinh.LT_GIO_VE_MUON_NHAT,
          }
        : null,
    };
    const dayAndSpotRows = await itineraryRepository.findDaysAndSpotsByItineraryId(ltMa, executor);
    const daysById = new Map();
    for (const row of dayAndSpotRows) {
      if (!daysById.has(row.NLT_MA)) {
        daysById.set(row.NLT_MA, {
          NLT_MA: row.NLT_MA,
          NLT_SO_THU_TU: row.NLT_SO_THU_TU,
          diemThamQuan: [],
        });
      }

      if (row.DTQ_MA) {
        daysById.get(row.NLT_MA).diemThamQuan.push({
          DTQ_MA: row.DTQ_MA,
          DTQ_THU_TU: row.DTQ_THU_TU,
          DTQ_GIO_BAT_DAU: row.DTQ_GIO_BAT_DAU,
          DTQ_GIO_KET_THUC: row.DTQ_GIO_KET_THUC,
          DTQ_LY_DO: row.DTQ_LY_DO,
          diaDiem: {
            DD_MA: row.DD_MA,
            DD_TEN: row.DD_TEN,
            DD_DIA_CHI: row.DD_DIA_CHI,
            DD_DIA_CHI_MOI: row.DD_DIA_CHI_MOI ?? null,
            DD_TRANG_THAI: row.DD_TRANG_THAI,
          },
        });
      }
    }
    const ngayLichTrinh = [...daysById.values()];
    return { ...lichTrinh, tinhThanh, route, ngayLichTrinh };
  };
  const buildNameConflictError = (existing) => {
    const detail = { field: "ten", message: "Tên lịch trình đã được sử dụng" };
    if (existing?.LT_MA) detail.existingId = existing.LT_MA;
    return new AppError("Tên lịch trình đã tồn tại", 409, "ITINERARY_NAME_EXISTS", [detail]);
  };

  const buildProposalSavedError = (existing) => {
    const detail = {
      field: "deXuatMa",
      message: "Đề xuất AI này đã được lưu thành lịch trình",
    };
    if (existing?.LT_MA) detail.existingId = existing.LT_MA;
    return new AppError(
      "Đề xuất AI này đã được lưu thành lịch trình",
      409,
      "DE_XUAT_DA_LUU",
      [detail],
    );
  };

  // Unique index là nguồn xác thực cuối cùng cho tên lịch trình và mã đề xuất AI.
  // Truy vấn lại sau rollback để trả về bản ghi đã thắng cuộc đua.
  const mapWriteError = async (error, { ten, ndMa, ltMa = null, deXuatMa }) => {
    if (!isDuplicateEntry(error)) throw error;

    const constraint = getConstraintName(error);
    if (constraint === "LT_DE_XUAT_MA") {
      throw buildProposalSavedError(await itineraryRepository.findByDeXuatMa(deXuatMa).catch(() => null));
    }
    if (deXuatMa) {
      const existingProposal = await itineraryRepository.findByDeXuatMa(deXuatMa).catch(() => null);
      if (existingProposal) throw buildProposalSavedError(existingProposal);
    }
    if (ten !== undefined) {
      const existingName = await itineraryRepository
        .findNameConflict(ten, ndMa, ltMa)
        .catch(() => null);
      if (existingName) throw buildNameConflictError(existingName);
    }
    throw error;
  };

  return {
    async createItinerary(ndMa, input, { idempotencyKey } = {}) {
      const {
        ten,
        soNgay,
        nganSach,
        deXuatMa,
        tinhThanhIds,
        ngayLichTrinh,
        diemXuatPhatTinhThanhId,
        diemKetThucTinhThanhId,
        gioKhoiHanh,
        gioVeMuonNhat,
      } = input;

      await validateRouteInput(input);

      const structureErrors = validateNgayLichTrinhStructure(ngayLichTrinh, soNgay);
      if (structureErrors.length > 0) {
        throw new AppError("Dữ liệu không hợp lệ", 400, "VALIDATION_ERROR", structureErrors);
      }

      const allDiaDiemMa = [];
      for (const nl of ngayLichTrinh) {
        for (const dtq of nl.diemThamQuan) {
          allDiaDiemMa.push(dtq.diaDiemMa);
        }
      }

      const uniqueTinhThanh = new Set(tinhThanhIds);
      if (uniqueTinhThanh.size !== tinhThanhIds.length) {
        throw new AppError("Dữ liệu không hợp lệ", 400, "VALIDATION_ERROR", [
          { field: "tinhThanhIds", message: "Không được trùng mã tỉnh/thành" },
        ]);
      }

      try {
        return await transaction(async (connection) => {
          if (idempotencyKey) {
            try {
              await insertIdempotencyKey(connection, {
                ndMa,
                key: idempotencyKey,
                endpoint: "POST /api/itineraries",
              });
            } catch (insertError) {
              if (isDuplicateEntry(insertError)) {
                throw new IdempotencyReplay({ ndMa, endpoint: "POST /api/itineraries", key: idempotencyKey });
              }
              throw insertError;
            }
          }
          const existingName = await itineraryRepository.findNameConflict(ten, ndMa, null, connection);
          if (existingName) throw buildNameConflictError(existingName);
          if (deXuatMa) {
            const existingProposal = await itineraryRepository.findByDeXuatMa(deXuatMa, connection);
            if (existingProposal) throw buildProposalSavedError(existingProposal);
          }
          await assertDiaDiemActive(allDiaDiemMa, connection);

          const lichTrinh = await itineraryRepository.createLichTrinh(
            {
              ten,
              soNgay,
              nganSach,
              deXuatMa,
              ndMa,
              diemXuatPhatTinhThanhId,
              diemKetThucTinhThanhId,
              gioKhoiHanh,
              gioVeMuonNhat,
            },
            connection,
          );

          for (const ttMa of tinhThanhIds) {
            await itineraryRepository.createLichTrinhTinhThanh(lichTrinh.LT_MA, ttMa, connection);
          }

          for (const nl of ngayLichTrinh) {
            const nltMa = crypto.randomUUID();
            await itineraryRepository.createNgayLichTrinh(nltMa, lichTrinh.LT_MA, nl.soThuTu, connection);
            let thuTu = 0;
            for (const dtq of nl.diemThamQuan) {
              thuTu += 1;
              const dtqMa = crypto.randomUUID();
              await itineraryRepository.createDiemThamQuan(
                dtqMa, nltMa, dtq.diaDiemMa, thuTu, dtq.gioBatDau, dtq.gioKetThuc, dtq.lyDo, connection,
              );
            }
          }

          await notificationRepository.create({
            recipientUserId: ndMa,
            type: "ITINERARY",
            title: "Lịch trình đã được lưu",
            message: `Lịch trình “${ten}” đã được lưu vào tài khoản của bạn.`,
            url: `/itineraries/${lichTrinh.LT_MA}`,
          }, connection);
          if (idempotencyKey) {
            await completeIdempotencyKey(connection, {
              ndMa,
              key: idempotencyKey,
              endpoint: "POST /api/itineraries",
              resourceId: lichTrinh.LT_MA,
            });
          }
          return buildItineraryDetail(lichTrinh.LT_MA, connection);
        });
      } catch (error) {
        if (error instanceof IdempotencyReplay) {
          const resourceId = await findIdempotencyResource(db, {
            ndMa,
            key: error.key,
            endpoint: error.endpoint,
          }).catch(() => null);
          if (resourceId) {
            const detail = await buildItineraryDetail(resourceId).catch(() => null);
            if (detail) return detail;
          }
          throw new AppError(
            "Yêu cầu giống nhau đang được xử lý; vui lòng thử lại.",
            409,
            "IDEMPOTENCY_IN_PROGRESS",
          );
        }
        throw await mapWriteError(error, { ten, ndMa, deXuatMa });
      }
    },

    async getItineraries(ndMa) {
      const items = await itineraryRepository.listByUser(ndMa);
      if (items.length === 0) return [];

      const provinces = await itineraryRepository.findTinhThanhByLtMas(
        items.map((item) => item.LT_MA),
      );
      const provincesByItineraryId = new Map(items.map((item) => [item.LT_MA, []]));
      for (const province of provinces) {
        provincesByItineraryId.get(province.LT_MA)?.push({
          TT_MA: province.TT_MA,
          TT_TEN: province.TT_TEN,
        });
      }

      return items.map((item) => ({
        ...item,
        tinhThanh: provincesByItineraryId.get(item.LT_MA) ?? [],
      }));
    },

    async getItinerary(ndMa, ltMa) {
      const lichTrinh = await itineraryRepository.findByIdAndUser(ltMa, ndMa);
      if (!lichTrinh) {
        const exists = await itineraryRepository.findById(ltMa);
        if (!exists) {
          throw new AppError("Không tìm thấy lịch trình", 404, "RESOURCE_NOT_FOUND");
        }
        throw new AppError("Bạn không có quyền xem lịch trình này", 403, "ITINERARY_FORBIDDEN");
      }
      return buildItineraryDetail(ltMa);
    },

    async deleteItinerary(ndMa, ltMa) {
      const deleted = await itineraryRepository.deleteByIdAndUser(ltMa, ndMa);
      if (deleted) return { deleted: true };

      const exists = await itineraryRepository.findById(ltMa);
      if (!exists) {
        throw new AppError("Không tìm thấy lịch trình", 404, "RESOURCE_NOT_FOUND");
      }
      throw new AppError("Bạn không có quyền xóa lịch trình này", 403, "ITINERARY_FORBIDDEN");
    },

    async updateItinerary(ndMa, ltMa, input, { ifMatch } = {}) {
      assertIfMatchRequirement(ifMatch);
      const {
        ten,
        soNgay,
        nganSach,
        tinhThanhIds,
        ngayLichTrinh,
        diemXuatPhatTinhThanhId,
        diemKetThucTinhThanhId,
        gioKhoiHanh,
        gioVeMuonNhat,
      } = input;

      await validateRouteInput(input);

      const existing = await itineraryRepository.findByIdAndUser(ltMa, ndMa);
      if (!existing) {
        const exists = await itineraryRepository.findById(ltMa);
        if (!exists) {
          throw new AppError("Không tìm thấy lịch trình", 404, "RESOURCE_NOT_FOUND");
        }
        throw new AppError("Bạn không có quyền sửa lịch trình này", 403, "ITINERARY_FORBIDDEN");
      }
      const expectedVersion = resolveExpectedVersion(existing.LT_PHIEN_BAN, ifMatch);

      const effectiveSoNgay = soNgay !== undefined ? soNgay : existing.LT_SO_NGAY;
      const effectiveNgayLichTrinh = ngayLichTrinh !== undefined ? ngayLichTrinh : null;

      if (soNgay !== undefined && ngayLichTrinh === undefined) {
        throw new AppError("Khi thay đổi số ngày phải cung cấp đầy đủ ngày lịch trình", 400, "VALIDATION_ERROR");
      }

      if (effectiveNgayLichTrinh) {
        const structureErrors = validateNgayLichTrinhStructure(effectiveNgayLichTrinh, effectiveSoNgay);
        if (structureErrors.length > 0) {
          throw new AppError("Dữ liệu không hợp lệ", 400, "VALIDATION_ERROR", structureErrors);
        }
      }

      const allDiaDiemMa = [];
      if (effectiveNgayLichTrinh) {
        for (const nl of effectiveNgayLichTrinh) {
          for (const dtq of nl.diemThamQuan) {
            allDiaDiemMa.push(dtq.diaDiemMa);
          }
        }
      }

      if (tinhThanhIds !== undefined) {
        const uniqueTinhThanh = new Set(tinhThanhIds);
        if (uniqueTinhThanh.size !== tinhThanhIds.length) {
          throw new AppError("Dữ liệu không hợp lệ", 400, "VALIDATION_ERROR", [
            { field: "tinhThanhIds", message: "Không được trùng mã tỉnh/thành" },
          ]);
        }
      }

      try {
        return await transaction(async (connection) => {
          if (ten !== undefined) {
            const existingName = await itineraryRepository.findNameConflict(ten, ndMa, ltMa, connection);
            if (existingName) throw buildNameConflictError(existingName);
          }
          const locked = await itineraryRepository.lockById(ltMa, connection);
          if (!locked) {
            throw new AppError("Không tìm thấy lịch trình", 404, "RESOURCE_NOT_FOUND");
          }
          if (String(locked.ND_MA) !== String(ndMa)) {
            throw new AppError("Bạn không có quyền sửa lịch trình này", 403, "ITINERARY_FORBIDDEN");
          }
          if (effectiveNgayLichTrinh) {
            await assertDiaDiemActive(allDiaDiemMa, connection);
          }

          const itineraryMetadata = {
            ten,
            soNgay,
            nganSach,
          };
          for (const field of [
            "diemXuatPhatTinhThanhId",
            "diemKetThucTinhThanhId",
            "gioKhoiHanh",
            "gioVeMuonNhat",
          ]) {
            if (input[field] !== undefined) itineraryMetadata[field] = input[field];
          }
          const updated = await itineraryRepository.updateLichTrinh(
            ltMa,
            itineraryMetadata,
            connection,
            { expectedVersion },
          );
          if (!updated) {
            if (expectedVersion !== undefined) {
              const current = await itineraryRepository.findById(ltMa, connection).catch(() => null);
              if (current) throw (ifMatch?.provided ? versionConflictError(current.LT_PHIEN_BAN) : staleWriteError());
            }
            throw new AppError("Không tìm thấy lịch trình", 404, "RESOURCE_NOT_FOUND");
          }

          if (tinhThanhIds !== undefined) {
            await itineraryRepository.deleteLichTrinhTinhThanhByLtMa(ltMa, connection);
            for (const ttMa of tinhThanhIds) {
              await itineraryRepository.createLichTrinhTinhThanh(ltMa, ttMa, connection);
            }
          }

          if (effectiveNgayLichTrinh) {
            await itineraryRepository.deleteNgayLichTrinhByLtMa(ltMa, connection);
            for (const nl of effectiveNgayLichTrinh) {
              const nltMa = crypto.randomUUID();
              await itineraryRepository.createNgayLichTrinh(nltMa, ltMa, nl.soThuTu, connection);
              let thuTu = 0;
              for (const dtq of nl.diemThamQuan) {
                thuTu += 1;
                const dtqMa = crypto.randomUUID();
                await itineraryRepository.createDiemThamQuan(
                  dtqMa, nltMa, dtq.diaDiemMa, thuTu, dtq.gioBatDau, dtq.gioKetThuc, dtq.lyDo, connection,
                );
              }
            }
          }

          await notificationRepository.create({
            recipientUserId: ndMa,
            type: "ITINERARY",
            title: "Lịch trình đã được cập nhật",
            message: `Lịch trình “${ten ?? existing.LT_TEN}” đã được cập nhật.`,
            url: `/itineraries/${ltMa}`,
          }, connection);
          return buildItineraryDetail(ltMa, connection);
        });
      } catch (error) {
        throw await mapWriteError(error, { ten, ndMa, ltMa });
      }
    },
  };
};

module.exports = { createItineraryService };
