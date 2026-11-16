// Giai đoạn chuyển tiếp: If-Match là tùy chọn để client cũ tiếp tục hoạt động.
// Sau khi frontend phát hành bản có gửi If-Match, bật REQUIRE_IF_MATCH=true để
// buộc mọi thao tác ghi có kiểm soát phiên bản.
const isIfMatchRequired = (env = process.env) => {
  const value = String(env.REQUIRE_IF_MATCH ?? "").trim().toLowerCase();
  return value === "true" || value === "1" || value === "yes";
};

module.exports = { isIfMatchRequired };
