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
}) => {
  const hasBudget = nganSach !== undefined && nganSach !== null && nganSach !== "";
  const list = destinations
    .map(
      (d) =>
        `${d.DD_MA}|${d.DD_TEN}|${d.LDD_TEN}|${d.TT_TEN}|${d.DD_GIO_MO || "?"}-${d.DD_GIO_DONG || "?"}|${d.DD_CHI_PHI_THAM_KHAO ?? "?"}|${d.DD_THOI_GIAN_THAM_QUAN ?? "?"}h`,
    )
    .join("\n");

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

Chi phí trong danh sách là mức tham khảo cho một người tại địa điểm; không bao gồm ăn uống, di chuyển giữa các điểm hoặc dịch vụ tùy chọn trừ khi được ghi rõ. Giá "0" nghĩa là không thu phí cho hoạt động tham quan cơ bản; giá "?" là chưa có dữ liệu, tuyệt đối không xem là miễn phí hoặc tự bịa mức giá. Khi thiếu giá, hãy ưu tiên phương án hợp lý và không khẳng định tổng chi phí nằm trong ngân sách.
${budgetGuidance}

Danh sách địa điểm được phép chọn (CHỈ được chọn địa điểm có mã trong danh sách này, mỗi địa điểm có mã DD_MA):
${list}

Quy tắc bắt buộc:
1. Mỗi ngày xếp 1-3 địa điểm, ưu tiên các điểm gần nhau; không lặp điểm trong cùng ngày.
2. Chỉ dùng mã DD_MA trong danh sách. Giờ dạng HH:mm, giờ kết thúc sau giờ bắt đầu.
3. Tuân thủ giờ mở cửa/đóng cửa nếu có; thời lượng không vượt quá dữ liệu.
4. Viết lý do ngắn (tối đa 12 từ).
5. Viết "nhanXet" gồm 2-3 câu tiếng Việt ngắn, hấp dẫn nhưng chân thực, cá nhân hóa theo sở thích và các điểm đã chọn. Nêu điểm hấp dẫn cụ thể dựa trên dữ liệu; không bịa tiện ích, sự kiện, giá, thời tiết hay cam kết trải nghiệm.

Trả về đúng một đối tượng JSON, không giải thích, không thêm văn bản khác, không bao bọc trong markdown code fence. Cấu trúc JSON:
{
  "soNgay": ${soNgay},
  "nhanXet": "Nhận xét ngắn về điểm hấp dẫn và mức độ phù hợp của hành trình",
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
      }
      if (ddMa) seenIds.add(ddMa);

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

      const prompt = buildItineraryPrompt({
        soNgay,
        soNguoi,
        nganSach,
        soThich,
        moTaThem,
        destinations,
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

      logger.info("Tạo đề xuất lịch trình AI thành công", {
        soNgay: parsed.soNgay,
        soNguoi,
        soTinhThanh: tinhThanhIds.length,
      });

      return {
        soNgay: parsed.soNgay,
        nhanXet: parsed.nhanXet.trim(),
        lichTrinh: parsed.lichTrinh,
      };
    },
  };
};

module.exports = { createAIItineraryService };
