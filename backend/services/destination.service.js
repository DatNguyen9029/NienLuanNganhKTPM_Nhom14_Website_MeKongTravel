const defaultDestinationRepository = require("../repositories/destination.repository");
const defaultDestinationTypeRepository = require("../repositories/destination-type.repository");
const defaultProvinceRepository = require("../repositories/province.repository");
const defaultTransaction = require("../utils/transaction");
const defaultImageStorage = require("../utils/destination-image");
const defaultNotificationRepository = require("../repositories/notification.repository");
const { detectDestinationImageType, getStoredNameFromUrl } = require("../utils/destination-image");
const { DESTINATION_IMAGE_PUBLIC_PATH } = require("../config/destination-image");
const { isDuplicateEntry, isRetryableConflict } = require("../utils/db-errors");
const {
  assertIfMatchRequirement,
  resolveExpectedVersion,
  staleWriteError,
  versionConflictError,
} = require("../utils/version");
const AppError = require("../utils/app-error");

const ACTIVE = "HOAT_DONG";
const HIDDEN = "NGUNG_SU_DUNG";

const OPENING_HOURS_MESSAGE = "Giờ đóng cửa phải sau giờ mở cửa";
// DB trả TIME dạng "08:00:00", request gửi "08:00"; so sánh theo HH:mm.
const toHourMinute = (value) => (typeof value === "string" && value.length >= 5 ? value.slice(0, 5) : null);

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
  if (normalized.diaChiMoi === "") normalized.diaChiMoi = null;
  return normalized;
};

