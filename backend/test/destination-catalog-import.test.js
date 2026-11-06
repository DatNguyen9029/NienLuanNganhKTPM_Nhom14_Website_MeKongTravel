const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { destinations } = require("../database/seed-data");
const {
  buildImportPlan,
  buildMigrationReport,
  checksum,
  imageSourcePath,
  isLoopbackAddress,
  isLocalDatabaseIdentity,
  normalized,
  stableUuid,
  stateFingerprint,
  validateApplyConfiguration,
  validateImageStorageDirectory,
} = require("../scripts/import-destination-catalog");

test("catalog image identifiers stay stable, deterministic, and valid UUIDs", () => {
  const first = stableUuid("destination-id:/images/destinations/image.webp");
  assert.equal(stableUuid("destination-id:/images/destinations/image.webp"), first);
  assert.notEqual(stableUuid("other-destination:/images/destinations/image.webp"), first);
  assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.throws(() => imageSourcePath("/images/destinations/../../../../backend/.env"));
});

test("dry-run report gets image metadata from its owning destination plan", () => {
  const destination = fixtureDestination();
  const image = {
    originalName: "cover.jpg",
    checksum: "a".repeat(64),
    targetValid: false,
    targetConflict: true,
  };
  const report = buildMigrationReport({
    plan: [{
      destination,
      files: [image],
      inserts: [image],
      updates: [],
    }],
    catalogEntryCount: 1,
    catalogImageCount: 1,
    existingRows: [],
    missingFiles: [],
    unmapped: [],
    duplicateChecksums: [],
    alreadyManagedImages: [],
    unverifiableManagedFiles: [],
    unverifiableExternalImages: [],
    identifierConflicts: [],
    urlLengthConflicts: [],
  }, "https://images.example.test", "DRY RUN");

  assert.deepEqual(report.checksums, [{
    destination: destination.DD_TEN,
    file: "cover.jpg",
    sha256: "a".repeat(64),
  }]);
  assert.deepEqual(report.existingStoredFilesWithChecksumConflict, [{
    destination: destination.DD_TEN,
    file: "cover.jpg",
  }]);
  assert.equal(report.mode, "DRY RUN");
  assert.equal(report.wouldImport, 1);
  assert.equal(report.filesToCopy, 1);
});

test("local database identity requires configured schema, loopback socket, and this computer", () => {
  const localIdentity = {
    databaseName: "dulich_alice_local",
    expectedDatabaseName: "dulich_alice_local",
    serverHostname: "alice-pc",
    localHostname: "alice-pc",
    databaseHost: "127.0.0.1",
    remoteAddress: "::ffff:127.0.0.1",
  };
  assert.equal(isLocalDatabaseIdentity(localIdentity), true);
  assert.equal(isLoopbackAddress("localhost"), true);
  assert.equal(isLoopbackAddress("127.42.0.1"), true);
  assert.equal(isLoopbackAddress("::1"), true);
  assert.equal(isLoopbackAddress("192.168.1.20"), false);
  assert.equal(isLocalDatabaseIdentity({ ...localIdentity, databaseName: "production" }), false);
  assert.equal(isLocalDatabaseIdentity({ ...localIdentity, databaseHost: "db.example.test" }), false);
  assert.equal(isLocalDatabaseIdentity({ ...localIdentity, remoteAddress: "203.0.113.5" }), false);
  assert.equal(isLocalDatabaseIdentity({ ...localIdentity, serverHostname: "another-pc" }), false);
});

test("HTTP localhost apply requires development, a local database, and explicit --apply", () => {
  const validate = (overrides = {}) => validateApplyConfiguration({
    publicBaseUrl: "http://localhost:3001",
    nodeEnv: "development",
    apply: true,
    databaseLocal: true,
    ...overrides,
  });
  assert.equal(validate().protocol, "http:");
  assert.equal(validate({ publicBaseUrl: "http://127.0.0.1:3001" }).hostname, "127.0.0.1");
  assert.equal(validate({ publicBaseUrl: "http://[::1]:3001" }).protocol, "http:");
  assert.throws(() => validate({ apply: false }), /--apply is required/);
  assert.throws(() => validate({ nodeEnv: "production" }), /HTTP is allowed only/);
  assert.throws(() => validate({ nodeEnv: "test" }), /HTTP is allowed only/);
  assert.throws(() => validate({ databaseLocal: false }), /HTTP is allowed only/);
  assert.throws(() => validate({ publicBaseUrl: "http://images.example.test" }), /HTTP is allowed only/);
  assert.throws(() => validate({ publicBaseUrl: "http://127.0.0.2:3001" }), /HTTP is allowed only/);
  assert.throws(() => validate({ publicBaseUrl: "https://localhost:3001" }), /localhost address/);
});

