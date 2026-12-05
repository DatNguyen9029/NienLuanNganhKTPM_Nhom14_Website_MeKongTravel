const crypto = require("node:crypto");

const AppError = require("../utils/app-error");
const {
  callGemini,
  createAIClient: defaultCreateAIClient,
  assertAIConfiguration,
  AIParseError,
  logger,
} = require("./ai.service");
const { AI_TIMEOUT_MS, getAIConfigurationProblem } = require("../config/ai.config");

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_DAYS = 7;
const MAX_ITINERARY_ATTEMPTS = 2;
const MAX_DESTINATIONS_PER_PROVINCE = 12;
const MAX_DAILY_SPOTS = 3;
const MAX_DAILY_VISIT_MINUTES = 8 * 60;
const EARLIEST_ACTIVITY_MINUTES = 5 * 60;
const LATEST_ACTIVITY_MINUTES = 21 * 60 + 30;
const MIN_SAME_PROVINCE_TRANSFER_MINUTES = 45;
const MIN_UNKNOWN_TRANSFER_MINUTES = 60;
const MIN_MEAL_BREAK_MINUTES = 60;
const LUNCH_WINDOW_START = 11 * 60 + 30;
const LUNCH_WINDOW_END = 14 * 60;
const DINNER_WINDOW_START = 17 * 60 + 30;
const DINNER_WINDOW_END = 20 * 60;
const MIN_OVERNIGHT_REST_MINUTES = 10 * 60;
// Điểm tham chiếu du lịch cấp tỉnh, không thay thế tọa độ từng địa điểm hay dữ liệu chỉ đường.
const PROVINCE_TRAVEL_POINTS = {
  "An Giang": [10.7, 105.12],
  "Bạc Liêu": [9.29, 105.72],
  "Bến Tre": [10.24, 106.38],
  "Cà Mau": [9.18, 105.15],
  "Cần Thơ": [10.03, 105.78],
  "Đồng Tháp": [10.46, 105.63],
  "Hậu Giang": [9.78, 105.47],
  "Kiên Giang": [10.01, 105.08],
  "Long An": [10.53, 106.41],
  "Sóc Trăng": [9.6, 105.97],
  "Tiền Giang": [10.36, 106.36],
  "Trà Vinh": [9.93, 106.34],
  "Vĩnh Long": [10.25, 105.97],
};

// Giữ danh sách gửi cho AI gọn và có nhiều loại địa điểm khi một tỉnh có nhiều điểm.
const selectItineraryCandidates = (destinations) => {
  const provinces = new Map();
  destinations.forEach((destination) => {
    const provinceId = destination.TT_MA || destination.TT_TEN;
    if (!provinces.has(provinceId)) provinces.set(provinceId, new Map());
    const types = provinces.get(provinceId);
    const typeId = destination.LDD_MA || destination.LDD_TEN || "other";
    if (!types.has(typeId)) types.set(typeId, []);
    types.get(typeId).push(destination);
  });

  const selected = [];
  for (const types of provinces.values()) {
    const queues = [...types.values()];
    let count = 0;
    while (count < MAX_DESTINATIONS_PER_PROVINCE && queues.some((queue) => queue.length)) {
      for (const queue of queues) {
        if (queue.length && count < MAX_DESTINATIONS_PER_PROVINCE) {
          selected.push(queue.shift());
          count += 1;
        }
      }
    }
  }
  return selected;
};

const formatTimeToMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const formatMinutesToTime = (minutes) => {
  const safeMinutes = Math.max(0, Math.min(23 * 60 + 59, minutes));
  const hours = String(Math.floor(safeMinutes / 60)).padStart(2, "0");
  const remainingMinutes = String(safeMinutes % 60).padStart(2, "0");
  return `${hours}:${remainingMinutes}`;
};

const estimateProvinceTravel = (fromProvince, toProvince) => {
  const from = PROVINCE_TRAVEL_POINTS[fromProvince];
  const to = PROVINCE_TRAVEL_POINTS[toProvince];
  if (!from || !to || fromProvince === toProvince) return null;

  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(to[0] - from[0]);
  const longitudeDelta = toRadians(to[1] - from[1]);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(from[0]))
    * Math.cos(toRadians(to[0]))
    * Math.sin(longitudeDelta / 2) ** 2;
  const directDistanceKm = 6371 * 2 * Math.atan2(
    Math.sqrt(haversine),
    Math.sqrt(1 - haversine),
  );
  const roundToTen = (value) => Math.round(value / 10) * 10;
  const distanceMinKm = roundToTen(directDistanceKm * 1.6);
  const distanceMaxKm = roundToTen(directDistanceKm * 1.8);

  return {
    distanceMinKm,
    distanceMaxKm,
    hoursMin: Math.max(0.5, Math.round((distanceMinKm / 45) * 2) / 2),
    hoursMax: Math.max(0.5, Math.round((distanceMaxKm / 35) * 2) / 2),
  };
};

const estimateProvinceTravelContext = (provinceNames) => {
  const knownProvinces = [...new Set(provinceNames)]
    .filter((name) => PROVINCE_TRAVEL_POINTS[name]);
  const estimates = [];

  for (let fromIndex = 0; fromIndex < knownProvinces.length; fromIndex += 1) {
    for (let toIndex = fromIndex + 1; toIndex < knownProvinces.length; toIndex += 1) {
      const estimate = estimateProvinceTravel(
        knownProvinces[fromIndex],
        knownProvinces[toIndex],
      );

      estimates.push(
        `- ${knownProvinces[fromIndex]} ↔ ${knownProvinces[toIndex]}: khoảng ${estimate.distanceMinKm}-${estimate.distanceMaxKm} km, ${estimate.hoursMin}-${estimate.hoursMax} giờ đi đường.`,
      );
    }
  }

  if (estimates.length === 0) {
    return "Không có cặp tỉnh/thành khác nhau để ước tính.";
  }

  return `Khoảng tham khảo rất thô giữa các điểm du lịch đại diện cấp tỉnh, không phải dữ liệu chỉ đường thời gian thực. Khoảng cách đường bộ được ước lượng rộng từ khoảng cách địa lý (hệ số 1,6-1,8); thời gian dùng tốc độ trung bình 35-45 km/giờ và có thể khác đáng kể do tuyến đường, phà, giao thông hoặc điểm đến thực tế:\n${estimates.join("\n")}`;
};

const uniqueConsecutive = (items) => items.filter((item, index) => index === 0 || item !== items[index - 1]);

const getProvinceTravelHours = (fromProvince, toProvince) => {
  if (!fromProvince || !toProvince || fromProvince === toProvince) return 0;
  return estimateProvinceTravel(fromProvince, toProvince)?.hoursMax ?? 12;
};

const permutations = (items) => {
  if (items.length <= 1) return [items];
  const result = [];
  items.forEach((item, index) => {
    const rest = [...items.slice(0, index), ...items.slice(index + 1)];
    permutations(rest).forEach((tail) => result.push([item, ...tail]));
  });
  return result;
};

const buildPreferredProvinceRoute = ({
  startProvinceName,
  endProvinceName,
  selectedProvinceNames,
}) => {
  const provinces = [...new Set(selectedProvinceNames.filter(Boolean))];
  const candidates = permutations(provinces);
  let bestOrder = provinces;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const stops = [startProvinceName, ...candidate, endProvinceName];
    const score = stops.slice(1).reduce(
      (total, provinceName, index) => total + getProvinceTravelHours(stops[index], provinceName),
      0,
    );
    if (score < bestScore) {
      bestScore = score;
      bestOrder = candidate;
    }
  }

  return {
    orderedProvinceNames: bestOrder,
    routeProvinceNames: uniqueConsecutive([
      startProvinceName,
      ...bestOrder,
      endProvinceName,
    ]),
    estimatedTravelHours: bestScore,
  };
};

const buildRouteTimeGuidance = ({
  startProvinceName,
  endProvinceName,
  orderedProvinceNames,
  gioKhoiHanh,
  gioVeMuonNhat,
}) => {
  const arrivalProvinces = [...new Set([startProvinceName, ...orderedProvinceNames].filter(Boolean))];
  const returnProvinces = [...new Set([...orderedProvinceNames, endProvinceName].filter(Boolean))];
  const departureMinutes = formatTimeToMinutes(gioKhoiHanh);
  const returnMinutes = formatTimeToMinutes(gioVeMuonNhat);
  const arrivalGuidance = arrivalProvinces.map((provinceName) => {
    const required = getMinimumProvinceTransferMinutes(startProvinceName, provinceName);
    return `- Nếu điểm đầu ở ${provinceName}: không bắt đầu trước ${formatMinutesToTime(departureMinutes + required)} (cần chừa ít nhất ${required} phút từ nơi xuất phát).`;
  });
  const returnGuidance = returnProvinces.map((provinceName) => {
    const required = getMinimumProvinceTransferMinutes(provinceName, endProvinceName);
    return `- Nếu điểm cuối ở ${provinceName}: phải kết thúc trước ${formatMinutesToTime(returnMinutes - required)} (cần chừa ít nhất ${required} phút để về nơi kết thúc).`;
  });

  return [
    "Ràng buộc thời gian tuyến đường cụ thể:",
    ...arrivalGuidance,
    ...returnGuidance,
  ].join("\n");
};

