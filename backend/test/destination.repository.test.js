const test = require("node:test");
const assert = require("node:assert/strict");

const db = require("../config/db");
const destinationRepository = require("../repositories/destination.repository");

test("refreshed destination list responses include current ordered API gallery rows for public cards", async (t) => {
  const coverUrl = "https://cdn.example.test/cover.jpg";
  const firstGalleryUrl = "http://localhost:3001/uploads/destination-images/first.jpg";
  const secondGalleryUrl = "http://localhost:3001/uploads/destination-images/second.jpg";
  const sqlCalls = [];
  const imageSnapshots = [
    [
      { DD_MA: "dd-1", DDHA_MA: "img-1", DDHA_URL: firstGalleryUrl, DDHA_THU_TU: 1 },
      { DD_MA: "dd-1", DDHA_MA: "img-2", DDHA_URL: secondGalleryUrl, DDHA_THU_TU: 2 },
    ],
    [{ DD_MA: "dd-1", DDHA_MA: "img-2", DDHA_URL: secondGalleryUrl, DDHA_THU_TU: 2 }],
    [],
  ];
  let imageRead = 0;
  t.mock.method(db, "query", async (sql, params) => {
    sqlCalls.push({ sql, params });
    if (sql.includes("COUNT(*) AS total")) return [[{ total: 1 }]];
    if (sql.includes("FROM DIA_DIEM_HINH_ANH")) {
      return [imageSnapshots[imageRead++]];
    }
    return [[{
      DD_MA: "dd-1",
      DD_TEN: "Destination",
      DD_HINH_ANH_URL: coverUrl,
      DD_CHI_PHI_THAM_KHAO: null,
    }]];
  });

  const fetchList = () => destinationRepository.list({ page: 1, pageSize: 10 });
  const afterUpload = await fetchList();
  const afterDelete = await fetchList();
  const afterDeleteLastApiImage = await fetchList();

  assert.equal(sqlCalls.length, 9);
  for (const imageReadCall of [2, 5, 8]) {
    assert.deepEqual(sqlCalls[imageReadCall].params, ["dd-1"]);
    assert.match(sqlCalls[imageReadCall].sql, /ORDER BY DD_MA ASC, DDHA_THU_TU ASC, DDHA_MA ASC/);
  }
  assert.deepEqual(afterUpload.items[0].DD_HINH_ANH_LIST, [
    { DDHA_MA: null, DDHA_URL: coverUrl, DDHA_THU_TU: 0 },
    { DDHA_MA: "img-1", DDHA_URL: firstGalleryUrl, DDHA_THU_TU: 1 },
    { DDHA_MA: "img-2", DDHA_URL: secondGalleryUrl, DDHA_THU_TU: 2 },
  ]);
  assert.deepEqual(afterDelete.items[0].DD_HINH_ANH_LIST.map(({ DDHA_MA }) => DDHA_MA), [null, "img-2"]);
  assert.deepEqual(afterDeleteLastApiImage.items[0].DD_HINH_ANH_LIST, [
    { DDHA_MA: null, DDHA_URL: coverUrl, DDHA_THU_TU: 0 },
  ]);
});

test("gallery reordering uses a disjoint temporary range and persists the requested order", async () => {
  const gallery = [
    { DDHA_MA: "image-a", DDHA_URL: "https://cdn.test/a.jpg", DDHA_THU_TU: 10 },
    { DDHA_MA: "image-b", DDHA_URL: "https://cdn.test/b.jpg", DDHA_THU_TU: 30 },
  ];
  const destination = { DD_MA: "dd-1", DD_TEN: "Destination", DD_HINH_ANH_URL: "https://cdn.test/cover.jpg", DD_CHI_PHI_THAM_KHAO: null };
  const executor = {
    async execute(sql, params) {
      if (sql.includes("SELECT DD_MA FROM DIA_DIEM WHERE DD_MA = ? FOR UPDATE")) return [[{ DD_MA: "dd-1" }]];
      if (sql.includes("SELECT DDHA_MA, DDHA_THU_TU FROM DIA_DIEM_HINH_ANH")) return [gallery.map((image) => ({ ...image }))];
      if (sql.includes("SET DDHA_THU_TU = DDHA_THU_TU + ?")) {
        for (const image of gallery) image.DDHA_THU_TU += params[0];
        return [{ affectedRows: gallery.length }];
      }
      if (sql.includes("SET DDHA_THU_TU = ? WHERE DD_MA = ? AND DDHA_MA = ?")) {
        const image = gallery.find(({ DDHA_MA }) => DDHA_MA === params[2]);
        image.DDHA_THU_TU = params[0];
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("FROM DIA_DIEM dd")) return [[destination]];
      if (sql.includes("FROM DIA_DIEM_HINH_ANH") && sql.includes("ORDER BY DDHA_THU_TU ASC")) {
        return [gallery.toSorted((a, b) => a.DDHA_THU_TU - b.DDHA_THU_TU).map(({ DDHA_MA, DDHA_URL, DDHA_THU_TU }) => ({ DDHA_MA, DDHA_URL, DDHA_THU_TU }))];
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  };

  const result = await destinationRepository.reorderGalleryImages("dd-1", ["image-b", "image-a"], executor);
  assert.deepEqual(result.DD_HINH_ANH_LIST.map(({ DDHA_MA }) => DDHA_MA), [null, "image-b", "image-a"]);
  assert.deepEqual(gallery.map(({ DDHA_MA, DDHA_THU_TU }) => [DDHA_MA, DDHA_THU_TU]), [["image-a", 2], ["image-b", 1]]);
});
