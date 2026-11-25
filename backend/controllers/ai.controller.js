const { createAIService } = require("../services/ai.service");
const { createAIItineraryService } = require("../services/ai.itinerary.service");

const aiService = createAIService();
const aiItineraryService = createAIItineraryService();

const classifyRequest = async (req, res, next) => {
  try {
    const { tieuDe, noiDung } = req.body;
    const result = await aiService.classifyRequest(tieuDe, noiDung);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const draftReply = async (req, res, next) => {
  try {
    const { tieuDe, noiDung } = req.body;
    const result = await aiService.draftReply(tieuDe, noiDung);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const createItinerarySuggestion = async (req, res, next) => {
  try {
    const result = await aiItineraryService.createItinerarySuggestion(req.body);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const refineItinerarySuggestion = async (req, res, next) => {
  try {
    const result = await aiItineraryService.refineItinerarySuggestion(req.body);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  classifyRequest,
  draftReply,
  createItinerarySuggestion,
  refineItinerarySuggestion,
};