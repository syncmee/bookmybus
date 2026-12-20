# BookMyBus frontend brief for Zuffy

Design the mobile booking journey first. A rider should be able to compare departures, choose seats, understand the total, review the journey and find the ticket again. Start with search results and seat selection. Use those screens to establish the typography, spacing, buttons, forms and feedback shared across the product.

## First review

Show the same example at 360 px and 1280 px. Use a synthetic Delhi → Jaipur overnight trip, two selected seats and an arrival on the following day. Show the results, seat picker, checkout summary and a recovery screen where another rider has taken one seat. Keep the recovery example in a prototype until the backend can return a conflict.

## Build in Next.js

| Priority and legacy references | Design and behavior |
| --- | --- |
| 1 · Search and results · `dashboard.html` | Keep From, To, swap and date editable above results. Preserve the search after submission. Show departure, arrival with day offset in text, duration, bus type and ₹ fare per seat in consistent positions. Offer real sorting by departure or price on the results already returned. Use one **Choose seats** action per departure. Omit unsupported rankings, ratings, amenities and seat counts. Include empty results and clear-filters states. |
| 2 · Seat selection · `passenger_info.html`, `static/js/book.js` | Put the numbered seat map before passenger fields. Use an inline layout with a marked front and aisle, a text legend and accessible buttons. Distinguish available, selected and unavailable by shape or icon as well as color. Start empty. Display selected numbers, count, fare per seat and estimated total together. Disable continuation with zero seats. Label current availability as simulated. |
| 3 · Passenger details and review · same template | Use a single page with clear steps. Keep a side summary on desktop and a compact bottom summary on mobile that never covers inputs. Allow edits without losing form values. Show validation after interaction. The current backend stores one passenger record per booking. Avoid collecting additional passenger records or unused gender data. Submit **Book ticket** once, only after review. If the outcome is unclear, direct the rider to My Trips before retrying. |
| 4 · Confirmation · `ticket_confirmation.html` | Render the PNR, cities, date, times, bus type, passenger, seats and total provided by the booking API. Let riders copy the PNR and open **My Trips**. Remove the unconnected Check Status button. Show confirmation only from the successful server response. Keep booking, payment and email delivery separate. |
| 5 · My Trips · `bookings.html`, `status.html`, `cancellation.html` | Use one shared trip card and one primary navigation entry. Keep all three URLs working. Show scheduled times, PNR and seats. Group trips by date with a distinct Today section. The current date comparison cannot establish On Time or Departed. Confirm cancellation with the exact journey and seats. Explain that cancellation currently removes the record. Do not promise refunds or offer a second destructive Remove action. Keep PDF download out of the UI until the backend enforces ownership and private storage. |
| 6 · Home and authentication · `homepage.html`, `sign-up.html` | Lead with **Find a bus** for signed-in users and **Sign in to search** for guests. Guest search needs backend support. Reduce the carousel, feature and pricing sections. Remove claims of live tracking, payment options and real-time inventory. Give sign-in and registration clear labels and actionable errors. Keep supported provider links. Remove dead settings, reset-password and remember-me controls. |
| 7 · Shared layout and support | Use a shared Next.js layout, navigation, flash messages, trip summary and footer. Replace placeholder links with working destinations or omit them. Keep policy pages readable. Avoid promising contact-message delivery until the handler forwards the message. Remove fixed two-second loading screens. Show progress only while work is pending. |

## Next.js and FastAPI handoff

Zuffy owns the Next.js + TypeScript app in `frontend/`. Use the App Router, shared layouts and client components for seat selection and checkout. Treat the existing Jinja templates as references. Leave the legacy Flask files in place during migration.

The backend team owns FastAPI in `backend/`, including authentication, inventory, pricing, holds, booking, payments and authorization. The proposed API prefix is `/api/v1`. Coordinate request and response models through FastAPI's OpenAPI schema when available. For now, use isolated synthetic fixtures and label unimplemented flows in the handoff.

Keep browser API requests same-origin through a proxy. Keep authenticated responses out of shared caches. Do not put passenger information in URLs or persistent browser storage. Never connect the frontend directly to PostgreSQL, Redis or Kafka.

## Design now, connect later

| Backend signal needed | Rider experience |
| --- | --- |
| Stable trip ID, real inventory and seat layout | Show actual seat counts, sold-out departures and seat-specific availability. |
| Hold ID, authoritative quote and server expiry | Start a countdown only after the server grants the hold. On expiry, retain entered details in the current page and offer to reselect seats. |
| Seat conflict or changed fare | Identify affected seats or show old and new totals. Refresh availability and require explicit acceptance. A failed group request reserves no seats. |
| Payment pending, failed or verified | Show pending with a status refresh, safe retry when permitted, or the confirmed ticket. Never infer success from a redirect. |
| Email delayed, cancellation recorded or refund pending | Keep confirmed tickets accessible during delivery delays. Show cancellation and refund progress only from persisted statuses. |

## Acceptance checks

- Navigate search → results → seats → review → confirmation → My Trips using the keyboard and on a narrow phone. Verify visible focus, labeled controls, readable contrast, error announcements, large tap targets and no horizontal page scrolling.
- Check long city names, overnight arrivals, empty results, invalid dates, zero seats, multiple seats, back/edit, repeated clicks, a signed-out session and an empty trip list. Never display a fabricated success.
- Use synthetic records and stub outbound integrations. Report tested screens separately from prototypes and backend blockers. Do not send real mail, charge cards or cancel existing tickets.
