const { createDestinationService } = require("../services/destination.service");
const { isAdmin } = require("../middleware/optional-auth.middleware");
const { parseIfMatch, setVersionETag } = require("../utils/version");

const destinationService = createDestinationService();

const listDestinations = async (req, res) => {
  const result = await destinationService.list(req.query, { isAdmin: isAdmin(req.user) });
  res.status(200).json({ success: true, data: result });
};

const getDestination = async (req, res) => {
  const result = await destinationService.getDetail(req.params.id, { isAdmin: isAdmin(req.user) });
  setVersionETag(res, result.destination?.DD_PHIEN_BAN);
  res.status(200).json({ success: true, data: result });
};

const createDestination = async (req, res) => {
  const destination = await destinationService.create(req.body);
  setVersionETag(res, destination?.DD_PHIEN_BAN);
  res.status(201).json({ success: true, data: { destination } });
};

const updateDestination = async (req, res) => {
  const destination = await destinationService.update(req.params.id, req.body, {
    ifMatch: parseIfMatch(req.get("If-Match")),
  });
  setVersionETag(res, destination?.DD_PHIEN_BAN);
  res.status(200).json({ success: true, data: { destination } });
};

// URL công khai của ảnh: ưu tiên PUBLIC_BASE_URL trong .env, nếu không có thì lấy theo host của request.
const uploadDestinationImage = async (req, res) => {
  const publicBaseUrl = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`;
  const destination = await destinationService.uploadImage(req.params.id, req.file, { publicBaseUrl });
  res.status(200).json({ success: true, data: { destination } });
};

const uploadDestinationImages = async (req, res) => {
  const publicBaseUrl = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`;
  const destination = await destinationService.uploadGalleryImages(req.params.id, req.files, { publicBaseUrl });
  res.status(200).json({ success: true, data: { destination } });
};

const deleteDestinationImage = async (req, res) => {
  const image = await destinationService.deleteGalleryImage(req.params.id, req.params.imageId);
  res.status(200).json({ success: true, data: { image } });
};

const replaceDestinationImage = async (req, res) => {
  const publicBaseUrl = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`;
  const destination = await destinationService.replaceGalleryImage(
    req.params.id, req.params.imageId, req.file, { publicBaseUrl },
  );
  res.status(200).json({ success: true, data: { destination } });
};

const setPrimaryDestinationImage = async (req, res) => {
  const destination = await destinationService.setPrimaryGalleryImage(req.params.id, req.params.imageId);
  res.status(200).json({ success: true, data: { destination } });
};

const reorderDestinationImages = async (req, res) => {
  const destination = await destinationService.reorderGalleryImages(req.params.id, req.body.imageIds);
  res.status(200).json({ success: true, data: { destination } });
};

const hideDestination = async (req, res) => {
  const destination = await destinationService.hide(req.params.id, {
    ifMatch: parseIfMatch(req.get("If-Match")),
  });
  setVersionETag(res, destination?.DD_PHIEN_BAN);
  res.status(200).json({ success: true, data: { destination } });
};

module.exports = {
  listDestinations,
  getDestination,
  createDestination,
  updateDestination,
  uploadDestinationImage,
  uploadDestinationImages,
  deleteDestinationImage,
  replaceDestinationImage,
  setPrimaryDestinationImage,
  reorderDestinationImages,
  hideDestination,
};
