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

  req[source] = value;
  next();
};

module.exports = validate;
