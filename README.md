# React BlogSpace

A full-stack React application with a BlogSpace, featuring JWT authentication and MongoDB integration.

## Project Structure

```
react-md-editor/
├── backend/          # Express.js API server
├── frontend/         # React + Vite client
├── package.json      # Root package.json for running both services
└── README.md         # This file
```

## Quick Start

### Install Dependencies

```bash
npm run install-deps
```

This will install dependencies for the root project, backend, and frontend.

### Run Development Environment

```bash
npm run dev
```

This single command will start both:
- **Backend**: Express server with nodemon (usually on port 5000)
- **Frontend**: Vite development server (usually on port 5173)

## Available Scripts

From the root directory:

- `npm run dev` - Start both frontend and backend in development mode
- `npm run start` - Start both frontend and backend in production mode
- `npm run install-deps` - Install dependencies for all projects
- `npm run build` - Build the frontend for production
- `npm test` - Run backend unit and HTTP authorization tests
- `npm run backend` - Start only the backend development server
- `npm run frontend` - Start only the frontend development server

## Individual Project Commands

### Backend (from `/backend` directory)
- `npm run dev` - Start development server with nodemon
- `npm start` - Start production server

### Frontend (from `/frontend` directory)
- `npm run dev` - Start Vite development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build

## Features

- **Frontend**: React with TypeScript, Tailwind CSS, Vite
- **Backend**: Express.js with JWT authentication, MongoDB
- **Editor**: Markdown editing with live preview
- **File System**: Virtual file system for organizing documents
- **Authentication**: JWT-based user authentication

## Development

1. Make sure you have Node.js installed
2. Run `npm run install-deps` to install all dependencies
3. Configure `backend/.env` using `backend/.env.example` (MongoDB URI, access-token secret, and allowed frontend origins)
4. Run `npm run dev` to start both services
5. Open your browser to the frontend URL (typically http://localhost:5173)

The backend and frontend will run simultaneously and reload automatically when you make changes.

## Docker Compose

### Architecture

Compose runs three services on a private bridge network:

- **frontend** builds the Vite app and serves its static output with unprivileged Nginx.
- **backend** runs the Express API as the non-root Node user. Nginx proxies browser `/api` requests to it, keeping API and cookie requests same-origin.
- **mongodb** uses authentication and a named `mongodb_data` volume. The app connects as a database-scoped `readWrite` user; MongoDB has no published host port.

Only the frontend is published to the host (default `http://localhost:8080`). The backend and database are reachable only over the Compose network.

### Prerequisites and environment

- Docker Engine with the Compose v2 plugin.
- A `.env` file at the repository root, created from the placeholder template:

  ```powershell
  Copy-Item .env.example .env
  ```

- Replace every placeholder before starting. Generate a JWT key with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. MongoDB passwords must be at least 32 characters and contain only letters, digits, `_`, or `-`; this restriction allows safe URI use and Mongo initialization. Keep `.env` private and never commit it.
- `ALLOWED_ORIGINS` must contain the exact browser origin(s), including scheme and port but no trailing slash. The example is for local HTTP. For deployment, use the public HTTPS origin and terminate TLS at a trusted reverse proxy. Set `FRONTEND_BIND_ADDRESS=0.0.0.0` only when intentionally publishing the frontend on all host interfaces.

MongoDB's initialization script creates a `readWrite`-only application account on the first startup of an empty data volume. Mongo initialization scripts do not run again for an already-initialized volume; changing Mongo credentials later requires an explicit database-user rotation procedure.

### Build and start

```sh
docker compose up --build -d
docker compose ps
```

Open `http://localhost:8080`. Compose waits for MongoDB and the backend readiness checks before marking dependent services started. The backend `/api/ready` endpoint reports readiness only when MongoDB is connected; `/api/health` is a liveness/status endpoint.

To rebuild after code changes:

```sh
docker compose up --build -d
```

To stop containers without deleting application data:

```sh
docker compose down
```

The named `mongodb_data` volume survives container recreation and `docker compose down`. **Do not use `docker compose down --volumes` unless you intend to permanently delete the database.** Back up MongoDB data before upgrading or changing the deployment.

### Operations and troubleshooting

```sh
docker compose logs -f
docker compose logs -f backend
docker compose ps
docker compose restart backend
```

- If Compose reports a missing variable, create/update `.env` from `.env.example` and replace all placeholders.
- If the backend is unhealthy, inspect `docker compose logs backend mongodb`; confirm the MongoDB service is healthy and the app credentials match the user initialized in the data volume.
- If browser login or refresh fails, verify `ALLOWED_ORIGINS` exactly matches the browser origin. HTTPS deployments must be served over HTTPS so the production refresh cookie can be sent.
- The backend intentionally exits if its initial MongoDB connection fails. Compose restarts it; readiness checks keep the frontend dependency from being considered ready until the backend is connected.
- Database access and migration scripts remain explicit operator tasks. They are not run automatically during image build or container startup.

### Development versus container deployment

`npm run dev` remains the existing local development workflow: Vite on port 5173 and the backend on port 5000, using `backend/.env`. Docker Compose is a production-mode container setup: it builds static frontend assets, serves them with Nginx, runs the API with production dependencies, and starts an authenticated MongoDB service. It does not expose the API or database ports directly to the host.

## Independent Vercel deployments

The frontend and backend are separate Vercel projects. Set each project's **Root Directory** to `frontend` and `backend`, respectively. The frontend's [vercel.json](./frontend/vercel.json) rewrites both `/api` and `/api/*` to `https://wordloom-beryl.vercel.app`; the backend's [vercel.json](./backend/vercel.json) sends requests to its Express function. Keep `VITE_BACKEND_URL` unset or set it to `/api` so browser requests stay on the frontend origin. Docker uses the separate Nginx `/api/` proxy in `frontend/nginx.conf` and is unaffected by the Vercel rewrite.

Configure these backend Vercel environment variables for **Production**:

| Variable | Required value |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string for the production database. Do not use localhost. |
| `JWT_ACCESS_SECRET` | At least 32 random bytes; generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. |
| `ALLOWED_ORIGINS` | Comma-separated, exact browser origins, with scheme and no trailing slash. The current frontend Vercel alias is `https://wordloom-55xd.vercel.app`; include its canonical HTTPS URL and add each preview origin explicitly if preview authentication is needed. |
| `TRUST_PROXY` | `1`, because Vercel sits in front of the Express function. |

Vercel sets `NODE_ENV=production`. `AUTH_COOKIE_SAME_SITE=lax` is the default and is appropriate when frontend requests use the same-origin rewrite; set it explicitly if desired. The refresh cookie is HttpOnly, Secure in production, and scoped to `/api/auth`.

The backend rejects production startup without `ALLOWED_ORIGINS` and refuses localhost MongoDB fallback in production. The API's credentialed CORS middleware accepts only configured origins, and auth POST routes additionally require the matching `Origin` and `X-CSRF-Protection: 1`. Browser requests through the rewrite retain the frontend origin.

To confirm a deployment, check the backend `/api/health` and `/api/ready` endpoints, then check the frontend's `/api/health`. `health` is liveness; `ready` requires a MongoDB connection. Before this PR's rewrite is deployed, the frontend `/api/health` returns 404. The current backend URL returned HTTP 500 during this PR review, so verify its Vercel function logs and required environment variables after deployment. Production environment settings are not changed by this PR.