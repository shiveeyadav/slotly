// Slotly — scheduling links like Calendly. Hosts set event types and weekly hours; invitees pick a free time in their own
// time zone; bookings avoid clashes (other bookings + the host's own calendar via an iCal link), with buffers, notice,
// daily limits, group seats, reschedule/cancel links, .ics invites, a calendar feed, e-mails and reminders.
// Zero dependencies: Node 18+. Data in DATA_DIR/db.json.
//
//   PUBLIC_URL          public address (links in e-mails), e.g. https://slotly.shipvolta.com
//   RESEND_API_KEY, MAIL_FROM   e-mails (confirmations, cancellations, reminders) through Resend, e.g. MAIL_FROM="Slotly <bookings@yourdomain.com>"
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET   "Connect Google Calendar" (busy times, bookings written to the calendar, Meet links).
//                       Google Cloud OAuth client (Web), redirect URI <PUBLIC_URL>/google/callback, Calendar API enabled
//   STRIPE_SECRET_KEY   paid plans (Standard / Teams) with Stripe Checkout; CURRENCY (default usd), STANDARD_PRICE, TEAMS_PRICE
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const PORT = process.env.PORT || 3000, DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data'), PUB = path.join(__dirname, 'public');
fs.mkdirSync(DATA_DIR, { recursive: true });
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
// text-message reminders through Twilio (optional): TWILIO_SID (or TWILIO_ACCOUNT_SID), TWILIO_TOKEN (or TWILIO_AUTH_TOKEN) and TWILIO_FROM (or TWILIO_SMS_FROM) (a Twilio number) or TWILIO_MSID (a messaging service)
const TW_SID = process.env.TWILIO_SID || process.env.TWILIO_ACCOUNT_SID || '', TW_TOKEN = process.env.TWILIO_TOKEN || process.env.TWILIO_AUTH_TOKEN || '', TW_FROM = process.env.TWILIO_FROM || process.env.TWILIO_SMS_FROM || '', TW_MSID = process.env.TWILIO_MSID || '', TW_API = process.env.TWILIO_API || 'https://api.twilio.com/2010-04-01/';
const SMS = !!(TW_SID && TW_TOKEN && (TW_FROM || TW_MSID));
async function sms(to, body) { if (!SMS || !/^\+\d{8,15}$/.test(to || '')) return false; try { const r = await fetch(`${TW_API}Accounts/${TW_SID}/Messages.json`, { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(TW_SID + ':' + TW_TOKEN).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ To: to, Body: body.slice(0, 320), ...(TW_MSID ? { MessagingServiceSid: TW_MSID } : { From: TW_FROM }) }), signal: AbortSignal.timeout(15000) }); if (!r.ok) console.error('sms', r.status, (await r.text()).slice(0, 200)); return r.ok; } catch (e) { console.error('sms', e.message); return false; } }
const e164 = v => { const d = String(v || '').replace(/[^\d+]/g, ''); return /^\+\d{8,15}$/.test(d) ? d : /^00\d{8,15}$/.test(d) ? '+' + d.slice(2) : ''; };
const RESEND = process.env.RESEND_API_KEY || '', MAIL_FROM = process.env.MAIL_FROM || 'Slotly <onboarding@resend.dev>';
const G_TOKEN = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token', G_API = process.env.GOOGLE_API || 'https://www.googleapis.com/calendar/v3/', G_AUTH = process.env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_ID = process.env.GOOGLE_CLIENT_ID || '', GOOGLE_SECRET = process.env.GOOGLE_CLIENT_SECRET || ''; // Google Calendar: real two-way sync + Meet links
const STRIPE = process.env.STRIPE_SECRET_KEY || '', CURRENCY = (process.env.CURRENCY || 'usd').toLowerCase();
const PLANS = { free: { name: 'Free', price: 0, events: +(process.env.FREE_EVENTS || 1000) }, standard: { name: 'Standard', price: +(process.env.STANDARD_PRICE || 10), events: 1000 }, teams: { name: 'Teams', price: +(process.env.TEAMS_PRICE || 16), events: 1000 } };
const RESERVED = new Set(['app', 'forgot', 'reset', 'privacy', 'terms', 'google', 'pkg', 'video', 'f', 'poll', 'api', 'login', 'signup', 'plans', 'pricing', 'booking', 'cal', 'embed', 'about', 'help', 'admin', 'static', 'u', 'p', 'settings', 'assets', 'favicon.ico', 'icon.svg', 'manifest.webmanifest', 'style.css', 'app.js', 'book.js', 'embed.js']);

// ---------- storage ----------
const DB_FILE = path.join(DATA_DIR, 'db.json');
let db = { users: {}, sessions: {}, events: {}, schedules: {}, bookings: {}, teams: {}, workflows: {}, forms: {}, polls: {} };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) }; } catch (_) {}
let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db)); fs.renameSync(DB_FILE + '.tmp', DB_FILE); }, 150); };

// write pending changes before a redeploy or restart stops the server
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { try { clearTimeout(saveT); fs.writeFileSync(DB_FILE, JSON.stringify(db)); } catch (_) {} process.exit(0); });
const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
const checkPw = (pw, h) => { const [salt, x] = String(h).split(':'); if (!salt || !x) return false; return crypto.timingSafeEqual(Buffer.from(x, 'hex'), Buffer.from(crypto.scryptSync(pw, salt, 32).toString('hex'), 'hex')); };
const id = (n = 8) => crypto.randomBytes(n).toString('base64url');
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n);
const MIN = 6e4, DAY = 864e5;

// ---------- time zones without libraries ----------
const tzOk = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (_) { return false; } };
const dtfCache = new Map();
function parts(t, tz) { let f = dtfCache.get(tz); if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' }); dtfCache.set(tz, f); }
  const o = {}; for (const p of f.formatToParts(new Date(t))) o[p.type] = p.value; return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second, wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday) }; }
const offset = (t, tz) => { const p = parts(t, tz); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000; };
function zoned(y, m, d, minutes, tz) { const g = Date.UTC(y, m - 1, d, 0, minutes); let t = g - offset(g, tz); const o2 = offset(t, tz); if (o2 !== g - t) t = g - o2; return t; } // local wall time -> UTC ms
const ymd = (t, tz) => { const p = parts(t, tz); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; };
const fmtWhen = (t, tz) => (tz = tz || 'UTC', new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(t)) + ' (' + tz.replace(/_/g, ' ') + ')');

// ---------- the host's own calendar (busy times from an iCal / .ics link) ----------
const icsCache = new Map(); // url -> { at, busy: [[s,e]] }
function unfold(t) { return t.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, ''); }
function icsTime(v, params, fallbackTz) {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/); if (!m) return null; const [, y, mo, d, h, mi, s, z] = m;
  if (!h) return { t: Date.UTC(+y, mo - 1, +d), allDay: true, y: +y, m: +mo, d: +d };
  if (z) return { t: Date.UTC(+y, mo - 1, +d, +h, +mi, +(s || 0)) };
  const tz = (params.match(/TZID=([^;:]+)/) || [])[1]; const zz = tz && tzOk(tz) ? tz : fallbackTz || 'UTC'; return { t: zoned(+y, +mo, +d, +h * 60 + +mi, zz) };
}
function parseIcs(text, hostTz, from, to) {
  const busy = []; for (const ev of unfold(text).split('BEGIN:VEVENT').slice(1)) {
    const body = ev.split('END:VEVENT')[0], line = k => { const m = body.match(new RegExp('^' + k + '([;:][^\\n]*)$', 'm')); if (!m) return null; const i = m[1].indexOf(':'); return { params: m[1].slice(0, i), v: m[1].slice(i + 1).trim() }; };
    if (/^TRANSP:TRANSPARENT/m.test(body) || /^STATUS:CANCELLED/m.test(body)) continue;
    const ds = line('DTSTART'); if (!ds) continue; const s = icsTime(ds.v, ds.params, hostTz); if (!s) continue;
    const de = line('DTEND'); let e = de ? icsTime(de.v, de.params, hostTz) : null; let dur = e ? e.t - s.t : (s.allDay ? DAY : 30 * MIN);
    if (s.allDay) { s.t = zoned(s.y, s.m, s.d, 0, hostTz); dur = e && e.allDay ? Math.round((e.t - Date.UTC(s.y, s.m - 1, s.d)) / DAY) * DAY : DAY; }
    const ex = new Set([...body.matchAll(/^EXDATE[^:]*:(.+)$/gm)].flatMap(m => m[1].split(',')).map(v => { const x = icsTime(v.trim(), '', hostTz); return x && x.t; }));
    const rr = line('RRULE');
    if (!rr) { if (s.t < to && s.t + dur > from) busy.push([s.t, s.t + dur]); continue; }
    const R = Object.fromEntries(rr.v.split(';').map(x => x.split('='))), freq = R.FREQ, iv = +(R.INTERVAL || 1), until = R.UNTIL ? (icsTime(R.UNTIL, '', hostTz) || {}).t : Infinity, count = +(R.COUNT || 0);
    const days = R.BYDAY ? R.BYDAY.split(',').map(d => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(d.slice(-2))) : null;
    if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) continue;
    const sp = parts(s.t, hostTz), minutes = sp.h * 60 + sp.mi; let n = 0;
    for (let k = 0; k < 800; k++) { // walk day by day (enough for a 2-month window), in the host's zone
      const day = new Date(Date.UTC(sp.y, sp.m - 1, sp.d + k)), Y = day.getUTCFullYear(), M = day.getUTCMonth() + 1, D = day.getUTCDate(), wd = day.getUTCDay(), weeks = Math.floor(k / 7);
      let hit = false; if (freq === 'DAILY') hit = k % iv === 0; else if (freq === 'WEEKLY') hit = (days ? days.includes(wd) : wd === sp.wd) && Math.floor((k + sp.wd) / 7) % iv === 0;
      else if (freq === 'MONTHLY') hit = D === sp.d && ((Y - sp.y) * 12 + M - sp.m) % iv === 0; else hit = D === sp.d && M === sp.m;
      void weeks; if (!hit) continue; const t = zoned(Y, M, D, minutes, hostTz); if (t > until || t > to) break; n++; if (count && n > count) break;
      if (!ex.has(t) && t + dur > from) busy.push([t, t + dur]);
    }
  }
  return busy;
}
// ---------- Google Calendar (like Calendly): busy times from the host's calendars, meetings written into it with a Meet link ----------
const GSCOPE = 'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy';
async function gToken(u) { const g = u.google; if (!g || !g.refresh) return null; if (g.access && g.exp > Date.now() + 60e3) return g.access;
  const r = await fetch(G_TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: GOOGLE_ID, client_secret: GOOGLE_SECRET, refresh_token: g.refresh, grant_type: 'refresh_token' }), signal: AbortSignal.timeout(8000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) { if (j.error === 'invalid_grant') { g.error = 'Google access was removed. Connect your calendar again.'; g.refresh = ''; save(); } return null; }
  g.access = j.access_token; g.exp = Date.now() + (j.expires_in || 3600) * 1000; g.error = ''; save(); return g.access; }
async function gApi(u, method, p, body) { const t = await gToken(u); if (!t) return null;
  const r = await fetch(G_API + p, { method, headers: { Authorization: 'Bearer ' + t, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000) });
  if (r.status === 204) return {}; const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && j.error.message) || 'Google Calendar error ' + r.status); return j; }
const gBusyCache = new Map(); // user -> { at, from, to, busy }
async function googleBusy(u, from, to) {
  if (!GOOGLE_ID || !u.google || !u.google.refresh) return []; const c = gBusyCache.get(u.name);
  if (c && Date.now() - c.at < 3 * MIN && c.from <= from && c.to >= to) return c.busy;
  try { const lo = Math.min(from, Date.now() - DAY), hi = Math.max(to, Date.now() + 70 * DAY), cals = (u.google.check && u.google.check.length ? u.google.check : ['primary']).map(id => ({ id }));
    const j = await gApi(u, 'POST', 'freeBusy', { timeMin: new Date(lo).toISOString(), timeMax: new Date(hi).toISOString(), items: cals }); if (!j) return c ? c.busy : [];
    const busy = Object.values(j.calendars || {}).flatMap(x => (x.busy || []).map(b => [Date.parse(b.start), Date.parse(b.end)]));
    gBusyCache.set(u.name, { at: Date.now(), from: lo, to: hi, busy }); return busy;
  } catch (e) { console.error('google busy', u.name, e.message); return c ? c.busy : []; } }
// Zoom and Microsoft Teams: the host connects their account once; every booking gets its own meeting link.
const VIDEO = {
  zoom: { name: 'Zoom', id: process.env.ZOOM_CLIENT_ID || '', secret: process.env.ZOOM_CLIENT_SECRET || '', auth: process.env.ZOOM_AUTH_URL || 'https://zoom.us/oauth/authorize', token: process.env.ZOOM_TOKEN_URL || 'https://zoom.us/oauth/token', api: process.env.ZOOM_API || 'https://api.zoom.us/v2/', scope: '' },
  teams: { name: 'Microsoft Teams', id: process.env.MS_CLIENT_ID || '', secret: process.env.MS_CLIENT_SECRET || '', auth: process.env.MS_AUTH_URL || 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: process.env.MS_TOKEN_URL || 'https://login.microsoftonline.com/common/oauth2/v2.0/token', api: process.env.MS_API || 'https://graph.microsoft.com/v1.0/', scope: 'offline_access User.Read OnlineMeetings.ReadWrite' } };
async function vTokenCall(pv, form) { const P = VIDEO[pv], zoom = pv === 'zoom';
  const r = await fetch(P.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(zoom ? { Authorization: 'Basic ' + Buffer.from(P.id + ':' + P.secret).toString('base64') } : {}) },
    body: new URLSearchParams(zoom ? form : { ...form, client_id: P.id, client_secret: P.secret, scope: P.scope }), signal: AbortSignal.timeout(10000) });
  return r.json().catch(() => ({})); }
async function vToken(u, pv) { const c = (u.video || {})[pv]; if (!c || !c.refresh) return null; if (c.access && c.exp > Date.now() + 60e3) return c.access;
  const j = await vTokenCall(pv, { grant_type: 'refresh_token', refresh_token: c.refresh }); if (!j.access_token) { c.error = `${VIDEO[pv].name} access was removed. Connect it again.`; c.access = ''; save(); return null; }
  c.access = j.access_token; c.exp = Date.now() + (j.expires_in || 3600) * 1000; if (j.refresh_token) c.refresh = j.refresh_token; c.error = ''; save(); return c.access; }
