const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { proposeExtension, validateSidecar } = require("../scripts/t50/t50-extension-plan");
const { SIDECAR_EXTENSION_ID, getSidecarPaths } = require("../scripts/t50/manage-t50-extension");
const { CREATE_GALLERY_TABLE_SQL } = require("../scripts/t50/migrate-t50-gallery-schema");

test("sidecar extension constants and paths are well-formed", () => {
  assert.equal(SIDECAR_EXTENSION_ID, "completion-20261105");
  const paths = getSidecarPaths();
  assert.match(paths.manifestPath, /manifest-sidecar-completion-20261105\.json$/);
  assert.match(paths.credentialPath, /credentials-sidecar-completion-20261105\.json$/);
});

test("gallery migration SQL is valid DDL for DIA_DIEM_HINH_ANH", () => {
  assert.match(CREATE_GALLERY_TABLE_SQL, /CREATE TABLE IF NOT EXISTS DIA_DIEM_HINH_ANH/);
  assert.match(CREATE_GALLERY_TABLE_SQL, /DDHA_MA VARCHAR\(36\) PRIMARY KEY/);
  assert.match(CREATE_GALLERY_TABLE_SQL, /DDHA_URL VARCHAR\(500\) NOT NULL/);
  assert.match(CREATE_GALLERY_TABLE_SQL, /DDHA_THU_TU INT NOT NULL/);
  assert.match(CREATE_GALLERY_TABLE_SQL, /DD_MA VARCHAR\(36\) NOT NULL/);
  assert.match(CREATE_GALLERY_TABLE_SQL, /UQ_DDHA_DD_THU_TU/);
});

test("extension plan creates valid accounts, provinces, types, destinations for parent", () => {
  const runId = "t50-20261103t065352z-e392ef26";
  const parent = {
    runId,
    databaseName: "dulich_t50_test",
    cleanup: { status: "ACTIVE" },
    accounts: {
      user: { id: randomUUID(), role: "USER", email: `t50-user-${runId}@example.com` },
      admin: { id: randomUUID(), role: "ADMIN", email: `t50-admin-${runId}@example.com` },
    },
    supportRequestIds: [],
    attachmentIds: [],
    historyIds: [],
  };

  const plan = proposeExtension(parent);
  assert.equal(plan.extensionId, "completion-20261105");
  assert.equal(plan.resources.accounts.length, 8);
  assert.equal(plan.resources.provinces.length, 2);
  assert.equal(plan.resources.types.length, 2);
  assert.equal(plan.resources.destinations.length, 21);

  // Check account roles and statuses
  const daKhoa = plan.resources.accounts.find((a) => a.status === "DA_KHOA");
  assert.ok(daKhoa, "Must have a DA_KHOA account for T50-41-05");
  assert.equal(daKhoa.key, "page-1");

  const admin = plan.resources.accounts.find((a) => a.role === "ADMIN");
  assert.ok(admin, "Must have an ADMIN account");
  assert.equal(admin.key, "admin");

  // Validate plan passes
  assert.equal(validateSidecar(plan, parent), true);
});
