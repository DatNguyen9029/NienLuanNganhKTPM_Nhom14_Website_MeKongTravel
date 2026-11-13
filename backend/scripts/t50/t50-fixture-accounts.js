const { assertRunId } = require("./t50-run-files");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const accountSpecs = {
  user: { role: "USER", emailPrefix: "t50-user-" },
  admin: { role: "ADMIN", emailPrefix: "t50-admin-" },
  outsider: { role: "USER", emailPrefix: "t50-outsider-" },
};

const assertAccount = (account, key, runId) => {
  const spec = accountSpecs[key];
  if (!spec || !account || typeof account !== "object") {
    throw new Error(`Manifest account ${key} is invalid`);
  }
  if (!uuidPattern.test(account.id || "")) {
    throw new Error(`Manifest account ${key} has an invalid UUID`);
  }
  if (account.role !== spec.role) {
    throw new Error(`Manifest account ${key} has an invalid role`);
  }
  if (typeof account.email !== "string"
      || !account.email.startsWith(`${spec.emailPrefix}${runId}@`)) {
    throw new Error(`Manifest account ${key} email does not belong to this RUN_ID`);
  }
  return account;
};

const getManagedAccounts = (manifest, { allowPending = false } = {}) => {
  const runId = assertRunId(manifest?.runId);
  const user = assertAccount(manifest.accounts?.user, "user", runId);
  const admin = assertAccount(manifest.accounts?.admin, "admin", runId);
  const outsider = manifest.accounts?.outsider
    ? assertAccount(manifest.accounts.outsider, "outsider", runId)
    : null;
  const pendingOutsider = manifest.pendingOutsider
    ? assertAccount(manifest.pendingOutsider, "outsider", runId)
    : null;

  if (outsider && pendingOutsider) {
    throw new Error("Manifest cannot contain both outsider and pendingOutsider");
  }
  if (pendingOutsider && !allowPending) {
    throw new Error("Manifest has a pending outsider operation; recovery must finish first");
  }

  const all = [user, admin, outsider].filter(Boolean);
  const ids = all.map((account) => account.id);
  const emails = all.map((account) => account.email.toLowerCase());
  if (new Set(ids).size !== ids.length || new Set(emails).size !== emails.length) {
    throw new Error("Managed fixture accounts must have unique UUIDs and emails");
  }

  return { user, admin, outsider, pendingOutsider, all };
};

const assertCredentialAccount = (credentials, key, expectedAccount) => {
  const credential = credentials?.[key];
  if (!credential || typeof credential.email !== "string" || typeof credential.password !== "string") {
    throw new Error(`Credential account ${key} is invalid`);
  }
  if (credential.email !== expectedAccount.email || credential.password.length === 0) {
    throw new Error(`Credential account ${key} does not match the manifest`);
  }
  if (key === "outsider" && credential.id !== expectedAccount.id) {
    throw new Error("Outsider credential UUID does not match the manifest");
  }
  return credential;
};

const assertManagedCredentials = (credentials, managedAccounts) => {
  assertCredentialAccount(credentials, "user", managedAccounts.user);
  assertCredentialAccount(credentials, "admin", managedAccounts.admin);
  if (managedAccounts.outsider) {
    assertCredentialAccount(credentials, "outsider", managedAccounts.outsider);
  }
  return true;
};

const placeholders = (values) => {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error("Cannot build SQL placeholders for an empty value list");
  }
  return values.map(() => "?").join(", ");
};

module.exports = {
  uuidPattern,
  getManagedAccounts,
  assertCredentialAccount,
  assertManagedCredentials,
  placeholders,
};
