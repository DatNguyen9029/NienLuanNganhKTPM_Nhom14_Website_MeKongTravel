const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET ||= "test-secret-for-destination-image";

const app = require("../app");
const userRepository = require("../repositories/user.repository");
const { createDestinationService } = require("../services/destination.service");
const {
  createDestinationImageStorage,
  detectDestinationImageType,
  getStoredNameFromUrl,
} = require("../utils/destination-image");

const pad = (bytes) => Buffer.concat([Buffer.from(bytes), Buffer.alloc(16)]);
const JPG = pad([0xff, 0xd8, 0xff, 0xe0]);
const PNG = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(8)]);
const GIF = pad([...Buffer.from("GIF89a")]);
const STORED = "3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b.jpg";
const OLD_STORED = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d.png";

test("nhận diện JPG/PNG/WebP theo magic bytes, từ chối định dạng khác", () => {
  assert.equal(detectDestinationImageType(JPG).extension, ".jpg");
  assert.equal(detectDestinationImageType(PNG).extension, ".png");
  assert.equal(detectDestinationImageType(WEBP).extension, ".webp");
  assert.equal(detectDestinationImageType(GIF), null);
  assert.equal(detectDestinationImageType(Buffer.from("<svg></svg>")), null);
  assert.equal(detectDestinationImageType(undefined), null);
});

test("chỉ lấy tên tệp từ URL ảnh do hệ thống lưu", () => {
  assert.equal(getStoredNameFromUrl(`http://localhost:3000/uploads/destination-images/${STORED}`), STORED);
  assert.equal(getStoredNameFromUrl("https://example.com/anh.jpg"), null);
  assert.equal(getStoredNameFromUrl("http://localhost:3000/uploads/destination-images/../.env"), null);
  assert.equal(getStoredNameFromUrl("http://localhost:3000/uploads/destination-images/abc.jpg"), null);
  assert.equal(getStoredNameFromUrl("không phải url"), null);
  assert.equal(getStoredNameFromUrl(null), null);
  assert.equal(
    getStoredNameFromUrl(`https://images.example.test/uploads/destination-images/${STORED.replace(".jpg", "--Ảnh gốc.jpg")}`),
    STORED.replace(".jpg", "--Ảnh gốc.jpg"),
  );
});

test("storage lưu tệp với tên UUID và xóa an toàn", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "dd-image-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const storage = createDestinationImageStorage(directory);

  const { storedName } = await storage.save(PNG, ".png");
  assert.match(storedName, /^[0-9a-f-]{36}\.png$/);
  assert.deepEqual(await fs.readFile(path.join(directory, storedName)), PNG);

  await storage.remove(storedName);
  await assert.rejects(fs.access(path.join(directory, storedName)));
  await storage.remove(storedName); // xóa lần 2 không lỗi
  await storage.remove("../ngoai-thu-muc.txt"); // tên lạ bị bỏ qua
});

const createService = ({ existing, update } = {}) => {
  const calls = { saved: [], removed: [], updates: [] };
  const service = createDestinationService({
    destinationRepository: {
      findById: async () => existing,
      lockById: async () => (existing ? { DD_MA: "dd-1", DD_HINH_ANH_URL: existing.DD_HINH_ANH_URL ?? null, DD_PHIEN_BAN: 1, DD_TRANG_THAI: "HOAT_DONG" } : null),
      update: async (id, data) => {
        calls.updates.push({ id, data });
        return update ? update(id, data) : { ...existing, DD_HINH_ANH_URL: data.hinhAnhUrl };
      },
    },
    imageStorage: {
      save: async (buffer, extension) => {
        calls.saved.push(extension);
        return { storedName: STORED };
      },
      remove: async (storedName) => {
        calls.removed.push(storedName);
      },
    },
    transaction: async (work) => work({}),
  });
  return { service, calls };
};

const file = (buffer) => ({ buffer, originalname: "anh.jpg", mimetype: "image/jpeg" });

test("uploadImage lưu ảnh, cập nhật URL và dọn ảnh upload cũ", async () => {
  const { service, calls } = createService({
    existing: { DD_MA: "dd-1", DD_HINH_ANH_URL: `http://localhost:3000/uploads/destination-images/${OLD_STORED}` },
  });

  const destination = await service.uploadImage("dd-1", file(JPG), { publicBaseUrl: "http://localhost:3000/" });

  assert.equal(destination.DD_HINH_ANH_URL, `http://localhost:3000/uploads/destination-images/${STORED}`);
  assert.deepEqual(calls.saved, [".jpg"]);
  assert.deepEqual(calls.updates, [{ id: "dd-1", data: { hinhAnhUrl: destination.DD_HINH_ANH_URL } }]);
  assert.deepEqual(calls.removed, [OLD_STORED]);
});

