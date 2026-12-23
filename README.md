# Slotly

Scheduling links in the spirit of Calendly: event types, weekly hours and date overrides, time zones, buffers, minimum notice, daily limits, booking window, group events, custom questions, conflict checks against your own calendar (secret iCal link), .ics invites, a calendar feed, e-mail confirmations and reminders (Resend), reschedule/cancel links, an embed script (inline or pop-up), **paid events** (the host connects their own Stripe; invitees pay before the time is booked, automatic refunds when the host cancels or the invitee cancels more than 24 h before), and Free / Standard / Teams plans with Stripe.

Zero dependencies (Node 18+). `node server.js`

| Env | What |
|---|---|
| `PUBLIC_URL` | public address, e.g. `https://slotly.shipvolta.com` |
| `DATA_DIR` | where data is kept (use a persistent disk) |
| `RESEND_API_KEY`, `MAIL_FROM` | e-mails through Resend |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Connect Google Calendar: busy times, bookings written into the calendar, Google Meet links. Make an OAuth client (type Web) in Google Cloud, enable the Google Calendar API, redirect URI `https://<your domain>/google/callback` |
| `STRIPE_SECRET_KEY` | paid plans; `CURRENCY`, `STANDARD_PRICE` (10), `TEAMS_PRICE` (16) |

Tests: `DATA_DIR=/tmp/sld PORT=3988 node server.js` then `python3 tools/ui-test.py`. Paid events: `node tools/pay-test.js` (fake Stripe).
