# T50-T51 Test Report

## Result

- Frontend automated validation: 5/5 checks passed (tests, lint, production build, anonymous support-route guard, unauthenticated support-history API probe).
- Frontend unit tests: 83/83 passed.
- Backend tests: 102/102 passed; the MySQL integration flow passed, including support ownership and response-history reads.
- The new user support-history API and screen are covered by backend and frontend tests. The browser recorder attempt for end-to-end support submission/tracking returned `interaction_failed`, so this flow is not reported as browser-verified.

## Coverage highlights

- Support: owner-scoped list/detail, pagination, status/history display helpers, safe attachment metadata, and Admin response visibility have unit and MySQL integration coverage. Other users receive `404` for another user's request.
- T50/T51: existing coverage includes Admin status/history operations, attachment ownership, user lock/unlock, authentication after unlock, and forged-role rejection. The browser guard confirms anonymous visitors are redirected to login.

## Validation notes

The standalone frontend runtime plan passed all five assertions. Its test-output parser did not extract test counts, so the unit-test count was confirmed separately from `npm test` output.

The E2E mock-server helper was moved from `frontend/test/` to `frontend/scripts/` because Node's default test discovery treated the helper as a test and attempted to start a second Vite server on the validation port.

An HTTP probe against the isolated mock server verified user submit/list/detail, Admin status/reply update, and the updated user-visible history. This does not replace the failed browser recording or claim browser-level coverage for these flows.

## Remaining limitation

Do not treat the browser-level support submission or Admin processing flows as complete until those flows can be recorded and replayed successfully. The MySQL integration test creates and removes its own unique test data; the E2E mock server uses in-memory data only.