test("uploadImage không xóa ảnh cũ là URL bên ngoài", async () => {
  const { service, calls } = createService({
    existing: { DD_MA: "dd-1", DD_HINH_ANH_URL: "https://example.com/anh.jpg" },
  });
  await service.uploadImage("dd-1", file(WEBP), { publicBaseUrl: "http://localhost:3000" });
  assert.deepEqual(calls.saved, [".webp"]);
  assert.deepEqual(calls.removed, []);
});

test("uploadImage retains previous file while another gallery record references it", async () => {
  const oldUrl = `http://localhost:3000/uploads/destination-images/${OLD_STORED}`;
  const removed = [];
  const repository = {
    findById: async () => ({ DD_MA: "dd-1", DD_HINH_ANH_URL: oldUrl }),
    lockById: async () => ({ DD_MA: "dd-1", DD_HINH_ANH_URL: oldUrl, DD_PHIEN_BAN: 1, DD_TRANG_THAI: "HOAT_DONG" }),
    update: async (id, data) => ({ DD_MA: id, DD_HINH_ANH_URL: data.hinhAnhUrl }),
    isImageUrlReferenced: async () => true,
  };
  const service = createDestinationService({
    destinationRepository: repository,
    imageStorage: { save: async () => ({ storedName: STORED }), remove: async (name) => removed.push(name) },
    transaction: async (work) => work({}),
  });
  await service.uploadImage("dd-1", file(JPG), { publicBaseUrl: "https://images.example.test" });
  assert.deepEqual(removed, []);
});

test("uploadImage từ chối định dạng sai và địa điểm không tồn tại", async () => {
  const invalid = createService({ existing: { DD_MA: "dd-1" } });
  await assert.rejects(
    invalid.service.uploadImage("dd-1", file(GIF), { publicBaseUrl: "http://x" }),
    { statusCode: 400, code: "DESTINATION_IMAGE_INVALID_TYPE" },
  );
  assert.deepEqual(invalid.calls.saved, []);

  const missing = createService({ existing: null });
  await assert.rejects(
    missing.service.uploadImage("dd-x", file(JPG), { publicBaseUrl: "http://x" }),
    { statusCode: 404 },
  );
  assert.deepEqual(missing.calls.saved, []);
});

test("uploadImage xóa tệp vừa lưu nếu cập nhật CSDL thất bại", async () => {
  const { service, calls } = createService({
    existing: { DD_MA: "dd-1", DD_HINH_ANH_URL: null },
    update: async () => {
      throw new Error("db down");
    },
  });
  await assert.rejects(service.uploadImage("dd-1", file(PNG), { publicBaseUrl: "http://x" }), /db down/);
  assert.deepEqual(calls.removed, [STORED]);
});

test("uploadGalleryImages lưu nhiều ảnh, lưu theo thứ tự và trả thư viện đã cập nhật", async () => {
  const saved = [];
  let uploaded;
  const service = createDestinationService({
    destinationRepository: {
      findById: async () => ({ DD_MA: "dd-1" }),
      addGalleryImages: async (id, urls, connection) => {
        uploaded = { id, urls, connection };
        return { DD_MA: id, DD_HINH_ANH_LIST: urls.map((url, index) => ({ DDHA_URL: url, DDHA_THU_TU: index + 1 })) };
      },
    },
    transaction: async (work) => work({ name: "tx" }),
    imageStorage: {
      save: async (buffer, extension) => {
        const storedName = `${String(saved.length + 1).padStart(8, "0")}-5a4d-4e6f-9a7b-1c2d3e4f5a6b${extension}`;
        saved.push(storedName);
        return { storedName };
      },
      remove: async () => {},
    },
  });

  const destination = await service.uploadGalleryImages(
    "dd-1",
    [file(JPG), file(PNG)],
    { publicBaseUrl: "http://localhost:3000/" },
  );

  assert.equal(uploaded.id, "dd-1");
  assert.deepEqual(uploaded.connection, { name: "tx" });
  assert.deepEqual(uploaded.urls, [
    "http://localhost:3000/uploads/destination-images/00000001-5a4d-4e6f-9a7b-1c2d3e4f5a6b.jpg",
    "http://localhost:3000/uploads/destination-images/00000002-5a4d-4e6f-9a7b-1c2d3e4f5a6b.png",
  ]);
  assert.equal(destination.DD_HINH_ANH_LIST.length, 2);
});

