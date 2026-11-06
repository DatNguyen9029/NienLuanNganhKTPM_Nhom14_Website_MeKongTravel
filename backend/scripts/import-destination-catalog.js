#!/usr/bin/env node
// Safe by default: this command only reads the catalog, files, and destination records.
// File copies and database writes require an explicit --apply after separate approval.
const crypto = require("node:crypto");
const { constants } = require("node:fs");
const fs = require("node:fs/promises");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const { getStoredNameFromUrl } = require("../utils/destination-image");

const backendRoot = path.resolve(__dirname, "..");
const repositoryRoot = path.resolve(backendRoot, "..");
const catalogModule = pathToFileURL(path.join(repositoryRoot, "frontend/src/pages/destinations/destination-images.js")).href;
const imageDirectory = path.resolve(backendRoot, process.env.DESTINATION_IMAGE_DIR || "uploads/destination-images");
const publicPath = "/uploads/destination-images";

const stableUuid = (key) => {
  const bytes = crypto.createHash("sha256").update(key).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

const checksum = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");
const normalized = (value) => String(value ?? "").normalize("NFC").trim().toLocaleLowerCase("vi");
const normalizedHost = (value) => String(value ?? "").trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
const isLoopbackAddress = (value) => {
  const host = normalizedHost(value).replace(/^::ffff:/, "");
  if (host === "localhost" || host === "::1") return true;
  return net.isIPv4(host) && host.split(".")[0] === "127";
};
const isLocalhostUrlHost = (value) => ["localhost", "127.0.0.1", "::1"].includes(normalizedHost(value));
const isLocalDatabaseIdentity = ({ databaseName, expectedDatabaseName, serverHostname, localHostname, databaseHost, remoteAddress }) =>
  Boolean(databaseName && databaseName === expectedDatabaseName &&
    normalizedHost(serverHostname) === normalizedHost(localHostname) &&
    isLoopbackAddress(databaseHost) && isLoopbackAddress(remoteAddress));
function validateApplyConfiguration({ publicBaseUrl, nodeEnv, apply, databaseLocal }) {
  if (!apply) throw new Error("Apply refused: --apply is required for database or file changes.");
  let parsed;
  try { parsed = new URL(publicBaseUrl); } catch {}
  if (!parsed || parsed.username || parsed.password) {
    throw new Error("Apply refused: PUBLIC_BASE_URL must be a valid URL without embedded credentials.");
  }
  if (parsed.protocol === "https:") {
    if (isLocalhostUrlHost(parsed.hostname)) {
      throw new Error("Apply refused: HTTPS PUBLIC_BASE_URL must not use a localhost address.");
    }
    return parsed;
  }
  if (parsed.protocol === "http:" && isLocalhostUrlHost(parsed.hostname) && nodeEnv === "development" && databaseLocal) {
    return parsed;
  }
  throw new Error("Apply refused: HTTP is allowed only for localhost in development with a confirmed local database; otherwise use HTTPS.");
}
function validateImageStorageDirectory({ configuredPath, repositoryRoot: root = repositoryRoot }) {
  if (!configuredPath || !path.isAbsolute(configuredPath)) {
    throw new Error("Apply refused: set DESTINATION_IMAGE_DIR to an absolute local path outside the repository.");
  }
  const resolved = path.resolve(configuredPath);
  const repositoryPath = path.resolve(root);
  const workspacePath = path.dirname(repositoryPath);
  const isInside = (parent, candidate) => {
    const relative = path.relative(parent, candidate);
    return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
  };
  if (isInside(repositoryPath, resolved) || isInside(workspacePath, resolved)) {
    throw new Error("Apply refused: DESTINATION_IMAGE_DIR must be outside the repository/worktree.");
  }
  return resolved;
}
const comparableUrlPath = (value) => {
  try { return decodeURIComponent(new URL(value, "http://catalog.local").pathname).normalize("NFC"); } catch { return null; }
};
const stateFingerprint = ({ destination, rows }) => JSON.stringify({
  id: destination.DD_MA,
  name: normalized(destination.DD_TEN),
  province: normalized(destination.TT_TEN),
  cover: destination.DD_HINH_ANH_URL ?? null,
  rows: rows.map(({ DDHA_MA, DDHA_URL, DDHA_THU_TU }) => [DDHA_MA, DDHA_URL, Number(DDHA_THU_TU)]),
});
const imageSourcePath = (url) => {
  const pathname = decodeURIComponent(new URL(url, "http://catalog.local").pathname);
  const marker = "/images/destinations/";
  const markerIndex = pathname.indexOf(marker);
  if (markerIndex < 0) throw new Error(`Unexpected bundled image URL: ${url}`);
  const relative = pathname.slice(markerIndex + marker.length);
  if (!relative || relative.split(/[\\/]/).some((part) => !part || part === "." || part === "..")) {
    throw new Error(`Unsafe bundled image path: ${url}`);
  }
  const root = path.resolve(repositoryRoot, "frontend/public/images/destinations");
  const sourcePath = path.resolve(root, relative);
  if (!sourcePath.startsWith(`${root}${path.sep}`)) throw new Error(`Bundled image path escapes catalog: ${url}`);
  return sourcePath;
};

async function buildImportPlan({ catalog, destinations, existingRows, publicBaseUrl, imageDir = imageDirectory, readSourceFile = fs.readFile, readStoredFile = fs.readFile }) {
  const existingById = new Map(existingRows.map((row) => [row.DDHA_MA, row]));
  const destinationByKey = new Map();
  for (const destination of destinations) {
    const key = `${normalized(destination.TT_TEN)}|${normalized(destination.DD_TEN)}`;
    destinationByKey.set(key, [...(destinationByKey.get(key) || []), destination]);
  }

  const plan = [];
  const missingFiles = [];
  const unmapped = [];
  const duplicateChecksums = [];
  const alreadyManagedImages = [];
  const unverifiableManagedFiles = [];
  const unverifiableExternalImages = [];
  const identifierConflicts = [];
  for (const entry of catalog) {
    const key = `${normalized(entry.province)}|${normalized(entry.name)}`;
    const matches = destinationByKey.get(key) || [];
    if (matches.length !== 1) {
      unmapped.push({ name: entry.name, province: entry.province, matches: matches.length });
      continue;
    }
    const destination = matches[0];
    const destinationRows = existingRows.filter(({ DD_MA }) => DD_MA === destination.DD_MA)
      .sort((a, b) => Number(a.DDHA_THU_TU) - Number(b.DDHA_THU_TU) || String(a.DDHA_MA).localeCompare(String(b.DDHA_MA)));
    const apiChecksums = new Set();
    for (const image of [
      ...(destination.DD_HINH_ANH_URL ? [{ DDHA_URL: destination.DD_HINH_ANH_URL }] : []),
      ...destinationRows,
    ]) {
      const storedName = getStoredNameFromUrl(image.DDHA_URL);
      if (!storedName) {
        const imagePath = comparableUrlPath(image.DDHA_URL);
        if (/^https?:\/\//i.test(image.DDHA_URL) && !imagePath?.startsWith("/images/destinations/")) {
          unverifiableExternalImages.push({ destination: entry.name, url: image.DDHA_URL });
        }
        continue;
      }
      try {
        apiChecksums.add(checksum(await readStoredFile(path.join(imageDir, storedName))));
      } catch (error) {
        if (error.code === "ENOENT") unverifiableManagedFiles.push({ destination: entry.name, url: image.DDHA_URL });
        else throw error;
      }
    }

    let order = destinationRows.reduce((max, row) => Math.max(max, Number(row.DDHA_THU_TU) || 0), 0) + 1;
    const seen = new Set();
    const files = [];
    const inserts = [];
    const updates = [];
    for (const [catalogIndex, url] of entry.urls.entries()) {
      const sourcePath = imageSourcePath(url);
      let bytes;
      try { bytes = await readSourceFile(sourcePath); } catch (error) {
        if (error.code === "ENOENT") missingFiles.push({ destination: entry.name, file: path.basename(sourcePath) });
        else throw error;
        continue;
      }
      const digest = checksum(bytes);
      if (seen.has(digest)) {
        duplicateChecksums.push({ destination: entry.name, file: path.basename(sourcePath), checksum: digest });
        continue;
      }
      seen.add(digest);

      const imageId = stableUuid(`${destination.DD_MA}:${url}`);
      const originalName = path.basename(sourcePath);
      const storedName = `${imageId}--${originalName}`;
      const targetPath = path.join(imageDir, storedName);
      let targetHash = null;
      try { targetHash = checksum(await readStoredFile(targetPath)); } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      const base = publicBaseUrl?.replace(/\/+$/, "") || "https://configure-public-base-url.invalid";
      const imageUrl = `${base}${publicPath}/${encodeURIComponent(storedName)}`;
      const sourceRow = destinationRows.find((row) => comparableUrlPath(row.DDHA_URL) === comparableUrlPath(url));
      if (sourceRow) {
        files.push({ imageId: sourceRow.DDHA_MA, imageUrl, order: Number(sourceRow.DDHA_THU_TU), sourcePath, storedName, originalName, checksum: digest, catalogIndex, bytes, exists: true, targetPath, targetValid: targetHash === digest, targetConflict: targetHash !== null && targetHash !== digest });
        updates.push({ imageId: sourceRow.DDHA_MA, imageUrl });
        continue;
      }
      const alreadyImported = existingById.get(imageId);
      if (alreadyImported) {
        if (alreadyImported.DD_MA !== destination.DD_MA) {
          identifierConflicts.push({ destination: entry.name, imageId, actualDestinationId: alreadyImported.DD_MA });
          continue;
        }
        files.push({ imageId, imageUrl, order: Number(alreadyImported.DDHA_THU_TU), sourcePath, storedName, originalName, checksum: digest, catalogIndex, bytes, exists: true, targetPath, targetValid: targetHash === digest, targetConflict: targetHash !== null && targetHash !== digest });
        if (alreadyImported.DDHA_URL !== imageUrl) updates.push({ imageId, imageUrl });
        continue;
      }
      if (apiChecksums.has(digest)) {
        alreadyManagedImages.push({ destination: entry.name, file: originalName, checksum: digest });
        continue;
      }
      const plannedFile = {
        imageId, imageUrl, order: order++, sourcePath, storedName, originalName, checksum: digest,
        catalogIndex, bytes, exists: false, targetPath,
        targetValid: targetHash === digest,
        targetConflict: targetHash !== null && targetHash !== digest,
      };
      files.push(plannedFile);
      inserts.push(plannedFile);
    }

    const catalogCoverUrl = entry.urls[0];
    const primaryIsCatalog = Boolean(destination.DD_HINH_ANH_URL && comparableUrlPath(destination.DD_HINH_ANH_URL) === comparableUrlPath(catalogCoverUrl));
    const hasExistingApiPrimary = Boolean(destination.DD_HINH_ANH_URL && !primaryIsCatalog) || (!destination.DD_HINH_ANH_URL && destinationRows.length > 0);
    const importedCover = files.find(({ catalogIndex }) => catalogIndex === 0);
    const coverStoredName = getStoredNameFromUrl(destination.DD_HINH_ANH_URL);
    const canonicalManagedCover = coverStoredName && files.find(({ storedName }) => storedName === coverStoredName);
    plan.push({
      destination, existingRows: destinationRows, files, inserts, updates,
      primaryUrl: hasExistingApiPrimary
        ? (canonicalManagedCover?.imageUrl ?? destination.DD_HINH_ANH_URL ?? null)
        : (importedCover?.imageUrl ?? null),
      primaryIsCatalog, hasExistingApiPrimary,
    });
  }
  return {
    plan,
    catalogEntryCount: catalog.length,
    catalogImageCount: catalog.reduce((total, entry) => total + entry.urls.length, 0),
    missingFiles,
    unmapped,
    duplicateChecksums,
    alreadyManagedImages,
    unverifiableManagedFiles,
    unverifiableExternalImages,
    identifierConflicts,
    urlLengthConflicts: plan.flatMap((item) => item.files.filter(({ imageUrl }) => imageUrl.length > 500).map(({ originalName }) => ({ destination: item.destination.DD_TEN, file: originalName }))),
    existingRows,
  };
}

async function createPlan(connection) {
  const { destinationImageCatalog } = await import(catalogModule);
  const [destinations] = await connection.execute(
    `SELECT dd.DD_MA, dd.DD_TEN, dd.DD_HINH_ANH_URL, tt.TT_TEN
       FROM DIA_DIEM dd JOIN TINH_THANH tt ON tt.TT_MA = dd.TT_MA`,
  );
  const [existingRows] = await connection.execute(
    "SELECT DDHA_MA, DDHA_URL, DDHA_THU_TU, DD_MA FROM DIA_DIEM_HINH_ANH",
  );
  return buildImportPlan({
    catalog: destinationImageCatalog, destinations, existingRows,
    publicBaseUrl: process.env.PUBLIC_BASE_URL, readStoredFile: fs.readFile,
  });
}

function buildMigrationReport(before, publicBaseUrl, mode) {
  const pendingImages = before.plan.flatMap((item) => item.inserts);
  const allImages = before.plan.flatMap((item) => item.files);
  const imagesWithDestination = before.plan.flatMap(({ destination, files }) =>
    files.map((file) => ({ destination, file })),
  );
  const filesToCopy = allImages.filter((file) => !file.targetValid);
  return {
    mode,
    database: before.databaseName,
    localDatabase: before.localDatabase,
    catalogEntries: before.catalogEntryCount,
    catalogImages: before.catalogImageCount,
    destinationEntries: before.plan.length,
    sourceImages: allImages.length,
    existingGalleryRecords: before.existingRows.length,
    expectedGalleryRecordsAfterImport: before.existingRows.length + pendingImages.length,
    wouldImport: pendingImages.length,
    existingBundledRowsToConvert: before.plan.reduce((total, item) => total + item.updates.length, 0),
    catalogImagesAlreadyManaged: before.alreadyManagedImages,
    filesToCopy: filesToCopy.length,
    missingFiles: before.missingFiles,
    unmappedDestinations: before.unmapped,
    duplicateImages: before.duplicateChecksums,
    managedFilesMissingFromConfiguredStorage: before.unverifiableManagedFiles,
    externalImagesRequiringManualDuplicateReview: before.unverifiableExternalImages,
    stableIdMappingConflicts: before.identifierConflicts,
    urlsExceedingDatabaseLimit: before.urlLengthConflicts,
    existingStoredFilesWithChecksumConflict: imagesWithDestination
      .filter(({ file }) => file.targetConflict)
      .map(({ destination, file }) => ({ destination: destination.DD_TEN, file: file.originalName })),
    checksums: imagesWithDestination.map(({ destination, file }) => ({
      destination: destination.DD_TEN,
      file: file.originalName,
      sha256: file.checksum,
    })),
    publicBaseUrlConfigured: Boolean(publicBaseUrl),
  };
}

async function run() {
  const apply = process.argv.includes("--apply");
  const publicBaseUrl = process.env.PUBLIC_BASE_URL;
  if (process.env.DESTINATION_IMAGE_DIR || apply) {
    validateImageStorageDirectory({ configuredPath: process.env.DESTINATION_IMAGE_DIR });
  }
  const db = require("../config/db");
  const connection = await db.getConnection();
  const copied = [];
  try {
    const [[databaseIdentity]] = await connection.execute(
      "SELECT DATABASE() AS databaseName, @@hostname AS serverHostname",
    );
    const expectedDatabaseName = process.env.DB_NAME || "dulich_dbsc";
    if (!databaseIdentity?.databaseName || databaseIdentity.databaseName !== expectedDatabaseName) {
      throw new Error("Database identity does not match configured DB_NAME; refusing catalog import.");
    }
    const databaseLocal = isLocalDatabaseIdentity({
      ...databaseIdentity,
      expectedDatabaseName,
      localHostname: os.hostname(),
      databaseHost: process.env.DB_HOST || "localhost",
      remoteAddress: connection.connection?.stream?.remoteAddress ?? connection.stream?.remoteAddress,
    });
    const before = await createPlan(connection);
    before.databaseName = databaseIdentity.databaseName;
    before.localDatabase = databaseLocal;
    const pendingImages = before.plan.flatMap((item) => item.inserts);
    const plannedImages = pendingImages.length;
    const plannedUpdates = before.plan.reduce((total, item) => total + item.updates.length, 0);
    const allImages = before.plan.flatMap((item) => item.files);
    const filesToCopy = allImages.filter((file) => !file.targetValid);
    console.log(JSON.stringify(buildMigrationReport(before, publicBaseUrl, apply ? "APPLY" : "DRY RUN"), null, 2));
    if (!apply) return;
    validateApplyConfiguration({
      publicBaseUrl,
      nodeEnv: process.env.NODE_ENV,
      apply,
      databaseLocal,
    });
    if (before.catalogEntryCount !== 37 || before.catalogImageCount !== 116 ||
        before.missingFiles.length || before.unmapped.length || before.duplicateChecksums.length ||
        before.unverifiableManagedFiles.length || before.urlLengthConflicts.length ||
        before.unverifiableExternalImages.length || before.identifierConflicts.length ||
        allImages.some((file) => file.targetConflict)) {
      throw new Error("Apply refused: require a public HTTPS base URL and resolve missing, ambiguous, duplicate, unverified, or conflicting files first.");
    }

    await fs.mkdir(imageDirectory, { recursive: true });
    await Promise.all(filesToCopy.map(async (item) => {
      await fs.copyFile(item.sourcePath, item.targetPath, constants.COPYFILE_EXCL);
      copied.push(item.targetPath);
      const copiedHash = checksum(await fs.readFile(item.targetPath));
      if (copiedHash !== item.checksum) throw new Error(`Checksum verification failed for ${item.originalName}`);
    }));

    await connection.beginTransaction();
    for (const item of before.plan) {
      const [[currentDestination]] = await connection.execute(
        `SELECT dd.DD_MA, dd.DD_TEN, dd.DD_HINH_ANH_URL, tt.TT_TEN
           FROM DIA_DIEM dd JOIN TINH_THANH tt ON tt.TT_MA = dd.TT_MA
          WHERE dd.DD_MA = ? FOR UPDATE`,
        [item.destination.DD_MA],
      );
      const [currentRows] = await connection.execute(
        `SELECT DDHA_MA, DDHA_URL, DDHA_THU_TU, DD_MA FROM DIA_DIEM_HINH_ANH
          WHERE DD_MA = ? ORDER BY DDHA_THU_TU ASC, DDHA_MA ASC FOR UPDATE`,
        [item.destination.DD_MA],
      );
      if (!currentDestination || stateFingerprint({ destination: currentDestination, rows: currentRows }) !==
          stateFingerprint({ destination: item.destination, rows: item.existingRows })) {
        throw new Error(`Destination ${item.destination.DD_MA} changed after preflight; rerun dry-run before applying.`);
      }
      for (const image of item.inserts) {
        await connection.execute(
          `INSERT INTO DIA_DIEM_HINH_ANH (DDHA_MA, DDHA_URL, DDHA_THU_TU, DDHA_NGAY_TAO, DD_MA)
           VALUES (?, ?, ?, NOW(), ?)`,
          [image.imageId, image.imageUrl, image.order, item.destination.DD_MA],
        );
      }
      for (const image of item.updates) {
        await connection.execute(
          "UPDATE DIA_DIEM_HINH_ANH SET DDHA_URL = ? WHERE DD_MA = ? AND DDHA_MA = ?",
          [image.imageUrl, item.destination.DD_MA, image.imageId],
        );
      }
      if (item.primaryUrl !== item.destination.DD_HINH_ANH_URL) {
        await connection.execute(
          "UPDATE DIA_DIEM SET DD_HINH_ANH_URL = ?, DD_NGAY_CAP_NHAT = NOW() WHERE DD_MA = ?",
          [item.primaryUrl, item.destination.DD_MA],
        );
      }
    }
    await connection.commit();
    const [[{ afterCount }]] = await connection.execute("SELECT COUNT(*) AS afterCount FROM DIA_DIEM_HINH_ANH");
    console.log(JSON.stringify({ status: "imported", inserted: plannedImages, convertedRows: plannedUpdates, recordsBefore: before.existingRows.length, recordsAfter: Number(afterCount) }, null, 2));
  } catch (error) {
    try { await connection.rollback(); } catch {}
    await Promise.all(copied.map((target) => fs.unlink(target).catch(() => {})));
    throw error;
  } finally {
    connection.release();
    await db.end();
  }
}

if (require.main === module) {
  run().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  stableUuid,
  checksum,
  normalized,
  imageSourcePath,
  buildImportPlan,
  buildMigrationReport,
  isLoopbackAddress,
  isLocalDatabaseIdentity,
  validateApplyConfiguration,
  validateImageStorageDirectory,
  stateFingerprint,
};
