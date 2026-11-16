const { createItineraryService } = require("../services/itinerary.service");
const { parseIfMatch, setVersionETag } = require("../utils/version");
const { parseIdempotencyKey } = require("../utils/idempotency");

const itineraryService = createItineraryService();

const createItinerary = async (req, res, next) => {
  try {
    const ndMa = req.user.sub;
    const result = await itineraryService.createItinerary(
      ndMa,
      req.body,
      { idempotencyKey: parseIdempotencyKey(req.get("Idempotency-Key")) },
    );
    setVersionETag(res, result?.LT_PHIEN_BAN);
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

const getItineraries = async (req, res, next) => {
  try {
    const ndMa = req.user.sub;
    const result = await itineraryService.getItineraries(ndMa);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

const getItinerary = async (req, res, next) => {
  try {
    const ndMa = req.user.sub;
    const result = await itineraryService.getItinerary(ndMa, req.params.id);
    setVersionETag(res, result.LT_PHIEN_BAN);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

const updateItinerary = async (req, res, next) => {
  try {
    const ndMa = req.user.sub;
    const result = await itineraryService.updateItinerary(
      ndMa,
      req.params.id,
      req.body,
      { ifMatch: parseIfMatch(req.get("If-Match")) },
    );
    setVersionETag(res, result.LT_PHIEN_BAN);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

const deleteItinerary = async (req, res, next) => {
  try {
    const ndMa = req.user.sub;
    await itineraryService.deleteItinerary(ndMa, req.params.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createItinerary,
  getItineraries,
  getItinerary,
  updateItinerary,
  deleteItinerary,
};
