// Dữ liệu mẫu phục vụ demo (T12). Giờ mở cửa, chi phí (VNĐ/người) và thời gian tham quan (giờ)
// chỉ mang tính tham khảo, cần cập nhật lại theo thực tế trước khi đưa vào sử dụng.
// Tỉnh/thành theo 13 đơn vị hành chính ĐBSCL quen thuộc trong du lịch, mã hành chính cũ.

const provinces = [
  { ten: "An Giang", maHc: "89", moTa: "Vùng Bảy Núi, Châu Đốc và rừng tràm Trà Sư" },
  { ten: "Bạc Liêu", maHc: "95", moTa: "Quê hương đờn ca tài tử, cánh đồng điện gió ven biển" },
  { ten: "Bến Tre", maHc: "83", moTa: "Xứ dừa với các cồn và miệt vườn ven sông Tiền" },
  { ten: "Cà Mau", maHc: "96", moTa: "Cực Nam Tổ quốc, rừng đước và rừng tràm U Minh" },
  { ten: "Cần Thơ", maHc: "92", moTa: "Thành phố trung tâm vùng, chợ nổi Cái Răng và bến Ninh Kiều" },
  { ten: "Đồng Tháp", maHc: "87", moTa: "Đất sen hồng, Tràm Chim và làng hoa Sa Đéc" },
  { ten: "Hậu Giang", maHc: "93", moTa: "Chợ nổi Ngã Bảy và khu bảo tồn Lung Ngọc Hoàng" },
  { ten: "Kiên Giang", maHc: "91", moTa: "Đảo ngọc Phú Quốc, Hà Tiên và biển đảo phía Tây Nam" },
  { ten: "Long An", maHc: "80", moTa: "Cửa ngõ miền Tây, vùng Đồng Tháp Mười" },
  { ten: "Sóc Trăng", maHc: "94", moTa: "Văn hóa Kinh, Hoa, Khmer với nhiều ngôi chùa đặc sắc" },
  { ten: "Tiền Giang", maHc: "82", moTa: "Chợ nổi Cái Bè, cù lao Thới Sơn và chùa Vĩnh Tràng" },
  { ten: "Trà Vinh", maHc: "84", moTa: "Vùng đất của hơn một trăm ngôi chùa Khmer" },
  { ten: "Vĩnh Long", maHc: "86", moTa: "Cù lao An Bình, làng gốm Mang Thít" },
];

const destinationTypes = [
  { ten: "Chợ nổi", moTa: "Chợ họp trên sông, đặc trưng sông nước miền Tây" },
  { ten: "Di tích lịch sử - văn hóa", moTa: "Nhà cổ, đền, khu lưu niệm và di tích được xếp hạng" },
  { ten: "Chùa - công trình tôn giáo", moTa: "Chùa, miếu, thiền viện và công trình tín ngưỡng" },
  { ten: "Du lịch sinh thái", moTa: "Vườn quốc gia, rừng tràm, cồn và miệt vườn" },
  { ten: "Biển - đảo", moTa: "Bãi biển, đảo và mũi đất ven biển" },
  { ten: "Làng nghề truyền thống", moTa: "Làng nghề thủ công và đặc sản địa phương" },
  { ten: "Điểm tham quan - check-in", moTa: "Công viên, bến sông và điểm chụp ảnh nổi tiếng" },
];

