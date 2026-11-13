// Test-only planning/validation. No SQL, filesystem writes, credential handling or executor.
const { randomUUID } = require('node:crypto');
const { getManagedAccounts, uuidPattern } = require('./t50-fixture-accounts');

const kinds = ['accounts', 'provinces', 'types', 'destinations', 'images', 'supports', 'attachments', 'histories'];
const validStoredName = /^[0-9a-f-]{36}\.(jpg|png|pdf)$/i;

const parentIds = (parent) => [
  ...getManagedAccounts(parent).all.map((account) => account.id),
  ...(parent.supportRequestIds || []), ...(parent.attachmentIds || []), ...(parent.historyIds || []),
];

function proposeExtension(parent) {
  if (parent.databaseName !== 'dulich_t50_test' || parent.cleanup?.status !== 'ACTIVE') {
    throw new Error('Parent must be ACTIVE in dulich_t50_test');
  }
  const marker = `[T50 completion ${parent.runId}]`;
  const account = (key, role, status = 'HOAT_DONG') => ({
    id: randomUUID(), key, role, status,
    name: `${marker} ${key}`,
    email: `t50-completion-${key}-${parent.runId}@example.com`,
  });
  const accounts = [account('user', 'USER'), account('admin', 'ADMIN'), account('outsider', 'USER'),
    ...Array.from({ length: 5 }, (_, i) => account(`page-${i + 1}`, 'USER', i === 0 ? 'DA_KHOA' : 'HOAT_DONG'))];
  const provinces = [
    { id: randomUUID(), name: `${marker} province-active`, status: 'HOAT_DONG' },
    { id: randomUUID(), name: `${marker} province-inactive`, status: 'NGUNG_SU_DUNG' },
  ];
  const types = ['used', 'empty'].map((key) => ({ id: randomUUID(), name: `${marker} type-${key}` }));
  const destinations = Array.from({ length: 21 }, (_, i) => ({
    id: randomUUID(), name: `${marker} destination-${i + 1}`, provinceId: provinces[0].id,
    typeId: types[0].id, status: i === 0 ? 'NGUNG_SU_DUNG' : 'HOAT_DONG',
  }));
  return {
    version: 1, extensionId: 'completion-20261105', parentRunId: parent.runId,
    databaseName: 'dulich_t50_test', status: 'PROPOSED', marker, pendingOperations: [],
    resources: { accounts, provinces, types, destinations, images: [], supports: [], attachments: [], histories: [] },
    plannedCounts: { accounts: 8, provinces: 2, types: 2, destinations: 21 },
    // Reserved IDs for API-created records are intentions, not assertions that the API accepts client IDs.
    apiIdentityRule: 'Replace a reservation only after unique-marker reconciliation, then validate exact returned UUID',
  };
}

function validateSidecar(sidecar, parent) {
  if (!['PROPOSED', 'ACTIVE'].includes(sidecar.status)
      || sidecar.parentRunId !== parent.runId || sidecar.databaseName !== 'dulich_t50_test'
      || parent.databaseName !== 'dulich_t50_test' || parent.cleanup?.status !== 'ACTIVE'
      || sidecar.extensionId !== 'completion-20261105'
      || sidecar.marker !== `[T50 completion ${parent.runId}]`) throw new Error('Invalid sidecar identity/status');
  if (!Array.isArray(sidecar.pendingOperations) || sidecar.pendingOperations.length) throw new Error('Unresolved pending operations');
  if (Object.keys(sidecar.resources || {}).some((key) => !kinds.includes(key))) throw new Error('Unknown resource kind');
  const protectedIds = new Set(parentIds(parent));
  const ids = [];
  const caps = { accounts: 8, provinces: 2, types: 2, destinations: 21, images: 0, supports: 11, attachments: 13, histories: 0 };
  for (const kind of kinds) {
    if (!Array.isArray(sidecar.resources?.[kind])) throw new Error(`Missing resource list: ${kind}`);
    if (sidecar.resources[kind].length > caps[kind]) throw new Error(`Extension exceeds approved planning cap: ${kind}`);
    for (const row of sidecar.resources[kind]) {
      if (!uuidPattern.test(row.id || '') || protectedIds.has(row.id)) throw new Error('Invalid or protected UUID');
      if (['accounts', 'provinces', 'types', 'destinations'].includes(kind) && !row.name?.startsWith(sidecar.marker)) {
        throw new Error('Resource lacks extension marker');
      }
      ids.push(row.id);
    }
  }
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate extension UUID');
  const accounts = sidecar.resources.accounts;
  if (accounts.length !== 8 || new Set(accounts.map((row) => row.key)).size !== 8
      || new Set(accounts.map((row) => row.email)).size !== 8) throw new Error('Invalid account plan');
  for (const row of accounts) {
    if (row.role !== (row.key === 'admin' ? 'ADMIN' : 'USER')
        || row.email !== `t50-completion-${row.key}-${parent.runId}@example.com`
        || !['HOAT_DONG', 'DA_KHOA'].includes(row.status)) throw new Error('Invalid account role/status/email');
  }
  for (const key of ['user', 'admin', 'outsider']) {
    if (accounts.find((row) => row.key === key)?.status !== 'HOAT_DONG') throw new Error('Missing active login fixture');
  }
  return true;
}

