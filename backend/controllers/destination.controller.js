const { createDestinationService } = require("../services/destination.service");
const { isAdmin } = require("../middleware/optional-auth.middleware");

const destinationService = createDestinationService();

const listDestinations = async (req, res) => {
  const result = await destinationService.list(req.query, { isAdmin: isAdmin(req.user) });
  res.status(200).json({ success: true, data: result });
};

const getDestination = async (req, res) => {
  const result = await destinationService.getDetail(req.params.id, { isAdmin: isAdmin(req.user) });
  res.status(200).json({ success: true, data: result });
};

const createDestination = async (req, res) => {
  const destination = await destinationService.create(req.body);
  res.status(201).json({ success: true, data: { destination } });
};

const updateDestination = async (req, res) => {
  const destination = await destinationService.update(req.params.id, req.body);
  res.status(200).json({ success: true, data: { destination } });
};

const hideDestination = async (req, res) => {
  const destination = await destinationService.hide(req.params.id);
  res.status(200).json({ success: true, data: { destination } });
};

module.exports = {
  listDestinations,
  getDestination,
  createDestination,
  updateDestination,
  hideDestination,
};