test("public HTTPS remains valid for nonlocal or production apply", () => {
  const publicUrl = "https://images.example.test";
  assert.equal(validateApplyConfiguration({
    publicBaseUrl: publicUrl,
    nodeEnv: "production",
    apply: true,
    databaseLocal: false,
  }).href, `${publicUrl}/`);
});

test("apply requires absolute image storage outside this repository", () => {
  const tempStorage = path.resolve(os.tmpdir(), "mekong-travel-destination-images");
  assert.equal(validateImageStorageDirectory({ configuredPath: tempStorage, repositoryRoot: process.cwd() }), tempStorage);
  assert.throws(() => validateImageStorageDirectory({ configuredPath: "uploads/destination-images", repositoryRoot: process.cwd() }), /absolute local path/);
  assert.throws(() => validateImageStorageDirectory({ configuredPath: path.join(process.cwd(), "uploads"), repositoryRoot: process.cwd() }), /outside the repository/);
  assert.throws(() => validateImageStorageDirectory({
    configuredPath: path.join(path.dirname(process.cwd()), "another-worktree", "uploads"),
    repositoryRoot: process.cwd(),
  }), /outside the repository/);
});

test("import matching normalizes Vietnamese case and checks source content by SHA-256", () => {
  assert.equal(normalized(" ĐỒNG THÁP "), normalized("đồng tháp"));
  const digest = checksum(Buffer.from("image-bytes"));
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.equal(checksum(Buffer.from("image-bytes")), digest);
});

const fixtureCatalog = {
  name: "Điểm A",
  province: "Tỉnh A",
  urls: ["/images/destinations/area/cover.jpg", "/images/destinations/area/second.jpg"],
};
const fixtureDestination = (overrides = {}) => ({ DD_MA: "destination-1", DD_TEN: "Điểm A", TT_TEN: "Tỉnh A", DD_HINH_ANH_URL: null, ...overrides });
const sourceBytes = new Map([["cover.jpg", Buffer.from("catalog-cover")], ["second.jpg", Buffer.from("catalog-second")]]);
const readSourceFile = async (filePath) => {
  const bytes = sourceBytes.get(filePath.split(/[\\/]/).pop());
  if (!bytes) throw Object.assign(new Error("missing fixture"), { code: "ENOENT" });
  return bytes;
};
const basePlan = (args) => buildImportPlan({
  catalog: [fixtureCatalog],
  destinations: [fixtureDestination()],
  existingRows: [],
  publicBaseUrl: "https://images.example.test",
  imageDir: "C:/managed-images",
  readSourceFile,
  readStoredFile: async () => { throw Object.assign(new Error("not found"), { code: "ENOENT" }); },
  ...args,
});

test("isolated plan preserves the effective first API gallery image and appends catalog in source order", async () => {
  const existingRows = [
    { DD_MA: "destination-1", DDHA_MA: "api-1", DDHA_URL: "https://cdn.test/api-primary.jpg", DDHA_THU_TU: 1 },
  ];
  const result = await basePlan({ existingRows });
  const item = result.plan[0];
  assert.equal(item.primaryUrl, null);
  assert.deepEqual(item.inserts.map(({ order, catalogIndex }) => [order, catalogIndex]), [[2, 0], [3, 1]]);
  assert.equal(result.unmapped.length, 0);
});

