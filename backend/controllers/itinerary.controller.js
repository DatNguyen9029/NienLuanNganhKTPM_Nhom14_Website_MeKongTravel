const { createItineraryService } = require("../services/itinerary.service");

const itineraryService = createItineraryService();

const createItinerary = async (req, res, next) => {
  try {
    const ndMa = req.user.sub;
    const result = await itineraryService.createItinerary(ndMa, req.body);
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
    );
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
