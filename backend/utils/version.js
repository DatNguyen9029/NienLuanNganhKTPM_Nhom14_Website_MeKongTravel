const AppError = require("./app-error");
const { isIfMatchRequired } = require("../config/concurrency.config");

// If-Match theo chuẩn HTTP dùng ETag dạng "3" hoặc W/"3". Chỉ hỗ trợ một giá trị
// số vì mỗi bản ghi có đúng một PHIEN_BAN tăng dần.
const NUMERIC_ETAG = /^(?:W\/)?"?(\d+)"?$/;

const parseIfMatch = (headerValue) => {
  if (headerValue === undefined || headerValue === null || headerValue === "") {
    return { provided: false, expectedVersion: null };
  }

  const value = String(headerValue).trim();
  if (value === "*") return { provided: true, expectedVersion: null };

  const match = NUMERIC_ETAG.exec(value);
  if (!match) {
    throw new AppError("If-Match không hợp lệ", 400, "INVALID_IF_MATCH", [
      {
        field: "If-Match",
        message: 'Gửi ETag dạng "3" hoặc W/"3".',
      },
    ]);
  }

  return { provided: true, expectedVersion: Number(match[1]) };
};

const formatETag = (version) => (
  version === undefined || version === null ? null : `"${version}"`
);

const setVersionETag = (res, version) => {
  const etag = formatETag(version);
  if (etag) res.set("ETag", etag);
};

const versionConflictError = (currentVersion) => new AppError(
  "Dữ liệu đã được người khác cập nhật. Vui lòng tải lại trước khi lưu.",
  412,
  "VERSION_CONFLICT",
  [{
    field: "If-Match",
    message: "Bản ghi đã thay đổi so với bản bạn đang sửa.",
    currentVersion: currentVersion ?? null,
  }],
);

const staleWriteError = () => new AppError(
  "Dữ liệu đang được người khác cập nhật. Vui lòng thử lại.",
  409,
  "CONFLICT_RETRY",
);

const assertIfMatchRequirement = (ifMatch, { required = isIfMatchRequired() } = {}) => {
  if (required && !ifMatch?.provided) {
    throw new AppError(
      "Thiếu If-Match cho thao tác cập nhật",
      428,
      "PRECONDITION_REQUIRED",
      [{ field: "If-Match", message: 'Gửi kèm ETag của bản ghi đang sửa.' }],
    );
  }
};

// Kiểm tra If-Match (nếu có) và trả về version dùng cho câu UPDATE CAS.
// Khi client chưa gửi If-Match trong giai đoạn chuyển tiếp, vẫn dùng version
// vừa đọc để câu UPDATE không ghi đè thay đổi chen giữa.
const resolveExpectedVersion = (currentVersion, ifMatch = {}) => {
  if (currentVersion === undefined || currentVersion === null) return undefined;
  if (!ifMatch.provided || ifMatch.expectedVersion === null) return Number(currentVersion);
  if (Number(currentVersion) !== ifMatch.expectedVersion) {
    throw versionConflictError(currentVersion);
  }
  return ifMatch.expectedVersion;
};

module.exports = {
  assertIfMatchRequirement,
  formatETag,
  parseIfMatch,
  resolveExpectedVersion,
  setVersionETag,
  staleWriteError,
  versionConflictError,
};