test("isolated plan preserves an API cover and skips catalog content already managed by that API file", async () => {
  const storedName = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d.jpg";
  const coverUrl = `https://old-host.test/uploads/destination-images/${storedName}`;
  const result = await basePlan({
    destinations: [fixtureDestination({ DD_HINH_ANH_URL: coverUrl })],
    readStoredFile: async (filePath) => {
      if (filePath.endsWith(storedName)) return sourceBytes.get("cover.jpg");
      throw Object.assign(new Error("not found"), { code: "ENOENT" });
    },
  });
  const item = result.plan[0];
  assert.equal(item.primaryUrl, coverUrl);
  assert.deepEqual(item.inserts.map(({ catalogIndex }) => catalogIndex), [1]);
  assert.equal(result.alreadyManagedImages[0].file, "cover.jpg");
  assert.equal(result.unverifiableManagedFiles.length, 0);
});

test("isolated plan reports ambiguous mapping, missing source, and reruns without duplicate IDs", async () => {
  const duplicateDestinations = [fixtureDestination(), fixtureDestination({ DD_MA: "destination-2" })];
  const ambiguous = await basePlan({ destinations: duplicateDestinations });
  assert.equal(ambiguous.unmapped[0].matches, 2);

  const withStableRecord = await basePlan({
    existingRows: [{
      DD_MA: "destination-1",
      DDHA_MA: stableUuid(`destination-1:${fixtureCatalog.urls[0]}`),
      DDHA_URL: "https://old-host.test/uploads/destination-images/old.jpg",
      DDHA_THU_TU: 1,
    }],
  });
  assert.equal(withStableRecord.plan[0].inserts.length, 1);
  assert.equal(withStableRecord.plan[0].files.filter(({ catalogIndex }) => catalogIndex === 0).length, 1);
  assert.equal(withStableRecord.plan[0].updates[0].imageId, stableUuid(`destination-1:${fixtureCatalog.urls[0]}`));

  const missing = await basePlan({ readSourceFile: async () => { throw Object.assign(new Error("missing"), { code: "ENOENT" }); } });
  assert.equal(missing.missingFiles.length, 2);
});

test("migration apply snapshot detects destination or gallery changes after preflight", () => {
  const state = {
    destination: fixtureDestination(),
    rows: [{ DDHA_MA: "existing-1", DDHA_URL: "https://cdn.test/one.jpg", DDHA_THU_TU: 1 }],
  };
  assert.equal(stateFingerprint(state), stateFingerprint(structuredClone(state)));
  assert.notEqual(stateFingerprint(state), stateFingerprint({
    destination: { ...state.destination, DD_HINH_ANH_URL: "https://cdn.test/new-cover.jpg" },
    rows: state.rows,
  }));
  assert.notEqual(stateFingerprint(state), stateFingerprint({
    destination: state.destination,
    rows: [{ ...state.rows[0], DDHA_THU_TU: 2 }],
  }));
});

test("offline catalog fixture maps all 37 seed destinations and verifies all 116 bundled files", async () => {
  const repositoryRoot = path.resolve(__dirname, "..", "..");
  const { destinationImageCatalog } = await import(pathToFileURL(path.join(repositoryRoot, "frontend/src/pages/destinations/destination-images.js")).href);
  const tempImageDir = path.join(os.tmpdir(), `destination-image-plan-${process.pid}-does-not-exist`);
  const result = await buildImportPlan({
    catalog: destinationImageCatalog,
    destinations: destinations.map((destination, index) => ({
      DD_MA: `fixture-${index}`,
      DD_TEN: destination.ten,
      TT_TEN: destination.tinhThanh,
      DD_HINH_ANH_URL: null,
    })),
    existingRows: [],
    publicBaseUrl: "https://images.example.test",
    imageDir: tempImageDir,
    readSourceFile: fs.readFile,
    readStoredFile: async (filePath) => fs.readFile(filePath),
  });

  assert.equal(result.catalogEntryCount, 37);
  assert.equal(result.catalogImageCount, 116);
  assert.equal(result.plan.length, 37);
  assert.equal(result.unmapped.length, 0);
  assert.equal(result.missingFiles.length, 0);
  assert.equal(result.duplicateChecksums.length, 0);
  assert.equal(result.plan.reduce((count, item) => count + item.inserts.length, 0), 116);
  assert.ok(result.plan.every(({ files }) => files.every((image, index) => image.catalogIndex === index)));
  assert.equal(new Set(result.plan.flatMap(({ inserts }) => inserts.map(({ imageId }) => imageId))).size, 116);
});
