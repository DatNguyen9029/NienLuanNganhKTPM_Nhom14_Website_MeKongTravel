const { randomUUID } = require("node:crypto");

const REQUEST_ID_HEADER = "X-Request-ID";
const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

// Chỉ chấp nhận ID do client/proxy gửi lên nếu đúng định dạng an toàn; ID lạ
// (chứa khoảng trắng, xuống dòng, quá dài) bị thay bằng UUID mới.
const resolveRequestId = (headerValue) => (
  typeof headerValue === "string" && VALID_REQUEST_ID.test(headerValue)
    ? headerValue
    : randomUUID()
);

const requestId = (req, res, next) => {
  const value = resolveRequestId(req.get(REQUEST_ID_HEADER));
  req.id = value;
  req.requestId = value;
  res.setHeader(REQUEST_ID_HEADER, value);
  next();
};

module.exports = {
  REQUEST_ID_HEADER,
  requestId,
  resolveRequestId,
};