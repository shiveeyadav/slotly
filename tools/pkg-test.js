// Meeting packages (free + paid with a fake Stripe) and Zoom / Microsoft Teams meeting links (fake OAuth + APIs).
const { spawn } = require('child_process'), http = require('http'), fs = require('fs');
const PORT = 3994, B = 'http://127.0.0.1:' + PORT; let pass = 0, fail = 0; const ok = (c, m, x) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 220))); };
const S = {}, refunds = [], zoomMeet = [], zoomDel = [], teamsMeet = [], teamsDel = [];
const fake = http.createServer((q, r) => { let b = ''; q.on('data', c => b += c); q.on('end', () => { r.setHeader('Content-Type', 'application/json'); const f = new URLSearchParams(b), u = q.url;
  // Stripe
  if (u.startsWith('/stripe/checkout/sessions?limit')) return r.end('{"data":[]}'); if (u === '/stripe/account') return r.end('{"id":"acct_1","email":"host@x.com"}');
  if (q.method === 'POST' && u === '/stripe/checkout/sessions') { const id = 'cs_' + Object.keys(S).length; S[id] = { id, mode: f.get('mode'), payment_status: 'unpaid', status: 'open', metadata: { booking: f.get('metadata[booking]'), pkgbuy: f.get('metadata[pkgbuy]') }, amount_total: +f.get('line_items[0][price_data][unit_amount]'), currency: f.get('line_items[0][price_data][currency]'), payment_intent: 'pi_' + id, success: f.get('success_url'), url: 'https://checkout.stripe.com/c/' + id }; return r.end(JSON.stringify(S[id])); }
  let m = u.match(/^\/stripe\/checkout\/sessions\/([\w]+)/); if (m) { const s = S[m[1]]; if (s.mode === 'subscription') return r.end(JSON.stringify({ ...s, status: 'complete', customer: 'cus_1', subscription: { id: 'sub_1', status: 'active', current_period_end: Date.now() / 1000 + 30 * 86400 }, metadata: { user: 'coach' } })); return r.end(JSON.stringify(s)); }
  if (u === '/stripe/refunds') { refunds.push(f.get('payment_intent')); return r.end('{"id":"re_1"}'); }
  if (u.startsWith('/stripe/subscriptions')) return r.end(JSON.stringify({ id: 'sub_1', status: 'active', current_period_end: Date.now() / 1000 + 30 * 86400 }));
  // Zoom
  if (u === '/zoom/token') { const auth = Buffer.from((q.headers.authorization || '').replace('Basic ', ''), 'base64').toString(); if (auth !== 'zid:zsecret') { r.statusCode = 401; return r.end('{"reason":"bad client"}'); } return r.end(JSON.stringify({ access_token: 'zacc', refresh_token: 'zref', expires_in: 3600 })); }
  if (u === '/zoomapi/users/me') return r.end('{"email":"coach@zoom.us"}');
  if (u === '/zoomapi/users/me/meetings' && q.method === 'POST') { const j = JSON.parse(b); zoomMeet.push(j); return r.end(JSON.stringify({ id: 9000 + zoomMeet.length, join_url: 'https://zoom.us/j/' + (9000 + zoomMeet.length) })); }
  if ((m = u.match(/^\/zoomapi\/meetings\/(\d+)$/)) && q.method === 'DELETE') { zoomDel.push(m[1]); r.statusCode = 204; return r.end(); }
  // Microsoft
  if (u === '/ms/token') { if (f.get('client_secret') !== 'msecret') { r.statusCode = 401; return r.end('{"error":"invalid_client"}'); } return r.end(JSON.stringify({ access_token: 'macc', refresh_token: 'mref', expires_in: 3600 })); }
  if (u === '/graph/me') return r.end('{"mail":"coach@contoso.com"}');
  if (u === '/graph/me/onlineMeetings' && q.method === 'POST') { const j = JSON.parse(b); teamsMeet.push(j); return r.end(JSON.stringify({ id: 'tm' + teamsMeet.length, joinWebUrl: 'https://teams.microsoft.com/l/meetup-join/' + teamsMeet.length })); }
  if ((m = u.match(/^\/graph\/me\/onlineMeetings\/(\w+)$/)) && q.method === 'DELETE') { teamsDel.push(m[1]); r.statusCode = 204; return r.end(); }
  r.statusCode = 404; r.end('{}'); }); }).listen(4995);
