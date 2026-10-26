const AppError = require("../utils/app-error");

const validate = (schema, source = "body") => (req, res, next) => {
  const { error, value } = schema.validate(req[source], {
    abortEarly: false,
    allowUnknown: false,
    convert: true,
  });

  if (error) {
    const details = error.details.map((detail) => ({
      field: detail.path.join("."),
      message: detail.message,
    }));

    return next(new AppError("Dữ liệu không hợp lệ", 400, "VALIDATION_ERROR", details));
  }

  // Express 5 định nghĩa req.query là getter nên không gán trực tiếp được.
  if (source === "query") {
    Object.defineProperty(req, "query", { value, writable: true, configurable: true, enumerable: true });
  } else {
    req[source] = value;
  }
  next();
};

module.exports = validate;
