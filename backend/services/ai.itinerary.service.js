const AppError = require("../utils/app-error");
const {
  callGemini,
  createAIClient: defaultCreateAIClient,
  AIParseError,
  logger,
} = require("./ai.service");
const { AI_TIMEOUT_MS } = require("../config/ai.config");

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_DAYS = 7;
const MAX_DESTINATIONS_PER_PROVINCE = 12;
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
}) => {
  const hasBudget = nganSach !== undefined && nganSach !== null && nganSach !== "";
  const list = destinations
    .map(
      (d) =>
        `${d.DD_MA}|${d.DD_TEN}|${d.LDD_TEN}|${d.TT_TEN}|${d.DD_GIO_MO || "?"}-${d.DD_GIO_DONG || "?"}|${d.DD_CHI_PHI_THAM_KHAO ?? "?"}|${d.DD_THOI_GIAN_THAM_QUAN ?? "?"}h`,
    )
    .join("\n");
  const travelContext = estimateProvinceTravelContext(selectedProvinceNames);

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

Khoảng cách liên tỉnh tham khảo:
${travelContext}

Chi phí trong danh sách là mức tham khảo cho một người tại địa điểm; không bao gồm ăn uống, di chuyển giữa các điểm hoặc dịch vụ tùy chọn trừ khi được ghi rõ. Giá "0" nghĩa là không thu phí cho hoạt động tham quan cơ bản; giá "?" là chưa có dữ liệu, tuyệt đối không xem là miễn phí hoặc tự bịa mức giá. Khi thiếu giá, hãy ưu tiên phương án hợp lý và không khẳng định tổng chi phí nằm trong ngân sách.
${budgetGuidance}

Danh sách địa điểm được phép chọn (CHỈ được chọn địa điểm có mã trong danh sách này, mỗi địa điểm có mã DD_MA):
${list}

Quy tắc bắt buộc:
1. Xếp 1-3 địa điểm mỗi ngày và tuyệt đối không lặp cùng mã địa điểm ở bất kỳ ngày nào.
2. Ưu tiên bao phủ tất cả tỉnh/thành người dùng đã chọn. Nếu số ngày đủ và khoảng cách hợp lý, mỗi tỉnh/thành phải có ít nhất một địa điểm trong lịch trình.
3. Cân nhắc khoảng cách chuyển tỉnh trong danh sách tham khảo; tránh xếp nhiều chặng xa trong chuyến ngắn và không xem việc di chuyển là tức thời.
4. Chỉ bỏ qua một tỉnh/thành đã chọn khi việc ghé tỉnh đó làm hành trình vòng xa, quá gấp hoặc không khả thi với giờ mở cửa/thời lượng tham quan. Khi bỏ qua, phải nêu chính xác tỉnh/thành và lý do trong "nhanXet".
5. Chỉ dùng mã DD_MA trong danh sách. Giờ dạng HH:mm, giờ kết thúc sau giờ bắt đầu.
6. Tuân thủ giờ mở cửa/đóng cửa nếu có; thời lượng tại mỗi điểm không vượt quá số giờ tham quan được khai báo nếu có.
7. Viết lý do ngắn (tối đa 12 từ).
8. Viết "nhanXet" gồm 2-3 câu tiếng Việt ngắn, hấp dẫn nhưng chân thực; nêu nét nổi bật của các điểm đã chọn, không bịa tiện ích, sự kiện, giá, thời tiết hay cam kết trải nghiệm và không xếp hạng hành trình. Nếu bỏ qua tỉnh/thành, dành một câu để giải thích việc đó.

Trả về đúng một đối tượng JSON, không giải thích, không thêm văn bản khác, không bao bọc trong markdown code fence. Cấu trúc JSON:
{
  "soNgay": ${soNgay},
  "nhanXet": "Nhận xét ngắn về các điểm nổi bật trong hành trình",
  "lichTrinh": [
    {
      "thuTu": 1,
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
    throw new AppError("Dữ liệu không hợp lệ", 400, "VALIDATION_ERROR", errors);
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
        if (
          destination &&
          typeof destination.DD_GIO_MO === "string" &&
          typeof destination.DD_GIO_DONG === "string" &&
          TIME_PATTERN.test(destination.DD_GIO_MO) &&
          TIME_PATTERN.test(destination.DD_GIO_DONG) &&
          (
            formatTimeToMinutes(spot.gioBatDau) < formatTimeToMinutes(destination.DD_GIO_MO) ||
            formatTimeToMinutes(spot.gioKetThuc) > formatTimeToMinutes(destination.DD_GIO_DONG)
          )
        ) {
          errors.push({
            field: `${spotPrefix}.gioBatDau`,
            message: `Thời gian tham quan phải nằm trong giờ mở cửa ${destination.DD_GIO_MO}-${destination.DD_GIO_DONG}`,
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

const getProvinceCoverage = (lichTrinh, destinations, selectedProvinceNames) => {
  const destinationsById = new Map(
    destinations.map((destination) => [destination.DD_MA, destination]),
  );
  const coveredProvinceNames = new Set();

  for (const day of lichTrinh) {
    for (const spot of day.diaDiem ?? []) {
      const provinceName = destinationsById.get(spot.maDiaDiem)?.TT_TEN;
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
  createAIClient: customCreateAIClient,
  timeoutMs = AI_TIMEOUT_MS,
} = {}) => {
  const _createAIClient = customCreateAIClient || defaultCreateAIClient;

  return {
    async createItinerarySuggestion(input) {
      const { tinhThanhIds, soNgay, soNguoi, nganSach, soThich, moTaThem } = input;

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
      const selectedProvinceNames = [
        ...new Set(allDestinations.map((destination) => destination.TT_TEN).filter(Boolean)),
      ];

      const prompt = buildItineraryPrompt({
        soNgay,
        soNguoi,
        nganSach,
        soThich,
        moTaThem,
        destinations,
        selectedProvinceNames,
      });

      let rawOutput;
      try {
        rawOutput = await callGemini(prompt, _createAIClient, {
          timeoutMs,
          maxOutputTokens: 2048,
          responseMimeType: "application/json",
        });
      } catch (error) {
        if (error instanceof AIParseError) throw error;
        throw error;
      }

      let parsed;
      try {
        const cleaned = stripCodeFences(rawOutput);
        parsed = JSON.parse(cleaned);
      } catch (_) {
        logger.error("AI output không parse được JSON", { rawOutput });
        throw new AIParseError();
      }

      const structureErrors = validateStructure(parsed, soNgay);
      if (structureErrors.length > 0) {
        throw new AppError(
          "Dữ liệu không hợp lệ",
          400,
          "VALIDATION_ERROR",
          structureErrors,
        );
      }

      const spotErrors = validateDayAndSpots(
        parsed.lichTrinh,
        allowedDestinationIds,
        destinations,
      );
      if (spotErrors.length > 0) {
        throw new AppError(
          "Dữ liệu không hợp lệ",
          400,
          "VALIDATION_ERROR",
          spotErrors,
        );
      }

      await validateDestinationsExist(parsed.lichTrinh, destinationRepository);

      const { coveredProvinceNames, omittedProvinceNames } = getProvinceCoverage(
        parsed.lichTrinh,
        destinations,
        selectedProvinceNames,
      );

      logger.info("Tạo đề xuất lịch trình AI thành công", {
        soNgay: parsed.soNgay,
        soNguoi,
        soTinhThanh: tinhThanhIds.length,
        soTinhThanhDuocBaoPhu: coveredProvinceNames.length,
        soTinhThanhBoQua: omittedProvinceNames.length,
      });

      return {
        soNgay: parsed.soNgay,
        nhanXet: parsed.nhanXet.trim(),
        lichTrinh: parsed.lichTrinh,
        tinhThanhBoQua: omittedProvinceNames,
      };
    },
  };
};

module.exports = { createAIItineraryService };
