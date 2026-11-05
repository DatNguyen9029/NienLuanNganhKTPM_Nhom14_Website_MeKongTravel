# T51 Security QA execution report

## Result and evidence provenance

**38 passed, 0 failed, 0 blocked**: the previous targeted run passed 37 tests;
the final isolated MySQL case passed one. Node counts include the HTTP parent
test, so this is not a claim of 38 distinct attack scenarios.

Codex observed the earlier targeted results. The user confirmed the final MySQL
result, schema preflight, and independent empty-table verification from their
configured PowerShell terminal. Raw terminal logs are not included. No database
tests were rerun during documentation preparation.

## Scope and evidence

- **Mocked HTTP:** `backend/test/t51.security.test.js` mounts production routers
  and middleware on loopback HTTP with mocked account/attachment repositories.
  Signed ADMIN claims for a repository USER produce `403 AUTH_ADMIN_REQUIRED`.
  Wrong-secret JWTs, malformed headers/JWTs, invalid subjects, future `nbf`,
  HS384/HS512, and unsigned tokens produce existing 401 contracts. Anonymous
  attachment download returns 401; nonexistent attachment download returns 404.
  Unexpected database and attachment-storage operations fail closed.
- **Real MySQL:** `backend/test/t51.mysql.test.js` exercises the production
  support router/service/repository SQL against a real transaction connection.
  Two users own three and two interleaved requests. Both see only their own IDs,
  correct order/totals, complete pages at sizes 1 and 2, and empty out-of-range
  pages without duplicates or omissions.
- **Reused:** `backend/test/auth.middleware.test.js` and
  `backend/test/support.test.js` cover current account status/role, expired or
  missing tokens, owner scoping, safe metadata, and parameterized queries.

## Commands

From `backend/`, the earlier targeted run reported 37 passes and one MySQL skip:

```powershell
node --test test/auth.middleware.test.js test/support.test.js test/t51.security.test.js test/t51.mysql.test.js
```

The final terminal verification invoked this child process with explicit,
process-only test configuration:

```powershell
node --test --test-name-pattern="T51 P0 MySQL" test/t51.mysql.test.js
```

Required variables: `T51_MYSQL`, `T51_DB_HOST`, `T51_DB_PORT`, `T51_DB_NAME`,
`T51_DB_USER`, `T51_DB_PASSWORD`. No credentials or environment files are included.

## Safety and rollback

- Executed database: **`t51_security_test`**, localhost. External preflight checked
  expected table/column/type/nullability inventory, InnoDB, no triggers, and zero
  records. Identifier validation accepted lowercase and uppercase table names
  while retaining exact database identity.
- The test enforces opt-in, local host, explicit credentials/port, an allowlisted
  T51 database name, selected database identity, InnoDB fixture tables, and no
  fixture-table triggers. The name guard also permits T51 test suffixes; this
  execution used the exact database above.
- All seven UUID fixture IDs are tracked and checked for collisions before
  writing. Fixtures stay uncommitted. HTTP repository SQL uses that connection
  and is restricted to SELECT; other application pool paths fail closed.
- Cleanup rolls back in `finally`; it performs no DELETE/TRUNCATE/DROP.
  Confirmed diagnostic: `Rollback verified: all five tracked support IDs and both user IDs absent`.
- Independent verification on a separate connection confirmed every table
  remained empty. Existing project/T50 databases were not modified.

## Limitations

No standalone official T51 specification was found. Scope derives from
`frontend/T50-T51-TEST-REPORT.md`, `backend/README_BE.md`, and existing test names;
unprovided acceptance criteria are not certified. HTTP tests use a focused router
harness rather than full application startup. MySQL pool execution is redirected
to one real transaction connection; concurrency and separate-connection fixture
visibility are not covered. No browser verification or T50 rerun is claimed.
