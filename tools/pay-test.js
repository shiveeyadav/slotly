// Paid events: host connects Stripe, invitee pays before the time is booked, refunds on cancel. Uses a fake Stripe.
const { spawn } = require('child_process'), http = require('http'), fs = require('fs');
const PORT = 3999, B = 'http://127.0.0.1:' + PORT; let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const S = {}, refunds = []; let lastKey = '';
const fake = http.createServer((q, r) => { let b = ''; q.on('data', c => b += c); q.on('end', () => { r.setHeader('Content-Type', 'application/json'); const f = new URLSearchParams(b), u = q.url; lastKey = q.headers.authorization;
  if (q.headers.authorization === 'Bearer sk_live_badkeybadkey1') { r.statusCode = 401; return r.end(JSON.stringify({ error: { message: 'Invalid API Key provided' } })); }
  if (u.startsWith('/checkout/sessions?limit')) return r.end('{"data":[]}');
  if (u === '/account') return r.end('{"id":"acct_1","email":"host@x.com"}');
  if (q.method === 'POST' && u === '/checkout/sessions') { const id = 'cs_' + Object.keys(S).length; S[id] = { id, mode: f.get('mode'), payment_status: 'unpaid', status: 'open', metadata: { booking: f.get('metadata[booking]'), user: f.get('metadata[user]'), plan: f.get('metadata[plan]') }, amount_total: +f.get('line_items[0][price_data][unit_amount]'), currency: f.get('line_items[0][price_data][currency]'), payment_intent: 'pi_' + id, success: f.get('success_url'), key: q.headers.authorization }; return r.end(JSON.stringify({ id, url: 'https://checkout.stripe.com/pay/' + id })); }
  let m = u.match(/^\/checkout\/sessions\/([\w]+)/); if (m) { const s = S[m[1]]; if (s.mode === 'subscription') return r.end(JSON.stringify({ ...s, status: 'complete', customer: 'cus_1', subscription: { id: 'sub_1', status: 'active', current_period_end: Date.now() / 1000 + 30 * 86400 } })); return r.end(JSON.stringify(s)); }
  if (u === '/refunds') { refunds.push(f.get('payment_intent')); return r.end('{"id":"re_1"}'); }
  if (u.startsWith('/subscriptions')) return r.end(JSON.stringify({ id: 'sub_1', status: 'active', current_period_end: Date.now() / 1000 + 30 * 86400 }));
  r.statusCode = 404; r.end('{}'); }); }).listen(4993);
