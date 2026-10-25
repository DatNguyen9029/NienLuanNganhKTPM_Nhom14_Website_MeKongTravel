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

  if (source === "query") {
    // Express 5 exposes req.query through a getter, so replace it with the
    // validated value to preserve Joi defaults and numeric conversions.
    Object.defineProperty(req, "query", {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    });
  } else {
    req[source] = value;
  }
  next();
};

module.exports = validate;
