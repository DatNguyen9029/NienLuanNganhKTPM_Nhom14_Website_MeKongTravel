const { createAIService } = require("../services/ai.service");

const aiService = createAIService();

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

module.exports = {
  classifyRequest,
  draftReply,
};