async function vApi(u, pv, method, path, data, tok) { const t = tok || await vToken(u, pv); if (!t) throw new Error('not connected');
  const r = await fetch(VIDEO[pv].api + path, { method, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(10000) });
  if (method === 'DELETE') return null; const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || (j.error && j.error.message) || 'HTTP ' + r.status); return j; }
const videoOn = (u, pv) => !!(VIDEO[pv] && VIDEO[pv].id && u && u.video && u.video[pv] && u.video[pv].refresh);
async function videoAdd(b) { const ev = db.events[b.event], u = db.users[b.owner]; if (!ev || !u || b.video) return; const L = ev.location || {}, pv = L.type;
  if (!VIDEO[pv] || L.value || !videoOn(u, pv)) return;
  try { const topic = `${ev.title} with ${b.invitee.name}`.slice(0, 190);
    if (pv === 'zoom') { const j = await vApi(u, 'zoom', 'POST', 'users/me/meetings', { topic, type: 2, start_time: new Date(b.start).toISOString().replace(/\.\d{3}Z$/, 'Z'), duration: Math.round((b.end - b.start) / MIN), timezone: 'UTC', settings: { join_before_host: true, waiting_room: false } });
      b.video = { provider: 'zoom', url: j.join_url, id: String(j.id) }; }
    else { const j = await vApi(u, 'teams', 'POST', 'me/onlineMeetings', { subject: topic, startDateTime: new Date(b.start).toISOString(), endDateTime: new Date(b.end).toISOString() }); b.video = { provider: 'teams', url: j.joinWebUrl, id: j.id }; }
    if (u.video[pv].error) u.video[pv].error = ''; save(); } catch (e) { console.error('video add', pv, b.id, e.message); u.video[pv].error = pv === 'teams' && /personal|MSA|not supported|Forbidden|403/i.test(e.message) ? 'Teams meetings need a Microsoft 365 work or school account. Personal Outlook or Hotmail accounts cannot make Teams links.' : `The last ${VIDEO[pv].name} link could not be made: ${e.message}`; save(); } }
async function videoRemove(b) { const u = b.video && db.users[b.owner]; if (!u) return;
  try { await vApi(u, b.video.provider, 'DELETE', b.video.provider === 'zoom' ? 'meetings/' + encodeURIComponent(b.video.id) : 'me/onlineMeetings/' + encodeURIComponent(b.video.id)); } catch (e) { console.error('video remove', b.id, e.message); } }
// Meeting packages (like Calendly's): sell a bundle of sessions of one event type; the buyer books them one by one.
db.packages = db.packages || {}; db.pkgBuys = db.pkgBuys || {};
function creditBack(bk) { if (!bk.credit || bk.creditBack) return; const pb = db.pkgBuys[bk.credit]; if (pb) { pb.left = Math.min(pb.sessions, pb.left + 1); bk.creditBack = true; } }
const pkgUrl = (req, pk) => base(req) + '/pkg/' + pk.id;
function pkgOut(pk, req) { const ev = db.events[pk.event] || {}, buys = Object.values(db.pkgBuys).filter(x => x.pkg === pk.id && x.status === 'paid');
  return { id: pk.id, title: pk.title, description: pk.description || '', event: pk.event, eventTitle: ev.title || '(deleted event)', sessions: pk.sessions, price: pk.price, currency: pk.currency, days: pk.days, active: pk.active !== false, sold: buys.length, used: buys.reduce((a, x) => a + x.sessions - x.left, 0), url: pkgUrl(req, pk) }; }
function buyOut(pb, req) { const pk = db.packages[pb.pkg] || {}, ev = db.events[pk.event] || {}, u = db.users[pk.owner] || {};
  return { id: pb.id, name: pb.name, email: pb.email, status: pb.status, sessions: pb.sessions, left: pb.left, expires: pb.expires || null, created: pb.created,
    package: { id: pk.id, title: pk.title, event: ev.title || '', duration: ev.duration || 0, host: u.display || u.name || '' },
    useUrl: ev.slug ? `${base(req)}/${pk.owner}/${ev.slug}?pass=${pb.id}&pt=${pb.token}` : '', page: `${base(req)}/pkg/${pk.id}?b=${pb.id}&t=${pb.token}`,
    bookings: (pb.bookings || []).map(id => db.bookings[id]).filter(Boolean).map(x => ({ start: x.start, status: x.status, manage: x.manage })) }; }
function cleanPkg(b, me) { const ev = db.events[b.event]; if (!ev || ev.owner !== me.name || (ev.kind && ev.kind !== 'solo')) return { error: 'Pick one of your own event types.' };
  const title = clean(b.title, 100); if (!title) return { error: 'Give the package a name.' };
  const sessions = Math.round(+b.sessions); if (!(sessions >= 1 && sessions <= 50)) return { error: 'A package has 1 to 50 sessions.' };
  const price = Math.round((+b.price || 0) * 100) / 100; if (price < 0 || price > 100000) return { error: 'That price does not look right.' };
  if (price > 0 && planOf(me) === 'free') return { error: 'Selling paid packages is part of the Standard plan.', code: 402 };
  if (price > 0 && !me.stripeKey) return { error: 'Connect Stripe first (Calendar & integrations → Take payments).' };
  const days = Math.round(+b.days || 0); if (days && (days < 7 || days > 730)) return { error: 'Packages last 7 to 730 days, or 0 for no end date.' };
  return { v: { title, description: clean(b.description, 1000), event: ev.id, sessions, price, currency: CUR.includes(String(b.currency || '').toLowerCase()) ? String(b.currency).toLowerCase() : (ev.currency || 'usd'), days } }; }
function sendPackage(pb, req) { const o = buyOut(pb, req); mail(pb.email, `Your package: ${o.package.title}`, card(`You have ${o.left} session${o.left === 1 ? '' : 's'} to book`, [['Package', o.package.title], ['Meeting', `${o.package.event} with ${o.package.host}`], ['Sessions', `${o.left} of ${o.sessions}`], ...(o.expires ? [['Use by', new Date(o.expires).toUTCString().slice(0, 16)]] : [])], ['Book a session', o.useUrl])); }
async function gcalAdd(b) { // the meeting goes into the host's Google Calendar; a Meet link is made when the event uses Google Meet
  const ev = db.events[b.event], u = db.users[b.owner]; if (!GOOGLE_ID || !ev || !u || !u.google || !u.google.refresh || b.gEvent) return;
  const meet = (ev.location || {}).type === 'meet' && !(ev.location || {}).value;
  try { const j = await gApi(u, 'POST', 'calendars/primary/events?conferenceDataVersion=1&sendUpdates=none', {
      summary: `${ev.title} with ${b.invitee.name}`, description: [b.invitee.notes ? 'Notes: ' + b.invitee.notes : '', ...Object.entries(b.invitee.answers || {}).map(([q, a]) => q + ': ' + a), 'Booked with Slotly'].filter(Boolean).join('\n'),
      start: { dateTime: new Date(b.start).toISOString() }, end: { dateTime: new Date(b.end).toISOString() },
      attendees: [{ email: b.invitee.email, displayName: b.invitee.name }, ...(b.invitee.guests || []).map(email => ({ email }))],
      location: meet ? undefined : (locText(ev, b) || undefined),
      ...(meet ? { conferenceData: { createRequest: { requestId: b.id, conferenceSolutionKey: { type: 'hangoutsMeet' } } } } : {}) });
    if (j) { b.gEvent = j.id; const link = j.hangoutLink || ((j.conferenceData || {}).entryPoints || []).find(x => x.entryPointType === 'video')?.uri; if (link) b.meet = link; gBusyCache.delete(u.name); save(); }
  } catch (e) { console.error('google add', b.id, e.message); } }
async function gcalRemove(b) { const u = db.users[b.owner]; if (!GOOGLE_ID || !b.gEvent || !u || !u.google) return;
  try { await gApi(u, 'DELETE', 'calendars/primary/events/' + encodeURIComponent(b.gEvent) + '?sendUpdates=none'); gBusyCache.delete(u.name); } catch (e) { console.error('google remove', b.id, e.message); } }
async function hostBusy(u, from, to) {
  const g = await googleBusy(u, from, to);
  if (!u.ics) return g; const c = icsCache.get(u.ics);
  if (!c || Date.now() - c.at > 10 * MIN) {
    try { const r = await fetch(u.ics.replace(/^webcal:/, 'https:'), { signal: AbortSignal.timeout(8000) }); const t = await r.text(); if (!r.ok || !/BEGIN:VCALENDAR/.test(t)) throw new Error('not a calendar');
      icsCache.set(u.ics, { at: Date.now(), text: t.slice(0, 3e6) }); u.icsError = null; } catch (e) { u.icsError = 'Could not read your calendar link'; if (!c) return []; }
  }
  const e = icsCache.get(u.ics); return e ? parseIcs(e.text, u.tz || 'UTC', from, to).concat(g) : g;
}

// ---------- availability ----------
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const defaultRules = () => ({ sun: [], mon: [[540, 1020]], tue: [[540, 1020]], wed: [[540, 1020]], thu: [[540, 1020]], fri: [[540, 1020]], sat: [] });
function intervalsFor(sch, Y, M, D) { const key = `${Y}-${String(M).padStart(2, '0')}-${String(D).padStart(2, '0')}`; if (sch.overrides && sch.overrides[key]) return sch.overrides[key]; return sch.rules[DAYS[new Date(Date.UTC(Y, M - 1, D)).getUTCDay()]] || []; }
// team events: who can host, and the free times of the whole team
const teamOf = owner => db.teams[owner] || null;
const teamHosts = ev => { if (!ev.kind || ev.kind === 'solo') return [ev.owner]; const t = teamOf(ev.owner), ok = new Set([ev.owner, ...Object.entries((t && t.members) || {}).filter(([, st]) => st === 'active').map(([n]) => n)]);
  const hs = (ev.hosts && ev.hosts.length ? ev.hosts : [...ok]).filter(n => ok.has(n) && db.users[n]); return hs.length ? hs : [ev.owner]; };
async function slotsAll(ev, from, to, exclude) {
  const hs = teamHosts(ev); if (hs.length === 1 && (!ev.kind || ev.kind === 'solo')) return slots(ev, from, to, exclude);
  const per = await Promise.all(hs.map(hn => slots(ev, from, to, exclude, hn)));
  if (ev.kind === 'collective') { const [first, ...rest] = per; const sets = rest.map(x => new Set(x)); return first.filter(t => sets.every(st => st.has(t))); }
  return [...new Set(per.flat())].sort((a, b) => a - b);
}
async function pickHost(ev, start, exclude) { // round robin: among the hosts free at that time, the one with the fewest meetings of this event lately
  const hs = teamHosts(ev), free = []; for (const hn of hs) if ((await slots(ev, start - 1, start + 1, exclude, hn)).includes(start)) free.push(hn); if (!free.length) return null;
  const since = Date.now() - 30 * DAY, load = hn => Object.values(db.bookings).filter(b => b.event === ev.id && b.owner === hn && b.status === 'confirmed' && b.created > since).length;
  const last = hn => Math.max(0, ...Object.values(db.bookings).filter(b => b.event === ev.id && b.owner === hn).map(b => b.created));
  return free.sort((a, b) => load(a) - load(b) || last(a) - last(b))[0];
}
async function slots(ev, from, to, exclude, hostName) {
  const host = hostName || ev.owner, u = db.users[host], sch = (host === ev.owner && db.schedules[ev.schedule]) || Object.values(db.schedules).find(s => s.owner === host); if (!u || !sch) return [];
  const tz = sch.tz || u.tz || 'UTC', dur = ev.duration * MIN, inc = (ev.increment || ev.duration || 30) * MIN, now = Date.now();
  const lo = Math.max(from, now + (ev.notice || 0) * MIN), hi = Math.min(to, now + (ev.window || 60) * DAY); if (hi <= lo) return [];
  const mine = Object.values(db.bookings).filter(b => (b.owner === host || (b.cohosts || []).includes(host)) && b.id !== exclude && (b.status === 'confirmed' || (b.status === 'pending' && b.holdUntil > now)) && b.end > lo - DAY && b.start < hi + DAY);
  const busy = mine.filter(b => b.event !== ev.id || (ev.seats || 1) <= 1).map(b => { const e = db.events[b.event] || {}; return [b.start - (e.bufBefore || 0) * MIN, b.end + (e.bufAfter || 0) * MIN]; }).concat(await hostBusy(u, lo - DAY, hi + DAY));
  const perDay = {}; mine.filter(b => b.event === ev.id).forEach(b => { const k = ymd(b.start, tz); perDay[k] = (perDay[k] || 0) + 1; });
  const out = [], start = parts(lo - DAY, tz);
  for (let k = 0; k < 400; k++) { const day = new Date(Date.UTC(start.y, start.m - 1, start.d + k)), Y = day.getUTCFullYear(), M = day.getUTCMonth() + 1, D = day.getUTCDate();
    if (zoned(Y, M, D, 0, tz) > hi) break; const key = `${Y}-${String(M).padStart(2, '0')}-${String(D).padStart(2, '0')}`; if (ev.maxPerDay && (perDay[key] || 0) >= ev.maxPerDay) continue;
    for (const [a, b] of intervalsFor(sch, Y, M, D)) for (let mm = a; mm + ev.duration <= b; mm += inc / MIN) {
      const s = zoned(Y, M, D, mm, tz), e = s + dur; if (s < lo || s > hi) continue;
      const s0 = s - (ev.bufBefore || 0) * MIN, e0 = e + (ev.bufAfter || 0) * MIN; if (busy.some(([x, y]) => x < e0 && y > s0)) continue;
      if ((ev.seats || 1) > 1) { const taken = mine.filter(q => q.event === ev.id && q.start === s).length; if (taken >= ev.seats) continue; }
      out.push(s);
    } }
  return [...new Set(out)].sort((a, b) => a - b);
}

