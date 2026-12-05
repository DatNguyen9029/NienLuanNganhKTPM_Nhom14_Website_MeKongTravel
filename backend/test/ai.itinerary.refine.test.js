const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");

const { createAIItineraryService } = require("../services/ai.itinerary.service");
const { itineraryRefineSchema } = require("../validators/ai.itinerary.validator");

describe("AI Itinerary Refinement", () => {
  before(() => {
    process.env.GEMINI_API_KEY = "test-key-123";
    process.env.GEMINI_MODEL = "gemini-3.8-flash";
    process.env.AI_TIMEOUT_MS = "500";
  });

  after(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
    delete process.env.AI_TIMEOUT_MS;
  });

  const mockDestinations = [
    {
      DD_MA: "dd-can-tho-1",
      DD_TEN: "Chợ nổi Cái Răng",
      DD_DIA_CHI: "Sông Cần Thơ",
      LDD_TEN: "Chợ nổi",
      TT_MA: "tt-can-tho",
      TT_TEN: "Cần Thơ",
      DD_GIO_MO: "05:00",
      DD_GIO_DONG: "09:00",
      DD_CHI_PHI_THAM_KHAO: 150000,
      DD_THOI_GIAN_THAM_QUAN: 2.5,
    },
    {
      DD_MA: "dd-can-tho-2",
      DD_TEN: "Vườn du lịch Mỹ Khánh",
      DD_DIA_CHI: "Phong Điền, Cần Thơ",
      LDD_TEN: "Du lịch sinh thái",
      TT_MA: "tt-can-tho",
      TT_TEN: "Cần Thơ",
      DD_GIO_MO: "07:30",
      DD_GIO_DONG: "17:30",
      DD_CHI_PHI_THAM_KHAO: 90000,
      DD_THOI_GIAN_THAM_QUAN: 3,
    },
    {
      DD_MA: "dd-can-tho-3",
      DD_TEN: "Bến Ninh Kiều",
      DD_DIA_CHI: "Ninh Kiều, Cần Thơ",
      LDD_TEN: "Điểm tham quan - check-in",
      TT_MA: "tt-can-tho",
      TT_TEN: "Cần Thơ",
      DD_GIO_MO: "06:00",
      DD_GIO_DONG: "22:00",
      DD_CHI_PHI_THAM_KHAO: 0,
      DD_THOI_GIAN_THAM_QUAN: 1.5,
    },
  ];

  const makeDestinationRepository = () => ({
    findDestinationsByProvinces: async () => mockDestinations,
    findAllActive: async () => mockDestinations,
    findById: async (id) => mockDestinations.find((d) => d.DD_MA === id) || null,
  });

  const makeClient = (responsePayload) => () => ({
    models: {
      generateContent: async () => ({
        text: JSON.stringify(responsePayload),
      }),
    },
  });

  it("validator từ chối request thiếu userMessage hoặc currentItinerary", () => {
    const r1 = itineraryRefineSchema.validate({});
    assert.ok(r1.error, "phải báo lỗi khi rỗng");

    const r2 = itineraryRefineSchema.validate({
      userMessage: "Đổi điểm ngày 1",
    });
    assert.ok(r2.error, "phải báo lỗi khi thiếu currentItinerary");

    const r3 = itineraryRefineSchema.validate({
      userMessage: "a",
      currentItinerary: { soNgay: 2 },
    });
    assert.ok(r3.error, "phải báo lỗi khi userMessage quá ngắn");
  });

  it("validator chấp nhận payload hợp lệ có conversationHistory", () => {
    const payload = {
      userMessage: "Thay điểm tham quan thứ hai bằng vườn sinh thái",
      currentItinerary: {
        soNgay: 1,
        tinhThanhIds: ["tt-can-tho"],
        lichTrinh: [
          {
            thuTu: 1,
            nhanXet: "Khám phá Cần Thơ",
            diaDiem: [
              {
                maDiaDiem: "dd-can-tho-1",
                gioBatDau: "06:00",
                gioKetThuc: "08:30",
                lyDo: "Ăn sáng chợ nổi",
              },
            ],
          },
        ],
      },
      conversationHistory: [
        { role: "user", content: "Lịch trước đó khá ổn" },
        { role: "assistant", content: "Tôi có thể giúp bạn chỉnh sửa gì thêm?" },
      ],
    };
    const { error, value } = itineraryRefineSchema.validate(payload);
    assert.ifError(error);
    assert.strictEqual(value.userMessage, payload.userMessage);
    assert.strictEqual(value.conversationHistory.length, 2);
  });

  it("service tinh chỉnh trả về phản hồi thân thiện và bổ sung thông tin địa điểm", async () => {
    const mockAIResponse = {
      aiExplanation: "Tôi đã thay Chùa bằng Vườn du lịch Mỹ Khánh để bạn được trải nghiệm hái trái cây và ẩm thực miệt vườn.",
      changes: ["Thay điểm buổi chiều bằng Vườn du lịch Mỹ Khánh"],
      refinedItinerary: {
        soNgay: 1,
        nhanXet: "Lịch trình 1 ngày thư giãn tại Cần Thơ",
        lichTrinh: [
          {
            thuTu: 1,
            nhanXet: "Ngày trải nghiệm miệt vườn",
            diaDiem: [
              {
                maDiaDiem: "dd-can-tho-1",
                gioBatDau: "06:00",
                gioKetThuc: "08:30",
                lyDo: "Ăn sáng chợ nổi Cái Răng",
              },
              {
                maDiaDiem: "dd-can-tho-2",
                gioBatDau: "09:30",
                gioKetThuc: "12:30",
                lyDo: "Tham quan miệt vườn Mỹ Khánh",
              },
            ],
          },
        ],
      },
    };

    const service = createAIItineraryService({
      destinationRepository: makeDestinationRepository(),
      createAIClient: makeClient(mockAIResponse),
    });

    const result = await service.refineItinerarySuggestion({
      userMessage: "Thêm vườn du lịch miệt vườn",
      currentItinerary: {
        soNgay: 1,
        tinhThanhIds: ["tt-can-tho"],
        lichTrinh: [
          {
            thuTu: 1,
            diaDiem: [{ maDiaDiem: "dd-can-tho-1", gioBatDau: "06:00", gioKetThuc: "08:30" }],
          },
        ],
      },
    });

    assert.ok(result.replyMessage.includes("Vườn du lịch Mỹ Khánh"));
    assert.strictEqual(result.changes.length, 1);
    assert.strictEqual(result.refinedItinerary.lichTrinh[0].diaDiem.length, 2);

    // Kiểm tra đã enrich thông tin địa điểm
    const spot2 = result.refinedItinerary.lichTrinh[0].diaDiem[1];
    assert.strictEqual(spot2.ten, "Vườn du lịch Mỹ Khánh");
    assert.strictEqual(spot2.tinhThanhTen, "Cần Thơ");
    assert.strictEqual(spot2.chiPhi, 90000);
  });

  it("service tính toán lại tinhThanhBoQua khi AI bổ sung địa điểm của tỉnh đã chọn", async () => {
    const provinceRepositoryMock = {
      findById: async (id) => {
        if (id === "tt-an-giang") return { TT_MA: "tt-an-giang", TT_TEN: "An Giang" };
        if (id === "tt-can-tho") return { TT_MA: "tt-can-tho", TT_TEN: "Cần Thơ" };
        return null;
      },
    };

    const destRepoMock = {
      findDestinationsByProvinces: async () => [
        ...mockDestinations,
        {
          DD_MA: "dd-ag-1",
          DD_TEN: "Rừng tràm Trà Sư",
          DD_DIA_CHI: "Tịnh Biên, An Giang",
          TT_MA: "tt-an-giang",
          TT_TEN: "An Giang",
        },
      ],
      findAllActive: async () => mockDestinations,
      findById: async (id) => [...mockDestinations, {
        DD_MA: "dd-ag-1",
        DD_TEN: "Rừng tràm Trà Sư",
        TT_MA: "tt-an-giang",
        TT_TEN: "An Giang",
      }].find((destination) => destination.DD_MA === id) || null,
    };

    const mockAIResponse = {
      aiExplanation: "Đã thêm Rừng tràm Trà Sư tại An Giang vào lịch trình 2 ngày.",
      changes: ["Thêm An Giang vào ngày 2"],
      refinedItinerary: {
        soNgay: 2,
        nhanXet: "Lịch trình kết hợp Cần Thơ và An Giang",
        lichTrinh: [
          {
            thuTu: 1,
            nhanXet: "Khám phá Cần Thơ",
            diaDiem: [{ maDiaDiem: "dd-can-tho-1", gioBatDau: "06:00", gioKetThuc: "08:30" }],
          },
          {
            thuTu: 2,
            nhanXet: "Khám phá An Giang",
            diaDiem: [{ maDiaDiem: "dd-ag-1", gioBatDau: "08:00", gioKetThuc: "11:30" }],
          },
        ],
      },
    };

    const service = createAIItineraryService({
      destinationRepository: destRepoMock,
      provinceRepository: provinceRepositoryMock,
      createAIClient: makeClient(mockAIResponse),
    });

    const result = await service.refineItinerarySuggestion({
      userMessage: "Thêm An Giang vào ngày 2",
      currentItinerary: {
        soNgay: 1,
        tinhThanhIds: ["tt-can-tho", "tt-an-giang"],
        lichTrinh: [
          {
            thuTu: 1,
            diaDiem: [{ maDiaDiem: "dd-can-tho-1", gioBatDau: "06:00", gioKetThuc: "08:30" }],
          },
        ],
      },
    });

    assert.strictEqual(result.refinedItinerary.soNgay, 2);
    assert.deepStrictEqual(result.refinedItinerary.tinhThanhBoQua, []);
  });

  it("service báo lỗi AIParseError khi AI trả sai JSON", async () => {
    const invalidClient = () => ({
      models: {
        generateContent: async () => ({
          text: "Xin lỗi tôi không thể tạo JSON",
        }),
      },
    });

    const service = createAIItineraryService({
      destinationRepository: makeDestinationRepository(),
      createAIClient: invalidClient,
    });

    await assert.rejects(
      () =>
        service.refineItinerarySuggestion({
          userMessage: "Đổi điểm",
          currentItinerary: { soNgay: 1 },
        }),
      (err) => err.name === "AIError" || err.code === "AI_PARSE_ERROR",
    );
  });

  it("service từ chối lịch trình tinh chỉnh có địa điểm không tồn tại", async () => {
    const mockAIResponse = {
      aiExplanation: "Tôi đã cập nhật lịch trình theo yêu cầu của bạn.",
      changes: ["Thay đổi điểm tham quan"],
      refinedItinerary: {
        soNgay: 1,
        nhanXet: "Lịch trình một ngày đã được điều chỉnh theo yêu cầu.",
        lichTrinh: [
          {
            thuTu: 1,
            nhanXet: "Ngày này đã được điều chỉnh theo yêu cầu.",
            diaDiem: [
              {
                maDiaDiem: "dd-khong-ton-tai",
                gioBatDau: "06:00",
                gioKetThuc: "08:00",
              },
            ],
          },
        ],
      },
    };

    const service = createAIItineraryService({
      destinationRepository: makeDestinationRepository(),
      createAIClient: makeClient(mockAIResponse),
    });

    await assert.rejects(
      () =>
        service.refineItinerarySuggestion({
          userMessage: "Đổi sang địa điểm khác",
          currentItinerary: {
            soNgay: 1,
            tinhThanhIds: ["tt-can-tho"],
            lichTrinh: [
              {
                thuTu: 1,
                diaDiem: [{ maDiaDiem: "dd-can-tho-1", gioBatDau: "06:00", gioKetThuc: "08:30" }],
              },
            ],
          },
        }),
      (err) => err.statusCode === 400 && err.code === "VALIDATION_ERROR",
    );
  });

  it("service tự gọi lại AI khi lịch trình tinh chỉnh chưa hợp lệ", async () => {
    const invalidResponse = {
      aiExplanation: "Lần đầu chưa hợp lệ.",
      changes: [],
      refinedItinerary: {
        soNgay: 1,
        nhanXet: "Lịch trình một ngày đã được điều chỉnh theo yêu cầu.",
        lichTrinh: [
          {
            thuTu: 1,
            nhanXet: "Ngày này đã được điều chỉnh theo yêu cầu.",
            diaDiem: [
              { maDiaDiem: "dd-khong-ton-tai", gioBatDau: "06:00", gioKetThuc: "08:00" },
            ],
          },
        ],
      },
    };
    const validResponse = {
      aiExplanation: "Đã đổi sang Chợ nổi Cái Răng.",
      changes: ["Đổi điểm tham quan"],
      refinedItinerary: {
        soNgay: 1,
        nhanXet: "Lịch trình một ngày đã được điều chỉnh theo yêu cầu.",
        lichTrinh: [
          {
            thuTu: 1,
            nhanXet: "Ngày này đã được điều chỉnh theo yêu cầu.",
            diaDiem: [
              { maDiaDiem: "dd-can-tho-1", gioBatDau: "06:00", gioKetThuc: "08:30" },
            ],
          },
        ],
      },
    };

    const responses = [invalidResponse, validResponse];
    let callCount = 0;
    const createAIClient = () => ({
      models: {
        generateContent: async () => {
          const payload = responses[Math.min(callCount, responses.length - 1)];
          callCount += 1;
          return { text: JSON.stringify(payload) };
        },
      },
    });

    const service = createAIItineraryService({
      destinationRepository: makeDestinationRepository(),
      createAIClient,
    });

    const result = await service.refineItinerarySuggestion({
      userMessage: "Đổi sang Chợ nổi Cái Răng",
      currentItinerary: {
        soNgay: 1,
        tinhThanhIds: ["tt-can-tho"],
        lichTrinh: [
          {
            thuTu: 1,
            diaDiem: [{ maDiaDiem: "dd-can-tho-1", gioBatDau: "06:00", gioKetThuc: "08:30" }],
          },
        ],
      },
    });

    assert.equal(callCount, 2);
    assert.equal(result.refinedItinerary.lichTrinh[0].diaDiem[0].maDiaDiem, "dd-can-tho-1");
  });
});
