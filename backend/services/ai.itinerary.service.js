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
  const list = destinations
    .map(
      (d) =>
        `- ${d.DD_MA} | ${d.DD_TEN} | ${d.DD_DIA_CHI} | ${d.LDD_TEN} | ${d.TT_TEN} | Giờ mở: ${d.DD_GIO_MO || "N/A"} | Giờ đóng: ${d.DD_GIO_DONG || "N/A"} | Chi phí tham khảo: ${d.DD_CHI_PHI_THAM_KHAO ?? "Chưa có dữ liệu"} VNĐ | Thời gian tham quan: ${d.DD_THOI_GIAN_THAM_QUAN ?? "Chưa có dữ liệu"} giờ`,
    )
    .join("\n");

  return `
Bạn là trợ lý AI lập lịch trình du lịch tại Đồng bằng sông Cửu Long.

Yêu cầu người dùng:
- Số ngày: ${soNgay}
- Số người: ${soNguoi}
- Ngân sách: ${nganSach !== undefined && nganSach !== null ? nganSach.toLocaleString("vi-VN") + " VNĐ" : "Không giới hạn"}
- Sở thích: ${soThich && soThich.length ? soThich.join(", ") : "Không có"}
- Mô tả thêm: ${moTaThem || "Không có"}

Ngân sách là tổng cho cả nhóm. Nếu có chi phí tham khảo, hãy ước tính chi phí tham quan theo số người; không tự bịa chi phí chưa có trong dữ liệu. Ưu tiên địa điểm phù hợp sở thích và ngân sách.

Danh sách địa điểm được phép chọn (CHỈ được chọn địa điểm có mã trong danh sách này, mỗi địa điểm có mã DD_MA):
${list}

Quy tắc bắt buộc:
1. Chỉ chọn địa điểm có mã DD_MA nằm trong danh sách trên. KHÔNG được tự tạo mã địa điểm mới.
2. Không được trùng địa điểm trong cùng một ngày.
3. Giờ bắt đầu (gioBatDau) và giờ kết thúc (gioKetThuc) phải có định dạng HH:mm (ví dụ 08:00, 17:30).
4. Giờ kết thúc phải sau giờ bắt đầu.
5. Thời gian tham quan tại mỗi địa điểm không nên vượt quá thoiGianThamQuan của địa điểm đó.
6. Nếu địa điểm có giờ mở cửa và giờ đóng cửa dạng HH:mm, chỉ xếp lịch trong khoảng giờ đó.

Trả về đúng một đối tượng JSON, không giải thích, không thêm văn bản khác, không bao bọc trong markdown code fence. Cấu trúc JSON:
{
  "soNgay": ${soNgay},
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

Số phần tử trong mảng lichTrinh phải bằng exactly ${soNgay}.
Thu tu bat dau tu 1 va tang dan theo tung ngay.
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

      const allowedDestinationIds = await destinationRepository.findDestinationIdsByProvinces(
        tinhThanhIds,
      );
      if (allowedDestinationIds.length === 0) {
        throw new AppError(
          "Không có địa điểm nào cho các tỉnh/thành đã chọn",
          400,
          "VALIDATION_ERROR",
        );
      }

      const destinations = await destinationRepository.findDestinationsByProvinces(
        tinhThanhIds,
      );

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
          maxOutputTokens: 4096,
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
        lichTrinh: parsed.lichTrinh,
      };
    },
  };
};

module.exports = { createAIItineraryService };
