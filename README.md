# Slotly

Scheduling links in the spirit of Calendly: event types, weekly hours and date overrides, time zones, buffers, minimum notice, daily limits, booking window, group events, custom questions, conflict checks against your own calendar (secret iCal link), .ics invites, a calendar feed, e-mail confirmations and reminders (Resend), reschedule/cancel links, an embed script (inline or pop-up), and Free / Standard / Teams plans with Stripe.

Zero dependencies (Node 18+). `node server.js`

| Env | What |
|---|---|
| `PUBLIC_URL` | public address, e.g. `https://slotly.shipvolta.com` |
| `DATA_DIR` | where data is kept (use a persistent disk) |
| `RESEND_API_KEY`, `MAIL_FROM` | e-mails through Resend |
| `STRIPE_SECRET_KEY` | paid plans; `CURRENCY`, `STANDARD_PRICE` (10), `TEAMS_PRICE` (16) |

Tests: `DATA_DIR=/tmp/sld PORT=3988 node server.js` then `python3 tools/ui-test.py`.