// ---------- invites, e-mail ----------
const base = req => PUBLIC_URL || (req ? `${(req.headers['x-forwarded-proto'] || 'http').split(',')[0]}://${req.headers['x-forwarded-host'] || req.headers.host}` : '');
const icsEsc = s => String(s || '').replace(/[\\;,]/g, c => '\\' + c).replace(/\n/g, '\\n');
const icsDate = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function locText(ev, b) { const l = ev.location || {}; if (b && b.video && b.video.url) return (b.video.provider === 'zoom' ? 'Zoom: ' : 'Microsoft Teams: ') + b.video.url; if (b && b.meet) return 'Google Meet: ' + b.meet; return l.type === 'phone' ? (l.value ? 'Phone: ' + l.value : 'Phone call: ' + ((b && b.invitee.phone) || 'the host will call you')) : l.type === 'ask' ? (b && b.invitee.location) || '' : l.value || ({ zoom: 'Zoom (link to follow)', teams: 'Microsoft Teams (link to follow)', meet: 'Google Meet (the host will send the link)', inperson: 'In person' }[l.type] || ''); }
function ics(bs, method = 'REQUEST', name = 'Slotly') {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Slotly//EN', 'CALSCALE:GREGORIAN', 'METHOD:' + method, 'X-WR-CALNAME:' + icsEsc(name), ...bs.flatMap(b => { const ev = db.events[b.event] || {}, h = db.users[b.owner] || {};
    return ['BEGIN:VEVENT', 'UID:' + b.id + '@slotly', 'DTSTAMP:' + icsDate(b.created || Date.now()), 'DTSTART:' + icsDate(b.start), 'DTEND:' + icsDate(b.end), 'SUMMARY:' + icsEsc(`${ev.title || 'Meeting'}: ${h.display || h.name} & ${b.invitee.name}`),
      'DESCRIPTION:' + icsEsc((ev.description ? ev.description + '\n\n' : '') + (b.invitee.notes ? 'Notes: ' + b.invitee.notes + '\n' : '') + (b.manage ? 'Reschedule or cancel: ' + b.manage : '')), 'LOCATION:' + icsEsc(locText(ev, b)),
      'ORGANIZER;CN=' + icsEsc(h.display || h.name) + ':mailto:' + (h.email || 'no-reply@slotly.app'), 'ATTENDEE;CN=' + icsEsc(b.invitee.name) + ';RSVP=TRUE:mailto:' + b.invitee.email, ...(b.invitee.guests || []).map(g => 'ATTENDEE;RSVP=TRUE:mailto:' + g), 'STATUS:' + (b.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'), 'SEQUENCE:' + (b.seq || 0), 'END:VEVENT']; }), 'END:VCALENDAR'].join('\r\n');
}
async function mail(to, subject, html, attach) {
  if (!RESEND || !to) return false;
  try { const r = await fetch(process.env.RESEND_API || 'https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + RESEND, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, html, ...(attach ? { attachments: [{ filename: 'invite.ics', content: Buffer.from(attach).toString('base64') }] } : {}) }) }); return r.ok; } catch (_) { return false; }
}
const h = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function card(title, rows, btn) { return `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#14161f"><h2 style="margin:0 0 16px">${h(title)}</h2><table style="border-collapse:collapse;width:100%">${rows.map(([k, v]) => `<tr><td style="padding:6px 0;color:#6a6f80;width:110px;vertical-align:top">${h(k)}</td><td style="padding:6px 0">${h(v)}</td></tr>`).join('')}</table>${btn ? `<p style="margin-top:20px"><a href="${h(btn[1])}" style="background:#0b6e4f;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none">${h(btn[0])}</a></p>` : ''}<p style="color:#9aa0ad;font-size:12px;margin-top:28px">Sent by Slotly</p></div>`; }
// Webhooks (like Calendly's): the host adds URLs; Slotly POSTs JSON when someone books, cancels or is marked a no-show.
// Signed: header Slotly-Signature "t=<unix>,v1=<hex HMAC-SHA256(secret, t + '.' + body)>".
const HOOK_EVENTS = ['invitee.created', 'invitee.canceled', 'invitee.no_show'];
const privateIp = a => /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|::$|f[cd]|fe80|::ffff:(127|10|192\.168|169\.254)\.)/i.test(a);
async function hookUrlOk(v) {
  let u; try { u = new URL(v); } catch (e) { return 'That address does not look right.'; }
  if (!/^https?:$/.test(u.protocol)) return 'The address must start with https://';
  if (process.env.ALLOW_PRIVATE_HOOKS === '1') return '';
  if (u.protocol !== 'https:') return 'Use an https:// address.';
  try { const all = await require('dns').promises.lookup(u.hostname, { all: true }); if (!all.length || all.some(x => privateIp(x.address))) return 'That address points to a private network.'; } catch (e) { return 'We could not find that website.'; }
  return '';
}
function hookBody(b, type) {
  const ev = db.events[b.event] || (b.poll && db.polls && db.polls[b.poll] ? { title: db.polls[b.poll].title } : {}), u = db.users[b.owner] || {};
  return { event: type, created_at: new Date().toISOString(), payload: { booking_id: b.id, status: b.status, event_type: { title: ev.title || '', slug: ev.slug || '', duration: ev.duration || Math.round((b.end - b.start) / MIN) }, start_time: new Date(b.start).toISOString(), end_time: new Date(b.end).toISOString(),
    host: { name: u.display || u.name || b.owner, email: u.email || '' }, invitee: { name: b.invitee.name, email: b.invitee.email, timezone: b.invitee.tz || '', phone: b.invitee.phone || '', notes: b.invitee.notes || '', answers: b.invitee.answers || [], guests: b.invitee.guests || [] },
    location: (db.events[b.event] && locText(db.events[b.event], b)) || '', manage_url: b.manage || '', rescheduled: !!b.rescheduledFrom, cancel_reason: b.reason || '', canceled_by: b.cancelledBy || '', no_show: !!b.noShow, paid: !!b.paid } };
}
async function postHook(h, body) {
  const raw = JSON.stringify(body), t = Math.floor(Date.now() / 1000), sig = crypto.createHmac('sha256', h.secret).update(t + '.' + raw).digest('hex');
  const bad = await hookUrlOk(h.url); if (bad) { h.last = { at: Date.now(), ok: false, status: bad }; return h.last; }
  try { const r = await fetch(h.url, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Slotly-Webhooks', 'Slotly-Signature': `t=${t},v1=${sig}` }, body: raw, signal: AbortSignal.timeout(8000) });
    h.last = { at: Date.now(), ok: r.ok, status: 'HTTP ' + r.status }; } catch (e) { h.last = { at: Date.now(), ok: false, status: 'Could not reach it' }; }
  save(); return h.last;
}
function fireHooks(b, type) { const owners = [b.owner, ...(b.cohosts || [])]; for (const n of owners) for (const h of (db.users[n] && db.users[n].hooks) || []) if (h.events.includes(type)) postHook(h, hookBody(b, type)); }
const hookOut = h => ({ id: h.id, url: h.url, events: h.events, secret: h.secret, last: h.last || null });
function notifyBooked(b, req, kind = 'new') { const old = b.rescheduledFrom && db.bookings[b.rescheduledFrom]; if (old) { gcalRemove(old); videoRemove(old); }
  videoAdd(b).then(() => { fireHooks(b, 'invitee.created'); return gcalAdd(b); }).finally(() => sendBooked(b, req, kind)); }
function sendBooked(b, req, kind) {
  const ev = db.events[b.event], u = db.users[b.owner]; if (!ev || !u) return; const inv = ics([b], 'REQUEST', ev.title);
  const rows = tz => [['What', ev.title], ['When', fmtWhen(b.start, tz)], ['Who', `${u.display || u.name} and ${b.invitee.name}`], ['Where', locText(ev, b) || '—'], ...(b.invitee.guests && b.invitee.guests.length ? [['Guests', b.invitee.guests.join(', ')]] : []), ...(b.invitee.notes ? [['Notes', b.invitee.notes]] : [])];
  for (const g of b.invitee.guests || []) mail(g, `${kind === 'rescheduled' ? 'Updated' : 'Invitation'}: ${ev.title} with ${u.display || u.name}`, card(`${b.invitee.name} added you to a meeting`, rows(b.invitee.tz || u.tz)), inv);
  mail(b.invitee.email, `${kind === 'rescheduled' ? 'Updated' : 'Confirmed'}: ${ev.title} with ${u.display || u.name}`, card(kind === 'rescheduled' ? 'Your meeting has a new time' : 'You are scheduled', rows(b.invitee.tz || u.tz), ['Reschedule or cancel', b.manage]), inv);
  if (u.email && u.notify !== false) mail(u.email, `${kind === 'rescheduled' ? 'Rescheduled' : 'New event'}: ${b.invitee.name} — ${ev.title}`, card(kind === 'rescheduled' ? 'A meeting was rescheduled' : 'New meeting booked', [...rows(u.tz), ['Email', b.invitee.email], ...Object.entries(b.invitee.answers || {}).map(([k, v]) => [k, v])], ['Open Slotly', base(req) + '/app']), inv);
}
function notifyCancelled(b, by, req) { gcalRemove(b); videoRemove(b); fireHooks(b, 'invitee.canceled');
  const ev = db.events[b.event] || {}, u = db.users[b.owner] || {}, inv = ics([b], 'CANCEL', ev.title);
  const rows = tz => [['What', ev.title], ['When', fmtWhen(b.start, tz)], ['Cancelled by', by === 'host' ? (u.display || u.name) : b.invitee.name], ...(b.reason ? [['Reason', b.reason]] : [])];
  for (const g of b.invitee.guests || []) mail(g, `Cancelled: ${ev.title} with ${u.display || u.name}`, card('This meeting was cancelled', rows(b.invitee.tz || u.tz)), inv);
  mail(b.invitee.email, `Cancelled: ${ev.title} with ${u.display || u.name}`, card('This meeting was cancelled', rows(b.invitee.tz || u.tz), [`Book another time`, base(req) + '/' + u.name + '/' + ev.slug]), inv);
  if (u.email && u.notify !== false) mail(u.email, `Cancelled: ${b.invitee.name} — ${ev.title}`, card('A meeting was cancelled', rows(u.tz)), inv);
}
function fill(tpl, b) { const ev = db.events[b.event] || {}, u = db.users[b.owner] || {}, tz = b.invitee.tz || u.tz || 'UTC';
  const v = { invitee_name: b.invitee.name, invitee_first: b.invitee.name.split(' ')[0], invitee_email: b.invitee.email, event: ev.title || 'Meeting', host: u.display || u.name, time: fmtWhen(b.start, tz), host_time: fmtWhen(b.start, u.tz || 'UTC'), location: locText(ev, b) || '', manage_link: b.manage || '', book_again: (PUBLIC_URL || '') + '/' + (ev.owner || u.name) + '/' + (ev.slug || '') };
  return String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (x, k) => (k in v ? v[k] : x)); }
function runWorkflow(w, b) { const u = db.users[b.owner] || {}, to = w.to === 'host' ? u.email : b.invitee.email; if (!to) return; b.wf = b.wf || {}; if (b.wf[w.id]) return; b.wf[w.id] = Date.now(); w.sent = (w.sent || 0) + 1;
  mail(to, fill(w.subject, b), `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#14161f;line-height:1.55">${h(fill(w.body, b)).replace(/\n/g, '<br>')}</div>`); }
const flowsFor = (b, when) => Object.values(db.workflows).filter(w => w.active !== false && w.when === when && (w.owner === b.owner || w.owner === (db.events[b.event] || {}).owner) && (!w.events.length || w.events.includes(b.event)) && planOf(db.users[w.owner]) !== 'free');
setInterval(() => { // workflows: e-mails X minutes before / after meetings
  const now = Date.now(); let ch = false;
  for (const b of Object.values(db.bookings)) { if (b.status !== 'confirmed') continue;
    for (const w of flowsFor(b, 'before')) if (!(b.wf || {})[w.id] && b.start > now && b.start - now <= w.minutes * MIN) { runWorkflow(w, b); ch = true; }
    for (const w of flowsFor(b, 'after')) if (!(b.wf || {})[w.id] && b.end + w.minutes * MIN <= now && now - b.end < 2 * DAY && !b.noShow) { runWorkflow(w, b); ch = true; } }
  if (ch) save();
}, 60000).unref();
setInterval(() => { // reminders 24 h and 1 h before (Standard and Teams), and expired payment holds
  const now = Date.now(); let ch = false;
  for (const b of Object.values(db.bookings)) {
    if (b.status === 'pending' && b.holdUntil < now) { b.status = 'expired'; ch = true; continue; }
    if (b.status !== 'confirmed' || b.start < now) continue; const u = db.users[b.owner], ev = db.events[b.event]; if (!u || !ev || planOf(u) === 'free' || ev.reminders === false) continue;
    if (ev.sms && b.invitee.smsOk && SMS) for (const [k, ms] of [['s24', DAY], ['s1', 60 * MIN]]) if (!b[k] && b.start - now <= ms && b.start - now > ms - 30 * MIN) { b[k] = true; ch = true;
      sms(e164(b.invitee.phone), `Reminder: ${ev.title} with ${u.display || u.name} ${k === 's1' ? 'in 1 hour' : 'tomorrow'}, ${fmtWhen(b.start, b.invitee.tz || u.tz)}.${locText(ev, b) ? ' ' + locText(ev, b).slice(0, 120) + '.' : ''} ${b.manage ? 'Change or cancel: ' + b.manage : ''}`); }
    for (const [k, ms] of [['r24', DAY], ['r1', 60 * MIN]]) if (!b[k] && b.start - now <= ms && b.start - now > ms - 30 * MIN) { b[k] = true; ch = true; mail(b.invitee.email, `Reminder: ${ev.title} ${k === 'r1' ? 'in 1 hour' : 'tomorrow'}`, card('Reminder', [['What', ev.title], ['When', fmtWhen(b.start, b.invitee.tz || u.tz)], ['Where', locText(ev, b) || '—']], ['Reschedule or cancel', b.manage])); }
  }
  if (ch) save();
}, 60000).unref();

// ---------- plans ----------
const planOf = u => (u && u.plan && PLANS[u.plan] && (u.planUntil || 0) > Date.now() ? u.plan : 'free');
async function stripe(pathname, form) {
  const r = await fetch((process.env.STRIPE_API || 'https://api.stripe.com/v1/') + pathname, { method: form ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + STRIPE, ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, body: form ? new URLSearchParams(form) : undefined });
  const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'Payment service error'); return j;
}
// Paid events: the host connects their own Stripe account (secret or restricted key), the invitee pays the host directly.
const CUR = ['usd', 'gbp', 'eur', 'inr', 'cad', 'aud'];
async function hostStripe(u, p, form) { const r = await fetch((process.env.STRIPE_API || 'https://api.stripe.com/v1/') + p, { method: form ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + u.stripeKey, ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, body: form ? new URLSearchParams(form) : undefined, signal: AbortSignal.timeout(15000) });
  const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'Stripe error'); return j; }
async function refundBooking(bk) { const u = db.users[bk.owner]; if (!bk.paid || bk.refunded || !u || !u.stripeKey) return; try { await hostStripe(u, 'refunds', { payment_intent: bk.paid.pi }); bk.refunded = Date.now(); save(); } catch (e) { bk.refundError = e.message; save(); } }
const periodEnd = sub => 1000 * (sub.current_period_end || (sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].current_period_end) || 0);
async function refreshPlan(u) { if (!STRIPE || !u.sub || planOf(u) !== 'free' || Date.now() - (u.subChecked || 0) < 36e5) return; u.subChecked = Date.now();
  try { const sub = await stripe('subscriptions/' + encodeURIComponent(u.sub)); if (['active', 'trialing'].includes(sub.status)) u.planUntil = periodEnd(sub) + 36e5 * 6; else if (sub.status === 'canceled') u.sub = null; save(); } catch (_) {} }