test("uploadGalleryImages dọn tệp đã lưu nếu một ảnh sai định dạng hoặc transaction lỗi", async () => {
  const removed = [];
  let saveCount = 0;
  const imageStorage = {
    save: async (_, extension) => {
      saveCount += 1;
      return { storedName: `${String(saveCount).padStart(8, "0")}-5a4d-4e6f-9a7b-1c2d3e4f5a6b${extension}` };
    },
    remove: async (storedName) => removed.push(storedName),
  };
  const baseRepository = {
    findById: async () => ({ DD_MA: "dd-1" }),
    addGalleryImages: async () => { throw new Error("db down"); },
  };
  const service = createDestinationService({
    destinationRepository: baseRepository,
    transaction: async (work) => work({}),
    imageStorage,
  });

  await assert.rejects(
    service.uploadGalleryImages("dd-1", [file(JPG), file(GIF)], { publicBaseUrl: "http://x" }),
    { code: "DESTINATION_IMAGE_INVALID_TYPE" },
  );
  assert.equal(saveCount, 0);

  await assert.rejects(
    service.uploadGalleryImages("dd-1", [file(JPG), file(PNG)], { publicBaseUrl: "http://x" }),
    /db down/,
  );
  assert.equal(removed.length, 2);
});

test("deleteGalleryImage xóa tệp nội bộ và từ chối ảnh không thuộc địa điểm", async () => {
  const removed = [];
  const service = createDestinationService({
    destinationRepository: {
      removeGalleryImage: async (destinationId, imageId) => (
        destinationId === "dd-1" && imageId === "image-1"
          ? `http://localhost:3000/uploads/destination-images/${STORED}`
          : null
      ),
    },
    transaction: async (work) => work({}),
    imageStorage: { save: async () => ({}), remove: async (storedName) => removed.push(storedName) },
  });

  assert.deepEqual(await service.deleteGalleryImage("dd-1", "image-1"), {
    DDHA_MA: "image-1",
    DDHA_URL: `http://localhost:3000/uploads/destination-images/${STORED}`,
  });
  assert.deepEqual(removed, [STORED]);
  await assert.rejects(service.deleteGalleryImage("dd-1", "missing"), { statusCode: 404 });
});

test("deleteGalleryImage can clear an unrepresented API cover and keep the next ordered gallery image", async () => {
  const removed = [];
  let removedCover;
  const service = createDestinationService({
    destinationRepository: {
      removePrimaryImage: async (...args) => { removedCover = args; return `http://localhost:3000/uploads/destination-images/${STORED}`; },
      isImageUrlReferenced: async () => false,
    },
    transaction: async (work) => work({ tx: true }),
    imageStorage: { remove: async (name) => removed.push(name) },
  });
  await service.deleteGalleryImage("dd-1", "cover");
  assert.deepEqual(removedCover, ["dd-1", { tx: true }]);
  assert.deepEqual(removed, [STORED]);
});

test("replaceGalleryImage giữ ID, trả thư viện mới và chỉ dọn ảnh cũ không còn tham chiếu", async () => {
  const oldUrl = `http://localhost:3000/uploads/destination-images/${OLD_STORED}`;
  const newUrl = `https://images.example.test/uploads/destination-images/${STORED}`;
  const removed = [];
  let replaced;
  const service = createDestinationService({
    destinationRepository: {
      findGalleryImage: async () => ({ DDHA_MA: "image-1", DDHA_URL: oldUrl, DDHA_THU_TU: 4 }),
      replaceGalleryImage: async (...args) => { replaced = args; return oldUrl; },
      findById: async () => ({ DD_MA: "dd-1", DD_HINH_ANH_LIST: [{ DDHA_MA: "image-1", DDHA_URL: newUrl, DDHA_THU_TU: 4 }] }),
      isImageUrlReferenced: async () => false,
    },
    transaction: async (work) => work({ tx: true }),
    imageStorage: {
      save: async () => ({ storedName: STORED }),
      remove: async (name) => removed.push(name),
    },
  });

  const result = await service.replaceGalleryImage("dd-1", "image-1", file(PNG), { publicBaseUrl: "https://images.example.test" });
  assert.equal(replaced[0], "dd-1");
  assert.equal(replaced[1], "image-1");
  assert.equal(replaced[2], newUrl);
  assert.deepEqual(result.DD_HINH_ANH_LIST[0], { DDHA_MA: "image-1", DDHA_URL: newUrl, DDHA_THU_TU: 4 });
  assert.deepEqual(removed, [OLD_STORED]);
});

