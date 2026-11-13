const test = require("node:test");
const assert = require("node:assert/strict");

const {
  getManagedAccounts,
  assertManagedCredentials,
  placeholders,
} = require("../scripts/t50/t50-fixture-accounts");

const RUN_ID = "t50-20261103t065352z-e392ef26";
const USER_ID = "b2ff88d0-d11a-4e9c-8492-15369f66cfa4";
const ADMIN_ID = "f2270eea-4b8e-4dc9-9c74-803fce9cf66c";
const OUTSIDER_ID = "11111111-1111-4111-8111-111111111111";

const legacyManifest = () => ({
  version: 1,
  runId: RUN_ID,
  accounts: {
    user: { id: USER_ID, email: `t50-user-${RUN_ID}@example.com`, role: "USER" },
    admin: { id: ADMIN_ID, email: `t50-admin-${RUN_ID}@example.com`, role: "ADMIN" },
  },
});

test("legacy manifest with USER and ADMIN remains valid", () => {
  const manifest = legacyManifest();
  const accounts = getManagedAccounts(manifest);
  assert.equal(accounts.outsider, null);
  assert.deepEqual(accounts.all.map((account) => account.id), [USER_ID, ADMIN_ID]);
  assert.equal(placeholders(accounts.all), "?, ?");
  assert.equal(assertManagedCredentials({
    user: { email: manifest.accounts.user.email, password: "not-logged-user" },
    admin: { email: manifest.accounts.admin.email, password: "not-logged-admin" },
  }, accounts), true);
});

test("manifest may optionally manage one USER outsider", () => {
  const manifest = legacyManifest();
  manifest.accounts.outsider = {
    id: OUTSIDER_ID,
    email: `t50-outsider-${RUN_ID}@example.com`,
    role: "USER",
  };
  const accounts = getManagedAccounts(manifest);
  assert.equal(accounts.outsider.id, OUTSIDER_ID);
  assert.equal(accounts.all.length, 3);
  assert.equal(placeholders(accounts.all), "?, ?, ?");
  assert.equal(assertManagedCredentials({
    user: { email: manifest.accounts.user.email, password: "not-logged-user" },
    admin: { email: manifest.accounts.admin.email, password: "not-logged-admin" },
    outsider: {
      id: OUTSIDER_ID,
      email: manifest.accounts.outsider.email,
      password: "not-logged-outsider",
    },
  }, accounts), true);
});

test("pending outsider blocks tracker and cleanup until recovery finishes", () => {
  const manifest = legacyManifest();
  manifest.pendingOutsider = {
    id: OUTSIDER_ID,
    email: `t50-outsider-${RUN_ID}@example.com`,
    role: "USER",
  };
  assert.throws(() => getManagedAccounts(manifest), /pending outsider operation/);
  assert.equal(getManagedAccounts(manifest, { allowPending: true }).pendingOutsider.id, OUTSIDER_ID);
});

test("duplicate UUID or invalid outsider role is rejected", () => {
  const duplicate = legacyManifest();
  duplicate.accounts.outsider = {
    id: USER_ID,
    email: `t50-outsider-${RUN_ID}@example.com`,
    role: "USER",
  };
  assert.throws(() => getManagedAccounts(duplicate), /unique UUIDs/);

  const invalidRole = legacyManifest();
  invalidRole.accounts.outsider = {
    id: OUTSIDER_ID,
    email: `t50-outsider-${RUN_ID}@example.com`,
    role: "ADMIN",
  };
  assert.throws(() => getManagedAccounts(invalidRole), /invalid role/);
});
