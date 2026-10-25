const { createAuthService } = require("../services/auth.service");

const authService = createAuthService();

const register = async (req, res) => {
  const user = await authService.register(req.body);
  res.status(201).json({
    success: true,
    data: { user },
  });
};

const login = async (req, res) => {
  const result = await authService.login(req.body);
  res.status(200).json({ success: true, data: result });
};

const logout = async (req, res) => {
  res.status(200).json({
    success: true,
    data: null,
    message: "Đăng xuất thành công. Frontend cần xóa access token.",
  });
};

module.exports = { register, login, logout };