test("replaceGalleryImage preserves prior file when old URL is still referenced", async () => {
  const oldUrl = `http://localhost:3000/uploads/destination-images/${OLD_STORED}`;
  const removed = [];
  const service = createDestinationService({
    destinationRepository: {
      findGalleryImage: async () => ({ DDHA_MA: "image-1", DDHA_URL: oldUrl }),
      replaceGalleryImage: async () => oldUrl,
      findById: async () => ({ DD_MA: "dd-1" }),
      isImageUrlReferenced: async () => true,
    },
    transaction: async (work) => work({}),
    imageStorage: { save: async () => ({ storedName: STORED }), remove: async (name) => removed.push(name) },
  });
  await service.replaceGalleryImage("dd-1", "image-1", file(JPG), { publicBaseUrl: "https://images.example.test" });
  assert.deepEqual(removed, []);
});

test("replaceGalleryImage removes only the new file when the database transaction fails", async () => {
  const oldUrl = `http://localhost:3000/uploads/destination-images/${OLD_STORED}`;
  const removed = [];
  const service = createDestinationService({
    destinationRepository: {
      findGalleryImage: async () => ({ DDHA_MA: "image-1", DDHA_URL: oldUrl }),
      replaceGalleryImage: async () => { throw new Error("database unavailable"); },
    },
    transaction: async (work) => work({}),
    imageStorage: { save: async () => ({ storedName: STORED }), remove: async (name) => removed.push(name) },
  });
  await assert.rejects(
    service.replaceGalleryImage("dd-1", "image-1", file(PNG), { publicBaseUrl: "https://images.example.test" }),
    /database unavailable/,
  );
  assert.deepEqual(removed, [STORED]);
});

test("setPrimaryGalleryImage and reorderGalleryImages return refreshed API data", async () => {
  const saved = { DD_MA: "dd-1", DD_HINH_ANH_URL: "primary.jpg" };
  const calls = [];
  const service = createDestinationService({
    destinationRepository: {
      setPrimaryGalleryImage: async (...args) => { calls.push(["primary", ...args]); return saved; },
      reorderGalleryImages: async (...args) => { calls.push(["order", ...args]); return saved; },
    },
    transaction: async (work) => work({ transaction: true }),
  });
  assert.equal(await service.setPrimaryGalleryImage("dd-1", "image-2"), saved);
  assert.equal(await service.reorderGalleryImages("dd-1", ["image-2", "image-1"]), saved);
  assert.deepEqual(calls.map(([kind]) => kind), ["primary", "order"]);
  assert.deepEqual(calls[1][2], ["image-2", "image-1"]);
  assert.deepEqual(calls[1][3], { transaction: true });
});

test("reorderGalleryImages rejects IDs that do not exactly match the gallery", async () => {
  const service = createDestinationService({
    destinationRepository: { reorderGalleryImages: async () => false },
    transaction: async (work) => work({}),
  });
  await assert.rejects(service.reorderGalleryImages("dd-1", ["other"]), { code: "DESTINATION_IMAGE_ORDER_INVALID" });
});

test("sửa địa điểm đổi URL ảnh thì dọn ảnh upload cũ", async () => {
  const oldUrl = `http://localhost:3000/uploads/destination-images/${OLD_STORED}`;
  const existing = { DD_MA: "dd-1", DD_TEN: "A", TT_MA: "p-1", LDD_MA: "t-1", DD_HINH_ANH_URL: oldUrl };
  const removed = [];
  const service = createDestinationService({
    destinationRepository: {
      findById: async () => existing,
      lockById: async () => ({ DD_MA: "dd-1", DD_HINH_ANH_URL: oldUrl, DD_PHIEN_BAN: 1, DD_TRANG_THAI: "HOAT_DONG" }),
      update: async (id, data) => ({ ...existing, DD_HINH_ANH_URL: data.hinhAnhUrl }),
    },
    transaction: async (work) => work({}),
    imageStorage: { save: async () => ({}), remove: async (name) => removed.push(name) },
  });

  await service.update("dd-1", { hinhAnhUrl: "https://example.com/moi.jpg" });
  assert.deepEqual(removed, [OLD_STORED]);
});