fs.rmSync('/tmp/slpkg', { recursive: true, force: true });
const F = 'http://127.0.0.1:4995/';
const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: '/tmp/slpkg', PUBLIC_URL: B, STRIPE_SECRET_KEY: 'sk_test_platform', STRIPE_API: F + 'stripe/',
  ZOOM_CLIENT_ID: 'zid', ZOOM_CLIENT_SECRET: 'zsecret', ZOOM_AUTH_URL: 'https://zoom.us/oauth/authorize', ZOOM_TOKEN_URL: F + 'zoom/token', ZOOM_API: F + 'zoomapi/',
  MS_CLIENT_ID: 'mid', MS_CLIENT_SECRET: 'msecret', MS_TOKEN_URL: F + 'ms/token', MS_API: F + 'graph/' }, stdio: 'inherit' });
const j = async (p, o = {}, t) => { const r = await fetch(B + '/api/' + p, { method: o.method || (o.body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); return { s: r.status, d: await r.json().catch(() => ({})) }; };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => { await wait(800);
  const T = (await j('register', { body: { name: 'coach', password: 'secret1', email: 'coach@x.com', tz: 'Europe/London' } })).d.token;
  const ev = (await j('events', {}, T)).d.events[0], now = Date.now(), slots = async () => (await j(`p/coach/${ev.slug}/slots?from=${now}&to=${now + 14 * 864e5}&tz=Europe/London`)).d.slots;

  // ---- packages ----
  let r = await j('packages', { body: { title: '', event: ev.id, sessions: 3 } }, T); ok(r.s === 400, 'package needs a name');
  r = await j('packages', { body: { title: 'Trial pack', event: 'nope', sessions: 3 } }, T); ok(r.s === 400, 'package needs your own event');
  r = await j('packages', { body: { title: 'Paid pack', event: ev.id, sessions: 5, price: 100 } }, T); ok(r.s === 402, 'paid packages need the Standard plan');
  r = await j('packages', { body: { title: 'Trial pack', event: ev.id, sessions: 2, days: 30, description: 'Two free calls' } }, T); const free = r.d.package; ok(r.s === 200 && free.sessions === 2 && free.price === 0 && free.url.endsWith('/pkg/' + free.id), 'free package created');
  r = await j('pkg/' + free.id); ok(r.s === 200 && r.d.package.title === 'Trial pack' && r.d.host.name === 'coach', 'public package page');
  r = await j('pkg/' + free.id + '/buy', { body: { name: 'Ana', email: 'bad' } }); ok(r.s === 400, 'buyer email checked');
  r = await j('pkg/' + free.id + '/buy', { body: { name: 'Ana', email: 'ana@x.com' } }); const fb = r.d.buy, ftok = r.d.token; ok(r.s === 200 && fb.status === 'paid' && fb.left === 2 && fb.expires > now + 29 * 864e5, 'free package: straight in, 2 sessions, 30 days');
  const pt = new URL(fb.useUrl).searchParams.get('pt'); ok(fb.useUrl.includes(`/coach/${ev.slug}?pass=${fb.id}`) && pt === ftok, 'use link points to the booking page with the pass');
  let sl = await slots();
  r = await j(`p/coach/${ev.slug}/book`, { body: { name: 'Ana', email: 'ana@x.com', start: sl[0], tz: 'Europe/London', pass: fb.id, passToken: 'wrong' } }); ok(r.s === 403, 'wrong pass token refused');
  r = await j(`p/coach/${ev.slug}/book`, { body: { name: 'Ana', email: 'ana@x.com', start: sl[0], tz: 'Europe/London', pass: fb.id, passToken: pt } }); const b1 = r.d.booking; ok(r.s === 200 && b1.status === 'confirmed', 'book session 1 with the package');
  r = await j('pkgbuy/' + fb.id + '?t=' + pt); ok(r.d.buy.left === 1 && r.d.buy.bookings.length === 1, '1 session left');
  r = await j(`p/coach/${ev.slug}/book`, { body: { name: 'Ana', email: 'ana@x.com', start: sl[1], tz: 'Europe/London', pass: fb.id, passToken: pt } }); ok(r.s === 200, 'book session 2');
  r = await j(`p/coach/${ev.slug}/book`, { body: { name: 'Ana', email: 'ana@x.com', start: sl[2], tz: 'Europe/London', pass: fb.id, passToken: pt } }); ok(r.s === 410 && /used all/.test(r.d.error), 'no sessions left → refused');
  r = await j(`booking/${b1.id}/cancel`, { body: { token: b1.token, reason: 'Ill' } }); r = await j('pkgbuy/' + fb.id + '?t=' + pt);
  const far = b1.start - Date.now() > 24 * 36e5; ok(r.d.buy.left === (far ? 1 : 0), far ? 'cancel more than 24 h before → session given back' : 'cancel within 24 h → session used');
  r = await j('packages/' + free.id + '/buyers', {}, T); ok(r.d.buyers.length === 1 && r.d.buyers[0].name === 'Ana', 'host sees the buyer');
  r = await j('packages', {}, T); ok(r.d.packages[0].sold === 1 && r.d.packages[0].used >= 1, 'host sees sold and used counts');

  // paid package
  await j('me', { method: 'PUT', body: { stripeKey: 'rk_live_goodkey12345' } }, T);
  const sid = (await j('billing/checkout', { body: { plan: 'standard' } }, T)).d.url.split('/').pop(); await j('billing/confirm', { body: { session: sid } }, T);
  r = await j('packages', { body: { title: '5 coaching calls', event: ev.id, sessions: 5, price: 200, currency: 'gbp' } }, T); const paid = r.d.package; ok(r.s === 200 && paid.price === 200, 'paid package £200');
  r = await j('pkg/' + paid.id + '/buy', { body: { name: 'Bob', email: 'bob@x.com' } }); ok(r.s === 200 && r.d.pay.startsWith('https://checkout.stripe.com/'), 'paid package → Stripe checkout');
  const cs = S[r.d.pay.split('/').pop()]; ok(cs.amount_total === 20000 && cs.currency === 'gbp', 'charged £200 on the host\'s Stripe');
  const su = new URL(cs.success.replace('{CHECKOUT_SESSION_ID}', cs.id)), bid = su.searchParams.get('b'), btok = su.searchParams.get('t');
  r = await j('pkgbuy/' + bid + '/paid', { body: { token: btok } }); ok(r.s === 402, 'not active before paying');
  r = await j(`p/coach/${ev.slug}/book`, { body: { name: 'Bob', email: 'bob@x.com', start: (await slots())[3], tz: 'Europe/London', pass: bid, passToken: btok } }); ok(r.s === 403, 'unpaid package cannot book');
  cs.payment_status = 'paid'; r = await j('pkgbuy/' + bid + '/paid', { body: { token: btok } }); ok(r.s === 200 && r.d.buy.status === 'paid' && r.d.buy.left === 5, 'paid → 5 sessions ready');
  r = await j(`p/coach/${ev.slug}/book`, { body: { name: 'Bob', email: 'bob@x.com', start: (await slots())[3], tz: 'Europe/London', pass: bid, passToken: btok } }); const pbk = r.d.booking; ok(r.s === 200 && !r.d.pay, 'package session books without paying again (event price ignored)');
  r = await j(`bookings/${pbk.id}/cancel`, { body: { reason: 'Sorry' } }, T); r = await j('pkgbuy/' + bid + '?t=' + btok); ok(r.d.buy.left === 5, 'host cancels → session given back');
  r = await j('packages/' + paid.id, { method: 'PUT', body: { active: false } }, T); ok(r.d.package.active === false, 'take a package off sale');
  r = await j('pkg/' + paid.id); ok(r.s === 404, 'off-sale package cannot be bought');
  r = await j('packages/' + paid.id, { method: 'DELETE' }, T); ok(r.d.archived, 'sold package is archived, not deleted');
  r = await j('pkgbuy/' + bid + '?t=' + btok); ok(r.s === 200 && r.d.buy.left === 5, 'buyer keeps their sessions');

  // ---- Zoom ----
  let me = (await j('me', {}, T)).d; ok(me.video.zoom.ready && !me.video.zoom.connected && me.video.teams.ready, 'Zoom and Teams ready to connect');
  r = await j('video/zoom/connect', { body: {} }, T); const zu = new URL(r.d.url); ok(zu.origin === 'https://zoom.us' && zu.searchParams.get('redirect_uri') === B + '/video/zoom/callback', 'Zoom sign-in link');
  let cb = await fetch(B + '/video/zoom/callback?code=abc&state=' + zu.searchParams.get('state'), { redirect: 'manual' }); ok(cb.status === 302 && cb.headers.get('location').includes('video=ok'), 'Zoom callback connects');
  cb = await fetch(B + '/video/zoom/callback?code=abc&state=' + zu.searchParams.get('state'), { redirect: 'manual' }); ok(cb.headers.get('location').includes('video=expired'), 'state used only once');
  me = (await j('me', {}, T)).d; ok(me.video.zoom.connected && me.video.zoom.email === 'coach@zoom.us' && !JSON.stringify(me).includes('zref'), 'Zoom connected, tokens not sent to the browser');
  r = await j('events', { body: { title: 'Zoom call', duration: 30, slug: 'zoomcall', location: { type: 'zoom' } } }, T); const zev = r.d.event || r.d;
  const zs = (await j(`p/coach/zoomcall/slots?from=${now}&to=${now + 14 * 864e5}&tz=Europe/London`)).d.slots;
  r = await j('p/coach/zoomcall/book', { body: { name: 'Cy', email: 'cy@x.com', start: zs[0], tz: 'Europe/London' } }); const zb = r.d.booking;
  ok(r.s === 200 && zoomMeet.length === 1 && zoomMeet[0].duration === 30 && /Zoom call with Cy/.test(zoomMeet[0].topic), 'booking makes a Zoom meeting', r.d);
  ok(/zoom\.us\/j\/9001/.test(zb.location || ''), 'Zoom link shown on the booking', zb.location);
  r = await j(`booking/${zb.id}/cancel`, { body: { token: zb.token } }); await wait(300); ok(zoomDel.includes('9001'), 'cancel deletes the Zoom meeting');

  // ---- Teams ----
  r = await j('video/teams/connect', { body: {} }, T); const tu = new URL(r.d.url); ok(tu.hostname === 'login.microsoftonline.com' && /OnlineMeetings\.ReadWrite/.test(tu.searchParams.get('scope')), 'Teams sign-in asks for online meetings');
  cb = await fetch(B + '/video/teams/callback?code=abc&state=' + tu.searchParams.get('state'), { redirect: 'manual' }); me = (await j('me', {}, T)).d; ok(me.video.teams.connected && me.video.teams.email === 'coach@contoso.com', 'Teams connected');
  r = await j('events', { body: { title: 'Teams call', duration: 45, slug: 'teamscall', location: { type: 'teams' } } }, T);
  const ts = (await j(`p/coach/teamscall/slots?from=${now}&to=${now + 14 * 864e5}&tz=Europe/London`)).d.slots;
  r = await j('p/coach/teamscall/book', { body: { name: 'Di', email: 'di@x.com', start: ts[0], tz: 'Europe/London' } }); const tb = r.d.booking;
  ok(teamsMeet.length === 1 && teamsMeet[0].subject === 'Teams call with Di' && /teams\.microsoft\.com/.test(tb.location || ''), 'booking makes a Teams meeting', tb.location);
  // reschedule: old meeting removed, new one made
  const ts2 = (await j(`p/coach/teamscall/slots?from=${now}&to=${now + 14 * 864e5}&tz=Europe/London`)).d.slots;
  r = await j('p/coach/teamscall/book', { body: { name: 'Di', email: 'di@x.com', start: ts2[2], tz: 'Europe/London', reschedule: tb.id, token: tb.token } }); await wait(300);
  ok(r.s === 200 && teamsMeet.length === 2 && teamsDel.includes('tm1'), 'reschedule moves the Teams meeting', [teamsMeet.length, teamsDel]);
  r = await j('events', { body: { title: 'Fixed zoom', duration: 30, slug: 'fixedzoom', location: { type: 'zoom', value: 'https://zoom.us/my/coach' } } }, T);
  const fs2 = (await j(`p/coach/fixedzoom/slots?from=${now}&to=${now + 14 * 864e5}&tz=Europe/London`)).d.slots; const before = zoomMeet.length;
  r = await j('p/coach/fixedzoom/book', { body: { name: 'Ed', email: 'ed@x.com', start: fs2[5], tz: 'Europe/London' } }); ok(zoomMeet.length === before && /zoom\.us\/my\/coach/.test(r.d.booking.location), 'a fixed personal link is kept as it is');
  r = await j('video/zoom/disconnect', { body: {} }, T); ok(!r.d.video.zoom.connected, 'disconnect Zoom');

  console.log(`\n${pass} passed, ${fail} failed`); srv.kill(); fake.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); srv.kill(); process.exit(1); });
