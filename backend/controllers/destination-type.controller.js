const { createDestinationTypeService } = require("../services/destination-type.service");

const destinationTypeService = createDestinationTypeService();

const listDestinationTypes = async (req, res) => {
  const destinationTypes = await destinationTypeService.list();
  res.status(200).json({ success: true, data: { destinationTypes } });
};

const getDestinationType = async (req, res) => {
  const destinationType = await destinationTypeService.getById(req.params.id);
  res.status(200).json({ success: true, data: { destinationType } });
};

const createDestinationType = async (req, res) => {
  const destinationType = await destinationTypeService.create(req.body);
  res.status(201).json({ success: true, data: { destinationType } });
};

const updateDestinationType = async (req, res) => {
  const destinationType = await destinationTypeService.update(req.params.id, req.body);
  res.status(200).json({ success: true, data: { destinationType } });
};

const deleteDestinationType = async (req, res) => {
  await destinationTypeService.remove(req.params.id);
  res.status(200).json({ success: true, data: null });
};

module.exports = {
  listDestinationTypes,
  getDestinationType,
  createDestinationType,
  updateDestinationType,
  deleteDestinationType,
};
