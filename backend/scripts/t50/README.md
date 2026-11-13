# T50 scripts

Scripts and helpers for the isolated T50 test environment live here. General database setup, seeding, catalog import, and itinerary migrations remain in `backend/scripts/`.

Use the npm aliases from `backend/` for the supported fixture lifecycle:

- `npm run db:init:test`
- `npm run db:verify:test`
- `npm run fixture:t50:create`
- `npm run fixture:t50:add-outsider`
- `npm run fixture:t50:verify-login`
- `npm run fixture:t50:show-credentials`
- `npm run fixture:t50:record`
- `npm run fixture:t50:cleanup`

Other T50 runners can be invoked from `backend/` with `node scripts/t50/<script-name>.js`. They require the isolated test configuration and enforce the guards in `backend/config/test-safety.js`.
