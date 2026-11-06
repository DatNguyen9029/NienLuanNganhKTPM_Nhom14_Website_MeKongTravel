const crypto = require("node:crypto");

const AppError = require("../utils/app-error");
const withTransaction = require("../utils/transaction");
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
} = {}) => {
  const assertDiaDiemActive = async (diaDiemMais, connection) => {
    const errors = [];
    for (let i = 0; i < diaDiemMais.length; i++) {
      const ddMa = diaDiemMais[i];
      const dd = await itineraryRepository.findDiaDiemTrangThai(ddMa, connection);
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
    const ngayList = await itineraryRepository.findNgayLichTrinhByLtMa(ltMa, executor);
    const ngayLichTrinh = [];
    for (const nl of ngayList) {
      const diemList = await itineraryRepository.findDiemThamQuanByNltMa(nl.NLT_MA, executor);
      ngayLichTrinh.push({
        NLT_MA: nl.NLT_MA,
        NLT_SO_THU_TU: nl.NLT_SO_THU_TU,
        diemThamQuan: diemList.map((d) => ({
          DTQ_MA: d.DTQ_MA,
          DTQ_THU_TU: d.DTQ_THU_TU,
          DTQ_GIO_BAT_DAU: d.DTQ_GIO_BAT_DAU,
          DTQ_GIO_KET_THUC: d.DTQ_GIO_KET_THUC,
          DTQ_LY_DO: d.DTQ_LY_DO,
          diaDiem: {
            DD_MA: d.DD_MA,
            DD_TEN: d.DD_TEN,
            DD_DIA_CHI: d.DD_DIA_CHI,
            DD_TRANG_THAI: d.DD_TRANG_THAI,
          },
        })),
      });
    }
    return { ...lichTrinh, tinhThanh, route, ngayLichTrinh };
  };
  return {
    async createItinerary(ndMa, input) {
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

      return await transaction(async (connection) => {
        if (await itineraryRepository.existsNameByUser(ten, ndMa, null, connection)) {
          throw new AppError("Tên lịch trình đã tồn tại", 409, "ITINERARY_NAME_EXISTS", [
            { field: "ten", message: "Tên lịch trình đã được sử dụng" },
          ]);
        }
        if (deXuatMa) {
          const exists = await itineraryRepository.existsDeXuatMa(deXuatMa, connection);
          if (exists) {
            throw new AppError("Đề xuất AI này đã được lưu thành lịch trình", 409, "DE_XUAT_DA_LUU");
          }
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
        return buildItineraryDetail(lichTrinh.LT_MA, connection);
      });
    },

    async getItineraries(ndMa) {
      const items = await itineraryRepository.listByUser(ndMa);
      const result = [];
      for (const item of items) {
        const tinhThanh = await itineraryRepository.findTinhThanhByLtMa(item.LT_MA);
        result.push({ ...item, tinhThanh });
      }
      return result;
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

    async updateItinerary(ndMa, ltMa, input) {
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

      return await transaction(async (connection) => {
        if (ten !== undefined && await itineraryRepository.existsNameByUser(ten, ndMa, ltMa, connection)) {
          throw new AppError("Tên lịch trình đã tồn tại", 409, "ITINERARY_NAME_EXISTS", [
            { field: "ten", message: "Tên lịch trình đã được sử dụng" },
          ]);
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
        await itineraryRepository.updateLichTrinh(ltMa, itineraryMetadata, connection);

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
    },
  };
};

module.exports = { createItineraryService };
