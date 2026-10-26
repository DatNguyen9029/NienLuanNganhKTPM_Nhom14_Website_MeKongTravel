const defaultDestinationTypeRepository = require("../repositories/destination-type.repository");
const defaultTransaction = require("../utils/transaction");
const AppError = require("../utils/app-error");

const notFound = () => new AppError("Không tìm thấy loại địa điểm", 404, "RESOURCE_NOT_FOUND");
const duplicateName = () => new AppError("Tên loại địa điểm đã tồn tại", 409, "DESTINATION_TYPE_EXISTS");

const normalizeInput = ({ ten, moTa }) => ({
  ten,
  moTa: moTa === "" ? null : moTa,
});

const createDestinationTypeService = ({
  destinationTypeRepository = defaultDestinationTypeRepository,
  transaction = defaultTransaction,
} = {}) => {
  const assertNameAvailable = async (name, currentId) => {
    if (name === undefined) return;

    const existing = await destinationTypeRepository.findByName(name);
    if (existing && existing.LDD_MA !== currentId) throw duplicateName();
  };

  const rethrowDuplicate = (error) => {
    if (error.code === "ER_DUP_ENTRY") throw duplicateName();
    throw error;
  };

  return {
    async list() {
      return destinationTypeRepository.list();
    },

    async getById(typeId) {
      const destinationType = await destinationTypeRepository.findById(typeId);
      if (!destinationType) throw notFound();
      return destinationType;
    },

    async create(data) {
      await assertNameAvailable(data.ten);

      try {
        return await destinationTypeRepository.create(normalizeInput(data));
      } catch (error) {
        return rethrowDuplicate(error);
      }
    },

    async update(typeId, data) {
      if (!(await destinationTypeRepository.findById(typeId))) throw notFound();
      await assertNameAvailable(data.ten, typeId);

      try {
        const destinationType = await destinationTypeRepository.update(typeId, normalizeInput(data));
        if (!destinationType) throw notFound();
        return destinationType;
      } catch (error) {
        return rethrowDuplicate(error);
      }
    },

    // Kiểm tra và xóa trong cùng transaction, khóa dòng loại để không có địa điểm mới được gán vào giữa chừng.
    // FK_DD_LDD (ON DELETE RESTRICT) là lớp bảo vệ cuối cùng.
    async remove(typeId) {
      const inUse = (count) =>
        new AppError(
          `Loại địa điểm đang được ${count} địa điểm sử dụng (kể cả địa điểm đã ẩn), hãy chuyển các địa điểm sang loại khác trước khi xóa`,
          409,
          "DESTINATION_TYPE_IN_USE",
        );

      try {
        await transaction(async (connection) => {
          if (!(await destinationTypeRepository.lockById(typeId, connection))) throw notFound();

          const count = await destinationTypeRepository.countDestinations(typeId, connection);
          if (count > 0) throw inUse(count);

          await destinationTypeRepository.remove(typeId, connection);
        });
      } catch (error) {
        if (error.code === "ER_ROW_IS_REFERENCED_2" || error.code === "ER_ROW_IS_REFERENCED") throw inUse("một số");
        throw error;
      }
    },
  };
};

module.exports = { createDestinationTypeService };
