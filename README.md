# Techcarrot Attendance Dashboard

Read-only attendance reporting for biometric face identification at the Dubai office and biometric attendance devices across the India offices. The dashboard reads attendance data from the local COSEC Microsoft SQL Server database and presents operational reports in a React interface.

## What it includes

- Attendance overview with start/end date filters and late arrival, early checkout, and under-eight-hour flags.
- Dubai and India location filters with employee search.
- Server-side pagination with 10 records per page.
- Employee history reports for a selected date range.
- Monthly calendar and attendance charts for employee history.
- Excel export for all filtered overview records and loaded employee history.
- Changelog page generated from dated commit messages on the current branch.
- Read-only attendance access; no attendance data writes or schema changes. The setup script creates only the SQL login, database user, and read-only role membership.

## Attendance scope

| Office | Device | Type | Late cutoff | Office end |
| --- | --- | --- | --- | --- |
| Dubai | `TA-tc Dubai-Device-1` | Biometric face ID | 08:30 | 17:00 |
| India | `TC-Hyderabad` | Biometric attendance | 09:30 | 18:00 |
| India | `TC-Noida` | Biometric attendance | 09:30 | 18:00 |
| India | `TC- Chennai` | Biometric attendance | 09:30 | 18:00 |
| India | `techcarrot-Cafeteria` | Biometric attendance | 09:30 | 18:00 |

The device mapping and attendance rules are currently hard-coded in `server/attendance.js`.

## Architecture

```text
Browser :5173
    │
    └── Vite /api proxy
            │
            ▼
       Express API :3001
            │
            ▼
       COSEC SQL Server
```

The Vite development server proxies `/api` requests to the Express API. The Express server reads biometric punch columns from COSEC and serves the production `dist` directory after a build.

## Requirements

- Node.js
- pnpm
- Docker Desktop with Compose
- `sqlcmd` from the SQL Server command-line tools
- Windows authentication access to the local SQL Server
- SQL Server TCP/IP enabled on port 1433
- Access to the `COSEC` database

## Quick start

```powershell
.\scripts\setup-and-run.ps1
```

The setup script pulls the latest Git changes on every restart, reads and displays the application version from `version.json`, then uses `DB_SERVER`, `DB_DATABASE`, and `DOCKER_DB_USER` from an existing `.env` when available. On the first run it generates a random SQL password, creates the read-only SQL login and its database user with `db_datareader` access, creates `.env`, and builds/starts the Docker container. It prints a confirmation after the pull completes.

Open <http://localhost:9200>.

If `.env` already exists, the script prints `.env already installed; leaving it unchanged.` and does not overwrite it. To use a different local SQL Server or read-only login on the first run:

```powershell
.\scripts\setup-and-run.ps1 -SqlServer '.\SQLEXPRESS' -Database COSEC -ReadUser tc_attendance_reader
```

The first run must be started from an elevated Windows account with permission to create SQL logins and database users. If PowerShell blocks local scripts, run `Set-ExecutionPolicy -Scope Process Bypass` in the current terminal and retry.

The combined development command remains available when Docker is not required:

```powershell
pnpm install
Copy-Item .env.example .env
pnpm dev
```

Open <http://localhost:5173> for development.

The combined development command starts both services:

- Vite frontend: `http://localhost:5173`
- Express API: `http://localhost:3001`

## Configuration

Edit `.env` for local settings:

```env
DB_SERVER=localhost
DB_DATABASE=COSEC
PORT=3001
VITE_LIVE_DATA_ENABLED=false
DOCKER_DB_SERVER=host.docker.internal,1433
```