function previewCleanup(sidecar, parent, snapshot, protectedStoredNames = []) {
  validateSidecar(sidecar, parent);
  if (sidecar.status !== 'ACTIVE') throw new Error('Proposed plan is not an executable/cleanable manifest');
  if (!Array.isArray(snapshot.outOfScope) || snapshot.outOfScope.length) throw new Error('Unexpected references outside supported scope');
  const resources = sidecar.resources;
  const set = (kind) => new Set(resources[kind].map((row) => row.id));
  for (const kind of kinds) {
    if (!Array.isArray(snapshot[kind])) throw new Error(`Missing snapshot: ${kind}`);
    const expected = [...set(kind)].sort();
    const actual = snapshot[kind].map((row) => row.id).sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`Exact-ID mismatch: ${kind}`);
    for (const row of snapshot[kind]) {
      const registered = resources[kind].find((entry) => entry.id === row.id);
      if (JSON.stringify(row) !== JSON.stringify(registered)) throw new Error('Snapshot differs from recorded metadata');
    }
  }
  for (const row of resources.destinations) {
    if (!set('provinces').has(row.provinceId) || !set('types').has(row.typeId)) throw new Error('Destination FK escapes extension');
  }
  for (const row of resources.images) if (!set('destinations').has(row.destinationId)) throw new Error('Image FK escapes extension');
  const owner = resources.accounts.find((row) => row.key === 'user').id;
  const admin = resources.accounts.find((row) => row.key === 'admin').id;
  for (const row of resources.supports) if (row.userId !== owner) throw new Error('Unexpected support owner');
  for (const row of resources.attachments) {
    if (!set('supports').has(row.supportId) || !validStoredName.test(row.storedName)
        || !uuidPattern.test(row.storedName.slice(0, -4))) throw new Error('Invalid attachment scope/name');
  }
  for (const row of resources.histories) {
    if (!set('supports').has(row.supportId) || row.adminId !== admin) throw new Error('History FK escapes extension');
  }
  const ownFiles = resources.attachments.map((row) => row.storedName);
  if (ownFiles.some((name) => protectedStoredNames.includes(name))) throw new Error('Protected upload name');
  const allNames = [...protectedStoredNames, ...ownFiles].sort();
  if (new Set(allNames).size !== allNames.length
      || JSON.stringify([...(snapshot.physicalStoredNames || [])].sort()) !== JSON.stringify(allNames)) throw new Error('Unexpected physical files');
  return {
    readOnly: true, executable: false,
    order: ['histories', 'attachments', 'supports', 'images', 'destinations', 'types', 'provinces', 'accounts'],
    exactIds: Object.fromEntries(kinds.map((kind) => [kind, [...set(kind)]])),
    filesAfterDatabaseCommitOnly: ownFiles,
  };
}

module.exports = { proposeExtension, validateSidecar, previewCleanup };