const startServer = () =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, () => resolve(server));
  });

const adminHeaders = () => ({
  authorization: `Bearer ${jwt.sign({ sub: "ADMIN-1", role: "ADMIN" }, process.env.JWT_SECRET, { algorithm: "HS256" })}`,
});

// Các lỗi dưới đây bị chặn ở middleware nên không cần MySQL.
test("route upload ảnh kiểm tra quyền, tệp bắt buộc và giới hạn 2 MB", async (t) => {
  t.mock.method(userRepository, "findAuthById", async (userId) => ({
    ND_MA: userId,
    ND_VAI_TRO: userId.startsWith("ADMIN") ? "ADMIN" : "USER",
    ND_TRANG_THAI: "HOAT_DONG",
  }));
  const server = await startServer();
  const url = `http://127.0.0.1:${server.address().port}/api/admin/destinations/${STORED.slice(0, 36)}/image`;
  const galleryUrl = `http://127.0.0.1:${server.address().port}/api/admin/destinations/${STORED.slice(0, 36)}/images`;
  const imageUrl = `${galleryUrl}/image-1`;
  const send = async (body, headers = adminHeaders()) => {
    const response = await fetch(url, { method: "POST", headers, body });
    return { status: response.status, body: await response.json() };
  };
  const sendGallery = async (body, headers = adminHeaders()) => {
    const response = await fetch(galleryUrl, { method: "POST", headers, body });
    return { status: response.status, body: await response.json() };
  };

  try {
    const form = () => {
      const data = new FormData();
      data.append("image", new Blob([JPG], { type: "image/jpeg" }), "anh.jpg");
      return data;
    };

    const anonymous = await send(form(), {});
    assert.equal(anonymous.status, 401);

    const empty = await send(new FormData());
    assert.equal(empty.status, 400);
    assert.equal(empty.body.error.code, "DESTINATION_IMAGE_REQUIRED");

    const big = new FormData();
    big.append("image", new Blob([JPG, Buffer.alloc(2 * 1024 * 1024)], { type: "image/jpeg" }), "lon.jpg");
    const tooLarge = await send(big);
    assert.equal(tooLarge.status, 413);
    assert.equal(tooLarge.body.error.code, "DESTINATION_IMAGE_TOO_LARGE");

    const wrongField = new FormData();
    wrongField.append("file", new Blob([JPG], { type: "image/jpeg" }), "anh.jpg");
    const invalid = await send(wrongField);
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error.code, "DESTINATION_IMAGE_UPLOAD_INVALID");

    const anonymousGallery = await sendGallery(new FormData(), {});
    assert.equal(anonymousGallery.status, 401);

    const emptyGallery = await sendGallery(new FormData());
    assert.equal(emptyGallery.status, 400);
    assert.equal(emptyGallery.body.error.code, "DESTINATION_IMAGE_REQUIRED");

    const wrongGalleryField = new FormData();
    wrongGalleryField.append("image", new Blob([JPG], { type: "image/jpeg" }), "anh.jpg");
    const invalidGallery = await sendGallery(wrongGalleryField);
    assert.equal(invalidGallery.status, 400);
    assert.equal(invalidGallery.body.error.code, "DESTINATION_IMAGE_UPLOAD_INVALID");

    const userHeaders = {
      authorization: `Bearer ${jwt.sign({ sub: "USER-1", role: "USER" }, process.env.JWT_SECRET, { algorithm: "HS256" })}`,
    };
    const userReplace = await fetch(imageUrl, { method: "PUT", headers: userHeaders, body: form() });
    assert.equal(userReplace.status, 403);
    const userPrimary = await fetch(`${imageUrl}/primary`, { method: "POST", headers: userHeaders });
    assert.equal(userPrimary.status, 403);
    const userOrder = await fetch(`${galleryUrl}/order`, {
      method: "PUT",
      headers: { ...userHeaders, "content-type": "application/json" },
      body: JSON.stringify({ imageIds: [] }),
    });
    assert.equal(userOrder.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
