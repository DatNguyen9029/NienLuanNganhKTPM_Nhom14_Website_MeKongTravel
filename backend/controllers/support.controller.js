const { createSupportService } = require("../services/support.service");
const { createAttachmentService } = require("../services/attachment.service");

const supportService = createSupportService();
const attachmentService = createAttachmentService();

const createSupportRequest = async (req, res) => {
  const supportRequest = await supportService.createRequest(req.user.sub, req.body);
  res.status(201).json({
    success: true,
    data: { supportRequest },
  });
};

const listSupportRequestsForUser = async (req, res) => {
  const result = await supportService.listForUser(req.user.sub, req.query);
  res.status(200).json({ success: true, data: result });
};

const getSupportRequestForUser = async (req, res) => {
  const supportRequest = await supportService.getDetailForUser(req.user.sub, req.params.id);
  res.status(200).json({ success: true, data: { supportRequest } });
};

const uploadAttachment = async (req, res) => {
  const attachment = await attachmentService.upload(req.user.sub, req.params.id, req.file);
  res.status(201).json({
    success: true,
    data: { attachment },
  });
};

const listSupportRequestsForAdmin = async (req, res) => {
  const result = await supportService.listForAdmin(req.query);
  res.status(200).json({ success: true, data: result });
};

const getSupportRequestForAdmin = async (req, res) => {
  const supportRequest = await supportService.getDetailForAdmin(req.params.id);
  res.status(200).json({ success: true, data: { supportRequest } });
};

const updateSupportRequestForAdmin = async (req, res) => {
  const result = await supportService.updateForAdmin(req.user.sub, req.params.id, req.body);
  res.status(200).json({ success: true, data: result });
};

const downloadAttachment = async (req, res) => {
  const download = await attachmentService.download(req.user, req.params.attachmentId);
  res.attachment(download.fileName);
  res.type(download.mimeType);
  res.status(200).send(download.buffer);
};

module.exports = {
  createSupportRequest,
  listSupportRequestsForUser,
  getSupportRequestForUser,
  uploadAttachment,
  listSupportRequestsForAdmin,
  getSupportRequestForAdmin,
  updateSupportRequestForAdmin,
  downloadAttachment,
};