const stripCodeFences = (text) => {
  let cleaned = text.trim();
  cleaned = cleaned.replace(/^```json\s*/i, "").replace(/^```\s*/, "");
  cleaned = cleaned.replace(/\s*```$/, "");
  return cleaned;
};

const buildItineraryPrompt = ({
  soNgay,
  soNguoi,
  nganSach,
  soThich,
  moTaThem,
  destinations,
  selectedProvinceNames,
  startProvinceName,
  endProvinceName,
  gioKhoiHanh,
  gioVeMuonNhat,
  preferredProvinceRoute,
  validationFeedback = "",
}) => {
  const hasBudget = nganSach !== undefined && nganSach !== null && nganSach !== "";
  const list = destinations
    .map(
      (d) =>
        `${d.DD_MA}|${d.DD_TEN}|${d.LDD_TEN}|${d.TT_TEN}|${d.DD_GIO_MO || "?"}-${d.DD_GIO_DONG || "?"}|${d.DD_CHI_PHI_THAM_KHAO ?? "?"}|${d.DD_THOI_GIAN_THAM_QUAN ?? "?"}h`,
    )
    .join("\n");
  const travelContext = estimateProvinceTravelContext([
    startProvinceName,
    ...selectedProvinceNames,
    endProvinceName,
  ]);
  const routeTimeGuidance = buildRouteTimeGuidance({
    startProvinceName,
    endProvinceName,
    orderedProvinceNames: preferredProvinceRoute.slice(1, -1),
    gioKhoiHanh,
    gioVeMuonNhat,
  });

  const budgetGuidance = hasBudget
    ? `
Ràng buộc ngân sách bắt buộc:
- Phạm vi ngân sách: ngân sách là mức trần tổng cho cả nhóm, không phải cho mỗi người, áp dụng cho toàn bộ các ngày.
- Mỗi giá địa điểm là giá tham khảo/người. Hãy cộng giá của tất cả lượt tham quan trong tất cả các ngày rồi nhân với số người để ước tính phí tham quan của nhóm.
- Tổng các khoản có giá đã biết không được vượt ngân sách ${Number(nganSach).toLocaleString("vi-VN")} VNĐ.
- Ưu tiên địa điểm miễn phí hoặc giá thấp để giữ tổng trong mức này; tránh địa điểm chưa có giá nếu có lựa chọn phù hợp đã biết giá.
- Nếu không thể xếp đủ điểm mà vẫn trong mức ngân sách, chọn phương án rẻ nhất có thể và không khẳng định là đã đáp ứng ngân sách.
`
    : `
Ngân sách chưa được đặt: không giới hạn chi phí; chọn địa điểm phù hợp với sở thích và tính hợp lý của hành trình.
`;

  return `
Bạn là trợ lý AI lập lịch trình du lịch tại Đồng bằng sông Cửu Long.

Yêu cầu người dùng:
- Số ngày: ${soNgay}
- Số người: ${soNguoi}
- Ngân sách: ${hasBudget ? Number(nganSach).toLocaleString("vi-VN") + " VNĐ" : "Không giới hạn"}
- Sở thích: ${soThich && soThich.length ? soThich.join(", ") : "Không có"}
- Mô tả thêm: ${moTaThem || "Không có"}
- Nơi xuất phát: ${startProvinceName}, khởi hành lúc ${gioKhoiHanh}
- Nơi kết thúc: ${endProvinceName}, phải về muộn nhất lúc ${gioVeMuonNhat}
- Thứ tự tỉnh/thành được ưu tiên theo ước lượng đường đi: ${preferredProvinceRoute.join(" → ")}

Khoảng cách liên tỉnh tham khảo:
${travelContext}

${routeTimeGuidance}

Chi phí trong danh sách là mức tham khảo cho một người tại địa điểm; không bao gồm ăn uống, di chuyển giữa các điểm hoặc dịch vụ tùy chọn trừ khi được ghi rõ. Giá "0" nghĩa là không thu phí cho hoạt động tham quan cơ bản; giá "?" là chưa có dữ liệu, tuyệt đối không xem là miễn phí hoặc tự bịa mức giá. Khi thiếu giá, hãy ưu tiên phương án hợp lý và không khẳng định tổng chi phí nằm trong ngân sách.
${budgetGuidance}

Nguyên tắc lập lịch thực tế:
- Hãy lập lịch như cho người thật đang đi du lịch, không coi việc di chuyển, ăn uống, nhận/trả phòng hoặc nghỉ ngơi là tức thời.
- Mỗi ngày chỉ nên có tối đa 3 điểm và tổng thời gian tham quan tại các điểm không quá 8 giờ; ưu tiên 1-2 điểm chất lượng hơn là nhồi kín lịch.
- Chừa ít nhất 45 phút giữa hai điểm trong cùng tỉnh để đi xe, gửi xe, vệ sinh và chuẩn bị; nếu không xác định được khoảng cách thì chừa ít nhất 60 phút.
- Nếu đổi tỉnh trong cùng ngày, phải dành đủ thời gian theo ước lượng liên tỉnh cộng thêm ít nhất 30 phút dự phòng; tối đa một lần đổi tỉnh trong một ngày và không xếp tuyến quay đầu.
- Nếu đổi tỉnh giữa hai ngày, phải giả định người dùng vẫn cần thời gian đi xe trước khi nghỉ; chỉ thực hiện khi phần thời gian còn lại vẫn đủ ít nhất 10 giờ ngủ, không coi việc thức dậy ở tỉnh mới là tức thời.
- Nếu lịch kéo dài qua buổi trưa, phải chừa ít nhất 60 phút trong khoảng 11:30-14:00 cho ăn trưa và nghỉ. Không xếp các lượt tham quan nối sát nhau xuyên qua giờ ăn.
- Nếu lịch kéo dài qua buổi tối, phải chừa ít nhất 60 phút trong khoảng 17:30-20:00 cho ăn tối; nếu không thể chừa khoảng này thì kết thúc tham quan trước giờ ăn tối.
- Kết thúc tham quan trước 21:30 và không xếp hoạt động từ 22:00 đến 05:00. Giữa ngày trước và ngày sau phải có ít nhất 10 giờ nghỉ qua đêm; không xếp hai ngày liên tiếp đều bắt đầu quá sớm.
- Ngày 1 phải bắt đầu từ nơi xuất phát lúc ${gioKhoiHanh}; chỉ xếp điểm đầu tiên sau đủ thời gian đi xe và chuẩn bị. Ngày cuối phải kết thúc điểm cuối đủ sớm để về nơi kết thúc trước ${gioVeMuonNhat}; không giả định đi xe tức thời.
- Nếu nơi xuất phát và nơi kết thúc cùng một tỉnh/thành, hãy xem đây là chuyến đi khứ hồi. Nếu tỉnh/thành đó cũng nằm trong danh sách đã chọn, ưu tiên xếp điểm tham quan tại đây trước khi đi tỉnh khác hoặc sau khi quay về, thay vì chỉ coi nơi này là điểm trung chuyển.
- Đi theo thứ tự tỉnh/thành ưu tiên ${preferredProvinceRoute.join(" → ")}. Nếu bỏ qua tỉnh, các tỉnh còn lại vẫn phải giữ thứ tự này; không quay lại tỉnh đã đi qua, trừ việc quay về tỉnh xuất phát/kết thúc ở cuối tuyến khứ hồi.
- Chỉ bắt đầu trước 06:00 khi địa điểm có giờ mở cửa phù hợp và hoạt động đó thực sự cần đi sớm (ví dụ chợ nổi); không dùng giờ sớm để nhồi thêm điểm.
- Gom các điểm gần nhau theo từng ngày, sắp xếp theo hướng di chuyển hợp lý và dành phần còn lại cho ăn uống, nghỉ trưa, nghỉ ngắn và di chuyển.

Danh sách địa điểm được phép chọn (CHỈ được chọn địa điểm có mã trong danh sách này, mỗi địa điểm có mã DD_MA):
${list}

Quy tắc bắt buộc:
1. Xếp 1-${MAX_DAILY_SPOTS} địa điểm mỗi ngày và tuyệt đối không lặp cùng mã địa điểm ở bất kỳ ngày nào.
2. Ưu tiên bao phủ tất cả tỉnh/thành người dùng đã chọn. Nếu số ngày đủ và khoảng cách hợp lý, mỗi tỉnh/thành phải có ít nhất một địa điểm trong lịch trình.
3. Cân nhắc khoảng cách chuyển tỉnh trong danh sách tham khảo; tránh xếp nhiều chặng xa trong chuyến ngắn và không xem việc di chuyển là tức thời.
4. Chỉ bỏ qua một tỉnh/thành đã chọn khi việc ghé tỉnh đó làm hành trình vòng xa, quá gấp hoặc không khả thi với giờ mở cửa/thời lượng tham quan. Khi bỏ qua, phải nêu chính xác tỉnh/thành và lý do trong "nhanXet".
5. Chỉ dùng mã DD_MA trong danh sách. Giờ dạng HH:mm, giờ kết thúc sau giờ bắt đầu.
6. Tuân thủ giờ mở cửa/đóng cửa nếu có; thời lượng tại mỗi điểm không vượt quá số giờ tham quan được khai báo nếu có.
7. Kiểm tra lại toàn bộ lịch theo thứ tự ngày trước khi trả JSON: tổng thời gian, thời gian đi xe từ nơi đi đến điểm đầu, từ điểm cuối về nơi kết thúc, bữa ăn, nghỉ trưa, giấc ngủ và các chặng đổi tỉnh phải hợp lý.
8. Viết lý do ngắn (tối đa 12 từ).
9. Với mỗi ngày, viết "nhanXet" riêng từ 1-2 câu tiếng Việt, dài 20-300 ký tự, giải thích dụng ý sắp xếp ngày đó: vì sao chọn cụm điểm, thứ tự tham quan, thời gian di chuyển hoặc khoảng ăn/nghỉ. Chỉ nêu điều có căn cứ từ dữ liệu, không bịa nhà hàng, khách sạn, sự kiện hay tiện ích.
10. Viết "nhanXet" tổng thể gồm 2-3 câu tiếng Việt ngắn, hấp dẫn nhưng chân thực; nêu nét nổi bật của các điểm đã chọn, không bịa tiện ích, sự kiện, giá, thời tiết hay cam kết trải nghiệm và không xếp hạng hành trình. Nếu bỏ qua tỉnh/thành, dành một câu để giải thích việc đó.

Trả về đúng một đối tượng JSON, không giải thích, không thêm văn bản khác, không bao bọc trong markdown code fence. Cấu trúc JSON:
{
  "soNgay": ${soNgay},
  "nhanXet": "Nhận xét ngắn về các điểm nổi bật trong hành trình",
  "lichTrinh": [
    {
      "thuTu": 1,
      "nhanXet": "Giải thích ngắn về dụng ý sắp xếp các điểm, di chuyển và thời gian nghỉ trong ngày",
      "diaDiem": [
        {
          "maDiaDiem": "<DD_MA>",
          "gioBatDau": "08:00",
          "gioKetThuc": "10:00",
          "lyDo": "Tại sao chọn địa điểm này"
        }
      ]
    }
  ]
}

lichTrinh phải có đúng ${soNgay} ngày, thuTu từ 1 tăng liên tục.
${validationFeedback}
`;
};

const formatCurrentScheduleSummary = (currentItinerary, destinationMap) => {
  const days = currentItinerary.lichTrinh || currentItinerary.ngayLichTrinh || [];
  return days.map((day, idx) => {
    const dayNum = day.thuTu || day.soThuTu || day.NLT_SO_THU_TU || (idx + 1);
    const dayNote = day.nhanXet || day.ghiChu || "";
    const spots = day.diaDiem || day.diemThamQuan || [];
    const spotsText = spots.map((spot) => {
      const spotId = spot.maDiaDiem || spot.diaDiemMa || spot.DD_MA || spot.id;
      const start = spot.gioBatDau || spot.DTQ_GIO_BAT_DAU || "";
      const end = spot.gioKetThuc || spot.DTQ_GIO_KET_THUC || "";
      const reason = spot.lyDo || spot.DTQ_LY_DO || "";
      const dest = destinationMap.get(spotId);
      const name = spot.ten || spot.DD_TEN || dest?.DD_TEN || spotId;
      const prov = spot.tinhThanhTen || dest?.TT_TEN || "";
      return `  - ${start} đến ${end}: ${name} (Mã: ${spotId}${prov ? `, Tỉnh: ${prov}` : ""}) ${reason ? `| ${reason}` : ""}`;
    }).join("\n");
    return `Ngày ${dayNum}${dayNote ? ` (${dayNote})` : ""}:\n${spotsText || "  (Chưa có điểm tham quan)"}`;
  }).join("\n\n");
};

const buildRefinePrompt = ({
  currentScheduleText,
  userMessage,
  conversationHistory = [],
  destinations,
  soNgay,
  nganSach,
}) => {
  const destList = destinations
    .map(
      (d) =>
        `${d.DD_MA}|${d.DD_TEN}|${d.LDD_TEN}|${d.TT_TEN}|${d.DD_GIO_MO || "?"}-${d.DD_GIO_DONG || "?"}|${d.DD_CHI_PHI_THAM_KHAO ?? "?"}|${d.DD_THOI_GIAN_THAM_QUAN ?? "?"}h`,
    )
    .join("\n");

  const historyText = conversationHistory.length > 0
    ? conversationHistory.map((h) => `${h.role === "user" ? "Người dùng" : "Trợ lý AI"}: ${h.content}`).join("\n")
    : "Chưa có cuộc trò chuyện trước đó.";

  return `
Bạn là trợ lý AI tư vấn du lịch Đồng bằng sông Cửu Long (Mekong Travel).
Nhiệm vụ của bạn là lắng nghe phản hồi của người dùng và điều chỉnh lịch trình hiện tại một cách thông minh, hợp lý.

LỊCH TRÌNH HIỆN TẠI (${soNgay} ngày):
${currentScheduleText}

${nganSach ? `Ngân sách dự kiến: ${Number(nganSach).toLocaleString("vi-VN")} VNĐ` : ""}

LỊCH SỬ TRAO ĐỔI:
${historyText}

YÊU CẦU ĐIỀU CHỈNH CỦA NGƯỜI DÙNG:
"${userMessage}"

DANH SÁCH ĐỊA ĐIỂM HỢP LỆ (CHỈ được chọn mã DD_MA có trong danh sách này):
${destList}

NGUYÊN TẮC ĐIỀU CHỈNH:
1. Thân thiện và lắng nghe: Phân tích kỹ mong muốn của người dùng (muốn đổi địa điểm nào, tăng/giảm số điểm, thay đổi sở thích, dời giờ...).
2. Nếu người dùng chỉ muốn đổi 1 hoặc một vài điểm, hãy GIỮ NGUYÊN các điểm và ngày còn lại mà người dùng không yêu cầu sửa.
3. Mỗi ngày tối đa 3 điểm tham quan, không xếp hoạt động trước 05:00 hoặc sau 21:30.
4. Chừa thời gian di chuyển hợp lý giữa các điểm (ít nhất 45 phút).
5. Đảm bảo giờ ăn trưa (khoảng 11:30 - 13:30) và ăn tối (17:30 - 19:30).
6. Tuyệt đối CHỈ sử dụng mã địa điểm (DD_MA) có trong danh sách được phép trên. Không tự bịa mã địa điểm.

YÊU CẦU ĐỊNH DẠNG ĐẦU RA:
Trả về DUY NHẤT một đối tượng JSON (không bọc trong markdown code fence, không có văn bản ngoài JSON):
{
  "aiExplanation": "Lời giải thích thân thiện, chi tiết bằng tiếng Việt về những gì bạn đã điều chỉnh cho người dùng (2-4 câu)...",
  "changes": [
    "Tóm tắt thay đổi 1",
    "Tóm tắt thay đổi 2"
  ],
  "refinedItinerary": {
    "soNgay": ${soNgay},
    "nhanXet": "Đánh giá tổng quan về lịch trình sau khi điều chỉnh...",
    "lichTrinh": [
      {
        "thuTu": 1,
        "nhanXet": "Ghi chú cho ngày 1...",
        "diaDiem": [
          {
            "maDiaDiem": "Mã DD_MA",
            "gioBatDau": "08:00",
            "gioKetThuc": "10:30",
            "lyDo": "Lý do chọn điểm này..."
          }
        ]
      }
    ]
  }
}
`;
};

const validateStructure = (output, expectedSoNgay) => {
  if (!output || typeof output !== "object" || Array.isArray(output)) {
    throw new AIParseError();
  }

  const errors = [];

  if (
    typeof output.soNgay !== "number" ||
    !Number.isInteger(output.soNgay) ||
    output.soNgay < 1 ||
    output.soNgay > MAX_DAYS
  ) {
    errors.push({ field: "soNgay", message: "Số ngày phải là số nguyên từ 1 đến 7" });
  } else if (output.soNgay !== expectedSoNgay) {
    errors.push({
      field: "soNgay",
      message: `Số ngày do AI trả về (${output.soNgay}) không khớp yêu cầu (${expectedSoNgay})`,
    });
  }

  if (
    typeof output.nhanXet !== "string" ||
    output.nhanXet.trim().length < 20 ||
    output.nhanXet.trim().length > 600
  ) {
    errors.push({
      field: "nhanXet",
      message: "Nhận xét phải là chuỗi từ 20 đến 600 ký tự",
    });
  }

  if (!Array.isArray(output.lichTrinh)) {
    errors.push({ field: "lichTrinh", message: "lichTrinh phải là một mảng" });
    return errors;
  }

  if (output.lichTrinh.length !== expectedSoNgay) {
    errors.push({
      field: "lichTrinh",
      message: `Số ngày trong lichTrinh (${output.lichTrinh.length}) không khớp với soNgay (${expectedSoNgay})`,
    });
  }

  return errors;
};

const validateDayAndSpots = (lichTrinh, allowedDestinationIds, destinations) => {
  const errors = [];
  const destinationsById = new Map(
    destinations.map((destination) => [destination.DD_MA, destination]),
  );
  const seenAcrossTrip = new Set();

  lichTrinh.forEach((day, dayIndex) => {
    const dayPrefix = `lichTrinh[${dayIndex}]`;

    if (!day || typeof day !== "object") {
      errors.push({ field: dayPrefix, message: "Ngày trong lịch trình không hợp lệ" });
      return;
    }

    if (day.thuTu !== dayIndex + 1) {
      errors.push({
        field: `${dayPrefix}.thuTu`,
        message: "Thứ tự ngày phải bắt đầu từ 1 và tăng liên tục",
      });
    }

    if (
      typeof day.nhanXet !== "string"
      || day.nhanXet.trim().length < 20
      || day.nhanXet.trim().length > 300
    ) {
      errors.push({
        field: `${dayPrefix}.nhanXet`,
        message: "Nhận xét mỗi ngày phải là chuỗi từ 20 đến 300 ký tự",
      });
    }

    if (!Array.isArray(day.diaDiem)) {
      errors.push({ field: `${dayPrefix}.diaDiem`, message: "diaDiem phải là một mảng" });
      return;
    }
    if (day.diaDiem.length === 0) {
      errors.push({
        field: `${dayPrefix}.diaDiem`,
        message: "Mỗi ngày phải có ít nhất một địa điểm",
      });
      return;
    }

    const seenIds = new Set();
    let previousEndTime = null;

    day.diaDiem.forEach((spot, spotIndex) => {
      const spotPrefix = `${dayPrefix}.diaDiem[${spotIndex}]`;

      if (!spot || typeof spot !== "object") {
        errors.push({ field: spotPrefix, message: "Địa điểm không hợp lệ" });
        return;
      }

      const ddMa = spot.maDiaDiem;
      const destination = destinationsById.get(ddMa);

      if (!allowedDestinationIds.includes(ddMa)) {
        errors.push({
          field: `${spotPrefix}.maDiaDiem`,
          message: "Địa điểm không nằm trong danh sách được phép",
        });
      }

      if (ddMa && seenIds.has(ddMa)) {
        errors.push({
          field: `${spotPrefix}.maDiaDiem`,
          message: "Địa điểm bị trùng trong cùng một ngày",
        });
      } else if (ddMa && seenAcrossTrip.has(ddMa)) {
        errors.push({
          field: `${spotPrefix}.maDiaDiem`,
          message: "Không được lặp lại địa điểm ở nhiều ngày",
        });
      }
      if (ddMa) {
        seenIds.add(ddMa);
        seenAcrossTrip.add(ddMa);
      }

      if (typeof spot.gioBatDau !== "string" || !TIME_PATTERN.test(spot.gioBatDau)) {
        errors.push({
          field: `${spotPrefix}.gioBatDau`,
          message: "Giờ bắt đầu là bắt buộc và phải có định dạng HH:mm",
        });
      }
      if (typeof spot.gioKetThuc !== "string" || !TIME_PATTERN.test(spot.gioKetThuc)) {
        errors.push({
          field: `${spotPrefix}.gioKetThuc`,
          message: "Giờ kết thúc là bắt buộc và phải có định dạng HH:mm",
        });
      }

      if (
        spot.gioBatDau &&
        spot.gioKetThuc &&
        TIME_PATTERN.test(spot.gioBatDau) &&
        TIME_PATTERN.test(spot.gioKetThuc)
      ) {
        if (formatTimeToMinutes(spot.gioBatDau) >= formatTimeToMinutes(spot.gioKetThuc)) {
          errors.push({
            field: `${spotPrefix}.gioKetThuc`,
            message: "Giờ kết thúc phải sau giờ bắt đầu",
          });
        }
        // Giờ mở và giờ đóng được kiểm tra độc lập vì dữ liệu địa điểm có thể chỉ biết một trong hai.
        const hasKnownOpeningHours = typeof destination?.DD_GIO_MO === "string"
          && TIME_PATTERN.test(destination.DD_GIO_MO);
        const hasKnownClosingHours = typeof destination?.DD_GIO_DONG === "string"
          && TIME_PATTERN.test(destination.DD_GIO_DONG);
        if (
          destination &&
          hasKnownOpeningHours &&
          formatTimeToMinutes(spot.gioBatDau) < formatTimeToMinutes(destination.DD_GIO_MO)
        ) {
          errors.push({
            field: `${spotPrefix}.gioBatDau`,
            message: `Thời gian tham quan phải nằm trong giờ mở cửa ${destination.DD_GIO_MO}-${destination.DD_GIO_DONG || "?"}`,
          });
        }
        if (
          destination &&
          hasKnownClosingHours &&
          formatTimeToMinutes(spot.gioKetThuc) > formatTimeToMinutes(destination.DD_GIO_DONG)
        ) {
          errors.push({
            field: `${spotPrefix}.gioKetThuc`,
            message: `Thời gian tham quan phải kết thúc trước giờ đóng cửa ${destination.DD_GIO_DONG}`,
          });
        }
        const referenceDurationHours = Number(destination?.DD_THOI_GIAN_THAM_QUAN);
        if (
          destination?.DD_THOI_GIAN_THAM_QUAN !== null &&
          destination?.DD_THOI_GIAN_THAM_QUAN !== undefined &&
          Number.isFinite(referenceDurationHours) &&
          referenceDurationHours > 0 &&
          formatTimeToMinutes(spot.gioKetThuc) - formatTimeToMinutes(spot.gioBatDau)
            > referenceDurationHours * 60
        ) {
          errors.push({
            field: `${spotPrefix}.gioKetThuc`,
            message: `Thời lượng tham quan không được vượt quá ${referenceDurationHours} giờ theo dữ liệu địa điểm`,
          });
        }
        if (
          previousEndTime !== null &&
          formatTimeToMinutes(spot.gioBatDau) < previousEndTime
        ) {
          errors.push({
            field: `${spotPrefix}.gioBatDau`,
            message: "Các địa điểm trong ngày không được chồng lấn thời gian",
          });
        }
        previousEndTime = formatTimeToMinutes(spot.gioKetThuc);
      }
    });
  });

  return errors;
};

const validateDestinationsExist = async (lichTrinh, destinationRepository) => {
  const errors = [];

  for (let dayIndex = 0; dayIndex < lichTrinh.length; dayIndex++) {
    const day = lichTrinh[dayIndex];
    if (!day || !Array.isArray(day.diaDiem)) continue;

    for (let spotIndex = 0; spotIndex < day.diaDiem.length; spotIndex++) {
      const spot = day.diaDiem[spotIndex];
      if (!spot || !spot.maDiaDiem) continue;

      const exists = await destinationRepository.findById(spot.maDiaDiem);
      if (!exists) {
        errors.push({
          field: `lichTrinh[${dayIndex}].diaDiem[${spotIndex}].maDiaDiem`,
          message: "Mã địa điểm không tồn tại trong cơ sở dữ liệu",
        });
      }
    }
  }

  if (errors.length > 0) {
    throw new AppError("Dữ liệu không hợp lệ", 400, "VALIDATION_ERROR", errors);
  }
};

const getMinimumTransferMinutes = (fromDestination, toDestination) => {
  if (!fromDestination || !toDestination) return MIN_UNKNOWN_TRANSFER_MINUTES;
  if (fromDestination.TT_TEN && fromDestination.TT_TEN === toDestination.TT_TEN) {
    return MIN_SAME_PROVINCE_TRANSFER_MINUTES;
  }

  return getMinimumProvinceTransferMinutes(fromDestination.TT_TEN, toDestination.TT_TEN);
};

const getMinimumProvinceTransferMinutes = (fromProvinceName, toProvinceName) => {
  if (!fromProvinceName || !toProvinceName) return MIN_UNKNOWN_TRANSFER_MINUTES;
  if (fromProvinceName === toProvinceName) return MIN_SAME_PROVINCE_TRANSFER_MINUTES;

  const estimate = estimateProvinceTravel(fromProvinceName, toProvinceName);
  if (!estimate) return MIN_UNKNOWN_TRANSFER_MINUTES;
  return Math.ceil(estimate.hoursMin * 60) + 30;
};

const getProvinceSequence = (lichTrinh, destinations) => {
  const destinationsById = new Map(
    destinations.map((destination) => [destination.DD_MA, destination]),
  );
  return uniqueConsecutive(lichTrinh.flatMap((day) => (
    (day.diaDiem ?? [])
      .map((spot) => destinationsById.get(spot.maDiaDiem)?.TT_TEN)
      .filter(Boolean)
  )));
};

const isOrderedSubsequence = (actual, expected) => {
  let expectedIndex = 0;
  for (const provinceName of actual) {
    while (expectedIndex < expected.length && expected[expectedIndex] !== provinceName) {
      expectedIndex += 1;
    }
    if (expectedIndex >= expected.length) return false;
    expectedIndex += 1;
  }
  return true;
};

// Số phút nghỉ thực sự nằm trong khung giờ ăn, đã trừ thời gian di chuyển bắt buộc.
const getMealBreakMinutes = (previousEnd, start, minimumTransfer, windowStart, windowEnd) => {
  const freeStart = previousEnd + minimumTransfer;
  return Math.min(start, windowEnd) - Math.max(freeStart, windowStart);
};

const validateHumanSchedule = (lichTrinh, destinations, routeContext = null) => {
  const errors = [];
  const destinationsById = new Map(
    destinations.map((destination) => [destination.DD_MA, destination]),
  );
  let previousDayLastEnd = null;
  let previousDayLastDestination = null;

  lichTrinh.forEach((day, dayIndex) => {
    const dayPrefix = `lichTrinh[${dayIndex}]`;
    const spots = day.diaDiem;
    let totalVisitMinutes = 0;
    let hasLunchBreak = false;
    let hasDinnerBreak = false;
    let provinceTransitions = 0;

    if (spots.length > MAX_DAILY_SPOTS) {
      errors.push({
        field: `${dayPrefix}.diaDiem`,
        message: `Mỗi ngày không nên có quá ${MAX_DAILY_SPOTS} địa điểm để dành thời gian di chuyển và nghỉ ngơi`,
      });
    }

    spots.forEach((spot, spotIndex) => {
      if (!TIME_PATTERN.test(spot.gioBatDau) || !TIME_PATTERN.test(spot.gioKetThuc)) return;

      const start = formatTimeToMinutes(spot.gioBatDau);
      const end = formatTimeToMinutes(spot.gioKetThuc);
      totalVisitMinutes += end - start;

      if (start < EARLIEST_ACTIVITY_MINUTES || end > LATEST_ACTIVITY_MINUTES) {
        errors.push({
          field: `${dayPrefix}.diaDiem[${spotIndex}].gioBatDau`,
          message: "Hoạt động du lịch nên nằm trong khoảng 05:00-21:30 để bảo đảm thời gian ngủ nghỉ",
        });
      }

      const destination = destinationsById.get(spot.maDiaDiem);
      if (start < 6 * 60) {
        const openingTime = destination?.DD_GIO_MO;
        if (
          typeof openingTime === "string"
          && TIME_PATTERN.test(openingTime)
          && formatTimeToMinutes(openingTime) > start
        ) {
          errors.push({
            field: `${dayPrefix}.diaDiem[${spotIndex}].gioBatDau`,
            message: "Chỉ được bắt đầu trước 06:00 khi địa điểm có giờ mở cửa phù hợp",
          });
        }
      }

      if (spotIndex > 0) {
        const previousSpot = spots[spotIndex - 1];
        const previousEnd = formatTimeToMinutes(previousSpot.gioKetThuc);
        const gap = start - previousEnd;
        const minimumTransfer = getMinimumTransferMinutes(
          destinationsById.get(previousSpot.maDiaDiem),
          destination,
        );

        if (gap < minimumTransfer) {
          errors.push({
            field: `${dayPrefix}.diaDiem[${spotIndex}].gioBatDau`,
            message: `Cần ít nhất ${minimumTransfer} phút giữa hai điểm để di chuyển và chuẩn bị`,
          });
        }
        // Thời gian nghỉ ăn chỉ được tính khi đã trừ thời gian di chuyển bắt buộc
        // và phần nghỉ đó nằm trong khung giờ ăn tương ứng.
        const lunchBreakMinutes = getMealBreakMinutes(
          previousEnd,
          start,
          minimumTransfer,
          LUNCH_WINDOW_START,
          LUNCH_WINDOW_END,
        );
        const dinnerBreakMinutes = getMealBreakMinutes(
          previousEnd,
          start,
          minimumTransfer,
          DINNER_WINDOW_START,
          DINNER_WINDOW_END,
        );
        if (lunchBreakMinutes >= MIN_MEAL_BREAK_MINUTES) {
          hasLunchBreak = true;
        }
        if (dinnerBreakMinutes >= MIN_MEAL_BREAK_MINUTES) {
          hasDinnerBreak = true;
        }
        const previousDestination = destinationsById.get(previousSpot.maDiaDiem);
        if (
          previousDestination?.TT_TEN
          && destination?.TT_TEN
          && previousDestination.TT_TEN !== destination.TT_TEN
        ) {
          provinceTransitions += 1;
        }
      }
    });

    if (provinceTransitions > 1) {
      errors.push({
        field: `${dayPrefix}.diaDiem`,
        message: "Mỗi ngày không nên đổi tỉnh quá một lần để tránh tuyến đường vòng và mệt mỏi",
      });
    }

    if (totalVisitMinutes > MAX_DAILY_VISIT_MINUTES) {
      errors.push({
        field: `${dayPrefix}.diaDiem`,
        message: "Tổng thời gian tham quan trong ngày không nên vượt quá 8 giờ",
      });
    }

    const firstStart = spots.length > 0 && TIME_PATTERN.test(spots[0].gioBatDau)
      ? formatTimeToMinutes(spots[0].gioBatDau)
      : null;
    const lastEnd = spots.length > 0 && TIME_PATTERN.test(spots[spots.length - 1].gioKetThuc)
      ? formatTimeToMinutes(spots[spots.length - 1].gioKetThuc)
      : null;
    if (
      firstStart !== null
      && lastEnd !== null
      && firstStart < LUNCH_WINDOW_START
      && lastEnd > LUNCH_WINDOW_END
      && spots.length > 1
      && !hasLunchBreak
    ) {
      errors.push({
        field: `${dayPrefix}.diaDiem`,
        message: "Lịch kéo dài qua buổi trưa phải chừa ít nhất 60 phút để ăn uống và nghỉ",
      });
    }
    if (
      firstStart !== null
      && lastEnd !== null
      && firstStart < DINNER_WINDOW_START
      && lastEnd > DINNER_WINDOW_END
      && spots.length > 1
      && !hasDinnerBreak
    ) {
      errors.push({
        field: `${dayPrefix}.diaDiem`,
        message: "Lịch kéo dài qua buổi tối phải chừa ít nhất 60 phút để ăn tối và nghỉ",
      });
    }

    if (previousDayLastEnd !== null && firstStart !== null) {
      const overnightAvailable = 24 * 60 - previousDayLastEnd + firstStart;
      const firstDestination = destinationsById.get(spots[0].maDiaDiem);
      const provinceChanged = previousDayLastDestination?.TT_TEN
        && firstDestination?.TT_TEN
        && previousDayLastDestination.TT_TEN !== firstDestination.TT_TEN;
      const interProvinceTransfer = provinceChanged
        ? getMinimumTransferMinutes(previousDayLastDestination, firstDestination)
        : 0;
      const overnightRest = overnightAvailable - interProvinceTransfer;
      if (overnightRest < MIN_OVERNIGHT_REST_MINUTES) {
        errors.push({
          field: `${dayPrefix}.diaDiem[0].gioBatDau`,
          message: provinceChanged
            ? "Sau khi trừ thời gian chuyển tỉnh, giữa hai ngày phải còn ít nhất 10 giờ nghỉ qua đêm"
            : "Giữa hai ngày phải có ít nhất 10 giờ nghỉ qua đêm",
        });
      }
    }
    if (lastEnd !== null) {
      previousDayLastEnd = lastEnd;
      previousDayLastDestination = destinationsById.get(spots[spots.length - 1].maDiaDiem) ?? null;
    }
  });

  if (routeContext) {
    const firstDaySpots = lichTrinh[0]?.diaDiem ?? [];
    const lastDaySpots = lichTrinh[lichTrinh.length - 1]?.diaDiem ?? [];
    const firstDestination = destinationsById.get(firstDaySpots[0]?.maDiaDiem);
    const lastDestination = destinationsById.get(lastDaySpots[lastDaySpots.length - 1]?.maDiaDiem);
    const firstStart = firstDaySpots[0]?.gioBatDau;
    const lastEnd = lastDaySpots[lastDaySpots.length - 1]?.gioKetThuc;

    if (firstDestination && TIME_PATTERN.test(firstStart)) {
      const availableTravel = formatTimeToMinutes(firstStart) - formatTimeToMinutes(routeContext.gioKhoiHanh);
      const requiredTravel = getMinimumProvinceTransferMinutes(
        routeContext.startProvinceName,
        firstDestination.TT_TEN,
      );
      if (availableTravel < requiredTravel) {
        errors.push({
          field: "lichTrinh[0].diaDiem[0].gioBatDau",
          code: "FIRST_DESTINATION_TRAVEL_TOO_SHORT",
          message: `Ngày 1 cần ít nhất ${requiredTravel} phút từ nơi xuất phát để đi xe và chuẩn bị; địa điểm đầu tiên ${firstDestination.DD_TEN || "đã chọn"} bắt đầu lúc ${firstStart}, nhưng từ ${routeContext.gioKhoiHanh} mới có ${availableTravel} phút`,
          meta: {
            destinationName: firstDestination.DD_TEN,
            destinationProvince: firstDestination.TT_TEN,
            departureTime: routeContext.gioKhoiHanh,
            firstStartTime: firstStart,
            availableMinutes: availableTravel,
            requiredMinutes: requiredTravel,
          },
        });
      }
    }

    if (lastDestination && TIME_PATTERN.test(lastEnd)) {
      const availableReturn = formatTimeToMinutes(routeContext.gioVeMuonNhat) - formatTimeToMinutes(lastEnd);
      const requiredReturn = getMinimumProvinceTransferMinutes(
        lastDestination.TT_TEN,
        routeContext.endProvinceName,
      );
      if (availableReturn < requiredReturn) {
        errors.push({
          field: `lichTrinh[${lichTrinh.length - 1}].diaDiem[${lastDaySpots.length - 1}].gioKetThuc`,
          code: "LAST_DESTINATION_RETURN_TOO_SHORT",
          message: `Ngày cuối cần chừa ít nhất ${requiredReturn} phút để về nơi kết thúc trước ${routeContext.gioVeMuonNhat}; điểm cuối ${lastDestination.DD_TEN || "đã chọn"} kết thúc lúc ${lastEnd}, nhưng chỉ còn ${availableReturn} phút`,
          meta: {
            destinationName: lastDestination.DD_TEN,
            destinationProvince: lastDestination.TT_TEN,
            returnTime: routeContext.gioVeMuonNhat,
            lastEndTime: lastEnd,
            availableMinutes: availableReturn,
            requiredMinutes: requiredReturn,
          },
        });
      }
    }

    const actualProvinceSequence = getProvinceSequence(lichTrinh, destinations);
    if (!isOrderedSubsequence(actualProvinceSequence, routeContext.orderedProvinceNames)) {
      errors.push({
        field: "lichTrinh",
        message: `Thứ tự tỉnh/thành bị quay đầu; cần đi theo tuyến ${routeContext.routeProvinceNames.join(" → ")}`,
      });
    }
  }

  return errors;
};

const getErrorDayIndex = (error) => {
  const match = String(error?.field || "").match(/lichTrinh\[(\d+)\]/);
  return match ? Number(match[1]) : null;
};

const getErrorSpotIndex = (error) => {
  const match = String(error?.field || "").match(/lichTrinh\[\d+\]\.diaDiem\[(\d+)\]/);
  return match ? Number(match[1]) : null;
};

const removeScheduleSpot = (lichTrinh, dayIndex, spotIndex = null) => {
  const day = lichTrinh[dayIndex];
  if (!day || day.diaDiem.length <= 1) return false;
  const index = Number.isInteger(spotIndex) && spotIndex >= 0 && spotIndex < day.diaDiem.length
    ? spotIndex
    : day.diaDiem.length - 1;
  day.diaDiem.splice(index, 1);
  return true;
};

const isRepairableScheduleError = (error) => {
  const message = String(error?.message || "");
  return (
    message.includes("Ngày 1 cần ít nhất")
    || message.includes("Ngày cuối cần chừa")
    || message.includes("Cần ít nhất")
    || message.includes("nghỉ qua đêm")
    || message.includes("ăn uống và nghỉ")
    || message.includes("ăn tối")
    || message.includes("giờ mở cửa")
    || message.includes("giờ đóng cửa")
    || message.includes("Thời lượng tham quan")
    || message.includes("Hoạt động du lịch nên nằm")
    || message.includes("Tổng thời gian tham quan")
    || message.includes("không nên có quá")
    || message.includes("không được chồng lấn")
  );
};

const cloneItineraryDays = (lichTrinh) => JSON.parse(JSON.stringify(lichTrinh));

const getDestinationOpeningMinutes = (destination) => (
  typeof destination?.DD_GIO_MO === "string" && TIME_PATTERN.test(destination.DD_GIO_MO)
    ? formatTimeToMinutes(destination.DD_GIO_MO)
    : EARLIEST_ACTIVITY_MINUTES
);

const getDestinationClosingMinutes = (destination) => (
  typeof destination?.DD_GIO_DONG === "string" && TIME_PATTERN.test(destination.DD_GIO_DONG)
    ? formatTimeToMinutes(destination.DD_GIO_DONG)
    : LATEST_ACTIVITY_MINUTES
);

const getSpotDurationMinutes = (spot) => {
  if (!TIME_PATTERN.test(spot?.gioBatDau || "") || !TIME_PATTERN.test(spot?.gioKetThuc || "")) {
    return null;
  }
  const duration = formatTimeToMinutes(spot.gioKetThuc) - formatTimeToMinutes(spot.gioBatDau);
  return duration > 0 ? duration : null;
};

const getDestinationReferenceDurationMinutes = (destination) => {
  const durationHours = Number(destination?.DD_THOI_GIAN_THAM_QUAN);
  if (
    destination?.DD_THOI_GIAN_THAM_QUAN === null
    || destination?.DD_THOI_GIAN_THAM_QUAN === undefined
    || !Number.isFinite(durationHours)
    || durationHours <= 0
  ) {
    return null;
  }
  return Math.max(1, Math.round(durationHours * 60));
};

const shiftScheduleTimes = (lichTrinh, destinations, routeContext) => {
  const destinationsById = new Map(
    destinations.map((destination) => [destination.DD_MA, destination]),
  );
  const shifted = cloneItineraryDays(lichTrinh);
  let changedCount = 0;
  let previousDayLastEnd = null;
  let previousDayLastDestination = null;

  for (let dayIndex = 0; dayIndex < shifted.length; dayIndex += 1) {
    const day = shifted[dayIndex];
    let previousEnd = null;

    for (let spotIndex = 0; spotIndex < day.diaDiem.length; spotIndex += 1) {
      const spot = day.diaDiem[spotIndex];
      const destination = destinationsById.get(spot.maDiaDiem);
      const requestedDuration = getSpotDurationMinutes(spot);
      const referenceDuration = getDestinationReferenceDurationMinutes(destination);
      const duration = requestedDuration === null
        ? null
        : referenceDuration === null
          ? requestedDuration
          : Math.min(requestedDuration, referenceDuration);
      if (duration === null || !destination) {
        return { schedule: null, failedDayIndex: dayIndex, failedSpotIndex: spotIndex };
      }

      let earliestStart = Math.max(
        EARLIEST_ACTIVITY_MINUTES,
        formatTimeToMinutes(spot.gioBatDau),
        getDestinationOpeningMinutes(destination),
      );

      if (previousEnd !== null) {
        earliestStart = Math.max(
          earliestStart,
          previousEnd + getMinimumTransferMinutes(
            destinationsById.get(day.diaDiem[spotIndex - 1].maDiaDiem),
            destination,
          ),
        );
      }

      if (dayIndex === 0 && spotIndex === 0) {
        earliestStart = Math.max(
          earliestStart,
          formatTimeToMinutes(routeContext.gioKhoiHanh)
            + getMinimumProvinceTransferMinutes(routeContext.startProvinceName, destination.TT_TEN),
        );
      }

      if (dayIndex > 0 && spotIndex === 0 && previousDayLastEnd !== null) {
        const provinceChanged = previousDayLastDestination?.TT_TEN
          && destination.TT_TEN
          && previousDayLastDestination.TT_TEN !== destination.TT_TEN;
        const transferMinutes = provinceChanged
          ? getMinimumTransferMinutes(previousDayLastDestination, destination)
          : 0;
        earliestStart = Math.max(
          earliestStart,
          previousDayLastEnd
            + transferMinutes
            + MIN_OVERNIGHT_REST_MINUTES
            - 24 * 60,
        );
      }

      const end = earliestStart + duration;
      const closingMinutes = Math.min(
        LATEST_ACTIVITY_MINUTES,
        getDestinationClosingMinutes(destination),
      );
      const isLastSpot = spotIndex === day.diaDiem.length - 1;
      let latestEnd = closingMinutes;

      if (dayIndex === shifted.length - 1 && isLastSpot) {
        latestEnd = Math.min(
          latestEnd,
          formatTimeToMinutes(routeContext.gioVeMuonNhat)
            - getMinimumProvinceTransferMinutes(destination.TT_TEN, routeContext.endProvinceName),
        );
      }

      if (end > latestEnd) {
        return { schedule: null, failedDayIndex: dayIndex, failedSpotIndex: spotIndex };
      }

      const nextStart = formatMinutesToTime(earliestStart);
      const nextEnd = formatMinutesToTime(end);
      if (spot.gioBatDau !== nextStart || spot.gioKetThuc !== nextEnd) changedCount += 1;
      spot.gioBatDau = nextStart;
      spot.gioKetThuc = nextEnd;
      previousEnd = end;
    }
    previousDayLastEnd = previousEnd;
    previousDayLastDestination = destinationsById.get(
      day.diaDiem[day.diaDiem.length - 1]?.maDiaDiem,
    ) ?? null;
  }

  return { schedule: shifted, failedDayIndex: null, failedSpotIndex: null, changedCount };
};

const validateItineraryCandidate = async ({
  parsed,
  soNgay,
  allowedDestinationIds,
  destinations,
  destinationRepository,
  routeContext,
}) => {
  let structureErrors;
  try {
    structureErrors = validateStructure(parsed, soNgay);
  } catch (error) {
    if (error instanceof AIParseError) return { parsed, errors: [], parseError: error };
    throw error;
  }

  if (structureErrors.length > 0) {
    return { parsed, errors: structureErrors };
  }

  const spotErrors = validateDayAndSpots(parsed.lichTrinh, allowedDestinationIds, destinations);
  if (spotErrors.length > 0) {
    return { parsed, errors: spotErrors };
  }

  const humanScheduleErrors = validateHumanSchedule(parsed.lichTrinh, destinations, routeContext);
  if (humanScheduleErrors.length > 0) {
    return { parsed, errors: humanScheduleErrors };
  }

  try {
    await validateDestinationsExist(parsed.lichTrinh, destinationRepository);
  } catch (error) {
    if (error?.code === "VALIDATION_ERROR" && Array.isArray(error.details)) {
      return { parsed, errors: error.details };
    }
    throw error;
  }

  return { parsed, errors: [] };
};

const buildValidationFeedback = (errors, attempt) => `
Đây là lần sửa thứ ${attempt}. Lịch trước đó chưa đạt các ràng buộc bắt buộc sau:
${errors.map((error) => `- ${error.field || "lịch trình"}: ${error.message}`).join("\n")}
Hãy tạo lại toàn bộ JSON với giờ mới hợp lệ. Không giải thích ngoài JSON và không bỏ qua các lỗi trên.
`;

const canUseDeterministicRepair = (errors) => (
  errors.length > 0 && errors.every(isRepairableScheduleError)
);

const repairItinerarySchedule = async ({
  parsed,
  soNgay,
  allowedDestinationIds,
  destinations,
  destinationRepository,
  routeContext,
  initialErrors,
}) => {
  if (!canUseDeterministicRepair(initialErrors)) return null;

  const working = cloneItineraryDays(parsed.lichTrinh);
  let adjustmentCount = 0;
  const maxRemovals = Math.max(0, working.reduce((total, day) => total + day.diaDiem.length, 0) - working.length);

  for (let iteration = 0; iteration <= maxRemovals; iteration += 1) {
    const shifted = shiftScheduleTimes(working, destinations, routeContext);
    if (shifted.schedule) {
      adjustmentCount += shifted.changedCount;
      const candidate = { ...parsed, lichTrinh: shifted.schedule, soNgay };
      const validation = await validateItineraryCandidate({
        parsed: candidate,
        soNgay,
        allowedDestinationIds,
        destinations,
        destinationRepository,
        routeContext,
      });
      if (validation.errors.length === 0) {
        return {
          parsed: candidate,
          adjustmentCount,
        };
      }
      if (!canUseDeterministicRepair(validation.errors)) return null;
      const error = validation.errors.find((item) => getErrorDayIndex(item) !== null);
      const errorDayIndex = getErrorDayIndex(error);
      const dayIndex = errorDayIndex ?? (working.length - 1);
      const errorInDay = validation.errors.find((item) => getErrorDayIndex(item) === dayIndex);
      if (!removeScheduleSpot(working, dayIndex, getErrorSpotIndex(errorInDay))) return null;
      adjustmentCount += 1;
      continue;
    }

    const failedDayIndex = shifted.failedDayIndex ?? working.length - 1;
    if (!removeScheduleSpot(working, failedDayIndex, shifted.failedSpotIndex)) return null;
    adjustmentCount += 1;
  }

  return null;
};

const getProvinceCoverage = (lichTrinh, destinations, selectedProvinceNames, {
  startProvinceName = "",
  endProvinceName = "",
} = {}) => {
  const destinationsById = new Map(
    destinations.map((destination) => [destination.DD_MA, destination]),
  );
  const coveredProvinceNames = new Set();

  // Tỉnh xuất phát và kết thúc luôn được coi là "đã bao phủ" trong tuyến đường,
  // ngay cả khi không có địa điểm tham quan nào ở đó (ví dụ: An Giang là điểm đi/về
  // trong tuyến khép kín An Giang → Cần Thơ → Đồng Tháp → An Giang).
  if (startProvinceName) coveredProvinceNames.add(startProvinceName);
  if (endProvinceName) coveredProvinceNames.add(endProvinceName);

  for (const day of lichTrinh) {
    for (const spot of day.diaDiem ?? []) {
      const spotId = spot.maDiaDiem || spot.diaDiemMa;
      const provinceName = destinationsById.get(spotId)?.TT_TEN || spot.tinhThanhTen;
      if (provinceName) coveredProvinceNames.add(provinceName);
    }
  }

  return {
    coveredProvinceNames: [...coveredProvinceNames],
    omittedProvinceNames: selectedProvinceNames.filter(
      (provinceName) => !coveredProvinceNames.has(provinceName),
    ),
  };
};

const createAIItineraryService = ({
  destinationRepository = require("../repositories/destination.repository"),
  provinceRepository = require("../repositories/province.repository"),
  createAIClient: customCreateAIClient,
  timeoutMs = AI_TIMEOUT_MS,
  getConfigurationProblem = getAIConfigurationProblem,
} = {}) => {
  const _createAIClient = customCreateAIClient || defaultCreateAIClient;
  const ensureConfigured = () => {
    if (!customCreateAIClient) assertAIConfiguration(getConfigurationProblem);
  };

  return {
    async createItinerarySuggestion(input) {
      ensureConfigured();
      const {
        tinhThanhIds,
        soNgay,
        soNguoi,
        nganSach,
        soThich,
        moTaThem,
        diemXuatPhatTinhThanhId,
        diemKetThucTinhThanhId,
        gioKhoiHanh,
        gioVeMuonNhat,
      } = input;

      const [startProvince, endProvince, ...selectedProvinceRecords] = await Promise.all([
        provinceRepository.findById(diemXuatPhatTinhThanhId),
        provinceRepository.findById(diemKetThucTinhThanhId),
        ...tinhThanhIds.map((provinceId) => provinceRepository.findById(provinceId)),
      ]);
      const routeErrors = [];
      if (!startProvince || (startProvince.TT_TRANG_THAI && startProvince.TT_TRANG_THAI !== "HOAT_DONG")) {
        routeErrors.push({ field: "diemXuatPhatTinhThanhId", message: "Nơi xuất phát không tồn tại hoặc đã ngừng hoạt động" });
      }
      if (!endProvince || (endProvince.TT_TRANG_THAI && endProvince.TT_TRANG_THAI !== "HOAT_DONG")) {
        routeErrors.push({ field: "diemKetThucTinhThanhId", message: "Nơi kết thúc không tồn tại hoặc đã ngừng hoạt động" });
      }
      if (routeErrors.length > 0) {
        throw new AppError("Dữ liệu tuyến đường không hợp lệ", 400, "VALIDATION_ERROR", routeErrors);
      }

      const allAllowedDestinationIds = await destinationRepository.findDestinationIdsByProvinces(
        tinhThanhIds,
      );
      if (allAllowedDestinationIds.length === 0) {
        throw new AppError(
          "Không có địa điểm nào cho các tỉnh/thành đã chọn",
          400,
          "VALIDATION_ERROR",
        );
      }

      const allDestinations = await destinationRepository.findDestinationsByProvinces(tinhThanhIds);
      const destinations = selectItineraryCandidates(allDestinations);
      const allowedDestinationIds = destinations.map((destination) => destination.DD_MA);
      const provinceNamesById = new Map(
        selectedProvinceRecords
          .filter(Boolean)
          .map((province) => [province.TT_MA, province.TT_TEN]),
      );
      const destinationProvinceNamesById = new Map(
        allDestinations
          .filter((destination) => destination.TT_MA && destination.TT_TEN)
          .map((destination) => [destination.TT_MA, destination.TT_TEN]),
      );
      const selectedProvinceNames = tinhThanhIds
        .map((provinceId) => destinationProvinceNamesById.get(provinceId) || provinceNamesById.get(provinceId))
        .filter(Boolean);
      const startProvinceName = startProvince.TT_TEN;
      const endProvinceName = endProvince.TT_TEN;
      const preferredRoute = buildPreferredProvinceRoute({
        startProvinceName,
        endProvinceName,
        selectedProvinceNames,
      });
      const routeContext = {
        startProvinceName,
        endProvinceName,
        gioKhoiHanh,
        gioVeMuonNhat,
        // Bao gồm cả tỉnh xuất phát và tỉnh kết thúc để cho phép tuyến khép kín,
        // ví dụ Cần Thơ → Sóc Trăng → Cần Thơ.
        orderedProvinceNames: preferredRoute.routeProvinceNames,
        routeProvinceNames: preferredRoute.routeProvinceNames,
      };

      const buildResult = (parsed, adjustmentCount = 0) => {
        const { coveredProvinceNames, omittedProvinceNames } = getProvinceCoverage(
          parsed.lichTrinh,
          destinations,
          selectedProvinceNames,
          { startProvinceName, endProvinceName },
        );
        const result = {
          deXuatMa: crypto.randomUUID(),
          soNgay: parsed.soNgay,
          nhanXet: parsed.nhanXet.trim(),
          lichTrinh: parsed.lichTrinh,
          tinhThanhBoQua: omittedProvinceNames,
          loTrinhTinhThanh: [
            startProvinceName,
            ...getProvinceSequence(parsed.lichTrinh, destinations),
            endProvinceName,
          ].filter((provinceName, index, route) => index === 0 || provinceName !== route[index - 1]),
        };
        if (adjustmentCount > 0) {
          result.dieuChinhTuDong = {
            daDieuChinh: true,
            soLan: adjustmentCount,
          };
        }
        logger.info("Tạo đề xuất lịch trình AI thành công", {
          soNgay: parsed.soNgay,
          soNguoi,
          soTinhThanh: tinhThanhIds.length,
          soTinhThanhDuocBaoPhu: coveredProvinceNames.length,
          soTinhThanhBoQua: omittedProvinceNames.length,
          soLanDieuChinh: adjustmentCount,
        });
        return result;
      };

      let validationFeedback = "";
      let lastValidation = null;

      for (let attempt = 1; attempt <= MAX_ITINERARY_ATTEMPTS; attempt += 1) {
        const prompt = buildItineraryPrompt({
          soNgay,
          soNguoi,
          nganSach,
          soThich,
          moTaThem,
          destinations,
          selectedProvinceNames,
          startProvinceName,
          endProvinceName,
          gioKhoiHanh,
          gioVeMuonNhat,
          preferredProvinceRoute: preferredRoute.routeProvinceNames,
          validationFeedback,
        });

        let rawOutput;
        try {
          rawOutput = await callGemini(prompt, _createAIClient, {
            timeoutMs,
            maxOutputTokens: 2048,
            responseMimeType: "application/json",
          });
        } catch (error) {
          if (error instanceof AIParseError && attempt < MAX_ITINERARY_ATTEMPTS) {
            validationFeedback = buildValidationFeedback([
              { field: "root", message: "AI không trả về JSON hợp lệ hoặc không có nội dung" },
            ], attempt);
            continue;
          }
          throw error;
        }

        let parsed;
        try {
          const cleaned = stripCodeFences(rawOutput);
          parsed = JSON.parse(cleaned);
        } catch (_) {
          logger.error("AI output không parse được JSON", { rawOutput });
          if (attempt < MAX_ITINERARY_ATTEMPTS) {
            validationFeedback = buildValidationFeedback([
              { field: "root", message: "AI trả về văn bản không phải JSON hợp lệ" },
            ], attempt);
            continue;
          }
          throw new AIParseError();
        }

        const validation = await validateItineraryCandidate({
          parsed,
          soNgay,
          allowedDestinationIds,
          destinations,
          destinationRepository,
          routeContext,
        });
        if (validation.parseError) {
          if (attempt < MAX_ITINERARY_ATTEMPTS) {
            validationFeedback = buildValidationFeedback([
              { field: "root", message: "AI phải trả về một đối tượng JSON lịch trình hợp lệ" },
            ], attempt);
            continue;
          }
          throw validation.parseError;
        }
        if (validation.errors.length === 0) return buildResult(parsed);

        lastValidation = validation;
        if (attempt < MAX_ITINERARY_ATTEMPTS) {
          validationFeedback = buildValidationFeedback(validation.errors, attempt);
          continue;
        }

        const repaired = await repairItinerarySchedule({
          parsed,
          soNgay,
          allowedDestinationIds,
          destinations,
          destinationRepository,
          routeContext,
          initialErrors: validation.errors,
        });
        if (repaired) return buildResult(repaired.parsed, repaired.adjustmentCount);
      }

      throw new AppError(
        "Lịch trình chưa hợp lý về thời gian di chuyển và nghỉ ngơi sau hai lần tạo",
        400,
        "VALIDATION_ERROR",
        lastValidation?.errors ?? [],
      );
    },

    async refineItinerarySuggestion({ currentItinerary, userMessage, conversationHistory = [] }) {
      ensureConfigured();
      const soNgay = currentItinerary.soNgay;

      let allDestinations = [];
      if (Array.isArray(currentItinerary.tinhThanhIds) && currentItinerary.tinhThanhIds.length > 0) {
        allDestinations = await destinationRepository.findDestinationsByProvinces(currentItinerary.tinhThanhIds);
      }
      if (!allDestinations || allDestinations.length === 0) {
        allDestinations = destinationRepository.findAllActive
          ? await destinationRepository.findAllActive()
          : (destinationRepository.list
              ? await destinationRepository.list({ limit: 100, page: 1 }).then((r) => r.destinations || [])
              : []);
      }

      const destinationMap = new Map(allDestinations.map((d) => [d.DD_MA, d]));
      const destinations = selectItineraryCandidates(allDestinations);
      const currentScheduleText = formatCurrentScheduleSummary(currentItinerary, destinationMap);

      const prompt = buildRefinePrompt({
        currentScheduleText,
        userMessage,
        conversationHistory,
        destinations,
        soNgay,
        nganSach: currentItinerary.nganSach,
      });

      // Tính toán lại các tỉnh thành bỏ qua và lộ trình tỉnh thành sau khi tinh chỉnh
      let selectedProvinceNames = [];
      const hasSelectedProvinces = Array.isArray(currentItinerary.tinhThanhIds)
        && currentItinerary.tinhThanhIds.length > 0;
      if (hasSelectedProvinces) {
        const provinceRecords = await Promise.all(
          currentItinerary.tinhThanhIds.map((pId) => provinceRepository.findById(pId).catch(() => null)),
        );
        selectedProvinceNames = provinceRecords.filter(Boolean).map((p) => p.TT_TEN);
      }
      if (selectedProvinceNames.length === 0) {
        const provSet = new Set();
        allDestinations.forEach((d) => { if (d.TT_TEN) provSet.add(d.TT_TEN); });
        selectedProvinceNames = [...provSet];
      }

      const startProvinceId = currentItinerary.diemXuatPhatTinhThanhId;
      const endProvinceId = currentItinerary.diemKetThucTinhThanhId;
      let startProvinceName = "";
      let endProvinceName = "";
      if (startProvinceId) {
        const p = await provinceRepository.findById(startProvinceId).catch(() => null);
        startProvinceName = p?.TT_TEN || "";
      }
      if (endProvinceId) {
        const p = await provinceRepository.findById(endProvinceId).catch(() => null);
        endProvinceName = p?.TT_TEN || "";
      }

      const hasRouteTimes = TIME_PATTERN.test(String(currentItinerary.gioKhoiHanh || ""))
        && TIME_PATTERN.test(String(currentItinerary.gioVeMuonNhat || ""));
      const preferredRoute = buildPreferredProvinceRoute({
        startProvinceName,
        endProvinceName,
        selectedProvinceNames,
      });
      const routeContext = hasSelectedProvinces && startProvinceName && endProvinceName && hasRouteTimes
        ? {
            startProvinceName,
            endProvinceName,
            gioKhoiHanh: currentItinerary.gioKhoiHanh,
            gioVeMuonNhat: currentItinerary.gioVeMuonNhat,
            orderedProvinceNames: preferredRoute.routeProvinceNames,
            routeProvinceNames: preferredRoute.routeProvinceNames,
          }
        : null;
      const allowedDestinationIds = allDestinations.map((destination) => destination.DD_MA);

      let parsed;
      let refined;
      let validationFeedback = "";

      for (let attempt = 1; attempt <= MAX_ITINERARY_ATTEMPTS; attempt += 1) {
        const attemptPrompt = validationFeedback ? `${prompt}\n\n${validationFeedback}` : prompt;
        let rawOutput;
        try {
          rawOutput = await callGemini(attemptPrompt, _createAIClient, {
            timeoutMs,
            maxOutputTokens: 2048,
            responseMimeType: "application/json",
          });
        } catch (error) {
          if (error instanceof AIParseError && attempt < MAX_ITINERARY_ATTEMPTS) {
            validationFeedback = buildValidationFeedback([
              { field: "root", message: "AI không trả về JSON hợp lệ hoặc không có nội dung" },
            ], attempt);
            continue;
          }
          throw error;
        }

        try {
          const cleaned = stripCodeFences(rawOutput);
          parsed = JSON.parse(cleaned);
        } catch (_) {
          if (attempt < MAX_ITINERARY_ATTEMPTS) {
            validationFeedback = buildValidationFeedback([
              { field: "root", message: "AI trả về văn bản không phải JSON hợp lệ" },
            ], attempt);
            continue;
          }
          throw new AIParseError("AI trả về văn bản không phải JSON hợp lệ");
        }

        if (!parsed || typeof parsed !== "object" || !parsed.refinedItinerary) {
          if (attempt < MAX_ITINERARY_ATTEMPTS) {
            validationFeedback = buildValidationFeedback([
              { field: "root", message: "AI phải trả về đối tượng JSON có refinedItinerary" },
            ], attempt);
            continue;
          }
          throw new AIParseError("AI không trả về cấu trúc refinedItinerary hợp lệ");
        }

        refined = parsed.refinedItinerary;
        if (!Array.isArray(refined.lichTrinh) || refined.lichTrinh.length === 0) {
          if (attempt < MAX_ITINERARY_ATTEMPTS) {
            validationFeedback = buildValidationFeedback([
              { field: "lichTrinh", message: "Lịch trình điều chỉnh phải có ít nhất một ngày" },
            ], attempt);
            continue;
          }
          throw new AIParseError("Lịch trình điều chỉnh không có danh sách các ngày hợp lệ");
        }

        refined.soNgay = refined.lichTrinh.length;

        // AI có thể bỏ sót phần nhận xét; giữ lại nhận xét cũ hoặc dùng câu mặc định
        // để refine vẫn đi qua cùng bộ kiểm tra chất lượng với luồng tạo gợi ý.
        const fallbackDayReview = "Ngày này đã được điều chỉnh để phù hợp với yêu cầu của bạn.";
        const normalizeReview = (value, fallback, maxLength) => {
          const text = typeof value === "string" ? value.trim() : "";
          return text.length >= 20 ? text.slice(0, maxLength) : fallback;
        };
        refined.nhanXet = normalizeReview(
          refined.nhanXet,
          normalizeReview(currentItinerary.nhanXet, "Lịch trình đã được điều chỉnh để phù hợp với yêu cầu của bạn.", 600),
          600,
        );
        refined.lichTrinh.forEach((day, index) => {
          if (!day || typeof day !== "object") return;
          const currentDay = Array.isArray(currentItinerary.lichTrinh)
            ? currentItinerary.lichTrinh[index]
            : null;
          day.nhanXet = normalizeReview(day.nhanXet, normalizeReview(currentDay?.nhanXet, fallbackDayReview, 300), 300);
        });

        const validation = await validateItineraryCandidate({
          parsed: refined,
          soNgay: refined.soNgay,
          allowedDestinationIds,
          destinations: allDestinations,
          destinationRepository,
          routeContext,
        });
        if (validation.parseError) {
          if (attempt < MAX_ITINERARY_ATTEMPTS) {
            validationFeedback = buildValidationFeedback([
              { field: "root", message: "AI phải trả về một đối tượng JSON lịch trình hợp lệ" },
            ], attempt);
            continue;
          }
          throw validation.parseError;
        }
        if (validation.errors.length === 0) break;

        if (attempt < MAX_ITINERARY_ATTEMPTS) {
          validationFeedback = buildValidationFeedback(validation.errors, attempt);
          continue;
        }

        const repaired = await repairItinerarySchedule({
          parsed: refined,
          soNgay: refined.soNgay,
          allowedDestinationIds,
          destinations: allDestinations,
          destinationRepository,
          routeContext,
          initialErrors: validation.errors,
        });
        if (!repaired) {
          throw new AppError(
            "Lịch trình AI điều chỉnh chưa hợp lệ. Vui lòng thử lại với yêu cầu khác.",
            400,
            "VALIDATION_ERROR",
            validation.errors,
          );
        }
        refined = repaired.parsed;
      }

      for (const day of refined.lichTrinh) {
        if (Array.isArray(day.diaDiem)) {
          for (const spot of day.diaDiem) {
            const dest = destinationMap.get(spot.maDiaDiem);
            if (dest) {
              spot.ten = dest.DD_TEN;
              spot.diaChi = dest.DD_DIA_CHI;
              spot.tinhThanhTen = dest.TT_TEN;
              spot.tinhThanhMa = dest.TT_MA;
              spot.loaiTen = dest.LDD_TEN;
              spot.chiPhi = dest.DD_CHI_PHI_THAM_KHAO;
            }
          }
        }
      }

      const { omittedProvinceNames } = getProvinceCoverage(
        refined.lichTrinh,
        allDestinations,
        selectedProvinceNames,
        { startProvinceName, endProvinceName },
      );
      refined.tinhThanhBoQua = omittedProvinceNames;

      const rawRoute = [
        startProvinceName,
        ...getProvinceSequence(refined.lichTrinh, allDestinations),
        endProvinceName,
      ].filter(Boolean);

      refined.loTrinhTinhThanh = rawRoute.filter(
        (provName, index, route) => index === 0 || provName !== route[index - 1],
      );

      return {
        replyMessage: parsed.aiExplanation || "Đã điều chỉnh lịch trình theo yêu cầu của bạn.",
        changes: Array.isArray(parsed.changes) ? parsed.changes : [],
        refinedItinerary: refined,
      };
    },
  };
};

module.exports = { createAIItineraryService };