| Variable | Default | Description |
| --- | --- | --- |
| `DB_SERVER` | `localhost` | SQL Server host or instance. |
| `DOCKER_DB_SERVER` | `host.docker.internal,1433` | SQL Server host and TCP port used by Docker. |
| `DOCKER_DB_DRIVER` | `tedious` | Docker SQL client; use `tedious` for SQL authentication. |
| `DOCKER_DB_USER` | — | SQL login used by Docker. |
| `DOCKER_DB_PASSWORD` | — | Password for the Docker SQL login. |
| `DOCKER_DB_ENCRYPT` | `false` | Enables SQL transport encryption when set to `true`. |
| `DOCKER_DB_CONNECTION_STRING` | — | Optional complete connection string used only by Docker. |
| `DB_DATABASE` | `COSEC` | Database containing COSEC attendance data. |
| `PORT` | `3001` | Express API port. |
| `DB_CONNECTION_STRING` | — | Optional complete ODBC connection string. |
| `VITE_LIVE_DATA_ENABLED` | `false` | Controls the navigation label: `true` shows `Live data`; any other value shows `Local backup data`. |

`VITE_LIVE_DATA_ENABLED` controls the display label only. It does not change the database query or switch between data stores. Restart `pnpm dev` or rebuild after changing any `VITE_` variable.

For a complete connection-string override:

```env
DB_CONNECTION_STRING=Driver={ODBC Driver 18 for SQL Server};Server=localhost;Database=COSEC;Trusted_Connection=Yes;TrustServerCertificate=Yes;
```

Never commit `.env`. Use `.env.example` as the shareable template.

## Available commands

```powershell
pnpm dev       # Start Vite and Express together
pnpm server    # Start the Express server only
pnpm build     # Build the frontend into dist/
pnpm test      # Run the Node test suite
pnpm version:show   # Show version.json
pnpm version:patch  # Increment patch version
pnpm version:minor  # Increment minor version
pnpm version:major  # Increment major version
```

`version.json` is the single version source for the setup script, frontend footer, and Docker build. The version commands update that file using semantic versioning.

Production-style local run:

```powershell
pnpm build
pnpm server
```

Then open <http://localhost:3001>.

## Docker deployment

The project includes a single multi-stage image and a one-service Compose file. The container serves the built frontend and Express API together on port `9200`:

```powershell
docker compose up --build -d
```

Open <http://localhost:9200>.

By default, the container connects to the host SQL Server through `tcp:host.docker.internal,1433` and uses the `COSEC` database. SQL Server TCP/IP must be enabled and port 1433 must be reachable from Docker. To point it at another SQL Server, set these values before starting Compose:

```powershell
$env:DOCKER_DB_SERVER = 'host.docker.internal,1433'
$env:DB_DATABASE = 'COSEC'
docker compose up --build -d
```

If the database requires an ODBC connection-string override, set `DB_CONNECTION_STRING` in the Compose environment. The connection string must be reachable from inside the container and should use SQL authentication or another authentication method available to the container. Windows integrated authentication from the host is not automatically forwarded into a Linux container.

Stop the service with:

```powershell
docker compose down
```

## API endpoints

### Daily attendance

```text
GET /api/attendance
```

Supported query parameters:

- `startDate=YYYY-MM-DD`
- `endDate=YYYY-MM-DD`
- `date=YYYY-MM-DD` (backward-compatible single-day shortcut)
- `page=1`
- `pageSize=10`
- `location=All|Dubai|India`
- `search=name-or-user-id`
- `tab=all|late|early|underEight`

When both date filters are omitted, the API selects the latest available biometric date and uses it for both boundaries. If only one boundary is provided, the API uses that date for the other boundary.

### Employee list

```text
GET /api/attendance/users
```

### Employee history

```text
GET /api/attendance/history?userId=EMP-101&from=2026-10-01&to=2026-10-12
```

The API validates the employee ID and date range before querying COSEC.

## Data and privacy notes

- The application currently has no authentication or authorization layer.
- It is intended for a trusted internal network until authentication is added.
- SQL queries are read-only and use parameterized request values.
- Database credentials belong in the local `.env` file and must not be committed.
- The current employee and device scope is configured in source code and should be externalized before multi-tenant or administrator-managed configuration is introduced.

## Project structure

```text
server/
  attendance.js  Device rules and report calculation
  db.js          SQL Server access
  index.js       Express API and static file server
  query.js       Read-only SQL query builders
src/
  App.jsx        Dashboard and user report pages
  attendanceUi.js UI data helpers
  excelExport.js Excel workbook export
  styles.css     Dashboard styling
test/            Attendance, query, UI, and export tests
```

