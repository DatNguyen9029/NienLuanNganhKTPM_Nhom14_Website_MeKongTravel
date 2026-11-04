# T50 Manual E2E runbook

Run the commands from separate Windows PowerShell terminals. Replace `<RUN_ID>` with the active run identifier. Never copy passwords or tokens into this document or a test report.

## 1. Start the guarded Backend

```powershell
cd backend
npm run start:test
```

The process must report port `3001`. A guard failure must stop the process before the HTTP port opens.

## 2. Start the T50 Frontend

```powershell
cd frontend
npm run dev:t50
```

The launcher requires `http://localhost:3001/api`, checks `GET /api/health` and CORS, then starts Vite at `http://127.0.0.1:5173`. In browser DevTools, confirm API requests use port `3001`.

## 3. Read local credentials

Run locally and do not capture the output in evidence:

```powershell
cd backend
npm run fixture:t50:show-credentials -- --run-id=<RUN_ID>
```

## 4. T44 as USER

1. Sign in as the fixture USER.
2. Create one support request.
3. Record database-owned IDs without entering an ID manually:

   ```powershell
   npm run fixture:t50:record -- --run-id=<RUN_ID>
   ```

4. Upload the approved PDF.
5. Run the same record command again. It verifies ownership and adds the attachment ID without duplicates.

## 5. T45 as ADMIN

1. Sign in as the fixture ADMIN.
2. Open the request, download the PDF, respond and update status.
3. Run the record command again to capture verified history IDs.

## 6. T41 as ADMIN

1. Lock only the fixture USER.
2. Run the record command to capture `DA_KHOA`.
3. Verify the USER cannot sign in.
4. Unlock the fixture USER.
5. Run the record command again to capture the final `HOAT_DONG` state.

## 7. Evidence and cleanup preview

Store only redacted evidence. Do not store cookies, JWTs or credentials.

```powershell
npm run fixture:t50:cleanup -- --run-id=<RUN_ID>
```

The default cleanup mode is dry-run. Execute real cleanup only after its IDs exactly match the active manifest and the final USER state is `HOAT_DONG`.
