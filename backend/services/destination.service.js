const defaultDestinationRepository = require("../repositories/destination.repository");
const defaultDestinationTypeRepository = require("../repositories/destination-type.repository");
const defaultProvinceRepository = require("../repositories/province.repository");
const defaultTransaction = require("../utils/transaction");
const AppError = require("../utils/app-error");

const ACTIVE = "HOAT_DONG";
const HIDDEN = "NGUNG_SU_DUNG";

const notFound = () => new AppError("Không tìm thấy địa điểm", 404, "RESOURCE_NOT_FOUND");

const toPage = ({ items, total }, { page, pageSize }) => ({
  destinations: items,
  pagination: {
    page,
    pageSize,
    totalItems: total,
    totalPages: Math.ceil(total / pageSize),
  },
});

// Guest/User chỉ thấy địa điểm đang hoạt động thuộc tỉnh/thành đang hoạt động.
const isPubliclyVisible = (destination) => destination.DD_TRANG_THAI === ACTIVE && destination.TT_TRANG_THAI === ACTIVE;

// Chuỗi rỗng ở field tùy chọn nghĩa là xóa giá trị.
const normalizeInput = (data) => {
  const normalized = { ...data };
  if (normalized.hinhAnhUrl === "") normalized.hinhAnhUrl = null;
  return normalized;
};

const createDestinationService = ({
  destinationRepository = defaultDestinationRepository,
  destinationTypeRepository = defaultDestinationTypeRepository,
  provinceRepository = defaultProvinceRepository,
  transaction = defaultTransaction,
} = {}) => {
  const assertReferences = async ({ loaiMa, tinhThanhMa }) => {
    const details = [];

    if (loaiMa !== undefined && !(await destinationTypeRepository.findById(loaiMa))) {
      details.push({ field: "loaiMa", message: "Loại địa điểm không tồn tại" });
    }

    if (tinhThanhMa !== undefined) {
      const province = await provinceRepository.findById(tinhThanhMa);
      if (!province || province.TT_TRANG_THAI !== ACTIVE) {
        details.push({ field: "tinhThanhMa", message: "Tỉnh/thành không tồn tại hoặc đã ngừng sử dụng" });
      }
    }

    if (details.length > 0) {
      throw new AppError("Dữ liệu không hợp lệ", 400, "VALIDATION_ERROR", details);
    }
  };

  const assertUniqueName = async (criteria, connection) => {
    const duplicate = await destinationRepository.findDuplicateName(criteria, connection);
    if (duplicate) {
      throw new AppError(
        `Tỉnh/thành này đã có địa điểm "${duplicate.DD_TEN}"${duplicate.DD_TRANG_THAI === HIDDEN ? " (đang ẩn)" : ""}`,
        409,
        "DESTINATION_EXISTS",
      );
    }
  };

  const rethrowReferenceError = (error) => {
    if (error.code === "ER_NO_REFERENCED_ROW_2" || error.code === "ER_NO_REFERENCED_ROW") {
      throw new AppError("Loại địa điểm hoặc tỉnh/thành không tồn tại", 400, "VALIDATION_ERROR");
    }
    throw error;
  };

  return {
    async list({ keyword, provinceId, typeId, status, page, pageSize }, { isAdmin = false } = {}) {
      if (!isAdmin && status && status !== ACTIVE) {
        throw new AppError("Chỉ Admin được xem địa điểm ngừng sử dụng", 403, "AUTH_ADMIN_REQUIRED");
      }

      const result = await destinationRepository.list({
        keyword,
        provinceId,
        typeId,
        status: isAdmin ? status : ACTIVE,
        activeProvinceOnly: !isAdmin,
        page,
        pageSize,
      });
      return toPage(result, { page, pageSize });
    },

    async getDetail(destinationId, { isAdmin = false } = {}) {
      const destination = await destinationRepository.findById(destinationId);
      if (!destination || (!isAdmin && !isPubliclyVisible(destination))) throw notFound();

      const relatedDestinations = await destinationRepository.findRelated(destination);
      return { destination, relatedDestinations };
    },

    async create(data) {
      await assertReferences(data);

      try {
        return await transaction(async (connection) => {
          await assertUniqueName({ ten: data.ten, tinhThanhMa: data.tinhThanhMa }, connection);
          return destinationRepository.create(normalizeInput({ trangThai: ACTIVE, ...data }), connection);
        });
      } catch (error) {
        return rethrowReferenceError(error);
      }
    },

    async update(destinationId, data) {
      const existing = await destinationRepository.findById(destinationId);
      if (!existing) throw notFound();
      await assertReferences(data);

      const ten = data.ten ?? existing.DD_TEN;
      const tinhThanhMa = data.tinhThanhMa ?? existing.TT_MA;
      const nameOrProvinceChanged = ten !== existing.DD_TEN || tinhThanhMa !== existing.TT_MA;

      try {
        return await transaction(async (connection) => {
          if (nameOrProvinceChanged) {
            await assertUniqueName({ ten, tinhThanhMa, excludeId: destinationId }, connection);
          }

          const destination = await destinationRepository.update(destinationId, normalizeInput(data), connection);
          if (!destination) throw notFound();
          return destination;
        });
      } catch (error) {
        return rethrowReferenceError(error);
      }
    },

    // DELETE không xóa vật lý vì DIEM_THAM_QUAN của lịch trình đã lưu có thể đang tham chiếu.
    async hide(destinationId) {
      const destination = await destinationRepository.update(destinationId, { trangThai: HIDDEN });
      if (!destination) throw notFound();
      return destination;
    },
  };
};

module.exports = { createDestinationService };