// ---------- http ----------
const MIME = { '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const userOf = req => { const t = (req.headers.authorization || '').replace(/^Bearer /, ''); const n = db.sessions[t]; return n && db.users[n] ? db.users[n] : null; };
async function body(req) { let n = 0; const ch = []; for await (const c of req) { n += c.length; if (n > 2e5) throw new Error('too big'); ch.push(c); } try { return JSON.parse(Buffer.concat(ch).toString() || '{}'); } catch { return {}; } }
const rate = new Map(); const limited = (key, max, ms) => { const a = (rate.get(key) || []).filter(t => Date.now() - t < ms); if (a.length >= max) return true; a.push(Date.now()); rate.set(key, a); return false; };
const meOut = u => ({ name: u.name, display: u.display || u.name, email: u.email || '', tz: u.tz || 'UTC', welcome: u.welcome || '', color: u.color || '#0b6e4f', avatar: u.avatar || '', ics: u.ics || '', icsError: u.icsError || null, notify: u.notify !== false,
  feed: u.feed, plan: planOf(u), planUntil: planOf(u) === 'free' ? null : u.planUntil, canManage: !!(STRIPE && u.customer), email_on: !!RESEND,
  google: { ready: !!GOOGLE_ID, connected: !!(u.google && u.google.refresh), email: (u.google && u.google.email) || '', error: (u.google && u.google.error) || '' },
  video: Object.fromEntries(Object.keys(VIDEO).map(k => [k, { ready: !!VIDEO[k].id, connected: videoOn(u, k), email: ((u.video || {})[k] || {}).email || '', error: ((u.video || {})[k] || {}).error || '' }])),
  pay: { connected: !!u.stripeKey, test: /_test_/.test(u.stripeKey || ''), account: u.stripeAccount || '' } });
const evOut = e => ({ id: e.id, slug: e.slug, title: e.title, duration: e.duration, durations: e.durations || [], description: e.description || '', color: e.color, location: e.location || { type: 'meet' }, schedule: e.schedule, bufBefore: e.bufBefore || 0, bufAfter: e.bufAfter || 0,
  notice: e.notice ?? 240, maxPerDay: e.maxPerDay || 0, window: e.window || 60, increment: e.increment || 0, questions: e.questions || [], seats: e.seats || 1, active: e.active !== false, secret: !!e.secret, reminders: e.reminders !== false, sms: !!e.sms, guests: e.guests !== false, created: e.created, kind: e.kind || 'solo', hosts: e.hosts || [], redirect: e.redirect || '', price: e.price || 0, currency: e.currency || 'usd' });
const pollOut = (p, owner) => ({ id: p.id, title: p.title, duration: p.duration, note: p.note || '', options: p.options, status: p.status, booked: p.booked ?? null, created: p.created,
  votes: Object.values(p.votes).map(v => ({ name: v.name, yes: v.yes, ...(owner ? { email: v.email } : {}) })), counts: p.options.map((_, i) => Object.values(p.votes).filter(v => v.yes.includes(i)).length) });
const bOut = (b, host) => { const ev = db.events[b.event] || (b.poll && db.polls && db.polls[b.poll] ? { title: db.polls[b.poll].title, color: '#7c3aed' } : {}), hu = db.users[b.owner] || {}; return { hostName: hu.display || hu.name || '', hostUser: b.owner, cohosts: b.cohosts || [], id: b.id, event: b.event, eventTitle: ev.title, color: ev.color, start: b.start, end: b.end, status: b.status, invitee: host ? b.invitee : { name: b.invitee.name, tz: b.invitee.tz }, location: locText(ev, b), reason: b.reason || '', created: b.created, noShow: !!b.noShow, ...(host && b.utm ? { utm: b.utm } : {}), paid: b.paid ? { amount: b.paid.amount, currency: b.paid.currency, refunded: !!b.refunded } : null, ...(host ? { manage: b.manage } : {}) }; };
// where a booking came from: utm_source / utm_medium / utm_campaign on the booking link (like Calendly's UTM tracking)
const utmOf = x => { if (!x || typeof x !== 'object') return null; const o = {}; for (const k of ['source', 'medium', 'campaign']) { const v = clean(x[k], 60); if (v) o[k] = v; } return Object.keys(o).length ? o : null; };
const slugify = s => clean(s, 60).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'meeting';
function sanitizeEvent(b, e, owner) {
  const durs = Math.round(+b.duration); if (!(durs >= 5 && durs <= 720)) throw new Error('Duration: 5–720 minutes.');
  const title = clean(b.title, 80); if (!title) throw new Error('Give your event a name.');
  let slug = slugify(b.slug || title); const taken = s => Object.values(db.events).some(x => x.owner === owner && x.slug === s && x.id !== (e && e.id)); if (taken(slug)) { let i = 2; while (taken(slug + '-' + i)) i++; slug = slug + '-' + i; }
  const L = b.location || {}, loc = { type: ['zoom', 'teams', 'meet', 'phone', 'inperson', 'custom', 'ask'].includes(L.type) ? L.type : 'meet', value: clean(L.value, 300) };
  const qs = (Array.isArray(b.questions) ? b.questions : []).slice(0, 10).map(q => ({ id: clean(q.id, 12) || id(4), label: clean(q.label, 120), type: ['text', 'textarea', 'phone'].includes(q.type) ? q.type : 'text', required: !!q.required })).filter(q => q.label);
  const n = (v, lo, hi, d) => { v = Math.round(+v); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
  const sch = db.schedules[b.schedule] && db.schedules[b.schedule].owner === owner ? b.schedule : (Object.values(db.schedules).find(s => s.owner === owner) || {}).id;
  const durations = [...new Set([durs, ...(Array.isArray(b.durations) ? b.durations : []).map(x => Math.round(+x)).filter(x => x >= 5 && x <= 720)])].sort((a, c) => a - c).slice(0, 6);
  return { title, slug, duration: durs, durations: durations.length > 1 ? durations : [], description: clean(b.description, 2000), color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#0b6e4f', location: loc, schedule: sch, bufBefore: n(b.bufBefore, 0, 240, 0), bufAfter: n(b.bufAfter, 0, 240, 0),
    notice: n(b.notice, 0, 43200, 240), maxPerDay: n(b.maxPerDay, 0, 100, 0), window: n(b.window, 1, 365, 60), increment: n(b.increment, 0, 240, 0), questions: qs, seats: n(b.seats, 1, 500, 1), active: b.active !== false, secret: !!b.secret, reminders: b.reminders !== false, sms: !!b.sms, guests: b.guests !== false,
    redirect: /^https:\/\/[^\s]{3,}$/.test(String(b.redirect || '').trim()) ? clean(b.redirect, 500) : '', // after booking, send people to this page (like Calendly)
    price: Math.max(0, Math.min(100000, Math.round((+b.price || 0) * 100) / 100)), currency: CUR.includes(b.currency) ? b.currency : 'usd',
    kind: ['roundrobin', 'collective'].includes(b.kind) ? b.kind : 'solo', hosts: (Array.isArray(b.hosts) ? b.hosts : []).map(x => clean(x, 30).toLowerCase()).filter(x => db.users[x]).slice(0, 30) };
}
function sanitizeSchedule(b) {
  const rules = {}; for (const d of DAYS) rules[d] = (Array.isArray(b.rules && b.rules[d]) ? b.rules[d] : []).map(([a, c]) => [Math.round(+a), Math.round(+c)]).filter(([a, c]) => a >= 0 && c <= 1440 && c > a).sort((x, y) => x[0] - y[0]).slice(0, 8);
  const overrides = {}; for (const [k, v] of Object.entries(b.overrides || {}).slice(0, 200)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(v)) overrides[k] = v.map(([a, c]) => [Math.round(+a), Math.round(+c)]).filter(([a, c]) => a >= 0 && c <= 1440 && c > a).slice(0, 8);
  return { name: clean(b.name, 60) || 'Working hours', tz: tzOk(b.tz) ? b.tz : 'UTC', rules, overrides };
}

const ASSET_V = Date.now().toString(36);
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname; let m0;
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  try {
    if ((m0 = p.match(/^\/video\/(zoom|teams)\/callback$/)) && req.method === 'GET') { const pv = m0[1], P = VIDEO[pv];
      const st = (db.vstates || {})[url.searchParams.get('state') || ''], back = msg => { res.writeHead(302, { Location: '/app/integrations?video=' + msg + '&p=' + pv }); res.end(); };
      if (!st || st.pv !== pv || Date.now() - st.at > 15 * MIN || !db.users[st.user]) return back('expired'); delete db.vstates[url.searchParams.get('state')];
      if (!url.searchParams.get('code')) { save(); return back('cancelled'); }
      const j = await vTokenCall(pv, { grant_type: 'authorization_code', code: url.searchParams.get('code'), redirect_uri: base(req) + '/video/' + pv + '/callback' });
      if (!j.access_token) { console.error('video token', pv, j.error || j.reason); save(); return back('failed'); }
      const u = db.users[st.user]; let email = ''; try { const me2 = await vApi(u, pv, 'GET', pv === 'zoom' ? 'users/me' : 'me', null, j.access_token); email = me2.email || me2.mail || me2.userPrincipalName || ''; } catch (_) {}
      u.video = u.video || {}; u.video[pv] = { refresh: j.refresh_token || '', access: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000, email, error: j.refresh_token ? '' : `${P.name} did not give lasting access. Connect again.` };
      save(); return back(j.refresh_token ? 'ok' : 'failed'); }
    if (p === '/google/callback' && req.method === 'GET') { // Google sends the host back here after they allow calendar access
      const st = (db.gstates || {})[url.searchParams.get('state') || ''], back = msg => { res.writeHead(302, { Location: '/app/integrations?google=' + msg }); res.end(); };
      if (!st || Date.now() - st.at > 15 * MIN || !db.users[st.user]) return back('expired'); delete db.gstates[url.searchParams.get('state')];
      if (!url.searchParams.get('code')) { save(); return back('cancelled'); }
      const r = await fetch(G_TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: url.searchParams.get('code'), client_id: GOOGLE_ID, client_secret: GOOGLE_SECRET, redirect_uri: base(req) + '/google/callback', grant_type: 'authorization_code' }), signal: AbortSignal.timeout(10000) });
      const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) { console.error('google token', j.error); save(); return back('failed'); }
      const u = db.users[st.user], old = u.google || {}; let email = '';
      try { email = JSON.parse(Buffer.from(String(j.id_token || '').split('.')[1] || '', 'base64url').toString()).email || ''; } catch (e) {}
      u.google = { refresh: j.refresh_token || old.refresh || '', access: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000, email, error: '' };
      if (!u.google.refresh) { u.google.error = 'Google did not give lasting access. Remove Slotly in your Google account settings and connect again.'; }
      gBusyCache.delete(u.name); save(); return back(u.google.refresh ? 'ok' : 'failed');
    }
    if (p.startsWith('/api/')) {
      const me = userOf(req), b = ['POST', 'PUT', 'DELETE'].includes(req.method) ? await body(req) : {}, ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
      const M = (m, re) => req.method === m && (typeof re === 'string' ? p === re : p.match(re)); let m;
      if (M('GET', '/api/info')) return send(res, 200, { sms: SMS, payments: !!STRIPE, email: !!RESEND, google: !!GOOGLE_ID, currency: CURRENCY, plans: Object.entries(PLANS).map(([k, v]) => ({ id: k, ...v })) });

      // ----- public booking -----
      if ((m = M('GET', /^\/api\/p\/([a-z0-9_-]+)$/))) { const u = db.users[m[1]]; if (!u) return send(res, 404, { error: 'This page does not exist.' });
        return send(res, 200, { host: { name: u.name, display: u.display || u.name, welcome: u.welcome || '', color: u.color || '#0b6e4f', avatar: u.avatar || '', tz: u.tz }, branding: planOf(u) === 'free', events: Object.values(db.events).filter(e => e.owner === u.name && e.active !== false && !e.secret).sort((a, c) => a.created - c.created).map(evOut).map(({ id: _, schedule, ...e }) => e) }); }
      if ((m = M('GET', /^\/api\/p\/([a-z0-9_-]+)\/([a-z0-9-]+)$/))) { const u = db.users[m[1]], ev = u && Object.values(db.events).find(e => e.owner === u.name && e.slug === m[2]); if (!ev || ev.active === false) return send(res, 404, { error: 'This event is not available.' });
        { const o = url.searchParams.get('once'); if (o) { const k = (db.onces || {})[o]; if (!k || k.event !== ev.id) return send(res, 404, { error: 'This one-time link is not valid.' }); if (k.used) return send(res, 410, { error: 'This one-time link has already been used to book.' }); } }
        const { schedule, ...e } = evOut(ev); e.sms = !!(e.sms && SMS && planOf(u) !== 'free'); return send(res, 200, { host: { name: u.name, display: u.display || u.name, color: u.color || '#0b6e4f', avatar: u.avatar || '', tz: u.tz }, branding: planOf(u) === 'free', event: e }); }
      if ((m = M('GET', /^\/api\/p\/([a-z0-9_-]+)\/([a-z0-9-]+)\/slots$/))) { const u = db.users[m[1]], ev = u && Object.values(db.events).find(e => e.owner === u.name && e.slug === m[2]); if (!ev || ev.active === false) return send(res, 404, { error: 'Not available' });
        const from = +url.searchParams.get('from') || Date.now(), to = Math.min(+url.searchParams.get('to') || from + 35 * DAY, from + 45 * DAY); const ex = url.searchParams.get('reschedule');
        const dq = Math.round(+url.searchParams.get('d')), evd = (ev.durations || []).includes(dq) ? { ...ev, duration: dq } : ev;
        return send(res, 200, { slots: await slotsAll(evd, from, to, ex) }); }
      if ((m = M('POST', /^\/api\/p\/([a-z0-9_-]+)\/([a-z0-9-]+)\/book$/))) {
        if (limited('book:' + ip, 20, 36e5)) return send(res, 429, { error: 'Too many bookings from here. Try again later.' });
        const u = db.users[m[1]], ev = u && Object.values(db.events).find(e => e.owner === u.name && e.slug === m[2]); if (!ev || ev.active === false) return send(res, 404, { error: 'This event is not available.' });
        const once = b.once ? (db.onces || {})[clean(b.once, 40)] : null; if (b.once && (!once || once.event !== ev.id || once.used)) return send(res, 410, { error: 'This one-time link has already been used to book.' });
        const name = clean(b.name, 80), email = clean(b.email, 120).toLowerCase(), start = Math.round(+b.start), tz = tzOk(b.tz) ? b.tz : u.tz || 'UTC';
        if (!name) return send(res, 400, { error: 'Please enter your name.' }); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Please enter a valid email.' });
        const guests = [...new Set((Array.isArray(b.guests) ? b.guests : String(b.guests || '').split(/[\s,;]+/)).map(x => clean(x, 120).toLowerCase()).filter(Boolean))].filter(g => g !== email);
        if (guests.length > 10) return send(res, 400, { error: 'You can add up to 10 guests.' }); const badG = guests.find(g => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g)); if (badG) return send(res, 400, { error: `Guest email is not valid: ${badG}` });
        if (guests.length && ev.guests === false) return send(res, 400, { error: 'This event does not allow guests.' });
        const answers = {}; for (const q of ev.questions || []) { const v = clean((b.answers || {})[q.id], 1000); if (q.required && !v) return send(res, 400, { error: `Please answer: ${q.label}` }); if (v) answers[q.label] = v; }
        let old = null; if (b.reschedule) { old = db.bookings[b.reschedule]; if (!old || old.token !== b.token || old.status !== 'confirmed') return send(res, 400, { error: 'This booking can no longer be changed.' }); }
        const bd = Math.round(+b.duration), evd = (ev.durations || []).includes(bd) ? { ...ev, duration: bd } : ev;
        const free = await slotsAll(evd, start - 1, start + 1, old && old.id); if (!free.includes(start)) return send(res, 409, { error: 'Sorry, that time was just taken. Please pick another.' });
        const host = ev.kind === 'roundrobin' ? await pickHost(evd, start, old && old.id) : u.name; if (!host) return send(res, 409, { error: 'Sorry, that time was just taken. Please pick another.' });
        const bk = { id: id(8), token: id(12), event: ev.id, owner: host, ...(ev.kind === 'collective' ? { cohosts: teamHosts(ev).filter(n => n !== u.name) } : {}), ...(b.form ? { form: clean(b.form, 20) } : {}), start, end: start + evd.duration * MIN, status: 'confirmed', created: Date.now(), ...(utmOf(b.utm) ? { utm: utmOf(b.utm) } : {}), invitee: { name, email, tz, notes: clean(b.notes, 1000), phone: clean(b.phone, 40), smsOk: !!(ev.sms && SMS && b.smsOk && e164(b.phone)), location: clean(b.location, 200), answers, ...(guests.length ? { guests } : {}) } };
        bk.manage = base(req) + '/booking/' + bk.id + '?t=' + bk.token;
        const hu = db.users[ev.owner];
        let pass = null; if (b.pass && !old) { pass = (db.pkgBuys || {})[clean(b.pass, 20)]; const pk = pass && db.packages[pass.pkg];
          if (!pass || pass.token !== b.passToken || pass.status !== 'paid' || !pk || pk.event !== ev.id) return send(res, 403, { error: 'This package link is not valid for this event.' });
          if (pass.expires && pass.expires < Date.now()) return send(res, 410, { error: 'This package has expired.' }); if (pass.left <= 0) return send(res, 410, { error: 'You have used all the sessions in this package.' }); }
        if (ev.price > 0 && !old && !pass) { // paid event: hold the time for 20 minutes while the invitee pays the host on Stripe
          if (!hu || !hu.stripeKey || planOf(hu) === 'free') return send(res, 409, { error: 'This host cannot take payments right now. Please contact them.' });
          bk.status = 'pending'; bk.holdUntil = Date.now() + 20 * MIN; db.bookings[bk.id] = bk; save();
          try { const cs = await hostStripe(hu, 'checkout/sessions', { mode: 'payment', customer_email: email, 'metadata[booking]': bk.id, 'payment_intent_data[metadata][booking]': bk.id, success_url: bk.manage + '&paid={CHECKOUT_SESSION_ID}', cancel_url: base(req) + '/' + u.name + '/' + ev.slug, expires_at: String(Math.floor(Date.now() / 1000) + 31 * 60),
              'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': ev.currency || 'usd', 'line_items[0][price_data][unit_amount]': String(Math.round(ev.price * 100)), 'line_items[0][price_data][product_data][name]': (ev.title + ' with ' + (hu.display || hu.name)).slice(0, 200), 'line_items[0][price_data][product_data][description]': new Date(start).toUTCString().slice(0, 22) + ' UTC' });
            bk.checkout = cs.id; if (once) { once.used = Date.now(); once.booking = bk.id; bk.once = true; } save(); return send(res, 200, { pay: cs.url, booking: { id: bk.id } }); }
          catch (e) { delete db.bookings[bk.id]; save(); return send(res, 502, { error: 'Payment could not start: ' + e.message }); } }
        if (old && old.paid) { bk.paid = old.paid; delete old.paid; } // a paid meeting keeps its payment when moved
        if (old && old.credit) { bk.credit = old.credit; delete old.credit; } // and a package session stays a package session
        if (pass) { pass.left--; bk.credit = pass.id; (pass.bookings = pass.bookings || []).push(bk.id); }
        db.bookings[bk.id] = bk; if (once) { once.used = Date.now(); once.booking = bk.id; bk.once = true; }
        if (old && !guests.length && old.invitee.guests) bk.invitee.guests = old.invitee.guests;
        if (old) { old.status = 'cancelled'; old.reason = 'Rescheduled'; old.rescheduledTo = bk.id; bk.rescheduledFrom = old.id; bk.seq = (old.seq || 0) + 1; }
        save(); await videoAdd(bk); notifyBooked(bk, req, old ? 'rescheduled' : 'new'); if (!old) flowsFor(bk, 'booked').forEach(w => runWorkflow(w, bk));
        return send(res, 200, { booking: { ...bOut(bk), manage: bk.manage, token: bk.token }, emailed: !!RESEND });
      }
      if ((m = M('POST', /^\/api\/booking\/([\w-]+)\/paid$/))) { const bk = db.bookings[m[1]]; if (!bk || bk.token !== b.token) return send(res, 404, { error: 'Booking not found.' });
        if (bk.status === 'confirmed' && bk.paid) return send(res, 200, { booking: bOut(bk), emailed: !!RESEND });
        const ev = db.events[bk.event] || {}, hu = db.users[ev.owner]; if (!hu || !hu.stripeKey || !bk.checkout) return send(res, 400, { error: 'No payment to check.' });
        try { const cs = await hostStripe(hu, 'checkout/sessions/' + encodeURIComponent(bk.checkout)); if (cs.payment_status !== 'paid' || (cs.metadata || {}).booking !== bk.id) return send(res, 402, { error: 'The payment has not gone through yet.' });
          bk.paid = { amount: cs.amount_total / 100, currency: cs.currency, pi: cs.payment_intent, at: Date.now() };
          if (bk.status !== 'pending' && bk.status !== 'expired') return send(res, 200, { booking: bOut(bk) });
          if (bk.status === 'expired') { const free = await slotsAll(ev, bk.start - 1, bk.start + 1, bk.id); if (!free.includes(bk.start)) { bk.status = 'cancelled'; bk.reason = 'The time was taken while paying. Your payment was refunded.'; save(); await refundBooking(bk); return send(res, 409, { error: bk.reason }); } }
          bk.status = 'confirmed'; delete bk.holdUntil; save(); await videoAdd(bk); notifyBooked(bk, req, 'new'); flowsFor(bk, 'booked').forEach(w => runWorkflow(w, bk)); return send(res, 200, { booking: bOut(bk), emailed: !!RESEND }); }
        catch (e) { return send(res, 502, { error: e.message }); } }
      if ((m = M('GET', /^\/api\/booking\/([\w-]+)$/))) { const bk = db.bookings[m[1]]; if (!bk || bk.token !== url.searchParams.get('t')) return send(res, 404, { error: 'Booking not found.' }); const ev = db.events[bk.event] || {}, u = db.users[bk.owner] || {};
        return send(res, 200, { booking: { ...bOut(bk), invitee: { name: bk.invitee.name, email: bk.invitee.email, tz: bk.invitee.tz } }, event: { title: ev.title, slug: ev.slug, duration: ev.duration, color: ev.color }, host: { name: u.name, display: u.display || u.name }, rescheduledTo: bk.rescheduledTo || null }); }
      if ((m = M('POST', /^\/api\/booking\/([\w-]+)\/cancel$/))) { const bk = db.bookings[m[1]]; if (!bk || bk.token !== b.token) return send(res, 404, { error: 'Booking not found.' }); if (bk.status !== 'confirmed') return send(res, 400, { error: 'This booking is already cancelled.' });
        bk.status = 'cancelled'; bk.reason = clean(b.reason, 500); bk.cancelledBy = 'invitee'; bk.seq = (bk.seq || 0) + 1; if (bk.start - Date.now() > 24 * 36e5) creditBack(bk); save(); if (bk.paid && (bk.start - Date.now() > 24 * 36e5)) await refundBooking(bk); notifyCancelled(bk, 'invitee', req); flowsFor(bk, 'cancelled').forEach(w => runWorkflow(w, bk)); return send(res, 200, { ok: true }); }

      // ----- routing forms (public) -----
      // ---------- Meeting polls (like Calendly): the host offers a few times, people vote, the host books the winner ----------
      if ((m = M('GET', /^\/api\/poll\/([\w-]+)$/))) { const pl = (db.polls || {})[m[1]]; if (!pl) return send(res, 404, { error: 'This poll does not exist.' }); const u = db.users[pl.owner] || {};
        return send(res, 200, { poll: pollOut(pl, false), host: { display: u.display || u.name, tz: u.tz || 'UTC' } }); }
      if ((m = M('POST', /^\/api\/poll\/([\w-]+)\/vote$/))) { const pl = (db.polls || {})[m[1]]; if (!pl) return send(res, 404, { error: 'This poll does not exist.' }); if (pl.status !== 'open') return send(res, 410, { error: 'Voting has closed: a time has been picked.' });
        const name = clean(b.name, 80), email = clean(b.email, 120).toLowerCase(); if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Enter your name and a valid email.' });
        const yes = [...new Set((Array.isArray(b.yes) ? b.yes : []).map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < pl.options.length))]; if (!yes.length) return send(res, 400, { error: 'Pick at least one time that works for you.' });
        pl.votes[email] = { name, email, yes, at: Date.now() }; save(); return send(res, 200, { poll: pollOut(pl, false) }); }
      if ((m = M('GET', /^\/api\/f\/([a-z0-9_-]+)\/([a-z0-9-]+)$/))) { const u = db.users[m[1]], f = u && Object.values(db.forms).find(x => x.owner === u.name && x.slug === m[2] && x.active !== false); if (!f) return send(res, 404, { error: 'This form does not exist.' });
        return send(res, 200, { host: { name: u.name, display: u.display || u.name, color: u.color || '#0b6e4f', avatar: u.avatar || '' }, branding: planOf(u) === 'free', form: { title: f.title, intro: f.intro, questions: f.questions } }); }
      if ((m = M('POST', /^\/api\/f\/([a-z0-9_-]+)\/([a-z0-9-]+)$/))) { if (limited('form:' + ip, 60, 36e5)) return send(res, 429, { error: 'Too many tries. Try again later.' });
        const u = db.users[m[1]], f = u && Object.values(db.forms).find(x => x.owner === u.name && x.slug === m[2] && x.active !== false); if (!f) return send(res, 404, { error: 'This form does not exist.' });
        const ans = {}; for (const q of f.questions) { const v = clean((b.answers || {})[q.id], 500); if (q.required && !v) return send(res, 400, { error: 'Please answer: ' + q.label }); ans[q.id] = v; }
        const hit = f.rules.find(r => { const v = String(ans[r.q] || '').toLowerCase(), w = String(r.value || '').toLowerCase(); return r.op === 'contains' ? v.includes(w) : r.op === 'not' ? v !== w : v === w; }), act = hit ? hit.action : f.fallback;
        f.stats = f.stats || { submits: 0, routes: {} }; f.stats.submits++; const key = act.type + ':' + act.value; f.stats.routes[key] = (f.stats.routes[key] || 0) + 1; save();
        if (act.type === 'event') { const ev = db.events[act.value]; if (!ev || ev.active === false) return send(res, 200, { action: { type: 'message', value: f.fallbackMsg || 'Thanks! We will be in touch.' } });
          const q = new URLSearchParams({ form: f.id }); const nq = f.questions.find(x => x.type === 'name'), eq = f.questions.find(x => x.type === 'email'); if (nq && ans[nq.id]) q.set('name', ans[nq.id]); if (eq && ans[eq.id]) q.set('email', ans[eq.id]);
          return send(res, 200, { action: { type: 'event', value: '/' + ev.owner + '/' + ev.slug + '?' + q } }); }
        return send(res, 200, { action: act }); }

      // ----- accounts -----
      // forgot password: e-mail a one-hour link (same answer whether or not the account exists)
      if (M('POST', '/api/forgot')) {
        if (limited('forgot:' + ip, 5, 36e5)) return send(res, 429, { error: 'Too many tries. Wait a while and try again.' });
        const who = clean(b.who, 120).toLowerCase(), u = db.users[who] || Object.values(db.users).find(x => x.email && x.email === who);
        if (!RESEND) return send(res, 400, { error: 'Password reset by e-mail is not switched on yet. Contact support.' });
        if (u && u.email) { const t = id(24); db.resets = db.resets || {}; for (const [k, v] of Object.entries(db.resets)) if (Date.now() - v.at > 36e5 || v.user === u.name) delete db.resets[k]; db.resets[t] = { user: u.name, at: Date.now() }; save();
          mail(u.email, 'Reset your Slotly password', card('Reset your password', [['Account', u.name], ['Link valid for', '1 hour']], ['Choose a new password', base(req) + '/reset?t=' + t]) + '<p style="font-family:Arial,sans-serif;color:#667;font-size:13px;text-align:center">If you did not ask for this, ignore this e-mail. Your password stays the same.</p>'); }
        return send(res, 200, { ok: true });
      }
      if (M('POST', '/api/reset')) {
        const r = (db.resets || {})[String(b.t || '')]; if (!r || Date.now() - r.at > 36e5 || !db.users[r.user]) return send(res, 400, { error: 'This link has expired. Ask for a new one.' });
        const pw = String(b.password || ''); if (pw.length < 6) return send(res, 400, { error: 'Password: at least 6 characters.' });
        const u = db.users[r.user]; u.pw = hash(pw); delete db.resets[String(b.t)]; for (const [k, v] of Object.entries(db.sessions)) if (v === u.name) delete db.sessions[k];
        const tk = id(24); db.sessions[tk] = u.name; save(); return send(res, 200, { token: tk, me: meOut(u) });
      }
      if (M('POST', '/api/register') || M('POST', '/api/login')) {
        if (limited('auth:' + ip, 20, 6e5)) return send(res, 429, { error: 'Too many tries. Wait a few minutes.' });
        const name = clean(b.name, 30).toLowerCase(), pw = String(b.password || '');
        if (!/^[a-z0-9][a-z0-9_-]{2,29}$/.test(name)) return send(res, 400, { error: 'Your link name: 3–30 lowercase letters, numbers, - or _' });
        if (pw.length < 6) return send(res, 400, { error: 'Password: at least 6 characters.' });
        if (M('POST', '/api/register')) {
          if (db.users[name] || RESERVED.has(name)) return send(res, 409, { error: 'That link name is taken.' });
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(b.email || '').trim())) return send(res, 400, { error: 'Add your e-mail: bookings and password resets go there.' });
          const tz = tzOk(b.tz) ? b.tz : 'UTC'; db.users[name] = { name, pw: hash(pw), display: clean(b.display, 60) || name, email: clean(b.email, 120).toLowerCase(), tz, created: Date.now(), feed: id(16) };
          const sid = id(6); db.schedules[sid] = { id: sid, owner: name, name: 'Working hours', tz, rules: defaultRules(), overrides: {} };
          const eid = id(6); db.events[eid] = { id: eid, owner: name, created: Date.now(), ...sanitizeEvent({ title: '30 Minute Meeting', duration: 30, slug: '30min', location: { type: 'meet' }, schedule: sid, color: '#0b6e4f' }, null, name) };
        } else if (!db.users[name] || !checkPw(pw, db.users[name].pw)) return send(res, 401, { error: 'Wrong link name or password. Forgot it? Use "Forgot password" below.' });
        const t = id(24); db.sessions[t] = name; save(); return send(res, 200, { token: t, me: meOut(db.users[name]) });
      }
      if ((m = M('GET', /^\/api\/pkg\/([\w-]+)$/))) { const pk = db.packages[m[1]], ev = pk && db.events[pk.event], u = pk && db.users[pk.owner]; if (!pk || pk.active === false || !ev || !u) return send(res, 404, { error: 'This package is not available.' });
        return send(res, 200, { package: { id: pk.id, title: pk.title, description: pk.description || '', sessions: pk.sessions, price: pk.price, currency: pk.currency, days: pk.days, event: { title: ev.title, duration: ev.duration, slug: ev.slug, location: locText(ev) } }, host: { name: u.name, display: u.display || u.name, color: u.color || '#0b6e4f' } }); }
      if ((m = M('POST', /^\/api\/pkg\/([\w-]+)\/buy$/))) { if (limited('pkg:' + ip, 20, 36e5)) return send(res, 429, { error: 'Too many tries. Try again later.' });
        const pk = db.packages[m[1]], ev = pk && db.events[pk.event], u = pk && db.users[pk.owner]; if (!pk || pk.active === false || !ev || !u) return send(res, 404, { error: 'This package is not available.' });
        const name = clean(b.name, 80), email = clean(b.email, 120).toLowerCase(); if (!name) return send(res, 400, { error: 'Please enter your name.' }); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Please enter a valid email.' });
        const pb = { id: id(10), token: id(16), pkg: pk.id, owner: pk.owner, name, email, sessions: pk.sessions, left: pk.sessions, created: Date.now(), status: 'pending', bookings: [] }; db.pkgBuys[pb.id] = pb;
        if (!(pk.price > 0)) { pb.status = 'paid'; if (pk.days) pb.expires = Date.now() + pk.days * DAY; save(); sendPackage(pb, req); return send(res, 200, { buy: buyOut(pb, req), token: pb.token }); }
        if (!u.stripeKey || planOf(u) === 'free') { delete db.pkgBuys[pb.id]; return send(res, 409, { error: 'This host cannot take payments right now. Please contact them.' }); }
        try { const cs = await hostStripe(u, 'checkout/sessions', { mode: 'payment', customer_email: email, 'metadata[pkgbuy]': pb.id, 'payment_intent_data[metadata][pkgbuy]': pb.id, success_url: `${base(req)}/pkg/${pk.id}?b=${pb.id}&t=${pb.token}&paid={CHECKOUT_SESSION_ID}`, cancel_url: pkgUrl(req, pk),
            'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': pk.currency, 'line_items[0][price_data][unit_amount]': String(Math.round(pk.price * 100)), 'line_items[0][price_data][product_data][name]': `${pk.title} (${pk.sessions} × ${ev.title})`.slice(0, 200) });
          pb.checkout = cs.id; save(); return send(res, 200, { pay: cs.url }); }
        catch (e) { delete db.pkgBuys[pb.id]; save(); return send(res, 502, { error: 'Payment could not start: ' + e.message }); } }
      if ((m = M('POST', /^\/api\/pkgbuy\/([\w-]+)\/paid$/))) { const pb = db.pkgBuys[m[1]]; if (!pb || pb.token !== b.token) return send(res, 404, { error: 'Purchase not found.' });
        if (pb.status === 'paid') return send(res, 200, { buy: buyOut(pb, req) }); const u = db.users[pb.owner], pk = db.packages[pb.pkg]; if (!u || !u.stripeKey || !pb.checkout || !pk) return send(res, 400, { error: 'No payment to check.' });
        try { const cs = await hostStripe(u, 'checkout/sessions/' + encodeURIComponent(pb.checkout)); if (cs.payment_status !== 'paid' || (cs.metadata || {}).pkgbuy !== pb.id) return send(res, 402, { error: 'The payment has not gone through yet.' });
          pb.status = 'paid'; pb.paid = { amount: cs.amount_total / 100, currency: cs.currency, pi: cs.payment_intent, at: Date.now() }; if (pk.days) pb.expires = Date.now() + pk.days * DAY; save(); sendPackage(pb, req); return send(res, 200, { buy: buyOut(pb, req) }); }
        catch (e) { return send(res, 502, { error: 'Could not check the payment: ' + e.message }); } }
      if ((m = M('GET', /^\/api\/pkgbuy\/([\w-]+)$/))) { const pb = db.pkgBuys[m[1]]; if (!pb || pb.token !== url.searchParams.get('t')) return send(res, 404, { error: 'Purchase not found.' }); return send(res, 200, { buy: buyOut(pb, req) }); }
      if (!me) return send(res, 401, { error: 'Please log in.' });
      if (M('GET', '/api/packages')) return send(res, 200, { packages: Object.values(db.packages).filter(x => x.owner === me.name).sort((a, b) => b.created - a.created).map(x => pkgOut(x, req)) });
      if (M('POST', '/api/packages')) { if (Object.values(db.packages).filter(x => x.owner === me.name).length >= 50) return send(res, 400, { error: 'You can have up to 50 packages.' });
        const r = cleanPkg(b, me); if (r.error) return send(res, r.code || 400, { error: r.error }); const pk = { id: id(8), owner: me.name, created: Date.now(), active: true, ...r.v }; db.packages[pk.id] = pk; save(); return send(res, 200, { package: pkgOut(pk, req) }); }
      if ((m = M('PUT', /^\/api\/packages\/([\w-]+)$/))) { const pk = db.packages[m[1]]; if (!pk || pk.owner !== me.name) return send(res, 404, { error: 'Package not found.' });
        const r = cleanPkg({ ...pk, ...b }, me); if (r.error) return send(res, r.code || 400, { error: r.error }); Object.assign(pk, r.v); if (b.active !== undefined) pk.active = !!b.active; save(); return send(res, 200, { package: pkgOut(pk, req) }); }
      if ((m = M('DELETE', /^\/api\/packages\/([\w-]+)$/))) { const pk = db.packages[m[1]]; if (!pk || pk.owner !== me.name) return send(res, 404, { error: 'Package not found.' });
        if (Object.values(db.pkgBuys).some(x => x.pkg === pk.id && x.status === 'paid')) { pk.active = false; save(); return send(res, 200, { archived: true }); } delete db.packages[pk.id]; save(); return send(res, 200, { ok: true }); }
      if ((m = M('GET', /^\/api\/packages\/([\w-]+)\/buyers$/))) { const pk = db.packages[m[1]]; if (!pk || pk.owner !== me.name) return send(res, 404, { error: 'Package not found.' });
        return send(res, 200, { buyers: Object.values(db.pkgBuys).filter(x => x.pkg === pk.id && x.status === 'paid').sort((a, b) => b.created - a.created).map(x => buyOut(x, req)) }); }
      if ((m = M('POST', /^\/api\/video\/(zoom|teams)\/connect$/))) { const pv = m[1], P = VIDEO[pv]; if (!P.id) return send(res, 400, { error: `${P.name} is not set up on this server yet.` });
        const s = id(18); db.vstates = db.vstates || {}; for (const [k, v] of Object.entries(db.vstates)) if (Date.now() - v.at > 15 * MIN) delete db.vstates[k]; db.vstates[s] = { user: me.name, pv, at: Date.now() }; save();
        return send(res, 200, { url: P.auth + '?' + new URLSearchParams({ response_type: 'code', client_id: P.id, redirect_uri: base(req) + '/video/' + pv + '/callback', state: s, ...(P.scope ? { scope: P.scope, response_mode: 'query', prompt: 'select_account' } : {}) }) }); }
      if ((m = M('POST', /^\/api\/video\/(zoom|teams)\/disconnect$/))) { if (me.video) delete me.video[m[1]]; save(); return send(res, 200, meOut(me)); }
      if (M('POST', '/api/google/connect')) { if (!GOOGLE_ID) return send(res, 400, { error: 'Google Calendar is not set up on this server yet.' });
        const s = id(18); db.gstates = db.gstates || {}; for (const [k, v] of Object.entries(db.gstates)) if (Date.now() - v.at > 15 * MIN) delete db.gstates[k]; db.gstates[s] = { user: me.name, at: Date.now() }; save();
        return send(res, 200, { url: G_AUTH + '?' + new URLSearchParams({ client_id: GOOGLE_ID, redirect_uri: base(req) + '/google/callback', response_type: 'code', scope: GSCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: s, ...(me.email ? { login_hint: me.email } : {}) }) }); }
      if (M('POST', '/api/google/disconnect')) { const g = me.google; if (g && g.refresh) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(g.refresh), { method: 'POST' }).catch(() => {}); delete me.google; gBusyCache.delete(me.name); save(); return send(res, 200, meOut(me)); }
      if (M('GET', '/api/me')) { await refreshPlan(me); return send(res, 200, meOut(me)); }
      if (M('POST', '/api/logout')) { delete db.sessions[(req.headers.authorization || '').replace(/^Bearer /, '')]; save(); return send(res, 200, { ok: true }); }
      if (M('GET', '/api/webhooks')) return send(res, 200, { hooks: (me.hooks || []).map(hookOut), events: HOOK_EVENTS });
      if (M('POST', '/api/webhooks')) {
        const url = clean(b.url, 500), bad = await hookUrlOk(url); if (bad) return send(res, 400, { error: bad });
        const events = (Array.isArray(b.events) ? b.events : HOOK_EVENTS).filter(e => HOOK_EVENTS.includes(e)); if (!events.length) return send(res, 400, { error: 'Pick at least one thing to send.' });
        me.hooks = me.hooks || []; if (me.hooks.length >= 5) return send(res, 400, { error: 'You can have up to 5 webhooks.' });
        const h = { id: id(8), url, events, secret: 'whsec_' + crypto.randomBytes(18).toString('hex'), created: Date.now() }; me.hooks.push(h); save(); return send(res, 200, { hook: hookOut(h) });
      }
      if ((m = M('DELETE', /^\/api\/webhooks\/([\w-]+)$/))) { const n = (me.hooks || []).length; me.hooks = (me.hooks || []).filter(h => h.id !== m[1]); if (me.hooks.length === n) return send(res, 404, { error: 'Webhook not found' }); save(); return send(res, 200, { ok: true }); }
      if ((m = M('POST', /^\/api\/webhooks\/([\w-]+)\/test$/))) { const h = (me.hooks || []).find(x => x.id === m[1]); if (!h) return send(res, 404, { error: 'Webhook not found' });
        const now = Date.now(), fake = { id: 'test', owner: me.name, event: '', start: now + 864e5, end: now + 864e5 + 30 * MIN, status: 'confirmed', manage: '', invitee: { name: 'Test Invitee', email: 'test@example.com', tz: me.tz || 'UTC' } };
        const body = hookBody(fake, 'invitee.created'); body.test = true; body.payload.event_type.title = 'Test meeting'; const last = await postHook(h, body); return send(res, 200, { last }); }
      if (M('PUT', '/api/me')) {
        if (b.display !== undefined) me.display = clean(b.display, 60) || me.name; if (b.email !== undefined) { const e = clean(b.email, 120).toLowerCase(); if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return send(res, 400, { error: 'That email does not look right.' }); me.email = e; }
        if (b.tz !== undefined && tzOk(b.tz)) me.tz = b.tz; if (b.welcome !== undefined) me.welcome = clean(b.welcome, 500); if (b.color && /^#[0-9a-f]{6}$/i.test(b.color)) me.color = b.color; if (b.notify !== undefined) me.notify = !!b.notify;
        if (b.ics !== undefined) { const v = clean(b.ics, 1000); if (v && !/^(https?|webcal):\/\//.test(v)) return send(res, 400, { error: 'Paste the secret iCal address (it starts with https://).' }); me.ics = v; me.icsError = null; icsCache.delete(v);
          if (v) { const busy = await hostBusy(me, Date.now(), Date.now() + 14 * DAY); save(); if (me.icsError) return send(res, 400, { error: me.icsError + '. Check the link and try again.' }); return send(res, 200, { ...meOut(me), busyCount: busy.length }); } }
        if (b.stripeKey !== undefined) { const k = String(b.stripeKey || '').trim();
          if (!k) { delete me.stripeKey; delete me.stripeAccount; }
          else { if (!/^(sk|rk)_(live|test)_[A-Za-z0-9]{10,}$/.test(k)) return send(res, 400, { error: 'That does not look like a Stripe secret key. It starts with sk_live_ or rk_live_.' });
            try { const t = { stripeKey: k }; await hostStripe(t, 'checkout/sessions?limit=1'); me.stripeKey = k; try { const a = await hostStripe(t, 'account'); me.stripeAccount = (a.settings && a.settings.dashboard && a.settings.dashboard.display_name) || a.email || a.id || ''; } catch (_) { me.stripeAccount = ''; } }
            catch (e) { return send(res, 400, { error: 'Stripe did not accept this key: ' + e.message + ' If it is a restricted key, give it write access to Checkout Sessions and Refunds.' }); } } }
        if (b.feedReset) me.feed = id(16); save(); return send(res, 200, meOut(me));
      }

      // ----- event types -----
      if (M('GET', '/api/events')) return send(res, 200, { events: Object.values(db.events).filter(e => e.owner === me.name).sort((a, c) => a.created - c.created).map(evOut) });
      if (M('POST', '/api/events') || (m = M('PUT', /^\/api\/events\/([\w-]+)$/))) {
        const e = m ? db.events[m[1]] : null; if (m && (!e || e.owner !== me.name)) return send(res, 404, { error: 'Event type not found' });
        const activeCount = Object.values(db.events).filter(x => x.owner === me.name && x.active !== false && x.id !== (e && e.id)).length;
        let v; try { v = sanitizeEvent(b, e, me.name); } catch (er) { return send(res, 400, { error: er.message }); }
        if (v.price > 0 && planOf(me) === 'free') return send(res, 402, { error: 'Taking payments for bookings is part of the Standard plan.', needPlan: true });
        if (v.price > 0 && !me.stripeKey) return send(res, 400, { error: 'Connect your Stripe account first (Calendar & integrations → Take payments), then set a price.' });
        if (v.price > 0 && v.seats > 1) return send(res, 400, { error: 'Paid events work with one seat per time for now.' });
        if (v.kind !== 'solo' && planOf(me) !== 'teams') return send(res, 402, { error: 'Round robin and collective team events are part of the Teams plan.', needPlan: true });
        if (v.active && activeCount >= PLANS[planOf(me)].events) return send(res, 402, { error: 'The Free plan has 1 active event type. Turn another one off, or upgrade to Standard for unlimited.', needPlan: true });
        const out = e ? Object.assign(e, v) : (db.events[id(6)] = { id: null, owner: me.name, created: Date.now(), ...v }); if (!out.id) out.id = Object.keys(db.events).find(k => db.events[k] === out);
        save(); return send(res, 200, evOut(out));
      }
      if ((m = M('DELETE', /^\/api\/events\/([\w-]+)$/))) { const e = db.events[m[1]]; if (!e || e.owner !== me.name) return send(res, 404, { error: 'Event type not found' }); delete db.events[m[1]]; save(); return send(res, 200, { ok: true }); }

      // ----- availability -----
      // Single-use links (like Calendly's one-off links): a private link to an event that works for one booking only
      if ((m = M('POST', /^\/api\/events\/([\w-]+)\/once$/))) { const e = db.events[m[1]]; if (!e || e.owner !== me.name) return send(res, 404, { error: 'Not found' });
        db.onces = db.onces || {}; const t = id(14); db.onces[t] = { token: t, event: e.id, owner: me.name, created: Date.now(), note: clean(b.note, 80), used: null }; save();
        return send(res, 200, { url: base(req) + '/' + me.name + '/' + e.slug + '?once=' + t, link: db.onces[t] }); }
      if ((m = M('GET', /^\/api\/events\/([\w-]+)\/once$/))) { const e = db.events[m[1]]; if (!e || e.owner !== me.name) return send(res, 404, { error: 'Not found' });
        return send(res, 200, { links: Object.values(db.onces || {}).filter(x => x.event === e.id).sort((a, c) => c.created - a.created).slice(0, 30).map(x => ({ ...x, url: base(req) + '/' + me.name + '/' + e.slug + '?once=' + x.token })) }); }
      if (M('GET', '/api/schedules')) return send(res, 200, { schedules: Object.values(db.schedules).filter(s => s.owner === me.name) });
      if (M('POST', '/api/schedules') || (m = M('PUT', /^\/api\/schedules\/([\w-]+)$/))) { const s = m ? db.schedules[m[1]] : null; if (m && (!s || s.owner !== me.name)) return send(res, 404, { error: 'Schedule not found' });
        if (!s && Object.values(db.schedules).filter(x => x.owner === me.name).length >= 20) return send(res, 400, { error: 'That is a lot of schedules.' });
        const v = sanitizeSchedule(b); const out = s ? Object.assign(s, v) : (() => { const sid = id(6); return db.schedules[sid] = { id: sid, owner: me.name, ...v }; })(); save(); return send(res, 200, out); }
      if ((m = M('DELETE', /^\/api\/schedules\/([\w-]+)$/))) { const s = db.schedules[m[1]]; if (!s || s.owner !== me.name) return send(res, 404, { error: 'Schedule not found' }); if (Object.values(db.events).some(e => e.schedule === s.id)) return send(res, 400, { error: 'An event type still uses this schedule.' }); delete db.schedules[m[1]]; save(); return send(res, 200, { ok: true }); }

      // ----- meetings -----
      if (M('GET', '/api/bookings')) return send(res, 200, { bookings: Object.values(db.bookings).filter(x => (x.owner === me.name || (x.cohosts || []).includes(me.name) || (db.events[x.event] || {}).owner === me.name) && x.status !== 'expired').sort((a, c) => a.start - c.start).map(x => bOut(x, true)) });
      if ((m = M('POST', /^\/api\/bookings\/([\w-]+)\/cancel$/))) { const bk = db.bookings[m[1]]; if (!bk || !(bk.owner === me.name || (db.events[bk.event] || {}).owner === me.name)) return send(res, 404, { error: 'Meeting not found' }); if (bk.status !== 'confirmed') return send(res, 400, { error: 'Already cancelled.' });
        bk.status = 'cancelled'; bk.reason = clean(b.reason, 500); bk.cancelledBy = 'host'; bk.seq = (bk.seq || 0) + 1; creditBack(bk); save(); await refundBooking(bk); notifyCancelled(bk, 'host', req); flowsFor(bk, 'cancelled').forEach(w => runWorkflow(w, bk)); return send(res, 200, bOut(bk, true)); }
      if ((m = M('POST', /^\/api\/bookings\/([\w-]+)\/noshow$/))) { const bk = db.bookings[m[1]]; if (!bk || bk.owner !== me.name) return send(res, 404, { error: 'Meeting not found' }); bk.noShow = !bk.noShow; save(); if (bk.noShow) fireHooks(bk, 'invitee.no_show'); return send(res, 200, { noShow: bk.noShow }); }

      // ----- team (Teams plan): members host round robin and collective events -----
      if (M('GET', '/api/team')) { const t = teamOf(me.name), invites = Object.values(db.teams).filter(x => (x.members || {})[me.name]).map(x => ({ owner: x.owner, name: x.name, status: x.members[me.name], ownerDisplay: (db.users[x.owner] || {}).display || x.owner }));
        return send(res, 200, { team: t && { name: t.name, members: Object.entries(t.members || {}).map(([n, st]) => ({ name: n, display: (db.users[n] || {}).display || n, status: st })) }, memberOf: invites }); }
      if (M('POST', '/api/team')) { if (planOf(me) !== 'teams') return send(res, 402, { error: 'Teams are part of the Teams plan.', needPlan: true }); const t = teamOf(me.name) || (db.teams[me.name] = { owner: me.name, members: {} }); t.name = clean(b.name, 60) || 'My team'; save(); return send(res, 200, { ok: true }); }
      if (M('POST', '/api/team/invite')) { const t = teamOf(me.name); if (!t) return send(res, 400, { error: 'Create your team first.' }); const n = clean(b.name, 30).toLowerCase().replace(/^.*\//, '');
        if (!db.users[n] || n === me.name) return send(res, 404, { error: 'No Slotly account with that link name. Ask them to sign up first.' }); if (Object.keys(t.members).length >= 30) return send(res, 400, { error: 'A team can have 30 members.' }); t.members[n] = t.members[n] === 'active' ? 'active' : 'invited'; save(); return send(res, 200, { ok: true }); }
      if (M('POST', '/api/team/remove')) { const t = teamOf(me.name); if (t) { delete t.members[clean(b.name, 30)]; save(); } return send(res, 200, { ok: true }); }
      if (M('POST', '/api/team/accept') || M('POST', '/api/team/leave')) { const t = db.teams[clean(b.owner, 30)]; if (!t || !t.members[me.name]) return send(res, 404, { error: 'Invitation not found.' }); if (M('POST', '/api/team/accept')) t.members[me.name] = 'active'; else delete t.members[me.name]; save(); return send(res, 200, { ok: true }); }

      // ----- workflows (Standard): your own e-mails before / after meetings -----
      if (M('GET', '/api/workflows')) return send(res, 200, { workflows: Object.values(db.workflows).filter(w => w.owner === me.name).sort((a, c) => a.created - c.created) });
      if (M('POST', '/api/workflows') || (m = M('PUT', /^\/api\/workflows\/([\w-]+)$/))) { if (planOf(me) === 'free') return send(res, 402, { error: 'Workflows are part of Standard.', needPlan: true }); const w0 = m ? db.workflows[m[1]] : null; if (m && (!w0 || w0.owner !== me.name)) return send(res, 404, { error: 'Workflow not found' });
        const v = { name: clean(b.name, 80) || 'Workflow', when: ['before', 'after', 'booked', 'cancelled'].includes(b.when) ? b.when : 'before', minutes: Math.max(0, Math.min(43200, Math.round(+b.minutes || 0))), to: b.to === 'host' ? 'host' : 'invitee',
          subject: clean(b.subject, 150) || 'About your meeting', body: clean(b.body, 4000), events: (Array.isArray(b.events) ? b.events : []).filter(e => db.events[e] && db.events[e].owner === me.name), active: b.active !== false };
        if (!v.body) return send(res, 400, { error: 'Write the message.' }); const out = w0 ? Object.assign(w0, v) : (() => { const wid = id(6); return db.workflows[wid] = { id: wid, owner: me.name, created: Date.now(), sent: 0, ...v }; })(); save(); return send(res, 200, out); }
      if ((m = M('DELETE', /^\/api\/workflows\/([\w-]+)$/))) { const w = db.workflows[m[1]]; if (!w || w.owner !== me.name) return send(res, 404, { error: 'Workflow not found' }); delete db.workflows[m[1]]; save(); return send(res, 200, { ok: true }); }

      // ----- routing forms (Standard): ask first, then send people to the right event -----
      if (M('GET', '/api/forms')) return send(res, 200, { forms: Object.values(db.forms).filter(f => f.owner === me.name).sort((a, c) => a.created - c.created) });
      if (M('POST', '/api/forms') || (m = M('PUT', /^\/api\/forms\/([\w-]+)$/))) { if (planOf(me) === 'free') return send(res, 402, { error: 'Routing forms are part of Standard.', needPlan: true }); const f0 = m ? db.forms[m[1]] : null; if (m && (!f0 || f0.owner !== me.name)) return send(res, 404, { error: 'Form not found' });
        const title = clean(b.title, 100); if (!title) return send(res, 400, { error: 'Give the form a title.' });
        const questions = (Array.isArray(b.questions) ? b.questions : []).slice(0, 12).map(q => ({ id: clean(q.id, 10) || id(4), label: clean(q.label, 150), type: ['select', 'text', 'name', 'email'].includes(q.type) ? q.type : 'text', options: (Array.isArray(q.options) ? q.options : []).map(o => clean(o, 80)).filter(Boolean).slice(0, 20), required: !!q.required })).filter(q => q.label);
        const act = a => { a = a || {}; const type = ['event', 'url', 'message'].includes(a.type) ? a.type : 'message'; let value = clean(a.value, 500); if (type === 'event' && !(db.events[value] && db.events[value].owner === me.name)) value = ''; if (type === 'url' && !/^https?:\/\//.test(value)) value = ''; return { type, value: value || (type === 'message' ? 'Thanks! We will be in touch.' : '') }; };
        const rules = (Array.isArray(b.rules) ? b.rules : []).slice(0, 30).map(r => ({ q: clean(r.q, 10), op: ['is', 'not', 'contains'].includes(r.op) ? r.op : 'is', value: clean(r.value, 80), action: act(r.action) })).filter(r => questions.some(q => q.id === r.q) && r.action.value);
        let slug = slugify(b.slug || title); const taken = x => Object.values(db.forms).some(f => f.owner === me.name && f.slug === x && f.id !== (f0 && f0.id)); if (taken(slug)) { let i = 2; while (taken(slug + '-' + i)) i++; slug += '-' + i; }
        const v = { title, slug, intro: clean(b.intro, 500), questions, rules, fallback: act(b.fallback), active: b.active !== false };
        const out = f0 ? Object.assign(f0, v) : (() => { const fid = id(6); return db.forms[fid] = { id: fid, owner: me.name, created: Date.now(), stats: { submits: 0, routes: {} }, ...v }; })(); save(); return send(res, 200, out); }
      if ((m = M('DELETE', /^\/api\/forms\/([\w-]+)$/))) { const f = db.forms[m[1]]; if (!f || f.owner !== me.name) return send(res, 404, { error: 'Form not found' }); delete db.forms[m[1]]; save(); return send(res, 200, { ok: true }); }

      // ----- analytics -----
      if (M('GET', '/api/polls')) return send(res, 200, { polls: Object.values(db.polls || {}).filter(p => p.owner === me.name).sort((a, c) => c.created - a.created).map(p => pollOut(p, true)) });
      if (M('POST', '/api/polls')) { const title = clean(b.title, 100), dur = Math.round(+b.duration); if (!title) return send(res, 400, { error: 'Give the meeting a name.' }); if (!(dur >= 5 && dur <= 720)) return send(res, 400, { error: 'Duration: 5–720 minutes.' });
        const options = [...new Set((Array.isArray(b.options) ? b.options : []).map(Number).filter(t => t > Date.now() && t < Date.now() + 400 * DAY))].sort((x, y) => x - y).slice(0, 20); if (options.length < 2) return send(res, 400, { error: 'Offer at least two future times.' });
        db.polls = db.polls || {}; const pl = { id: id(8), owner: me.name, title, duration: dur, note: clean(b.note, 500), options, votes: {}, status: 'open', created: Date.now() }; db.polls[pl.id] = pl; save(); return send(res, 200, { poll: pollOut(pl, true) }); }
      if ((m = M('DELETE', /^\/api\/polls\/([\w-]+)$/))) { const pl = (db.polls || {})[m[1]]; if (!pl || pl.owner !== me.name) return send(res, 404, { error: 'Not found' }); delete db.polls[pl.id]; save(); return send(res, 200, { ok: true }); }
      if ((m = M('POST', /^\/api\/polls\/([\w-]+)\/book$/))) { const pl = (db.polls || {})[m[1]]; if (!pl || pl.owner !== me.name) return send(res, 404, { error: 'Not found' }); if (pl.status !== 'open') return send(res, 400, { error: 'This poll is already booked.' });
        const k = Math.round(+b.option); if (!(k >= 0 && k < pl.options.length)) return send(res, 400, { error: 'Pick one of the times.' }); const vs = Object.values(pl.votes); if (!vs.length) return send(res, 400, { error: 'Nobody has voted yet.' });
        const start = pl.options[k], ev = { id: 'poll-' + pl.id, title: pl.title, duration: pl.duration, location: { type: 'meet', value: '' } }; const bk = { id: id(8), token: id(12), event: ev.id, owner: me.name, poll: pl.id, start, end: start + pl.duration * MIN, status: 'confirmed', created: Date.now(),
          invitee: { name: vs.map(v => v.name).join(', ').slice(0, 300), email: vs[0].email, tz: me.tz || 'UTC' }, attendees: vs.map(v => ({ name: v.name, email: v.email })), answers: {} };
        bk.manage = base(req) + '/booking/' + bk.id + '?t=' + bk.token; db.bookings[bk.id] = bk; pl.status = 'booked'; pl.booked = k; pl.booking = bk.id; save();
        for (const v of vs) mail(v.email, `Confirmed: ${pl.title}`, `<p>Hi ${h(v.name)},</p><p><b>${h(pl.title)}</b> with ${h(me.display || me.name)} is booked for <b>${h(fmtWhen(start, me.tz))}</b> (${pl.duration} minutes).</p>`);
        return send(res, 200, { poll: pollOut(pl, true) }); }
      if (M('GET', '/api/analytics')) { const days = Math.max(7, Math.min(365, +url.searchParams.get('days') || 90)), since = Date.now() - days * DAY, tz = me.tz || 'UTC';
        const mine = Object.values(db.bookings).filter(x => (x.owner === me.name || (db.events[x.event] || {}).owner === me.name) && x.status !== 'expired' && x.created >= since);
        const by = (f) => mine.reduce((o, x) => { const k = f(x); o[k] = (o[k] || 0) + 1; return o; }, {});
        const wk = t => { const d = new Date(t); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
        const conf = mine.filter(x => x.status === 'confirmed'), done = conf.filter(x => x.end < Date.now());
        return send(res, 200, { days, total: mine.length, upcoming: conf.filter(x => x.start > Date.now()).length, completed: done.length, cancelled: mine.filter(x => x.status === 'cancelled' && x.reason !== 'Rescheduled').length, rescheduled: mine.filter(x => x.rescheduledFrom).length, noShow: mine.filter(x => x.noShow).length,
          byEvent: Object.entries(by(x => x.event)).map(([e, n]) => ({ title: (db.events[e] || {}).title || 'Deleted event', color: (db.events[e] || {}).color || '#999', n })).sort((a, c) => c.n - a.n),
          byWeekday: [1, 2, 3, 4, 5, 6, 0].map(d => ({ d, n: conf.filter(x => parts(x.start, tz).wd === d).length })), byHour: Array.from({ length: 24 }, (_, hh) => conf.filter(x => parts(x.start, tz).h === hh).length),
          byWeek: Object.entries(by(x => wk(x.created))).sort().slice(-12).map(([w, n]) => ({ w, n })), byHost: Object.entries(by(x => x.owner)).map(([n0, n]) => ({ name: (db.users[n0] || {}).display || n0, n })),
          bySource: Object.entries(by(x => (x.utm && x.utm.source) || (x.form ? 'Routing form' : 'Direct'))).map(([source, n]) => ({ source, n })).sort((a, c) => c.n - a.n),
          byCampaign: Object.entries(by(x => (x.utm && x.utm.campaign) || '')).filter(([k]) => k).map(([campaign, n]) => ({ campaign, n })).sort((a, c) => c.n - a.n),
          forms: Object.values(db.forms).filter(f => f.owner === me.name).map(f => ({ title: f.title, submits: (f.stats || {}).submits || 0, booked: mine.filter(x => x.form === f.id).length })) }); }

      // ----- billing -----
      if (M('POST', '/api/billing/checkout')) { const plan = PLANS[b.plan] && b.plan !== 'free' ? b.plan : null; if (!plan) return send(res, 400, { error: 'Pick a plan.' }); if (!STRIPE) return send(res, 400, { error: 'Paid plans are not switched on yet.' });
        if (planOf(me) === plan) return send(res, 400, { error: `You are already on ${PLANS[plan].name}.` }); if (me.sub && planOf(me) !== 'free') return send(res, 400, { error: 'Change or cancel your current plan from Manage billing first.' });
        try { const j = await stripe('checkout/sessions', { mode: 'subscription', success_url: base(req) + '/app/billing?paid={CHECKOUT_SESSION_ID}', cancel_url: base(req) + '/app/billing', client_reference_id: me.name, 'metadata[user]': me.name, 'metadata[plan]': plan, ...(me.customer ? { customer: me.customer } : me.email ? { customer_email: me.email } : {}),
          'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': CURRENCY, 'line_items[0][price_data][unit_amount]': String(Math.round(PLANS[plan].price * 100)), 'line_items[0][price_data][recurring][interval]': 'month', 'line_items[0][price_data][product_data][name]': `Slotly ${PLANS[plan].name}` });
          return send(res, 200, { url: j.url }); } catch (e) { return send(res, 502, { error: e.message }); } }
      if (M('POST', '/api/billing/confirm')) { if (!STRIPE) return send(res, 400, { error: 'Paid plans are off.' }); const sid = clean(b.session, 200); if (!/^cs_\w+$/.test(sid)) return send(res, 400, { error: 'Bad payment id.' });
        try { const j = await stripe('checkout/sessions/' + encodeURIComponent(sid) + '?expand[]=subscription'); if (j.status !== 'complete' || (j.metadata || {}).user !== me.name || !j.subscription) return send(res, 400, { error: 'Payment not completed.' });
          const sub = typeof j.subscription === 'string' ? await stripe('subscriptions/' + j.subscription) : j.subscription; me.plan = PLANS[j.metadata.plan] ? j.metadata.plan : 'standard'; me.sub = sub.id; me.customer = j.customer; me.planUntil = periodEnd(sub) + 36e5 * 6; me.subChecked = Date.now(); save(); return send(res, 200, meOut(me)); } catch (e) { return send(res, 502, { error: e.message }); } }
      if (M('POST', '/api/billing/portal')) { if (!STRIPE || !me.customer) return send(res, 400, { error: 'No paid plan to manage.' });
        const open = () => stripe('billing_portal/sessions', { customer: me.customer, return_url: base(req) + '/app/billing', ...(db.portalConfig ? { configuration: db.portalConfig } : {}) });
        try { let j; try { j = await open(); } catch (e) { if (db.portalConfig || !/configuration/i.test(e.message)) throw e; const c = await stripe('billing_portal/configurations', { 'business_profile[headline]': 'Manage your Slotly plan', 'features[payment_method_update][enabled]': 'true', 'features[invoice_history][enabled]': 'true', 'features[subscription_cancel][enabled]': 'true', 'features[subscription_cancel][mode]': 'at_period_end' }); db.portalConfig = c.id; save(); j = await open(); }
          return send(res, 200, { url: j.url }); } catch (e) { return send(res, 502, { error: e.message }); } }
      return send(res, 404, { error: 'Not found' });
    }

    // .ics files: one booking (for the invitee) and the host's live calendar feed
    let m;
    if ((m = p.match(/^\/ics\/([\w-]+)\.ics$/))) { const bk = db.bookings[m[1]]; if (!bk || bk.token !== url.searchParams.get('t')) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="invite.ics"' }); return res.end(ics([bk], bk.status === 'cancelled' ? 'CANCEL' : 'PUBLISH')); }
    if ((m = p.match(/^\/cal\/([\w-]+)\.ics$/))) { const u = Object.values(db.users).find(x => x.feed === m[1]); if (!u) { res.writeHead(404); return res.end(); }
      const list = Object.values(db.bookings).filter(b => b.owner === u.name && b.status === 'confirmed' && b.end > Date.now() - 30 * DAY);
      res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-cache' }); return res.end(ics(list, 'PUBLISH', 'Slotly — ' + (u.display || u.name))); }
    if (p === '/embed.js') { // one line for other websites: <script src=".../embed.js" data-url=".../name/event"></script>
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' });
      return res.end(`(function(){var s=document.currentScript,u=s&&s.dataset.url;if(!u)return;var mode=s.dataset.mode||'inline';function frame(){var f=document.createElement('iframe');f.src=u+(u.indexOf('?')<0?'?':'&')+'embed=1';f.style.cssText='width:100%;height:'+(s.dataset.height||'700px')+';border:0;border-radius:12px';f.title='Book a time';return f}
if(mode==='popup'){var b=document.createElement('button');b.textContent=s.dataset.text||'Book a time';b.style.cssText='background:'+(s.dataset.color||'#0b6e4f')+';color:#fff;border:0;border-radius:999px;padding:12px 22px;font:600 15px system-ui;cursor:pointer';b.onclick=function(){var o=document.createElement('div');o.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px';var w=document.createElement('div');w.style.cssText='background:#fff;border-radius:14px;width:100%;max-width:1000px;position:relative';var f=frame();f.style.height='min(720px,90vh)';var x=document.createElement('button');x.textContent='×';x.setAttribute('aria-label','Close');x.style.cssText='position:absolute;right:-10px;top:-10px;width:34px;height:34px;border-radius:50%;border:0;background:#fff;font-size:20px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.3)';x.onclick=function(){o.remove()};o.onclick=function(e){if(e.target===o)o.remove()};w.appendChild(f);w.appendChild(x);o.appendChild(w);document.body.appendChild(o)};s.parentNode.insertBefore(b,s)}else s.parentNode.insertBefore(frame(),s)})();`); }
    if (p === '/manifest.webmanifest') { res.writeHead(200, { 'Content-Type': 'application/manifest+json' }); return res.end(JSON.stringify({ name: 'Slotly', short_name: 'Slotly', start_url: '/app', display: 'standalone', background_color: '#ffffff', theme_color: '#0b6e4f', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }] })); }
    if (p === '/privacy' || p === '/terms') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(fs.readFileSync(path.join(PUB, p.slice(1) + '.html'))); }
    let f = path.normalize(path.join(PUB, p));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
    const ext = path.extname(f); let buf = fs.readFileSync(f);
    if (ext === '.html') { buf = Buffer.from(buf.toString().replace(/(src|href)="(\/[\w./-]+\.(?:js|css))"/g, `$1="$2?v=${ASSET_V}"`));
      const pm = p.match(/^\/([a-z0-9_-]+)(?:\/([a-z0-9-]+))?$/), u = pm && db.users[pm[1]]; // link previews for booking pages
      if (u) { const ev = pm[2] && Object.values(db.events).find(e => e.owner === u.name && e.slug === pm[2]); const t = h(ev ? `${ev.title} with ${u.display || u.name}` : `Book time with ${u.display || u.name}`), d = h(ev ? `${ev.duration} min · pick a time that works for you` : (u.welcome || 'Pick a time that works for you'));
        buf = Buffer.from(buf.toString().replace(/<title>[^<]*<\/title>/, `<title>${t} · Slotly</title>`).replace('</head>', `<meta property="og:title" content="${t}"><meta property="og:description" content="${d}"></head>`)); }
      if (url.searchParams.get('embed') === '1') res.setHeader('Content-Security-Policy', 'frame-ancestors *'); else res.setHeader('X-Frame-Options', 'SAMEORIGIN'); }
    const head = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600' };
    if (/\.(js|css|html|svg|json)$/.test(ext) && /gzip/.test(req.headers['accept-encoding'] || '')) { res.writeHead(200, { ...head, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }); return res.end(zlib.gzipSync(buf)); }
    res.writeHead(200, head); res.end(buf);
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: 'Server error' }); }
});
if (require.main === module) server.listen(PORT, () => console.log(`Slotly on :${PORT} — email: ${RESEND ? 'Resend' : 'off (set RESEND_API_KEY)'}`));
module.exports = { zoned, parts, parseIcs, slots, slotsAll, pickHost, fill, db };
