const Joi = require("joi");

const destinationTypeFields = {
  ten: Joi.string().trim().min(2).max(100),
  moTa: Joi.string().trim().max(254).allow(null, ""),
};

const createDestinationTypeSchema = Joi.object(destinationTypeFields).fork(["ten"], (schema) => schema.required());

const updateDestinationTypeSchema = Joi.object(destinationTypeFields).min(1);

module.exports = { createDestinationTypeSchema, updateDestinationTypeSchema };