const createDestinationService = ({
  destinationRepository = defaultDestinationRepository,
  destinationTypeRepository = defaultDestinationTypeRepository,
  provinceRepository = defaultProvinceRepository,
  transaction = defaultTransaction,
  imageStorage = defaultImageStorage,
  notificationRepository = defaultNotificationRepository,
} = {}) => {
  // Xóa ảnh đã upload trước đó khi địa điểm đổi sang ảnh khác; lỗi xóa tệp không làm hỏng thao tác chính.
  const removeReplacedImage = async (previousUrl, nextUrl) => {
    const storedName = getStoredNameFromUrl(previousUrl);
    if (!storedName || previousUrl === nextUrl) return;
    if (destinationRepository.isImageUrlReferenced && await destinationRepository.isImageUrlReferenced(previousUrl)) return;
    await imageStorage.remove(storedName).catch((error) => console.error("Không xóa được ảnh địa điểm cũ:", error));
  };

  // Dùng đúng một hình thức kiểm tra tham chiếu có khóa để chạy trong transaction.
  // Mặc định destinationTypeRepository đã có findByIdForShare; fallback findById để tương thích bộ test giả lập.
  const assertReferencesLocked = async ({ loaiMa, tinhThanhMa }, connection) => {
    const details = [];

    if (loaiMa !== undefined) {
      const lockedType = destinationTypeRepository.findByIdForShare
        ? await destinationTypeRepository.findByIdForShare(loaiMa, connection)
        : await destinationTypeRepository.findById(loaiMa);
      if (!lockedType) {
        details.push({ field: "loaiMa", message: "Loại địa điểm không tồn tại" });
      }
    }

    if (tinhThanhMa !== undefined) {
      const province = provinceRepository.lockById
        ? await provinceRepository.lockById(tinhThanhMa, connection)
        : await provinceRepository.findById(tinhThanhMa);
      if (!province || province.TT_TRANG_THAI !== ACTIVE) {
        details.push({ field: "tinhThanhMa", message: "Tỉnh/thành không tồn tại hoặc đã ngừng sử dụng" });
      }
    }

    if (details.length > 0) {
      throw new AppError("Dữ liệu không hợp lệ", 400, "VALIDATION_ERROR", details);
    }
  };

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

  // Giờ đóng cửa phải sau giờ mở cửa; AI dùng hai giờ này để loại điểm khi xếp lịch.
  // Validator đã chặn khi gửi cả hai giờ, ở đây kiểm thêm khi chỉ sửa một giờ.
  const assertOpeningHours = (data, existing = {}) => {
    const pick = (field, column) => (data[field] !== undefined ? data[field] : existing[column]);
    const open = toHourMinute(pick("gioMo", "DD_GIO_MO"));
    const close = toHourMinute(pick("gioDong", "DD_GIO_DONG"));
    if (open && close && close <= open) {
      throw new AppError("Dữ liệu không hợp lệ", 400, "VALIDATION_ERROR", [
        { field: data.gioDong !== undefined ? "gioDong" : "gioMo", message: OPENING_HOURS_MESSAGE },
      ]);
    }
  };

  const assertUniqueName = async (criteria, connection) => {
    const duplicate = await destinationRepository.findDuplicateName(criteria, connection);
    if (duplicate) throw buildDuplicateError(duplicate, criteria);
  };

  const buildDuplicateError = (duplicate, { ten }) => {
    const name = duplicate?.DD_TEN || ten;
    const hiddenSuffix = duplicate?.DD_TRANG_THAI === HIDDEN ? " (đang ẩn)" : "";
    const message = `Khu vực này đã có địa điểm "${name}"${hiddenSuffix}`;
    const detail = { field: "ten", message };
    if (duplicate?.DD_MA) detail.existingId = duplicate.DD_MA;
    return new AppError(message, 409, "DESTINATION_EXISTS", [detail]);
  };

  // Unique index là nguồn xác thực cuối cùng. Khi hai request vượt qua bước kiểm tra
  // trước đó cùng lúc, request thua nhận ER_DUP_ENTRY và được đổi thành 409 nghiệp vụ.
  const mapWriteError = async (error, criteria) => {
    if (isDuplicateEntry(error)) {
      const duplicate = await destinationRepository
        .findDuplicateName({ ...criteria, forUpdate: false })
        .catch(() => null);
      throw buildDuplicateError(duplicate, criteria);
    }
    // Hai request cùng giữ gap lock của bước kiểm tra trùng tên (FOR UPDATE) rồi cùng INSERT
    // nên MySQL hủy một bên vì deadlock. Nếu bên thắng đã tạo đúng tên đó thì trả lỗi
    // nghiệp vụ "đã có địa điểm" thay vì bắt người dùng thử lại. Dùng đọc có khóa (ngoài
    // transaction) để chờ bên thắng commit rồi mới thấy bản ghi mới nhất.
    if (isRetryableConflict(error)) {
      const duplicate = await destinationRepository
        .findDuplicateName({ ...criteria, forUpdate: true })
        .catch(() => null);
      if (duplicate) throw buildDuplicateError(duplicate, criteria);
      throw error;
    }
    if (error.code === "ER_NO_REFERENCED_ROW_2" || error.code === "ER_NO_REFERENCED_ROW") {
      throw new AppError("Loại địa điểm hoặc tỉnh/thành không tồn tại", 400, "VALIDATION_ERROR");
    }
    throw error;
  };

  return {
    async list({ keyword, provinceId, typeId, status, sort, page, pageSize }, { isAdmin = false } = {}) {
      if (!isAdmin && status && status !== ACTIVE) {
        throw new AppError("Chỉ Admin được xem địa điểm ngừng sử dụng", 403, "AUTH_ADMIN_REQUIRED");
      }

      const result = await destinationRepository.list({
        keyword,
        provinceId,
        typeId,
        status: isAdmin ? status : ACTIVE,
        activeProvinceOnly: !isAdmin,
        sort,
        page,
        pageSize,
      });
      return toPage(result, { page, pageSize });
    },

    async getDetail(destinationId, { isAdmin = false } = {}) {
      const destination = await destinationRepository.findById(destinationId);
      if (!destination || (!isAdmin && !isPubliclyVisible(destination))) throw notFound();

      const relatedDestinations = await destinationRepository.findRelated(destination);
      if (!isAdmin) return { destination, relatedDestinations };

      // Chỉ Admin cần số lịch trình đang dùng để hiển thị trong hộp thoại ngừng sử dụng (UC-13).
      const itineraryCount = await destinationRepository.countItineraries(destinationId);
      return { destination, relatedDestinations, itineraryCount };
    },

    async create(data) {
      assertOpeningHours(data);
      await assertReferences(data);

      try {
        return await transaction(async (connection) => {
          await assertReferencesLocked(data, connection);
          await assertUniqueName({ ten: data.ten, tinhThanhMa: data.tinhThanhMa }, connection);
          const destination = await destinationRepository.create(
            normalizeInput({ trangThai: ACTIVE, ...data }),
            connection,
          );
          // Chỉ báo khi địa điểm thực sự hiển thị công khai; địa điểm tạo ở trạng thái ẩn
          // sẽ được báo khi Admin mở lại (xem update).
          if (isPubliclyVisible(destination)) {
            await notificationRepository.create({
              recipientRole: "USER",
              type: "DESTINATION",
              title: "Có địa điểm mới",
              message: `Địa điểm “${destination.DD_TEN || data.ten}” vừa được thêm vào Mekong Travel.`,
              url: `/destinations/${destination.DD_MA}`,
            }, connection);
          }
          return destination;
        });
      } catch (error) {
        return mapWriteError(error, { ten: data.ten, tinhThanhMa: data.tinhThanhMa });
      }
    },

    async update(destinationId, data, { ifMatch } = {}) {
      assertIfMatchRequirement(ifMatch);
      const existing = await destinationRepository.findById(destinationId);
      if (!existing) throw notFound();
      const expectedVersion = resolveExpectedVersion(existing.DD_PHIEN_BAN, ifMatch);
      assertOpeningHours(data, existing);
      await assertReferences(data);

      const ten = data.ten ?? existing.DD_TEN;
      const tinhThanhMa = data.tinhThanhMa ?? existing.TT_MA;
      const nameOrProvinceChanged = ten !== existing.DD_TEN || tinhThanhMa !== existing.TT_MA;

      let updated;
      try {
        updated = await transaction(async (connection) => {
          await assertReferencesLocked({ loaiMa: data.loaiMa, tinhThanhMa: data.tinhThanhMa }, connection);
          if (nameOrProvinceChanged) {
            await assertUniqueName({ ten, tinhThanhMa, excludeId: destinationId }, connection);
          }
          const locked = await destinationRepository.lockById(destinationId, connection);
          if (!locked) throw notFound();

          const destination = await destinationRepository.update(
            destinationId,
            normalizeInput(data),
            connection,
            { expectedVersion },
          );
          if (!destination) {
            if (expectedVersion !== undefined) {
              const current = await destinationRepository.findById(destinationId, connection).catch(() => null);
              if (current) throw (ifMatch?.provided ? versionConflictError(current.DD_PHIEN_BAN) : staleWriteError());
            }
            throw notFound();
          }
          if (!isPubliclyVisible(existing) && isPubliclyVisible(destination)) {
            await notificationRepository.create({
              recipientRole: "USER",
              type: "DESTINATION",
              title: "Địa điểm đã được mở lại",
              message: `Địa điểm “${destination.DD_TEN}” hiện đã có thể khám phá.`,
              url: `/destinations/${destination.DD_MA}`,
              // Admin ẩn/hiện liên tục không tạo hàng loạt thông báo giống nhau.
              dedupeWindowMinutes: 24 * 60,
            }, connection);
          }
          return destination;
        });
      } catch (error) {
        return mapWriteError(error, { ten, tinhThanhMa, excludeId: destinationId });
      }
      // Đổi/xóa đường dẫn ảnh thì dọn tệp ảnh đã upload trước đó.
      if (data.hinhAnhUrl !== undefined) await removeReplacedImage(existing.DD_HINH_ANH_URL, updated.DD_HINH_ANH_URL);
      return updated;
    },

    // T42: Admin upload ảnh JPG/PNG/WebP (≤ 2 MB, middleware đã giới hạn) và gán vào DD_HINH_ANH_URL.
    async uploadImage(destinationId, file, { publicBaseUrl }) {
      const existing = await destinationRepository.findById(destinationId);
      if (!existing) throw notFound();

      const imageType = detectDestinationImageType(file?.buffer);
      if (!imageType) {
        throw new AppError("Ảnh địa điểm chỉ nhận định dạng JPG, PNG hoặc WebP", 400, "DESTINATION_IMAGE_INVALID_TYPE");
      }

      const { storedName } = await imageStorage.save(file.buffer, imageType.extension);
      const imageUrl = `${publicBaseUrl.replace(/\/+$/, "")}${DESTINATION_IMAGE_PUBLIC_PATH}/${storedName}`;

      let destination;
      try {
        // Khóa dòng địa điểm trong một transaction để hai lượt thay ảnh bìa đồng thời
        // được xếp hàng, không thể cùng ghi đè hoặc tạo link phân kỳ với thư viện ảnh.
        destination = await transaction(async (connection) => {
          const locked = await destinationRepository.lockById(destinationId, connection);
          if (!locked) throw notFound();
          const updated = await destinationRepository.update(
            destinationId,
            { hinhAnhUrl: imageUrl },
            connection,
            { expectedVersion: locked.DD_PHIEN_BAN },
          );
          if (!updated) throw staleWriteError();
          return updated;
        });
      } catch (error) {
        await imageStorage.remove(storedName).catch(() => {});
        throw error;
      }

      await removeReplacedImage(existing.DD_HINH_ANH_URL, imageUrl);
      return destination;
    },

    async uploadGalleryImages(destinationId, files, { publicBaseUrl }) {
      const existing = await destinationRepository.findById(destinationId);
      if (!existing) throw notFound();
      if (!Array.isArray(files) || files.length === 0) {
        throw new AppError("Vui lòng chọn ít nhất một ảnh địa điểm", 400, "DESTINATION_IMAGE_REQUIRED");
      }

      const imageTypes = files.map((file) => detectDestinationImageType(file?.buffer));
      if (imageTypes.some((imageType) => !imageType)) {
        throw new AppError("Ảnh địa điểm chỉ nhận định dạng JPG, PNG hoặc WebP", 400, "DESTINATION_IMAGE_INVALID_TYPE");
      }

      const savedNames = [];
      try {
        const imageUrls = [];
        for (const [index, file] of files.entries()) {
          const { storedName } = await imageStorage.save(file.buffer, imageTypes[index].extension);
          savedNames.push(storedName);
          imageUrls.push(`${publicBaseUrl.replace(/\/+$/, "")}${DESTINATION_IMAGE_PUBLIC_PATH}/${storedName}`);
        }

        return await transaction(async (connection) => {
          const destination = await destinationRepository.addGalleryImages(destinationId, imageUrls, connection);
          if (!destination) throw notFound();
          return destination;
        });
      } catch (error) {
        await Promise.all(savedNames.map((storedName) =>
          imageStorage.remove(storedName).catch((cleanupError) => {
            console.error("Không dọn được ảnh địa điểm chưa lưu:", cleanupError.code || "UNKNOWN");
          })));
        throw error;
      }
    },

    async deleteGalleryImage(destinationId, imageId) {
      const imageUrl = await transaction((connection) =>
        imageId === "cover"
          ? destinationRepository.removePrimaryImage(destinationId, connection)
          : destinationRepository.removeGalleryImage(destinationId, imageId, connection));
      if (!imageUrl) throw notFound();

      const storedName = getStoredNameFromUrl(imageUrl);
      const stillReferenced = storedName && destinationRepository.isImageUrlReferenced
        ? await destinationRepository.isImageUrlReferenced(imageUrl)
        : false;
      if (storedName && !stillReferenced) {
        await imageStorage.remove(storedName).catch((error) => console.error("Không xóa được ảnh địa điểm cũ:", error));
      }
      return { DDHA_MA: imageId, DDHA_URL: imageUrl };
    },

    async replaceGalleryImage(destinationId, imageId, file, { publicBaseUrl }) {
      const existing = await destinationRepository.findGalleryImage(destinationId, imageId);
      if (!existing) throw notFound();
      const imageType = detectDestinationImageType(file?.buffer);
      if (!imageType) {
        throw new AppError("Ảnh địa điểm chỉ nhận định dạng JPG, PNG hoặc WebP", 400, "DESTINATION_IMAGE_INVALID_TYPE");
      }
      const { storedName } = await imageStorage.save(file.buffer, imageType.extension);
      const imageUrl = `${publicBaseUrl.replace(/\/+$/, "")}${DESTINATION_IMAGE_PUBLIC_PATH}/${storedName}`;
      let previousUrl;
      try {
        previousUrl = await transaction((connection) =>
          destinationRepository.replaceGalleryImage(destinationId, imageId, imageUrl, connection));
        if (previousUrl === null) throw notFound();
      } catch (error) {
        await imageStorage.remove(storedName).catch(() => {});
        throw error;
      }
      const previousStoredName = getStoredNameFromUrl(previousUrl);
      const stillReferenced = previousStoredName && destinationRepository.isImageUrlReferenced
        ? await destinationRepository.isImageUrlReferenced(previousUrl)
        : false;
      if (previousStoredName && !stillReferenced) await imageStorage.remove(previousStoredName).catch(() => {});
      return destinationRepository.findById(destinationId);
    },

    async setPrimaryGalleryImage(destinationId, imageId) {
      const destination = await transaction((connection) =>
        destinationRepository.setPrimaryGalleryImage(destinationId, imageId, connection));
      if (!destination) throw notFound();
      return destination;
    },

    async reorderGalleryImages(destinationId, imageIds) {
      const destination = await transaction((connection) =>
        destinationRepository.reorderGalleryImages(destinationId, imageIds, connection));
      if (destination === null) throw notFound();
      if (destination === false) {
        throw new AppError("Danh sách ảnh không khớp với thư viện hiện tại", 400, "DESTINATION_IMAGE_ORDER_INVALID");
      }
      return destination;
    },

    // DELETE không xóa vật lý vì DIEM_THAM_QUAN của lịch trình đã lưu có thể đang tham chiếu.
    async hide(destinationId, { ifMatch } = {}) {
      assertIfMatchRequirement(ifMatch);
      const existing = await destinationRepository.findById(destinationId);
      if (!existing) throw notFound();
      const expectedVersion = resolveExpectedVersion(existing.DD_PHIEN_BAN, ifMatch);
      const destination = await destinationRepository.update(
        destinationId,
        { trangThai: HIDDEN },
        undefined,
        { expectedVersion },
      );
      if (!destination) {
        if (expectedVersion !== undefined) {
          const current = await destinationRepository.findById(destinationId).catch(() => null);
          if (current) throw (ifMatch?.provided ? versionConflictError(current.DD_PHIEN_BAN) : staleWriteError());
        }
        throw notFound();
      }
      return destination;
    },
  };
};

module.exports = { createDestinationService };
