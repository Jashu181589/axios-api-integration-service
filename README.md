# Axios API Integration Service

A lightweight Node.js (CommonJS) backend service that integrates with an upstream catalog HTTP service using Axios.

## Endpoints

- `GET /health` — Service health check
- `GET /api/catalog` — Retrieve the full catalog from upstream
- `GET /api/catalog/:id` — Retrieve a single catalog item by ID
- `GET /api/catalog/search?q=` — Search catalog items via upstream query parameters

## Configuration

- `PORT` — HTTP server port (default: `3000`)
- `UPSTREAM_BASE_URL` — Upstream catalog base URL (default: `http://127.0.0.1:4000`)
- `UPSTREAM_TIMEOUT_MS` — Axios request timeout in milliseconds (default: `2000`)

## Running

```bash
npm install
npm start
```

## Testing

```bash
npm test
```

Runs unit and integration tests using the built-in Node.js test runner (`node --test`) against a local mock HTTP server.
