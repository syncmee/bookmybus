# Frontend integration

The source of truth is [FastAPI OpenAPI](../../docs/openapi.json). The browser uses same-origin /api/v1 routes with HTTP-only session cookies. Next rewrites them to API_PROXY_ORIGIN. Writes include X-Requested-With set to BookMyBus.

- Guests can query cities and dated departures. Trip prices arrive in integer paise and times include the India offset.
- Registration submits name, username, email and password. A successful response starts a session. Email sign-in sends the email in the username field.
- The header restores the account through /auth/me. My Trips lists /bookings and links to protected /bookings/{id}/ticket downloads for confirmed bookings.
- The seat picker reads /trips/{id} and /trips/{id}/seats. It refreshes every 15 seconds while selecting and immediately after a conflict. Guest selections can continue through sign-in or registration.
- POST /holds sends the trip, seat numbers and an Idempotency-Key. Repeated attempts for an unchanged selection reuse the key. The API returns the quote in paise and the expiry in Unix seconds.
- GET /holds/{id} restores a hold or its confirmed receipt for the authenticated owner. POST /holds/{id}/release releases an unconfirmed selection. Passenger data stays in React state until submission. Refreshing the page restores the hold, but discards unsaved form edits.
- POST /bookings confirms one lead passenger and both stops. This requires BMB_DEMO_CHECKOUT=true on the local backend. The receipt links to the owner-only PDF. No payment is collected. The in-memory mock mode supports browsing only.
- Social authentication, payment orders and live operator schedules are unavailable. Do not advertise these features.
