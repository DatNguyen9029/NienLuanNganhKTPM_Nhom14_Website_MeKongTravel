const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { proposeExtension, validateSidecar, previewCleanup } = require('../scripts/t50/t50-extension-plan');
const runId = 't50-20261103t065352z-e392ef26';
const parent = {
  runId, databaseName: 'dulich_t50_test', cleanup: { status: 'ACTIVE' },
  accounts: Object.fromEntries(['user', 'admin', 'outsider'].map((key) => [key, {
    id: randomUUID(), role: key === 'admin' ? 'ADMIN' : 'USER', email: `t50-${key}-${runId}@example.com`,
  }])), supportRequestIds: [randomUUID()], attachmentIds: [randomUUID()], historyIds: [randomUUID()],
};
const simulated = () => {
  const sidecar = proposeExtension(parent);
  sidecar.status = 'ACTIVE';
  return { sidecar, snapshot: { ...structuredClone(sidecar.resources), outOfScope: [], physicalStoredNames: [] } };
};
test('proposal is independent and leaves the legacy ACTIVE parent unchanged', () => {
  const before = JSON.stringify(parent);
  const plan = proposeExtension(parent);
  assert.equal(JSON.stringify(parent), before);
  assert.equal(plan.status, 'PROPOSED');
  assert.equal(plan.resources.accounts.length, 8);
  assert.equal(plan.resources.provinces.length, 2);
  assert.equal(plan.resources.destinations.length, 21);
  assert.equal(validateSidecar(plan, parent), true);
  assert.throws(() => previewCleanup(plan, parent, {}), /Proposed plan/);
});
test('simulated extension yields exact IDs in child-first order with no executor', () => {
  const { sidecar, snapshot } = simulated();
  const preview = previewCleanup(sidecar, parent, snapshot);
  assert.equal(preview.executable, false);
  assert.deepEqual(preview.order.slice(0, 4), ['histories', 'attachments', 'supports', 'images']);
  assert.equal(preview.exactIds.accounts.length, 8);
});
test('protected or duplicate UUID and pending recovery block validation', () => {
  const { sidecar } = simulated();
  sidecar.resources.accounts[0].id = parent.accounts.user.id;
  assert.throws(() => validateSidecar(sidecar, parent), /protected UUID/);
  const other = proposeExtension(parent);
  other.pendingOperations.push({ kind: 'unknown-create' });
  assert.throws(() => validateSidecar(other, parent), /pending operations/);
  const duplicate = proposeExtension(parent);
  duplicate.resources.types[1].id = duplicate.resources.types[0].id;
  assert.throws(() => validateSidecar(duplicate, parent), /Duplicate/);
});
test('foreign reference, unrelated business data or missing record blocks cleanup preview', () => {
  const a = simulated();
  a.sidecar.resources.destinations[0].typeId = parent.accounts.user.id;
  a.snapshot.destinations = structuredClone(a.sidecar.resources.destinations);
  assert.throws(() => previewCleanup(a.sidecar, parent, a.snapshot), /FK escapes/);
  const b = simulated();
  b.snapshot.outOfScope.push({ table: 'LICH_TRINH', id: randomUUID() });
  assert.throws(() => previewCleanup(b.sidecar, parent, b.snapshot), /outside supported scope/);
  const c = simulated();
  c.snapshot.types.pop();
  assert.throws(() => previewCleanup(c.sidecar, parent, c.snapshot), /Exact-ID/);
});
test('scope caps refuse image uploads and extra unapproved accounts', () => {
  const imagePlan = proposeExtension(parent);
  imagePlan.resources.images.push({ id: randomUUID(), destinationId: imagePlan.resources.destinations[0].id });
  assert.throws(() => validateSidecar(imagePlan, parent), /planning cap/);
  const accountPlan = proposeExtension(parent);
  accountPlan.resources.accounts.push({ ...accountPlan.resources.accounts[0], id: randomUUID() });
  assert.throws(() => validateSidecar(accountPlan, parent), /planning cap/);
});
test('protected upload union is permitted but untracked file and path traversal are rejected', () => {
  const { sidecar, snapshot } = simulated();
  const oldName = `${randomUUID()}.pdf`;
  snapshot.physicalStoredNames = [oldName];
  assert.deepEqual(previewCleanup(sidecar, parent, snapshot, [oldName]).filesAfterDatabaseCommitOnly, []);
  snapshot.physicalStoredNames.push('unexpected.pdf');
  assert.throws(() => previewCleanup(sidecar, parent, snapshot, [oldName]), /physical files/);
  const owner = sidecar.resources.accounts.find((row) => row.key === 'user').id;
  const support = { id: randomUUID(), userId: owner };
  const attachment = { id: randomUUID(), supportId: support.id, storedName: '../outside.pdf' };
  sidecar.resources.supports.push(support);
  sidecar.resources.attachments.push(attachment);
  snapshot.supports = [support]; snapshot.attachments = [attachment];
  assert.throws(() => previewCleanup(sidecar, parent, snapshot, []), /scope\/name/);
});
