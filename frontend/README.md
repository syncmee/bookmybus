# BookMyBus frontend

Start the [FastAPI development backend](../backend/README.md) with a disposable seeded database and BMB_SECURE_COOKIE=false for local HTTP. Use Node 22 from this directory.

    npm ci
    npm run dev -- --hostname 127.0.0.1 --port 3000

Open http://127.0.0.1:3000. The proxy targets http://127.0.0.1:8000 by default. For local fixtures set NEXT_PUBLIC_MOCK_MODE=true in .env.local and restart. Mock sessions reset on reload.

## Checks

    npm test
    npm run lint
    npm run build
    npx playwright install chromium
    npm run e2e

Browser tests require the local demo API and create a synthetic account. They start the frontend if needed. See [API integration notes](docs/api-requirements.md).

## Container

Build with `docker build --build-arg API_PROXY_ORIGIN=http://api:8000 -t bookmybus-web .` and run on the same container network as the API. The proxy origin is set at build time. The standalone image listens on port 3000.

Use `GET /health/live` for web probes. It returns HTTP 200 with `ok` and `Cache-Control: no-store` without contacting the API. Only `/api/v1/*` forwards to FastAPI. Keep `/internal/*` and `/metrics` off the web proxy.
