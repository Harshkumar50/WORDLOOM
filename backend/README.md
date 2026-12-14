# React BlogSpace Backend

A simple Node.js backend with Express, MongoDB, and JWT authentication for the React BlogSpace.

## Setup

1. Install dependencies:
```bash
npm install
```

2. Create a `.env` file with the following variables:
```
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/wordloom
JWT_ACCESS_SECRET=replace-with-at-least-32-random-bytes
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
AUTH_COOKIE_SAME_SITE=lax
NODE_ENV=development
```

Use `127.0.0.1` instead of localhost in local MongoDB connections and avoid localhost-based production API fallbacks in the frontend.
In production, set `ALLOWED_ORIGINS` to the exact HTTPS frontend origins and configure `TRUST_PROXY` only when deployed behind a trusted proxy.

For the independent Vercel deployment, configure `MONGODB_URI`, `JWT_ACCESS_SECRET`, `ALLOWED_ORIGINS`, and `TRUST_PROXY=1` in the backend project's Production environment. The current frontend alias is `https://wordloom-55xd.vercel.app`; use that exact origin in `ALLOWED_ORIGINS` (comma-separated for multiple origins, no trailing slash). Vercel sets `NODE_ENV=production`. The frontend project should leave `VITE_BACKEND_URL` unset or set it to `/api`, with its Vercel rewrite targeting the backend deployment. `AUTH_COOKIE_SAME_SITE=lax` is the default for this same-origin proxy setup. Do not use a localhost MongoDB URI on Vercel.

3. Make sure MongoDB is running on your system

4. Start the server:
```bash
# Development
npm run dev

# Production
npm start
```

## Authentication System

Access tokens are signed with `JWT_ACCESS_SECRET`, expire after 15 minutes, and are held in frontend memory. Refresh tokens are opaque, stored only as hashes in MongoDB, and sent in an HttpOnly cookie.

### How it works:
1. Login/Register returns an access token and user profile; the refresh token is set as an HttpOnly cookie
2. Use access token for API requests in `Authorization: Bearer <token>` header
3. When the access token expires, the frontend submits the refresh cookie and rotates it. Concurrent requests that lose the atomic rotation receive the same replacement token; a stale request gets a retry response and never receives a replacement token. The frontend serializes refreshes across tabs when browser locks are available.
4. Refresh sessions expire after 7 days of inactivity or 30 days absolute; replay of a stale token revokes the session outside the brief concurrency grace
5. Authentication POST requests require an allowed `Origin` and the `X-CSRF-Protection: 1` header

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register a new user
  ```json
  {
    "email": "user@example.com",
    "password": "password123"
  }
  ```
  
- `POST /api/auth/login` - Login user
  ```json
  {
    "email": "user@example.com", 
    "password": "password123"
  }
  ```
  
- `POST /api/auth/refresh` - Get new access token
  - Requires the refresh cookie; rotates it and returns a new access token and user profile
  
- `POST /api/auth/logout` - Revoke the current refresh session and clear its cookie
  
- `POST /api/auth/logout-all` - Logout from all devices (requires auth)

### Files & Folders (requires authentication)
- `GET /api/files` - Get all files and folders
- `POST /api/files/file` - Create a new file
- `POST /api/files/folder` - Create a new folder
- `PUT /api/files/file/:id` - Update a file
- `PUT /api/files/folder/:id` - Update a folder
- `DELETE /api/files/:id` - Delete a file or folder

### Bookmarks (requires authentication)
- `GET /api/bookmarks` - List the current user's saved published posts
- `GET /api/bookmarks/status/:blogId` - Check the current user's saved status
- `POST /api/bookmarks/:blogId` - Save a published post (idempotent)
- `DELETE /api/bookmarks/:blogId` - Remove a saved post

### Reports and administration
- `POST /api/reports/:blogId` - Submit a report for a published post (requires authentication)
- `GET /api/admin/dashboard` - Admin-only platform statistics
- `GET /api/admin/users` and `PATCH /api/admin/users/:id/{role,status}` - Admin-only account management
- `GET /api/admin/blogs` and `PATCH /api/admin/blogs/:id/status` - Admin-only moderation
- `GET /api/admin/reports` and `PATCH /api/admin/reports/:id` - Admin-only report review
- `GET /api/admin/activity` - Admin-only activity history

### Response Formats

**Login/Register Success:**
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "_id": "user_id",
    "email": "user@example.com",
    "role": "USER"
  }
}
```

**Refresh Success:**
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "_id": "user_id",
    "email": "user@example.com",
    "role": "USER"
  }
}
```

**Token Expired Error:**
```json
{
  "error": "Token expired",
  "code": "TOKEN_EXPIRED"
}
```

## Features

- JWT authentication with access/refresh tokens
- HttpOnly refresh cookies with rotation and revocation
- Login/register rate limiting and origin checks for cookie-backed requests
- Secure password hashing with bcrypt
- Nested file/folder structure
- User-specific data isolation
- Recursive folder deletion
- Automatic token cleanup (refresh tokens expire after 7 days)
- Multi-device logout support
- Admin-only user and blog management
- Moderation reports and activity history

## Roles and Admin Provisioning

New accounts receive the `USER` role. Registration does not accept a role, and role assignment is not available through a public API.

Before enabling admin management on an existing database, run the additive backfill (it sets missing roles to `USER` and missing account status to active):

```powershell
$env:MONGODB_URI = "your-database-uri"
npm run backfill-user-access-fields
```

The backfill is additive and does not remove or overwrite existing role/status values.

To grant admin access, first create the account through the normal registration flow, then run this operator-controlled command with an explicit database URI:

```powershell
$env:MONGODB_URI = "your-database-uri"
npm run promote-admin -- admin@example.com
```

The command only promotes an existing account. Keep database credentials restricted to trusted operators.

Legacy refresh JWTs previously stored in user documents are no longer accepted. After deployment, users must sign in again. To remove the obsolete raw refresh-token fields from MongoDB, run this explicit, operator-controlled cleanup with the intended database URI; it does not delete user accounts or content:

```powershell
$env:MONGODB_URI = "your-database-uri"
$env:CONFIRM_LEGACY_TOKEN_REVOCATION = "true"
npm run revoke-legacy-refresh-tokens
```