// [tên, tỉnh/thành, loại, địa chỉ, mô tả, giờ mở, giờ đóng, chi phí tham khảo, thời gian tham quan]
const destinationRows = [
  ["Chợ nổi Cái Răng", "Cần Thơ", "Chợ nổi", "Sông Cần Thơ, quận Cái Răng, TP. Cần Thơ", "Chợ nổi lớn nhất miền Tây, ghe xuồng buôn bán nông sản từ sáng sớm; du khách thường thuê thuyền từ bến Ninh Kiều.", "05:00", "09:00", 150000, 2.5],
  ["Bến Ninh Kiều", "Cần Thơ", "Điểm tham quan - check-in", "Đường Hai Bà Trưng, quận Ninh Kiều, TP. Cần Thơ", "Bến sông biểu tượng của Cần Thơ, có cầu đi bộ, chợ đêm và du thuyền trên sông Hậu vào buổi tối.", null, null, 0, 1.5],
  ["Nhà cổ Bình Thủy", "Cần Thơ", "Di tích lịch sử - văn hóa", "144 Bùi Hữu Nghĩa, quận Bình Thủy, TP. Cần Thơ", "Ngôi nhà cổ kết hợp kiến trúc Pháp và Việt hơn trăm năm tuổi, là bối cảnh của nhiều bộ phim nổi tiếng.", "08:00", "17:00", 20000, 1],
  ["Thiền viện Trúc Lâm Phương Nam", "Cần Thơ", "Chùa - công trình tôn giáo", "Ấp Nhơn Lộc 1, thị trấn Phong Điền, huyện Phong Điền, TP. Cần Thơ", "Thiền viện lớn nhất miền Tây Nam Bộ với kiến trúc gỗ truyền thống, khuôn viên rộng và yên tĩnh.", "06:00", "18:00", 0, 1.5],
  ["Làng nổi Tân Lập", "Long An", "Du lịch sinh thái", "Xã Tân Lập, huyện Mộc Hóa, tỉnh Long An", "Khu sinh thái rừng tràm vùng Đồng Tháp Mười với đường đi bộ xuyên rừng, tháp quan sát và đi xuồng trên kênh.", "07:00", "17:00", 150000, 3],
  ["Nhà trăm cột", "Long An", "Di tích lịch sử - văn hóa", "Ấp Bình Hòa, xã Long Hựu Đông, huyện Cần Đước, tỉnh Long An", "Ngôi nhà gỗ cổ với 120 cột gỗ quý, chạm khắc tinh xảo theo phong cách thợ Huế, xây dựng cuối thế kỷ XIX.", "07:00", "17:00", 0, 1],
  ["Chùa Vĩnh Tràng", "Tiền Giang", "Chùa - công trình tôn giáo", "60A Nguyễn Trung Trực, xã Trung An, TP. Mỹ Tho, tỉnh Tiền Giang", "Ngôi chùa cổ kết hợp kiến trúc Á - Âu, nổi bật với tượng Phật lớn và các mảng khảm sành sứ.", "07:00", "17:00", 0, 1],
  ["Cù lao Thới Sơn", "Tiền Giang", "Du lịch sinh thái", "Xã Thới Sơn, TP. Mỹ Tho, tỉnh Tiền Giang", "Cù lao trên sông Tiền với vườn trái cây, đi xuồng ba lá trong rạch dừa nước và nghe đờn ca tài tử.", "07:00", "17:00", 200000, 3],
  ["Chợ nổi Cái Bè", "Tiền Giang", "Chợ nổi", "Sông Tiền, thị trấn Cái Bè, huyện Cái Bè, tỉnh Tiền Giang", "Chợ nổi lâu đời trên sông Tiền, giáp ranh ba tỉnh Tiền Giang, Bến Tre và Vĩnh Long.", "05:00", "09:00", 150000, 2],
  ["Cồn Phụng", "Bến Tre", "Du lịch sinh thái", "Xã Tân Thạch, huyện Châu Thành, tỉnh Bến Tre", "Cồn nổi trên sông Tiền với di tích Đạo Dừa, lò kẹo dừa và trải nghiệm miệt vườn.", "07:00", "18:00", 30000, 2.5],
  ["Làng nghề kẹo dừa Bến Tre", "Bến Tre", "Làng nghề truyền thống", "Phường 7, TP. Bến Tre, tỉnh Bến Tre", "Các cơ sở làm kẹo dừa thủ công, du khách xem quy trình nấu, cắt, gói kẹo và mua đặc sản.", "07:00", "17:00", 0, 1],
  ["Cù lao An Bình", "Vĩnh Long", "Du lịch sinh thái", "Xã An Bình, huyện Long Hồ, tỉnh Vĩnh Long", "Cù lao xanh mát với vườn trái cây, homestay nhà vườn và các tuyến xe đạp ven kênh rạch.", "07:00", "17:00", 0, 3],
  ["Văn Thánh Miếu Vĩnh Long", "Vĩnh Long", "Di tích lịch sử - văn hóa", "Đường Trần Phú, phường 4, TP. Vĩnh Long, tỉnh Vĩnh Long", "Một trong ba Văn Thánh Miếu ở Nam Bộ, thờ Khổng Tử và các bậc hiền nho, di tích quốc gia.", "07:00", "17:00", 0, 1],
  ["Làng gốm Mang Thít", "Vĩnh Long", "Làng nghề truyền thống", "Xã Nhơn Phú, huyện Mang Thít, tỉnh Vĩnh Long", "Làng gốm đỏ ven sông Cổ Chiên với hàng trăm lò gạch, gốm hình tổ ong, được gọi là vương quốc gốm đỏ.", "07:00", "17:00", 0, 1.5],
  ["Ao Bà Om", "Trà Vinh", "Di tích lịch sử - văn hóa", "Phường 8, TP. Trà Vinh, tỉnh Trà Vinh", "Thắng cảnh quốc gia gắn với truyền thuyết người Khmer, bao quanh bởi hàng cây dầu cổ thụ rễ nổi.", null, null, 0, 1],
  ["Chùa Âng", "Trà Vinh", "Chùa - công trình tôn giáo", "Phường 8, TP. Trà Vinh, tỉnh Trà Vinh", "Ngôi chùa Khmer cổ kính nằm cạnh Ao Bà Om, kiến trúc Angkor đặc trưng, là di tích quốc gia.", "06:00", "18:00", 0, 1],
  ["Biển Ba Động", "Trà Vinh", "Biển - đảo", "Xã Trường Long Hòa, thị xã Duyên Hải, tỉnh Trà Vinh", "Bãi biển hoang sơ với hàng phi lao, rặng dừa và những đụn cát chạy dọc bờ.", null, null, 10000, 3],
  ["Vườn quốc gia Tràm Chim", "Đồng Tháp", "Du lịch sinh thái", "Thị trấn Tràm Chim, huyện Tam Nông, tỉnh Đồng Tháp", "Khu Ramsar với hệ sinh thái đất ngập nước Đồng Tháp Mười, nơi cư trú của sếu đầu đỏ và nhiều loài chim.", "07:00", "17:00", 30000, 4],
  ["Làng hoa Sa Đéc", "Đồng Tháp", "Làng nghề truyền thống", "Phường Tân Quy Đông, TP. Sa Đéc, tỉnh Đồng Tháp", "Làng hoa trăm năm tuổi với giàn hoa nổi trên liếp, rực rỡ nhất vào dịp trước Tết Nguyên đán.", "07:00", "18:00", 0, 1.5],
  ["Nhà cổ Huỳnh Thủy Lê", "Đồng Tháp", "Di tích lịch sử - văn hóa", "255A Nguyễn Huệ, phường 2, TP. Sa Đéc, tỉnh Đồng Tháp", "Ngôi nhà cổ gắn với tiểu thuyết Người tình của Marguerite Duras, giao thoa kiến trúc Hoa - Pháp.", "08:00", "17:00", 30000, 1],
  ["Khu di tích Gò Tháp", "Đồng Tháp", "Di tích lịch sử - văn hóa", "Xã Tân Kiều, huyện Tháp Mười, tỉnh Đồng Tháp", "Di tích quốc gia đặc biệt gồm dấu tích văn hóa Óc Eo và đền thờ Thiên Hộ Dương, Đốc binh Kiều.", "07:00", "17:00", 10000, 2],
  ["Rừng tràm Trà Sư", "An Giang", "Du lịch sinh thái", "Xã Văn Giáo, thị xã Tịnh Biên, tỉnh An Giang", "Rừng tràm ngập nước phủ bèo xanh, du khách đi xuồng máy và xuồng ba lá ngắm chim, lên tháp quan sát.", "06:00", "18:00", 150000, 2.5],
  ["Miếu Bà Chúa Xứ Núi Sam", "An Giang", "Chùa - công trình tôn giáo", "Phường Núi Sam, TP. Châu Đốc, tỉnh An Giang", "Trung tâm tín ngưỡng lớn của Nam Bộ, lễ hội Vía Bà Chúa Xứ là di sản văn hóa phi vật thể quốc gia.", null, null, 0, 1.5],
  ["Núi Cấm", "An Giang", "Du lịch sinh thái", "Xã An Hảo, thị xã Tịnh Biên, tỉnh An Giang", "Ngọn núi cao nhất miền Tây với tượng Phật Di Lặc, hồ Thủy Liêm và cáp treo ngắm vùng Bảy Núi.", "06:00", "18:00", 200000, 4],
  ["Chợ nổi Long Xuyên", "An Giang", "Chợ nổi", "Sông Hậu, phường Mỹ Long, TP. Long Xuyên, tỉnh An Giang", "Chợ nổi sầm uất trên sông Hậu, nơi trao đổi trái cây, rau củ và nông sản vùng đầu nguồn.", "05:00", "08:00", 150000, 2],
  ["Bãi Sao", "Kiên Giang", "Biển - đảo", "Khu phố 7, phường An Thới, TP. Phú Quốc, tỉnh Kiên Giang", "Bãi biển cát trắng mịn, nước trong xanh ở phía Nam đảo Phú Quốc, thích hợp tắm biển và chơi thể thao nước.", null, null, 0, 3],
  ["Cáp treo Hòn Thơm", "Kiên Giang", "Biển - đảo", "Phường An Thới, TP. Phú Quốc, tỉnh Kiên Giang", "Tuyến cáp treo vượt biển nối Phú Quốc với đảo Hòn Thơm, ngắm toàn cảnh quần đảo An Thới.", "09:00", "17:00", 600000, 5],
  ["Mũi Nai Hà Tiên", "Kiên Giang", "Biển - đảo", "Phường Pháo Đài, TP. Hà Tiên, tỉnh Kiên Giang", "Mũi đất nhô ra biển với bãi tắm, ngọn hải đăng và điểm ngắm hoàng hôn trên vịnh Thái Lan.", "06:00", "18:00", 20000, 2],
  ["Chợ nổi Ngã Bảy", "Hậu Giang", "Chợ nổi", "Phường Ngã Bảy, TP. Ngã Bảy, tỉnh Hậu Giang", "Chợ nổi nơi bảy ngả sông giao nhau, còn gọi là chợ nổi Phụng Hiệp, gắn với nhiều câu hò miền Tây.", "05:00", "09:00", 100000, 2],
  ["Khu bảo tồn thiên nhiên Lung Ngọc Hoàng", "Hậu Giang", "Du lịch sinh thái", "Xã Phương Bình, huyện Phụng Hiệp, tỉnh Hậu Giang", "Vùng đất ngập nước rộng lớn được ví như lá phổi xanh của Hậu Giang, có nhiều loài chim và cá quý.", "07:00", "17:00", 0, 3],
  ["Chùa Dơi", "Sóc Trăng", "Chùa - công trình tôn giáo", "Đường Văn Ngọc Chính, phường 3, TP. Sóc Trăng, tỉnh Sóc Trăng", "Ngôi chùa Khmer cổ (chùa Mahatup) nổi tiếng với đàn dơi quạ treo mình trên những tán cây cổ thụ.", "06:00", "18:00", 0, 1],
  ["Chùa Chén Kiểu", "Sóc Trăng", "Chùa - công trình tôn giáo", "Xã Đại Tâm, huyện Mỹ Xuyên, tỉnh Sóc Trăng", "Chùa Khmer có tường và cột trang trí bằng hàng nghìn mảnh chén, đĩa sứ, kiến trúc độc đáo.", "06:00", "18:00", 0, 1],
  ["Nhà Công tử Bạc Liêu", "Bạc Liêu", "Di tích lịch sử - văn hóa", "13 Điện Biên Phủ, phường 3, TP. Bạc Liêu, tỉnh Bạc Liêu", "Dinh thự kiến trúc Pháp của gia đình Công tử Bạc Liêu Trần Trinh Huy, gắn với nhiều giai thoại ăn chơi.", "07:00", "19:00", 40000, 1],
  ["Cánh đồng điện gió Bạc Liêu", "Bạc Liêu", "Điểm tham quan - check-in", "Xã Vĩnh Trạch Đông, TP. Bạc Liêu, tỉnh Bạc Liêu", "Hàng chục trụ điện gió khổng lồ vươn ra biển, điểm chụp ảnh nổi tiếng nhất vào lúc hoàng hôn.", "07:00", "18:00", 20000, 1.5],
  ["Khu lưu niệm Cao Văn Lầu", "Bạc Liêu", "Di tích lịch sử - văn hóa", "Đường Cao Văn Lầu, phường 2, TP. Bạc Liêu, tỉnh Bạc Liêu", "Khu lưu niệm nghệ thuật đờn ca tài tử Nam Bộ và nhạc sĩ Cao Văn Lầu, tác giả bài Dạ cổ hoài lang.", "07:00", "17:00", 0, 1],
  ["Mũi Cà Mau", "Cà Mau", "Du lịch sinh thái", "Xã Đất Mũi, huyện Ngọc Hiển, tỉnh Cà Mau", "Điểm cực Nam phần đất liền với cột mốc tọa độ, biểu tượng mũi thuyền và rừng đước ngập mặn.", "07:00", "17:00", 50000, 4],
  ["Vườn quốc gia U Minh Hạ", "Cà Mau", "Du lịch sinh thái", "Xã Khánh An, huyện U Minh, tỉnh Cà Mau", "Rừng tràm trên đất than bùn rộng lớn, du khách đi xuồng, câu cá, lên tháp canh ngắm rừng.", "07:00", "17:00", 30000, 4],
];

const destinations = destinationRows.map(
  ([ten, tinhThanh, loai, diaChi, moTa, gioMo, gioDong, chiPhiThamKhao, thoiGianThamQuan]) => ({
    ten,
    tinhThanh,
    loai,
    diaChi,
    moTa,
    gioMo,
    gioDong,
    chiPhiThamKhao,
    thoiGianThamQuan,
  }),
);

module.exports = { provinces, destinationTypes, destinations };
