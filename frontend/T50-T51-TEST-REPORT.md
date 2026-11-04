# T50-T51 Test Report

## Result

- Frontend automated validation: 4/4 checks passed (tests, lint, production build, anonymous support-route guard).
- Frontend unit tests: 59/59 passed.
- Backend tests: 86/86 passed in the latest recorded run, including MySQL integration coverage.
- Browser E2E coverage is incomplete: only the anonymous support-route guard was recorded and passed. The user submission and Admin processing recording attempts failed with `interaction_failed`; these flows are not reported as passing.

## Coverage highlights

- T50: support-request form behavior and Admin support-request actions have unit/API coverage. The browser guard confirms anonymous visitors are redirected to login.
- T51: backend integration tests cover user/admin authorization, support-request ownership and attachment access, Admin status/history operations, user lock/unlock, and authentication after unlock. A regression test also verifies that a forged role claim cannot elevate a USER to ADMIN.

## Validation notes

The standalone frontend runtime plan passed all four assertions. Its test-output parser did not extract test counts, so the unit-test count was confirmed separately from `npm test` output.

The E2E mock-server helper was moved from `frontend/test/` to `frontend/scripts/` because Node's default test discovery treated the helper as a test and attempted to start a second Vite server on the validation port.

## Remaining limitation

Do not treat the browser-level support submission or Admin processing flows as complete until those flows can be recorded and replayed successfully. No database writes were made by the mock E2E server.