## Verification

Run the full test suite and production build before sharing changes:

```powershell
pnpm test
pnpm build
```

The repository also includes `.gitignore`, `.gitattributes`, and `.editorconfig` for local secrets, generated files, line endings, and editor consistency.
# Dashboard login

Set a private `AUTH_SALT` value in `.env`, then run `pnpm credentials:generate`. The script creates `shared/login.json` with the `admin` username and a salted SHA-256 password hash, and prints the generated password once. Optionally set `LOGIN_MASTER_PASSWORD` in `.env` as an emergency `admin` login; it still works if the generated login file is missing. Use a strong value and keep `.env` private. Run the script again to rotate the generated password. Docker mounts `./shared` so credentials survive container rebuilds. Set `COOKIE_SECURE=true` when HTTPS terminates in front of the app.

## Docker deployment

On the deployment host, copy `.env.example` to `.env` and set a unique `AUTH_SALT`, strong `LOGIN_MASTER_PASSWORD`, and read-only `DOCKER_DB_*` credentials. Keep `.env` private. Generate the normal login inside a one-off Docker container, then start the service:

```sh
cp .env.example .env
docker compose run --build --rm --entrypoint node attendance-dashboard scripts/generate-login.mjs
docker compose up --build -d
```

The service is available on port `9200` on the deployment host's network interfaces. The setup script adds a Windows Firewall rule for TCP port `9200` from the local subnet on Private networks. Set the host network profile to Private, then users can connect at `http://<server-LAN-IP>:9200` if the network routes traffic to the host. For HTTPS, terminate TLS with a reverse proxy and set `COOKIE_SECURE=true` in `.env`; `shared/login.json` persists across container rebuilds.

## Daily attendance export

### Deploy and run once

The exporter runs as a one-off container using the same `.env`, SQL connection, and app device rules. On the deployment host:

1. Ensure `.env` has the Docker SQL connection settings and `SHAREPOINT_TENANT_ID`, `SHAREPOINT_CLIENT_ID`, and `SHAREPOINT_CLIENT_SECRET`. Keep `.env` private.
2. Confirm the Entra app has Microsoft Graph **Application** `Sites.Selected` consent and a **Write** grant on the TIPDev site.
3. Build the image after deploying the code:

```sh
docker compose build attendance-dashboard
```

Run yesterday's export manually to verify the database, app credentials, network, and SharePoint access:

```sh
docker compose run --rm --no-deps --entrypoint node attendance-dashboard scripts/export-attendance-sharepoint.mjs
```

To export a date or inclusive range, add the date(s) after the script path:

```sh
docker compose run --rm --no-deps --entrypoint node attendance-dashboard scripts/export-attendance-sharepoint.mjs 2026-12-16
docker compose run --rm --no-deps --entrypoint node attendance-dashboard scripts/export-attendance-sharepoint.mjs 2026-12-01 2026-12-16
```

The script exits with an error and does not upload if the requested date range has no attendance rows.

### Schedule it daily on Windows

The host runs on Arabian Standard Time (UTC+04:00), the same offset as Asia/Dubai. In **Task Scheduler**, create a task with:

- **Trigger:** Daily, 08:00.
- **Action → Program/script:** path to `docker.exe` (find it with `where.exe docker`).
- **Add arguments:** `compose run --rm --no-deps --entrypoint node attendance-dashboard scripts/export-attendance-sharepoint.mjs`
- **Start in:** the project folder containing `docker-compose.yml` and `.env`.
- **Security option:** run as the same Windows user that has Docker access. Docker Desktop must be running and its selected engine/context available at trigger time.

Save the task and use **Run** once in Task Scheduler to confirm it succeeds. Review **Last Run Result** and the task history if it fails. The command calculates the previous day in Asia/Dubai time each time it runs, so it needs no date arguments for the daily schedule.

Keep the Docker host powered on and connected to SQL Server and SharePoint at 08:00. The host scheduler only starts the container; it does not retry failed exports. If the prior day's data is not yet available at 08:00, schedule it later or rerun the command manually.