fs.rmSync('/tmp/slpay', { recursive: true, force: true });
const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: '/tmp/slpay', PUBLIC_URL: B, STRIPE_SECRET_KEY: 'sk_test_platform', STRIPE_API: 'http://127.0.0.1:4993/' }, stdio: 'inherit' });
const j = async (p, o = {}, t) => { const r = await fetch(B + '/api/' + p, { method: o.method || (o.body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); return { s: r.status, d: await r.json().catch(() => null) }; };
(async () => { await new Promise(r => setTimeout(r, 700));
  let r = await j('register', { body: { name: 'coach', password: 'secret1', email: 'coach@x.com', tz: 'Europe/London' } }); const T = r.d.token;
  r = await j('me', { method: 'PUT', body: { stripeKey: 'sk_live_badkeybadkey1' } }, T); ok(r.s === 400 && /did not accept/.test(r.d.error), 'bad Stripe key refused');
  r = await j('me', { method: 'PUT', body: { stripeKey: 'rk_live_goodkey12345' } }, T); ok(r.s === 200 && r.d.pay.connected && r.d.pay.account === 'host@x.com', 'host connects Stripe');
  ok(!JSON.stringify(r.d).includes('rk_live_goodkey'), 'key never sent back');
  const { d: { events } } = await j('events', {}, T); const ev = events[0];
  r = await j('events/' + ev.id, { method: 'PUT', body: { ...ev, price: 40, currency: 'gbp' } }, T); ok(r.s === 402, 'price needs Standard plan');
  r = await j('billing/checkout', { body: { plan: 'standard' } }, T); const sid = r.d.url.split('/').pop(); r = await j('billing/confirm', { body: { session: sid } }, T); ok(r.d.plan === 'standard', 'host on Standard');
  r = await j('events/' + ev.id, { method: 'PUT', body: { ...ev, price: 40, currency: 'gbp' } }, T); ok(r.s === 200 && r.d.price === 40, 'event priced £40');
  r = await j('p/coach/' + ev.slug); ok(r.d.event.price === 40 && r.d.event.currency === 'gbp', 'public page shows price');
  const now = Date.now(); r = await j(`p/coach/${ev.slug}/slots?from=${now}&to=${now + 14 * 864e5}&tz=Europe/London`); const slot = r.d.slots[0]; ok(!!slot, 'free slot found');
  r = await j(`p/coach/${ev.slug}/book`, { body: { name: 'Ana', email: 'ana@x.com', start: slot, tz: 'Europe/London' } }); ok(r.s === 200 && r.d.pay.startsWith('https://checkout.stripe.com/'), 'booking → Stripe checkout');
  const cs = S[r.d.pay.split('/').pop()]; ok(cs.amount_total === 4000 && cs.currency === 'gbp' && cs.key === 'Bearer rk_live_goodkey12345', 'charged £40 on the host\'s own Stripe');
  const bid = cs.metadata.booking, tok = new URL(cs.success.replace('{CHECKOUT_SESSION_ID}', 'x')).searchParams.get('t');
  r = await j(`p/coach/${ev.slug}/slots?from=${now}&to=${now + 14 * 864e5}&tz=Europe/London`); ok(!r.d.slots.includes(slot), 'time is held while paying');
  r = await j(`p/coach/${ev.slug}/book`, { body: { name: 'Bob', email: 'bob@x.com', start: slot, tz: 'Europe/London' } }); ok(r.s === 409, 'nobody else can take it');
  r = await j(`booking/${bid}/paid`, { body: { token: tok } }); ok(r.s === 402, 'not confirmed before paying');
  r = await j('bookings', {}, T); ok(!r.d.bookings.some(b => b.id === bid && b.status === 'confirmed'), 'host does not see it as booked yet');
  cs.payment_status = 'paid';
  r = await j(`booking/${bid}/paid`, { body: { token: tok } }); ok(r.s === 200 && r.d.booking.status === 'confirmed' && r.d.booking.paid.amount === 40, 'paid → confirmed');
  r = await j(`booking/${bid}/paid`, { body: { token: 'wrong' } }); ok(r.s === 404, 'wrong token refused');
  r = await j(`booking/${bid}?t=${tok}`); ok(r.d.booking.paid && r.d.booking.status === 'confirmed', 'invitee page shows paid');
  r = await j(`bookings/${bid}/cancel`, { body: { reason: 'Sick' } }, T); ok(r.s === 200 && refunds.includes(cs.payment_intent), 'host cancels → automatic refund');
  // free event still books instantly
  r = await j('events/' + ev.id, { method: 'PUT', body: { ...ev, price: 0 } }, T); r = await j(`p/coach/${ev.slug}/slots?from=${now}&to=${now + 14 * 864e5}&tz=Europe/London`);
  r = await j(`p/coach/${ev.slug}/book`, { body: { name: 'Cy', email: 'cy@x.com', start: r.d.slots[1], tz: 'Europe/London' } }); ok(r.s === 200 && r.d.booking && !r.d.pay, 'free event books instantly');
  r = await j('me', { method: 'PUT', body: { stripeKey: '' } }, T); ok(!r.d.pay.connected, 'disconnect Stripe');
  console.log(`\n${pass} passed, ${fail} failed`); srv.kill(); fake.close(); process.exit(fail ? 1 : 0);
})();
