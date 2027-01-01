# Muhammad Ali Hassan: developer portfolio

A full-stack portfolio website: a static frontend, a REST API and a PostgreSQL
database that stores contact form messages.

## Technologies

- Frontend: HTML5, CSS3, vanilla JavaScript
- Backend: Node.js, Express 5, Helmet, CORS, express-rate-limit
- Database: PostgreSQL (`pg` driver, SQL migrations)
- Hosting: Vercel (two projects) with a hosted PostgreSQL database

## Structure

```
frontend/
  src/          page, styles, script, assets
  build.js      copies src to dist and writes the API address
  vercel.json   build settings and security headers
backend/
  index.js      app entry point (used by Vercel)
  local.js      local server
  src/          config, database pool, validation, routes, services
  db/migrations SQL schema
  scripts/      migrate, read messages
  test/         API integration tests
scripts/
  setup-db.ps1  creates the local database on Windows
```

## Run locally (Windows)

Requirements: Node.js 22 or newer and PostgreSQL.

```powershell
cd backend
npm install
powershell -ExecutionPolicy Bypass -File ..\scripts\setup-db.ps1   # asks for the postgres password
npm start                                                          # http://localhost:4000
```

In a second terminal:

```powershell
cd frontend
npm start                                                          # http://localhost:5173
```

## API

| Method | Path           | Result |
|--------|----------------|--------|
| GET    | `/api/health`  | 200 when the database is reachable, otherwise 503 |
| POST   | `/api/contact` | JSON `name`, `email`, `subject`, `message`; 201 on success |

Errors: 400 invalid JSON, 403 origin not allowed, 413 too large, 415 not JSON,
422 invalid fields, 429 rate limited, 500 server error.

## Reading messages

```powershell
cd backend
npm run messages               # list
npm run messages -- read 3     # mark as read
npm run messages -- archive 3
```

To read production messages, set `DATABASE_URL` to the hosted database first.
There is no public endpoint for reading messages.

## Tests

Use a disposable database: the tests empty the messages table.

```powershell
cd backend
$env:TEST_DATABASE_URL = 'postgresql://USER:PASSWORD@localhost:5432/portfolio_test'
npm test
```

## Deployment

Create two Vercel projects from this repository.

| Project | Root directory | Environment variables |
|---------|----------------|-----------------------|
| API     | `backend`      | `DATABASE_URL` (hosted PostgreSQL), `ALLOWED_ORIGINS` (site address) |
| Site    | `frontend`     | `API_URL` (API address) |

Migrations run automatically while Vercel builds the API (`vercel-build` script).
The local database is never used in production.

## Security notes

- Secrets live only in `.env` files (ignored by Git) or host settings.
- All SQL is parameterised; input is validated on the server.
- Only listed origins may call the API from a browser.
- The rate limit is kept per server instance, so it is a basic safeguard, not a
  hard limit on serverless hosting.

## Live chat

Visitors chat through the button on the site. The owner reads and replies at
`/admin`, protected by the `ADMIN_USERNAME` and `ADMIN_PASSWORD` variables on
the API project (password of at least 12 characters). The panel also lists
contact form messages. Messages are stored in `chat_conversations` and
`chat_messages`. Both sides poll for new messages, so no WebSocket server is needed.
There are no push or email notifications: keep the inbox open to see new chats.

## Inbox features

The admin panel at `/admin` works like a direct-message app: likes (double-tap),
"Seen" receipts, an online status shown to visitors while the panel is on screen,
and photo stories that visitors can view for 24 hours. Pictures are resized in
the browser and stored in the database (up to 10 live stories).
