const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");

describe("AI Itinerary Validation", () => {
  before(() => {
    process.env.GEMINI_API_KEY = "test-key-123";
    process.env.GEMINI_MODEL = "gemini-3.8-flash";
    process.env.AI_TIMEOUT_MS = "100";
  });

  after(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
    delete process.env.AI_TIMEOUT_MS;
  });

  function makeClient(generateContentImpl) {
    return {
      models: {
        generateContent: generateContentImpl,
      },
    };
  }

  function makeDestinationRepository(overrides = {}) {
    const defaultFindById = async (id) => ({ DD_MA: id, DD_TEN: "Mock Destination" } || null);
    const defaultFindIds = async () => ["dd-1", "dd-2", "dd-3"];
    const defaultFindDests = async () => [
      {
        DD_MA: "dd-1",
        DD_TEN: "Chợ nổi Cái Răng",
        DD_DIA_CHI: "Sông Cần Thơ",
        LDD_TEN: "Chợ nổi",
        TT_TEN: "Cần Thơ",
        DD_GIO_MO: "05:00",
        DD_GIO_DONG: "09:00",
        DD_CHI_PHI_THAM_KHAO: 150000,
        DD_THOI_GIAN_THAM_QUAN: 2.5,
      },
      {
        DD_MA: "dd-2",
        DD_TEN: "Nhà cổ Bình Thủy",
        DD_DIA_CHI: "144 Bùi Hữu Nghĩa",
        LDD_TEN: "Di tích lịch sử - văn hóa",
        TT_TEN: "Cần Thơ",
        DD_GIO_MO: "08:00",
        DD_GIO_DONG: "17:00",
        DD_CHI_PHI_THAM_KHAO: 20000,
        DD_THOI_GIAN_THAM_QUAN: 1,
      },
      {
        DD_MA: "dd-3",
        DD_TEN: "Bến Ninh Kiều",
        DD_DIA_CHI: "Đường Hai Bà Trưng",
        LDD_TEN: "Điểm tham quan - check-in",
        TT_TEN: "Cần Thơ",
        DD_GIO_MO: null,
        DD_GIO_DONG: null,
        DD_CHI_PHI_THAM_KHAO: 0,
        DD_THOI_GIAN_THAM_QUAN: 1.5,
      },
    ];

    return {
      findById: overrides.findById || defaultFindById,
      findDestinationIdsByProvinces: overrides.findDestinationIdsByProvinces || defaultFindIds,
      findDestinationsByProvinces: overrides.findDestinationsByProvinces || defaultFindDests,
    };
  }

  function makeService(client, repository, options = {}) {
    const { createAIItineraryService } = require("../services/ai.itinerary.service");
    const provinceNames = {
      "tt-1": "Cần Thơ",
      "tt-2": "An Giang",
      "tt-3": "Cà Mau",
    };
    return createAIItineraryService({
      destinationRepository: repository,
      provinceRepository: {
        findById: async (id) => ({
          TT_MA: id,
          TT_TEN: provinceNames[id] || id,
          TT_TRANG_THAI: "HOAT_DONG",
        }),
      },
      createAIClient: () => client,
      timeoutMs: 100,
      ...options,
    });
  }

  const validOutput = {
    soNgay: 2,
    nhanXet: "Hai ngày kết hợp không khí chợ sông buổi sớm với nét kiến trúc xưa, phù hợp để khám phá Cần Thơ thong thả.",
    lichTrinh: [
      {
        thuTu: 1,
        nhanXet: "Bắt đầu bằng điểm buổi sớm rồi dành thời gian di chuyển và nghỉ trước điểm tiếp theo.",
        diaDiem: [
          {
            maDiaDiem: "dd-1",
            gioBatDau: "05:45",
            gioKetThuc: "07:00",
            lyDo: "Tham quan chợ nổi sáng sớm",
          },
        ],
      },
      {
        thuTu: 2,
        nhanXet: "Ngày thứ hai tập trung vào các điểm gần nhau để giữ nhịp tham quan thoải mái.",
        diaDiem: [
          {
            maDiaDiem: "dd-2",
            gioBatDau: "08:00",
            gioKetThuc: "09:00",
            lyDo: "Tham quan nhà cổ",
          },
        ],
      },
    ],
  };

  const validInput = {
    tinhThanhIds: ["tt-1"],
    diemXuatPhatTinhThanhId: "tt-1",
    diemKetThucTinhThanhId: "tt-1",
    gioKhoiHanh: "05:00",
    gioVeMuonNhat: "21:30",
    soNgay: 2,
    soNguoi: 2,
    nganSach: 5000000,
    soThich: ["sinh thái"],
    moTaThem: "",
  };

  it("should return valid suggestion when AI output is valid", async () => {
    const client = makeClient(async () => ({ text: JSON.stringify(validOutput) }));
    const repo = makeDestinationRepository();
    const service = makeService(client, repo);

    const result = await service.createItinerarySuggestion(validInput);
    assert.strictEqual(result.soNgay, 2);
    assert.strictEqual(result.lichTrinh.length, 2);
    assert.strictEqual(result.nhanXet, validOutput.nhanXet);
    assert.match(result.deXuatMa, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.deepStrictEqual(Object.keys(result).sort(), ["deXuatMa", "lichTrinh", "loTrinhTinhThanh", "nhanXet", "soNgay", "tinhThanhBoQua"]);
    assert.deepStrictEqual(result.tinhThanhBoQua, []);
  });

  it("should request structured JSON with enough output tokens for an itinerary", async () => {
    let generationRequest;
    const client = makeClient(async (request) => {
      generationRequest = request;
      return { text: JSON.stringify(validOutput) };
    });
    const service = makeService(client, makeDestinationRepository());

    await service.createItinerarySuggestion(validInput);

    assert.strictEqual(generationRequest.config.responseMimeType, "application/json");
    assert.strictEqual(generationRequest.config.maxOutputTokens, 2048);
  });

  it("should guide Gemini to cover selected provinces when feasible and explain omissions", async () => {
    let generationRequest;
    const destinations = [
      { DD_MA: "dd-1", DD_TEN: "Điểm Bạc Liêu", TT_MA: "tt-1", TT_TEN: "Bạc Liêu" },
      { DD_MA: "dd-2", DD_TEN: "Điểm An Giang", TT_MA: "tt-2", TT_TEN: "An Giang" },
      { DD_MA: "dd-3", DD_TEN: "Điểm Cà Mau", TT_MA: "tt-3", TT_TEN: "Cà Mau" },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        { thuTu: 1, nhanXet: validOutput.lichTrinh[0].nhanXet, diaDiem: [{ ...validOutput.lichTrinh[0].diaDiem[0], maDiaDiem: "dd-1" }] },
        { thuTu: 2, nhanXet: validOutput.lichTrinh[1].nhanXet, diaDiem: [{ ...validOutput.lichTrinh[1].diaDiem[0], maDiaDiem: "dd-2" }] },
      ],
    };
    const client = makeClient(async (request) => {
      generationRequest = request;
      return { text: JSON.stringify(output) };
    });
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });
    const service = makeService(client, repository, {
      provinceRepository: {
        findById: async (id) => ({
          TT_MA: id,
          TT_TEN: { "tt-1": "Bạc Liêu", "tt-2": "An Giang", "tt-3": "Cà Mau" }[id],
          TT_TRANG_THAI: "HOAT_DONG",
        }),
      },
    });

    const result = await service.createItinerarySuggestion({
      ...validInput,
      tinhThanhIds: ["tt-1", "tt-2", "tt-3"],
      diemXuatPhatTinhThanhId: "tt-1",
      diemKetThucTinhThanhId: "tt-2",
    });
    const prompt = generationRequest.contents[0].parts[0].text;

    assert.match(prompt, /Khoảng cách liên tỉnh tham khảo/);
    assert.match(prompt, /Bạc Liêu ↔ An Giang/);
    assert.match(prompt, /Ưu tiên bao phủ tất cả tỉnh\/thành người dùng đã chọn/);
    assert.match(prompt, /Chỉ bỏ qua một tỉnh\/thành đã chọn/);
    assert.match(prompt, /không lặp cùng mã địa điểm ở bất kỳ ngày nào/);
    assert.deepStrictEqual(result.tinhThanhBoQua, ["Cà Mau"]);
  });

  it("should report no omitted province when An Giang and Cà Mau are both covered", async () => {
    const destinations = [
      { DD_MA: "dd-2", DD_TEN: "Điểm An Giang", TT_MA: "tt-2", TT_TEN: "An Giang" },
      { DD_MA: "dd-3", DD_TEN: "Điểm Cà Mau", TT_MA: "tt-3", TT_TEN: "Cà Mau" },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        { thuTu: 1, nhanXet: validOutput.lichTrinh[0].nhanXet, diaDiem: [{ ...validOutput.lichTrinh[0].diaDiem[0], maDiaDiem: "dd-2" }] },
        { thuTu: 2, nhanXet: validOutput.lichTrinh[1].nhanXet, diaDiem: [{ ...validOutput.lichTrinh[1].diaDiem[0], maDiaDiem: "dd-3" }] },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
      {
        provinceRepository: {
          findById: async (id) => ({
            TT_MA: id,
            TT_TEN: { "tt-2": "An Giang", "tt-3": "Cà Mau" }[id],
            TT_TRANG_THAI: "HOAT_DONG",
          }),
        },
      },
    );

    const result = await service.createItinerarySuggestion({
      ...validInput,
      tinhThanhIds: ["tt-2", "tt-3"],
      diemXuatPhatTinhThanhId: "tt-2",
      diemKetThucTinhThanhId: "tt-3",
    });

    assert.deepStrictEqual(result.tinhThanhBoQua, []);
  });

  it("should report a selected province without active destinations as omitted", async () => {
    const destinations = [
      { DD_MA: "dd-2", DD_TEN: "Điểm An Giang 1", TT_MA: "tt-2", TT_TEN: "An Giang" },
      { DD_MA: "dd-4", DD_TEN: "Điểm An Giang 2", TT_MA: "tt-2", TT_TEN: "An Giang" },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        { thuTu: 1, nhanXet: validOutput.lichTrinh[0].nhanXet, diaDiem: [{ ...validOutput.lichTrinh[0].diaDiem[0], maDiaDiem: "dd-2", gioBatDau: "08:00", gioKetThuc: "09:00" }] },
        { thuTu: 2, nhanXet: validOutput.lichTrinh[1].nhanXet, diaDiem: [{ ...validOutput.lichTrinh[1].diaDiem[0], maDiaDiem: "dd-4", gioBatDau: "08:00", gioKetThuc: "09:00" }] },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
      {
        provinceRepository: {
          findById: async (id) => ({
            TT_MA: id,
            TT_TEN: { "tt-2": "An Giang", "tt-3": "Cà Mau" }[id],
            TT_TRANG_THAI: "HOAT_DONG",
          }),
        },
      },
    );

    const result = await service.createItinerarySuggestion({
      ...validInput,
      tinhThanhIds: ["tt-2", "tt-3"],
      diemXuatPhatTinhThanhId: "tt-2",
      diemKetThucTinhThanhId: "tt-2",
    });

    assert.deepStrictEqual(result.tinhThanhBoQua, ["Cà Mau"]);
  });

  it("should not mark departure/return province as omitted even when it has no itinerary spots (round-trip scenario)", async () => {
    // User scenario: An Giang, Cần Thơ, Đồng Tháp được chọn; điểm đi/về = An Giang.
    // AI chỉ tạo lịch Cần Thơ + Đồng Tháp (không đủ ngày cho An Giang).
    // An Giang vẫn phải được coi là "bao phủ" vì nó là điểm xuất phát và kết thúc tuyến đường.
    const destinations = [
      { DD_MA: "dd-ct", DD_TEN: "Điểm Cần Thơ", TT_MA: "tt-ct", TT_TEN: "Cần Thơ" },
      { DD_MA: "dd-ag", DD_TEN: "Điểm An Giang", TT_MA: "tt-ag", TT_TEN: "An Giang" },
      { DD_MA: "dd-dt", DD_TEN: "Điểm Đồng Tháp", TT_MA: "tt-dt", TT_TEN: "Đồng Tháp" },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        { thuTu: 1, nhanXet: "Ngày 1 khám phá Cần Thơ, thành phố sông nước nổi tiếng.", diaDiem: [{ maDiaDiem: "dd-ct", gioBatDau: "08:00", gioKetThuc: "10:00", lyDo: "" }] },
        { thuTu: 2, nhanXet: "Ngày 2 thăm Đồng Tháp, vùng đất sen hồng bình yên.", diaDiem: [{ maDiaDiem: "dd-dt", gioBatDau: "08:00", gioKetThuc: "10:00", lyDo: "" }] },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((d) => d.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });
    const provinceMap = { "tt-ct": "Cần Thơ", "tt-ag": "An Giang", "tt-dt": "Đồng Tháp" };
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
      {
        provinceRepository: {
          findById: async (id) => ({
            TT_MA: id,
            TT_TEN: provinceMap[id],
            TT_TRANG_THAI: "HOAT_DONG",
          }),
        },
      },
    );

    const result = await service.createItinerarySuggestion({
      ...validInput,
      tinhThanhIds: ["tt-ct", "tt-ag", "tt-dt"],
      diemXuatPhatTinhThanhId: "tt-ag",
      diemKetThucTinhThanhId: "tt-ag",
      soNgay: 2,
    });

    // An Giang là điểm đi/về nên không được báo là "bỏ qua" dù không có spot nào trong lịch
    assert.deepStrictEqual(result.tinhThanhBoQua, []);
  });

  it("should anchor the prompt and response to the departure and return provinces", async () => {
    let generationRequest;
    const destinations = [
      { DD_MA: "dd-2", DD_TEN: "Điểm An Giang", TT_MA: "tt-2", TT_TEN: "An Giang" },
      { DD_MA: "dd-3", DD_TEN: "Điểm Cà Mau", TT_MA: "tt-3", TT_TEN: "Cà Mau" },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        { thuTu: 1, nhanXet: validOutput.lichTrinh[0].nhanXet, diaDiem: [{ ...validOutput.lichTrinh[0].diaDiem[0], maDiaDiem: "dd-2", gioBatDau: "10:00", gioKetThuc: "11:00" }] },
        { thuTu: 2, nhanXet: validOutput.lichTrinh[1].nhanXet, diaDiem: [{ ...validOutput.lichTrinh[1].diaDiem[0], maDiaDiem: "dd-3", gioBatDau: "08:00", gioKetThuc: "09:00" }] },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });
    const service = makeService(
      makeClient(async (request) => {
        generationRequest = request;
        return { text: JSON.stringify(output) };
      }),
      repository,
    );

    const result = await service.createItinerarySuggestion({
      ...validInput,
      tinhThanhIds: ["tt-2", "tt-3"],
      diemXuatPhatTinhThanhId: "tt-1",
      diemKetThucTinhThanhId: "tt-1",
    });
    const prompt = generationRequest.contents[0].parts[0].text;

    assert.match(prompt, /Nơi xuất phát: Cần Thơ, khởi hành lúc 05:00/);
    assert.match(prompt, /Nơi kết thúc: Cần Thơ, phải về muộn nhất lúc 21:30/);
    assert.match(prompt, /Thứ tự tỉnh\/thành được ưu tiên theo ước lượng đường đi/);
    assert.match(prompt, /hãy xem đây là chuyến đi khứ hồi/);
    assert.deepStrictEqual(result.loTrinhTinhThanh, ["Cần Thơ", "An Giang", "Cà Mau", "Cần Thơ"]);
  });

  it("should retry a feasible Can Tho-Soc Trang route after an invalid first schedule", async () => {
    const destinations = [
      {
        DD_MA: "dd-ct",
        DD_TEN: "Bến Ninh Kiều",
        TT_MA: "tt-ct",
        TT_TEN: "Cần Thơ",
        DD_GIO_MO: "05:00",
        DD_GIO_DONG: "21:30",
        DD_THOI_GIAN_THAM_QUAN: 1,
      },
      {
        DD_MA: "dd-st",
        DD_TEN: "Chùa Dơi",
        TT_MA: "tt-st",
        TT_TEN: "Sóc Trăng",
        DD_GIO_MO: "06:00",
        DD_GIO_DONG: "18:00",
        DD_THOI_GIAN_THAM_QUAN: 1,
      },
    ];
    const invalidOutput = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [{ ...validOutput.lichTrinh[0].diaDiem[0], maDiaDiem: "dd-ct", gioBatDau: "06:00", gioKetThuc: "07:00" }],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [{ ...validOutput.lichTrinh[1].diaDiem[0], maDiaDiem: "dd-st", gioBatDau: "08:30", gioKetThuc: "09:30" }],
        },
      ],
    };
    const validRouteOutput = {
      ...invalidOutput,
      lichTrinh: [
        invalidOutput.lichTrinh[0],
        invalidOutput.lichTrinh[1],
      ],
    };
    validRouteOutput.lichTrinh[0] = {
      ...validRouteOutput.lichTrinh[0],
      diaDiem: [{ ...validRouteOutput.lichTrinh[0].diaDiem[0], gioBatDau: "06:45", gioKetThuc: "07:45" }],
    };
    let calls = 0;
    let retryPrompt = "";
    const client = makeClient(async (request) => {
      calls += 1;
      if (calls === 2) retryPrompt = request.contents[0].parts[0].text;
      return { text: JSON.stringify(calls === 1 ? invalidOutput : validRouteOutput) };
    });
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
      findById: async (id) => destinations.find((destination) => destination.DD_MA === id) || { DD_MA: id },
    });
    const service = makeService(client, repository, {
      provinceRepository: {
        findById: async (id) => ({
          TT_MA: id,
          TT_TEN: { "tt-ct": "Cần Thơ", "tt-st": "Sóc Trăng" }[id] || id,
          TT_TRANG_THAI: "HOAT_DONG",
        }),
      },
    });

    const result = await service.createItinerarySuggestion({
      ...validInput,
      tinhThanhIds: ["tt-ct", "tt-st"],
      diemXuatPhatTinhThanhId: "tt-ct",
      diemKetThucTinhThanhId: "tt-ct",
      gioKhoiHanh: "06:00",
    });

    assert.equal(calls, 2);
    assert.match(retryPrompt, /Cần Thơ.*không bắt đầu trước 06:45/);
    assert.match(retryPrompt, /Sóc Trăng.*không bắt đầu trước 08:30/);
    assert.match(retryPrompt, /Ngày 1 cần ít nhất 45 phút/);
    assert.equal(result.lichTrinh[0].diaDiem[0].gioBatDau, "06:45");
  });

  it("should allow the requested closed route Can Tho to Soc Trang and back to Can Tho", async () => {
    const destinations = [
      { DD_MA: "dd-ct", DD_TEN: "Bến Ninh Kiều", TT_MA: "tt-ct", TT_TEN: "Cần Thơ", DD_GIO_MO: "05:00", DD_GIO_DONG: "21:30", DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-ct-2", DD_TEN: "Nhà cổ Bình Thủy", TT_MA: "tt-ct", TT_TEN: "Cần Thơ", DD_GIO_MO: "08:00", DD_GIO_DONG: "17:00", DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-st", DD_TEN: "Chùa Dơi", TT_MA: "tt-st", TT_TEN: "Sóc Trăng", DD_GIO_MO: "06:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [
            { ...validOutput.lichTrinh[0].diaDiem[0], maDiaDiem: "dd-ct", gioBatDau: "08:00", gioKetThuc: "09:00" },
            { ...validOutput.lichTrinh[0].diaDiem[0], maDiaDiem: "dd-st", gioBatDau: "12:00", gioKetThuc: "13:00" },
          ],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [{ ...validOutput.lichTrinh[1].diaDiem[0], maDiaDiem: "dd-ct-2", gioBatDau: "08:00", gioKetThuc: "09:00" }],
        },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
      findById: async (id) => destinations.find((destination) => destination.DD_MA === id) || { DD_MA: id },
    });
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
      {
        provinceRepository: {
          findById: async (id) => ({
            TT_MA: id,
            TT_TEN: { "tt-ct": "Cần Thơ", "tt-st": "Sóc Trăng" }[id] || id,
            TT_TRANG_THAI: "HOAT_DONG",
          }),
        },
      },
    );

    const result = await service.createItinerarySuggestion({
      ...validInput,
      tinhThanhIds: ["tt-ct", "tt-st"],
      diemXuatPhatTinhThanhId: "tt-ct",
      diemKetThucTinhThanhId: "tt-ct",
      gioKhoiHanh: "06:00",
    });

    assert.deepStrictEqual(result.loTrinhTinhThanh, ["Cần Thơ", "Sóc Trăng", "Cần Thơ"]);
    assert.deepStrictEqual(result.tinhThanhBoQua, []);
    assert.equal(result.lichTrinh[1].diaDiem[0].maDiaDiem, "dd-ct-2");
  });

  it("should not retry provider failures", async () => {
    let calls = 0;
    const client = makeClient(async () => {
      calls += 1;
      const error = new Error("provider unavailable");
      error.status = 503;
      throw error;
    });
    const service = makeService(client, makeDestinationRepository());

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (error) => error.code === "AI_PROVIDER_ERROR",
    );
    assert.equal(calls, 1);
  });

  it("should reject province order that backtracks against the preferred route", async () => {
    const destinations = [
      { DD_MA: "dd-2", DD_TEN: "Điểm An Giang", TT_MA: "tt-2", TT_TEN: "An Giang" },
      { DD_MA: "dd-3", DD_TEN: "Điểm Cà Mau", TT_MA: "tt-3", TT_TEN: "Cà Mau" },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        { thuTu: 1, nhanXet: validOutput.lichTrinh[0].nhanXet, diaDiem: [{ ...validOutput.lichTrinh[0].diaDiem[0], maDiaDiem: "dd-3", gioBatDau: "10:00", gioKetThuc: "11:00" }] },
        { thuTu: 2, nhanXet: validOutput.lichTrinh[1].nhanXet, diaDiem: [{ ...validOutput.lichTrinh[1].diaDiem[0], maDiaDiem: "dd-2", gioBatDau: "08:00", gioKetThuc: "09:00" }] },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    );

    await assert.rejects(
      service.createItinerarySuggestion({
        ...validInput,
        tinhThanhIds: ["tt-2", "tt-3"],
      }),
      (error) => error.code === "VALIDATION_ERROR"
        && error.details.some((detail) => detail.message.includes("quay đầu")),
    );
  });

  it("should reject the same destination appearing on multiple days", async () => {
    const output = {
      ...validOutput,
      lichTrinh: [
        { thuTu: 1, diaDiem: [{ ...validOutput.lichTrinh[0].diaDiem[0], maDiaDiem: "dd-1" }] },
        { thuTu: 2, diaDiem: [{ ...validOutput.lichTrinh[1].diaDiem[0], maDiaDiem: "dd-1" }] },
      ],
    };
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      makeDestinationRepository(),
    );

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (error) => error.code === "VALIDATION_ERROR"
        && error.details.some((detail) => (
          detail.field === "lichTrinh[1].diaDiem[0].maDiaDiem"
          && detail.message.includes("nhiều ngày")
        )),
    );
  });

  it("should ask Gemini for a concise, personalized and fact-grounded itinerary review", async () => {
    let generationRequest;
    const client = makeClient(async (request) => {
      generationRequest = request;
      return { text: JSON.stringify(validOutput) };
    });

    await makeService(client, makeDestinationRepository()).createItinerarySuggestion(validInput);

    const prompt = generationRequest.contents[0].parts[0].text;
    assert.match(prompt, /nhanXet/);
    assert.match(prompt, /2-3 câu/);
    assert.match(prompt, /không bịa/);
    assert.match(prompt, /không coi việc di chuyển, ăn uống, nhận\/trả phòng hoặc nghỉ ngơi là tức thời/);
    assert.match(prompt, /ít nhất 60 phút trong khoảng 11:30-14:00/);
    assert.match(prompt, /ít nhất 10 giờ nghỉ qua đêm/);
    assert.match(prompt, /đổi tỉnh giữa hai ngày/);
  });

  it("should reject visits scheduled too close together for travel", async () => {
    const destinations = [
      { DD_MA: "dd-a", DD_TEN: "Điểm A", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-b", DD_TEN: "Điểm B", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-c", DD_TEN: "Điểm C", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: "Hai điểm được dùng để kiểm tra khoảng thời gian dành cho di chuyển.",
          diaDiem: [
            { maDiaDiem: "dd-a", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Điểm đầu ngày" },
            { maDiaDiem: "dd-b", gioBatDau: "09:30", gioKetThuc: "10:30", lyDo: "Điểm gần đó" },
          ],
        },
        { thuTu: 2, nhanXet: "Ngày thứ hai giữ một điểm để lịch không bị dồn quá nhiều hoạt động.", diaDiem: [{ maDiaDiem: "dd-c", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Điểm ngày hai" }] },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    );

    const result = await service.createItinerarySuggestion(validInput);
    assert.equal(result.dieuChinhTuDong?.daDieuChinh, true);
    assert.equal(result.lichTrinh[0].diaDiem[1].gioBatDau, "09:45");
  });

  it("should reject a full-day schedule without a lunch and rest break", async () => {
    const destinations = [
      { DD_MA: "dd-a", DD_TEN: "Điểm A", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 2 },
      { DD_MA: "dd-b", DD_TEN: "Điểm B", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 2 },
      { DD_MA: "dd-c", DD_TEN: "Điểm C", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 2 },
      { DD_MA: "dd-d", DD_TEN: "Điểm D", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 2 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: "Các điểm được xếp nối tiếp để kiểm tra khoảng nghỉ buổi trưa.",
          diaDiem: [
            { maDiaDiem: "dd-a", gioBatDau: "08:00", gioKetThuc: "10:00", lyDo: "Điểm buổi sáng" },
            { maDiaDiem: "dd-b", gioBatDau: "10:45", gioKetThuc: "12:00", lyDo: "Điểm tiếp theo" },
            { maDiaDiem: "dd-c", gioBatDau: "12:45", gioKetThuc: "14:15", lyDo: "Điểm buổi chiều" },
          ],
        },
        { thuTu: 2, nhanXet: "Ngày thứ hai giữ một điểm để người dùng có thời gian thư giãn.", diaDiem: [{ maDiaDiem: "dd-d", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Điểm ngày hai" }] },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    );

    const result = await service.createItinerarySuggestion(validInput);
    assert.equal(result.dieuChinhTuDong?.daDieuChinh, true);
    assert.ok(result.lichTrinh.every((day) => day.diaDiem.length >= 1));
  });

  it("should account for inter-province travel before overnight rest", async () => {
    const destinations = [
      { DD_MA: "dd-a", DD_TEN: "Điểm An Giang", TT_TEN: "An Giang", DD_GIO_MO: "07:00", DD_GIO_DONG: "21:00", DD_THOI_GIAN_THAM_QUAN: 2 },
      { DD_MA: "dd-b", DD_TEN: "Điểm Cà Mau", TT_TEN: "Cà Mau", DD_GIO_MO: "07:00", DD_GIO_DONG: "21:00", DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        { thuTu: 1, nhanXet: "Điểm cuối ngày được dùng để kiểm tra thời gian di chuyển trước khi ngủ.", diaDiem: [{ maDiaDiem: "dd-a", gioBatDau: "18:00", gioKetThuc: "20:00", lyDo: "Điểm cuối ngày" }] },
        { thuTu: 2, nhanXet: "Ngày mới bắt đầu ở tỉnh khác để kiểm tra thời gian nghỉ qua đêm.", diaDiem: [{ maDiaDiem: "dd-b", gioBatDau: "07:00", gioKetThuc: "08:00", lyDo: "Điểm ngày hai" }] },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    );

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (error) => error.code === "VALIDATION_ERROR"
        && error.details.some((detail) => detail.message.includes("chuyển tỉnh")),
    );
  });

  it("should reject missing, empty or overlong AI itinerary reviews", async () => {
    for (const nhanXet of [undefined, "", "x".repeat(601)]) {
      const output = { ...validOutput, nhanXet };
      const client = makeClient(async () => ({ text: JSON.stringify(output) }));
      const service = makeService(client, makeDestinationRepository());

      await assert.rejects(
        service.createItinerarySuggestion(validInput),
        (error) => error.code === "VALIDATION_ERROR"
          && error.details.some((detail) => detail.field === "nhanXet"),
      );
    }
  });

  it("should require a useful AI review for every itinerary day", async () => {
    const output = {
      ...validOutput,
      lichTrinh: [
        { ...validOutput.lichTrinh[0], nhanXet: "" },
        validOutput.lichTrinh[1],
      ],
    };
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      makeDestinationRepository(),
    );

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (error) => error.code === "VALIDATION_ERROR"
        && error.details.some((detail) => (
          detail.field === "lichTrinh[0].nhanXet"
          && detail.message.includes("20 đến 300 ký tự")
        )),
    );
  });

  it("should tell Gemini unknown reference prices are not free and exclude non-attraction costs", async () => {
    let generationRequest;
    const client = makeClient(async (request) => {
      generationRequest = request;
      return { text: JSON.stringify(validOutput) };
    });

    await makeService(client, makeDestinationRepository()).createItinerarySuggestion(validInput);

    const prompt = generationRequest.contents[0].parts[0].text;
    assert.ok(prompt.includes('giá "?" là chưa có dữ liệu'));
    assert.match(prompt, /không bao gồm ăn uống, di chuyển/);
    assert.match(prompt, /không xem là miễn phí/);
  });

  it("should make the total group budget a hard itinerary-wide selection constraint", async () => {
    let generationRequest;
    const client = makeClient(async (request) => {
      generationRequest = request;
      return { text: JSON.stringify(validOutput) };
    });

    await makeService(client, makeDestinationRepository()).createItinerarySuggestion(validInput);

    const prompt = generationRequest.contents[0].parts[0].text;
    assert.match(prompt, /ngân sách là mức trần tổng cho cả nhóm, không phải cho mỗi người/);
    assert.match(prompt, /toàn bộ các ngày/);
    assert.match(prompt, /nhân với số người/);
    assert.match(prompt, /không được vượt ngân sách/);
    assert.match(prompt, /ưu tiên địa điểm miễn phí hoặc giá thấp/i);
    assert.match(prompt, /tránh địa điểm chưa có giá/i);
  });

  it("should treat an omitted or empty budget as unlimited", async () => {
    let generationRequest;
    const client = makeClient(async (request) => {
      generationRequest = request;
      return { text: JSON.stringify(validOutput) };
    });

    await makeService(client, makeDestinationRepository()).createItinerarySuggestion({
      ...validInput,
      nganSach: "",
    });

    const prompt = generationRequest.contents[0].parts[0].text;
    assert.match(prompt, /Ngân sách: Không giới hạn/);
    assert.match(prompt, /Ngân sách chưa được đặt/);
    assert.doesNotMatch(prompt, /Ràng buộc ngân sách bắt buộc/);
  });

  it("should forward the configured timeout to the provider client", async () => {
    let clientTimeout;
    const client = makeClient(async () => ({ text: JSON.stringify(validOutput) }));
    const { createAIItineraryService } = require("../services/ai.itinerary.service");
    const service = createAIItineraryService({
      destinationRepository: makeDestinationRepository(),
      provinceRepository: {
        findById: async (id) => ({
          TT_MA: id,
          TT_TEN: id === "tt-1" ? "Cần Thơ" : id,
          TT_TRANG_THAI: "HOAT_DONG",
        }),
      },
      createAIClient: (timeoutMs) => {
        clientTimeout = timeoutMs;
        return client;
      },
      timeoutMs: 1234,
    });

    await service.createItinerarySuggestion(validInput);

    assert.strictEqual(clientTimeout, 1234);
  });

  it("should throw AIParseError when AI output is not valid JSON", async () => {
    const { AIParseError } = require("../services/ai.service");
    const client = makeClient(async () => ({ text: "not json at all" }));
    const repo = makeDestinationRepository();
    const service = makeService(client, repo);

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (err) => err instanceof AIParseError && err.statusCode === 502
    );
  });

  it("should throw AIParseError when parsed output is not a JSON object", async () => {
    const { AIParseError } = require("../services/ai.service");

    for (const output of ["null", "[]", '"text"', "42"]) {
      const service = makeService(
        makeClient(async () => ({ text: output })),
        makeDestinationRepository(),
      );

      await assert.rejects(
        service.createItinerarySuggestion(validInput),
        (err) => err instanceof AIParseError && err.statusCode === 502,
      );
    }
  });

  it("should throw VALIDATION_ERROR when soNgay is invalid", async () => {
    const client = makeClient(async () => ({ text: JSON.stringify({ ...validOutput, soNgay: 0 }) }));
    const repo = makeDestinationRepository();
    const service = makeService(client, repo);

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (err) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );
  });

  it("should throw VALIDATION_ERROR when AI returns a different day count", async () => {
    const output = { ...validOutput, soNgay: 1 };
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      makeDestinationRepository(),
    );

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR",
    );
  });

  it("should reject empty itinerary days and non-sequential day numbers", async () => {
    const output = {
      ...validOutput,
      lichTrinh: [
        { thuTu: 2, diaDiem: validOutput.lichTrinh[0].diaDiem },
        { thuTu: 2, diaDiem: [] },
      ],
    };
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      makeDestinationRepository(),
    );

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR",
    );
  });

  it("should reject overlapping visits in the same day", async () => {
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          diaDiem: [
            validOutput.lichTrinh[0].diaDiem[0],
            {
              maDiaDiem: "dd-2",
              gioBatDau: "06:30",
              gioKetThuc: "07:30",
              lyDo: "Tham quan tiếp",
            },
          ],
        },
        {
          ...validOutput.lichTrinh[1],
          diaDiem: [{
            ...validOutput.lichTrinh[1].diaDiem[0],
            maDiaDiem: "dd-3",
          }],
        },
      ],
    };
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      makeDestinationRepository(),
    );

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR",
    );
  });

  it("should move visits into a destination's opening hours when the schedule allows it", async () => {
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [{
            maDiaDiem: "dd-1",
            gioBatDau: "04:30",
            gioKetThuc: "06:00",
            lyDo: "Đón bình minh",
          }],
        },
        validOutput.lichTrinh[1],
      ],
    };
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      makeDestinationRepository(),
    );

    const result = await service.createItinerarySuggestion(validInput);

    assert.equal(result.lichTrinh[0].diaDiem[0].gioBatDau, "05:45");
    assert.equal(result.lichTrinh[0].diaDiem[0].gioKetThuc, "07:15");
    assert.equal(result.dieuChinhTuDong?.daDieuChinh, true);
  });

  it("should shorten an overlong visit to the destination reference duration", async () => {
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [{
            ...validOutput.lichTrinh[0].diaDiem[0],
            gioKetThuc: "08:30",
          }],
        },
        validOutput.lichTrinh[1],
      ],
    };
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      makeDestinationRepository(),
    );

    const result = await service.createItinerarySuggestion(validInput);

    assert.equal(result.lichTrinh[0].diaDiem[0].gioBatDau, "05:45");
    assert.equal(result.lichTrinh[0].diaDiem[0].gioKetThuc, "08:15");
    assert.equal(result.dieuChinhTuDong?.daDieuChinh, true);
  });

  it("should remove the infeasible spot instead of a later valid spot during repair", async () => {
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [
            {
              maDiaDiem: "dd-1",
              gioBatDau: "08:00",
              gioKetThuc: "10:30",
              lyDo: "Thời lượng vượt quá giờ mở cửa",
            },
            {
              maDiaDiem: "dd-2",
              gioBatDau: "11:15",
              gioKetThuc: "12:15",
              lyDo: "Điểm phù hợp trong ngày",
            },
          ],
        },
        {
          ...validOutput.lichTrinh[1],
          diaDiem: [{
            ...validOutput.lichTrinh[1].diaDiem[0],
            maDiaDiem: "dd-3",
          }],
        },
      ],
    };
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      makeDestinationRepository(),
    );

    const result = await service.createItinerarySuggestion(validInput);

    assert.deepStrictEqual(
      result.lichTrinh[0].diaDiem.map((spot) => spot.maDiaDiem),
      ["dd-2"],
    );
    assert.equal(result.dieuChinhTuDong?.daDieuChinh, true);
  });

  it("should delay the next day's first visit to preserve overnight rest", async () => {
    const destinations = [
      { DD_MA: "dd-a", DD_TEN: "Điểm tối", TT_TEN: "Cần Thơ", DD_GIO_MO: null, DD_GIO_DONG: null, DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-b", DD_TEN: "Điểm sáng", TT_TEN: "Cần Thơ", DD_GIO_MO: null, DD_GIO_DONG: null, DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-a", gioBatDau: "19:00", gioKetThuc: "20:00", lyDo: "Điểm cuối ngày" }],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-b", gioBatDau: "05:00", gioKetThuc: "06:00", lyDo: "Điểm đầu ngày" }],
        },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });
    const result = await makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    ).createItinerarySuggestion(validInput);

    assert.equal(result.lichTrinh[1].diaDiem[0].gioBatDau, "06:00");
    assert.equal(result.lichTrinh[1].diaDiem[0].gioKetThuc, "07:00");
    assert.equal(result.dieuChinhTuDong?.daDieuChinh, true);
  });

  it("should accept destination schedules without known opening hours", async () => {
    const output = {
      ...validOutput,
      lichTrinh: [
        validOutput.lichTrinh[0],
        {
          thuTu: 2,
          nhanXet: "Buổi tối được giữ nhẹ nhàng để người dùng có thời gian nghỉ ngơi sau lịch trình.",
          diaDiem: [{
            maDiaDiem: "dd-3",
            gioBatDau: "20:00",
            gioKetThuc: "20:30",
            lyDo: "Dạo bến sông buổi tối",
          }],
        },
      ],
    };
    const service = makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      makeDestinationRepository(),
    );

    const result = await service.createItinerarySuggestion(validInput);

    assert.strictEqual(result.lichTrinh[1].diaDiem[0].maDiaDiem, "dd-3");
  });

  it("should throw VALIDATION_ERROR when maDiaDiem does not exist in DB", async () => {
    const outputWithBadId = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          diaDiem: [
            {
              maDiaDiem: "non-existent-id",
              gioBatDau: "05:00",
              gioKetThuc: "07:00",
              lyDo: "test",
            },
          ],
        },
        {
          thuTu: 2,
          diaDiem: [],
        },
      ],
    };
    const client = makeClient(async () => ({ text: JSON.stringify(outputWithBadId) }));
    const repo = makeDestinationRepository({ findById: async () => null });
    const service = makeService(client, repo);

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (err) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );
  });

  it("should throw VALIDATION_ERROR when maDiaDiem is not in allowed whitelist", async () => {
    const outputWithOutsideId = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          diaDiem: [
            {
              maDiaDiem: "dd-999",
              gioBatDau: "05:00",
              gioKetThuc: "07:00",
              lyDo: "test",
            },
          ],
        },
        {
          thuTu: 2,
          diaDiem: [],
        },
      ],
    };
    const client = makeClient(async () => ({ text: JSON.stringify(outputWithOutsideId) }));
    const repo = makeDestinationRepository({ findById: async () => ({ DD_MA: "dd-999" }) });
    const service = makeService(client, repo);

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (err) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );
  });

  it("should throw VALIDATION_ERROR when duplicate maDiaDiem in same day", async () => {
    const outputWithDuplicate = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          diaDiem: [
            {
              maDiaDiem: "dd-1",
              gioBatDau: "05:00",
              gioKetThuc: "07:00",
              lyDo: "first",
            },
            {
              maDiaDiem: "dd-1",
              gioBatDau: "08:00",
              gioKetThuc: "09:00",
              lyDo: "duplicate",
            },
          ],
        },
        {
          thuTu: 2,
          diaDiem: [],
        },
      ],
    };
    const client = makeClient(async () => ({ text: JSON.stringify(outputWithDuplicate) }));
    const repo = makeDestinationRepository();
    const service = makeService(client, repo);

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (err) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );
  });

  it("should throw VALIDATION_ERROR when gioBatDau >= gioKetThuc", async () => {
    const outputBadTime = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          diaDiem: [
            {
              maDiaDiem: "dd-1",
              gioBatDau: "08:00",
              gioKetThuc: "07:00",
              lyDo: "test",
            },
          ],
        },
        {
          thuTu: 2,
          diaDiem: [],
        },
      ],
    };
    const client = makeClient(async () => ({ text: JSON.stringify(outputBadTime) }));
    const repo = makeDestinationRepository();
    const service = makeService(client, repo);

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (err) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );
  });

  it("should throw VALIDATION_ERROR when time format is invalid", async () => {
    const outputBadTimeFormat = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          diaDiem: [
            {
              maDiaDiem: "dd-1",
              gioBatDau: "25:00",
              gioKetThuc: "07:00",
              lyDo: "test",
            },
          ],
        },
        {
          thuTu: 2,
          diaDiem: [],
        },
      ],
    };
    const client = makeClient(async () => ({ text: JSON.stringify(outputBadTimeFormat) }));
    const repo = makeDestinationRepository();
    const service = makeService(client, repo);

    await assert.rejects(
      service.createItinerarySuggestion(validInput),
      (err) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
    );
  });

  it("should not persist itinerary to database (no insert methods called)", async () => {
    const client = makeClient(async () => ({ text: JSON.stringify(validOutput) }));
    const repo = makeDestinationRepository();
    const service = makeService(client, repo);

    await service.createItinerarySuggestion(validInput);

    assert.strictEqual(typeof repo.create, "undefined");
    assert.strictEqual(typeof repo.insert, "undefined");
  });

  it("should move a visit into the opening hours when only the opening time is known", async () => {
    const destinations = [
      { DD_MA: "dd-open", DD_TEN: "Điểm chỉ có giờ mở", TT_TEN: "Cần Thơ", DD_GIO_MO: "08:00", DD_GIO_DONG: null, DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-other", DD_TEN: "Điểm không ràng buộc giờ", TT_TEN: "Cần Thơ", DD_GIO_MO: null, DD_GIO_DONG: null, DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-open", gioBatDau: "07:00", gioKetThuc: "08:00", lyDo: "Ghé điểm buổi sớm" }],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-other", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Điểm ngày hai" }],
        },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });

    const result = await makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    ).createItinerarySuggestion(validInput);

    assert.equal(result.lichTrinh[0].diaDiem[0].gioBatDau, "08:00");
    assert.equal(result.lichTrinh[0].diaDiem[0].gioKetThuc, "09:00");
    assert.equal(result.dieuChinhTuDong?.daDieuChinh, true);
  });

  it("should reject a visit that ends after the known closing time", async () => {
    const destinations = [
      { DD_MA: "dd-close", DD_TEN: "Điểm chỉ có giờ đóng", TT_TEN: "Cần Thơ", DD_GIO_MO: null, DD_GIO_DONG: "17:00", DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-other", DD_TEN: "Điểm không ràng buộc giờ", TT_TEN: "Cần Thơ", DD_GIO_MO: null, DD_GIO_DONG: null, DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-close", gioBatDau: "19:00", gioKetThuc: "20:00", lyDo: "Điểm buổi tối" }],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-other", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Điểm ngày hai" }],
        },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });

    await assert.rejects(
      makeService(
        makeClient(async () => ({ text: JSON.stringify(output) })),
        repository,
      ).createItinerarySuggestion(validInput),
      (error) => error.statusCode === 400
        && error.code === "VALIDATION_ERROR"
        && error.details.some((detail) => detail.message.includes("giờ đóng cửa")),
    );
  });

  it("should remove the spot that violates the closing time during repair", async () => {
    const destinations = [
      { DD_MA: "dd-close-1", DD_TEN: "Điểm buổi sáng", TT_TEN: "Cần Thơ", DD_GIO_MO: null, DD_GIO_DONG: "17:00", DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-close-2", DD_TEN: "Điểm buổi tối", TT_TEN: "Cần Thơ", DD_GIO_MO: null, DD_GIO_DONG: "17:00", DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-other", DD_TEN: "Điểm ngày hai", TT_TEN: "Cần Thơ", DD_GIO_MO: null, DD_GIO_DONG: null, DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [
            { maDiaDiem: "dd-close-1", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Điểm buổi sáng" },
            { maDiaDiem: "dd-close-2", gioBatDau: "19:00", gioKetThuc: "20:00", lyDo: "Điểm buổi tối" },
          ],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-other", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Điểm ngày hai" }],
        },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });

    const result = await makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    ).createItinerarySuggestion(validInput);

    assert.deepStrictEqual(
      result.lichTrinh[0].diaDiem.map((spot) => spot.maDiaDiem),
      ["dd-close-1"],
    );
    assert.equal(result.lichTrinh[0].diaDiem[0].gioBatDau, "08:00");
    assert.equal(result.dieuChinhTuDong?.daDieuChinh, true);
  });

  it("should not count travel time as a lunch break", async () => {
    const destinations = [
      { DD_MA: "dd-a", DD_TEN: "Điểm A", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 3 },
      { DD_MA: "dd-b", DD_TEN: "Điểm B", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 3 },
      { DD_MA: "dd-c", DD_TEN: "Điểm C", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [
            { maDiaDiem: "dd-a", gioBatDau: "08:00", gioKetThuc: "11:00", lyDo: "Điểm buổi sáng" },
            { maDiaDiem: "dd-b", gioBatDau: "12:00", gioKetThuc: "15:00", lyDo: "Điểm buổi chiều" },
          ],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-c", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Điểm ngày hai" }],
        },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });

    const result = await makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    ).createItinerarySuggestion(validInput);

    assert.deepStrictEqual(
      result.lichTrinh[0].diaDiem.map((spot) => spot.maDiaDiem),
      ["dd-a"],
    );
    assert.equal(result.dieuChinhTuDong?.daDieuChinh, true);
  });

  it("should reject a lunch break that is one minute short after travel time", async () => {
    const destinations = [
      { DD_MA: "dd-a", DD_TEN: "Điểm A", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 3 },
      { DD_MA: "dd-b", DD_TEN: "Điểm B", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 3 },
      { DD_MA: "dd-c", DD_TEN: "Điểm C", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [
            { maDiaDiem: "dd-a", gioBatDau: "08:00", gioKetThuc: "11:00", lyDo: "Điểm buổi sáng" },
            { maDiaDiem: "dd-b", gioBatDau: "12:44", gioKetThuc: "15:44", lyDo: "Điểm buổi chiều" },
          ],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-c", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Điểm ngày hai" }],
        },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });

    const result = await makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    ).createItinerarySuggestion(validInput);

    assert.deepStrictEqual(
      result.lichTrinh[0].diaDiem.map((spot) => spot.maDiaDiem),
      ["dd-a"],
    );
  });

  it("should reject a dinner break that is one minute short after travel time", async () => {
    const destinations = [
      { DD_MA: "dd-a", DD_TEN: "Điểm A", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "21:30", DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-b", DD_TEN: "Điểm B", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "21:30", DD_THOI_GIAN_THAM_QUAN: 2 },
      { DD_MA: "dd-c", DD_TEN: "Điểm C", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [
            { maDiaDiem: "dd-a", gioBatDau: "16:00", gioKetThuc: "17:00", lyDo: "Điểm chiều" },
            { maDiaDiem: "dd-b", gioBatDau: "18:44", gioKetThuc: "20:44", lyDo: "Điểm tối" },
          ],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-c", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Điểm ngày hai" }],
        },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });

    const result = await makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    ).createItinerarySuggestion(validInput);

    assert.deepStrictEqual(
      result.lichTrinh[0].diaDiem.map((spot) => spot.maDiaDiem),
      ["dd-a"],
    );
  });

  it("should keep a schedule whose meal break still leaves a full hour after travel", async () => {
    const destinations = [
      { DD_MA: "dd-a", DD_TEN: "Điểm A", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 3 },
      { DD_MA: "dd-b", DD_TEN: "Điểm B", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 3 },
      { DD_MA: "dd-c", DD_TEN: "Điểm C", TT_TEN: "Cần Thơ", DD_GIO_MO: "07:00", DD_GIO_DONG: "18:00", DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [
            { maDiaDiem: "dd-a", gioBatDau: "08:00", gioKetThuc: "11:00", lyDo: "Điểm buổi sáng" },
            { maDiaDiem: "dd-b", gioBatDau: "12:45", gioKetThuc: "15:45", lyDo: "Điểm buổi chiều" },
          ],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-c", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Điểm ngày hai" }],
        },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });

    const result = await makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    ).createItinerarySuggestion(validInput);

    assert.deepStrictEqual(
      result.lichTrinh[0].diaDiem.map((spot) => spot.maDiaDiem),
      ["dd-a", "dd-b"],
    );
    assert.equal(result.lichTrinh[0].diaDiem[1].gioBatDau, "12:45");
    assert.equal(result.dieuChinhTuDong, undefined);
  });

  it("should delay the next day after an inter-province trip to keep the overnight rest", async () => {
    const destinations = [
      { DD_MA: "dd-ag", DD_TEN: "Điểm An Giang", TT_MA: "tt-2", TT_TEN: "An Giang", DD_GIO_MO: "05:00", DD_GIO_DONG: "21:30", DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-ct", DD_TEN: "Điểm Cần Thơ", TT_MA: "tt-1", TT_TEN: "Cần Thơ", DD_GIO_MO: "05:00", DD_GIO_DONG: "21:30", DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-ag", gioBatDau: "20:00", gioKetThuc: "21:00", lyDo: "Điểm cuối ngày ở An Giang" }],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-ct", gioBatDau: "05:00", gioKetThuc: "06:00", lyDo: "Điểm đầu ngày ở Cần Thơ" }],
        },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });

    const result = await makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    ).createItinerarySuggestion({
      ...validInput,
      tinhThanhIds: ["tt-1", "tt-2"],
    });

    assert.equal(result.lichTrinh[1].diaDiem[0].gioBatDau, "11:30");
    assert.equal(result.lichTrinh[1].diaDiem[0].gioKetThuc, "12:30");
    assert.equal(result.dieuChinhTuDong?.daDieuChinh, true);
  });

  it("should keep visits that fit the known opening or closing hours", async () => {
    const destinations = [
      { DD_MA: "dd-open", DD_TEN: "Điểm chỉ có giờ mở", TT_TEN: "Cần Thơ", DD_GIO_MO: "08:00", DD_GIO_DONG: null, DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-close", DD_TEN: "Điểm chỉ có giờ đóng", TT_TEN: "Cần Thơ", DD_GIO_MO: null, DD_GIO_DONG: "17:00", DD_THOI_GIAN_THAM_QUAN: 1 },
      { DD_MA: "dd-close-exact", DD_TEN: "Điểm kết thúc đúng giờ đóng", TT_TEN: "Cần Thơ", DD_GIO_MO: null, DD_GIO_DONG: "17:00", DD_THOI_GIAN_THAM_QUAN: 1 },
    ];
    const output = {
      ...validOutput,
      lichTrinh: [
        {
          thuTu: 1,
          nhanXet: validOutput.lichTrinh[0].nhanXet,
          diaDiem: [{ maDiaDiem: "dd-open", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Vào đúng giờ mở cửa" }],
        },
        {
          thuTu: 2,
          nhanXet: validOutput.lichTrinh[1].nhanXet,
          diaDiem: [
            { maDiaDiem: "dd-close", gioBatDau: "08:00", gioKetThuc: "09:00", lyDo: "Tham quan trong giờ mở" },
            { maDiaDiem: "dd-close-exact", gioBatDau: "16:00", gioKetThuc: "17:00", lyDo: "Kết thúc đúng giờ đóng cửa" },
          ],
        },
      ],
    };
    const repository = makeDestinationRepository({
      findDestinationIdsByProvinces: async () => destinations.map((destination) => destination.DD_MA),
      findDestinationsByProvinces: async () => destinations,
    });

    const result = await makeService(
      makeClient(async () => ({ text: JSON.stringify(output) })),
      repository,
    ).createItinerarySuggestion(validInput);

    assert.equal(result.lichTrinh[0].diaDiem[0].gioBatDau, "08:00");
    assert.equal(result.lichTrinh[1].diaDiem[1].gioKetThuc, "17:00");
    assert.equal(result.dieuChinhTuDong, undefined);
  });

  it("should let Gemini revisit the departure province at the end of a round trip", async () => {
    let generationRequest;
    const client = makeClient(async (request) => {
      generationRequest = request;
      return { text: JSON.stringify(validOutput) };
    });

    await makeService(client, makeDestinationRepository()).createItinerarySuggestion(validInput);

    const prompt = generationRequest.contents[0].parts[0].text;
    assert.match(prompt, /Đi theo thứ tự tỉnh\/thành ưu tiên/);
    assert.match(prompt, /không quay lại tỉnh đã đi qua, trừ việc quay về tỉnh xuất phát\/kết thúc ở cuối tuyến khứ hồi/);
  });

});
