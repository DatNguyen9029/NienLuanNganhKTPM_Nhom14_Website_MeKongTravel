const { createUserService } = require("../services/user.service");

const userService = createUserService();

const getProfile = async (req, res) => {
  const user = await userService.getProfile(req.user.sub);
  res.status(200).json({ success: true, data: { user } });
};

const updateProfile = async (req, res) => {
  const user = await userService.updateProfile(req.user.sub, req.body);
  res.status(200).json({ success: true, data: { user } });
};

module.exports = { getProfile, updateProfile };
