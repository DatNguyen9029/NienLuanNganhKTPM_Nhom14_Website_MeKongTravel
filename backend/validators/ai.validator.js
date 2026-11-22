const Joi = require("joi");
const { itinerarySuggestionSchema, itineraryRefineSchema } = require("./ai.itinerary.validator");

const aiBaseSchema = Joi.object({
  tieuDe: Joi.string().trim().min(5).max(200).required(),
  noiDung: Joi.string().trim().min(10).max(1000).required(),
});

const classifySchema = aiBaseSchema;

const draftReplySchema = aiBaseSchema;

module.exports = {
  classifySchema,
  draftReplySchema,
  itinerarySuggestionSchema,
  itineraryRefineSchema,
};