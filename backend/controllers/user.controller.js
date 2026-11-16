const { createUserService } = require("../services/user.service");
const { parseIfMatch, setVersionETag } = require("../utils/version");

const userService = createUserService();

const getProfile = async (req, res) => {
  const user = await userService.getProfile(req.user.sub);
  setVersionETag(res, user?.ND_PHIEN_BAN);
  res.status(200).json({ success: true, data: { user } });
};

const updateProfile = async (req, res) => {
  const user = await userService.updateProfile(req.user.sub, req.body, {
    ifMatch: parseIfMatch(req.get("If-Match")),
  });
  setVersionETag(res, user?.ND_PHIEN_BAN);
  res.status(200).json({ success: true, data: { user } });
};

const listUsers = async (req, res) => {
  const result = await userService.listUsers(req.query);
  res.status(200).json({ success: true, data: result });
};

const updateUserStatus = async (req, res) => {
  const user = await userService.updateStatus(req.user.sub, req.params.id, req.body, {
    ifMatch: parseIfMatch(req.get("If-Match")),
  });
  setVersionETag(res, user?.ND_PHIEN_BAN);
  res.status(200).json({ success: true, data: { user } });
};

module.exports = { getProfile, updateProfile, listUsers, updateUserStatus };
