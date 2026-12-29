// Text-message reminders: host turns them on (Standard plan), invitee opts in with a mobile number, a fake Twilio gets the reminder ~24 h before.
const { spawn } = require('child_process'), http = require('http'), fs = require('fs');
const PORT = 3987, B = 'http://127.0.0.1:' + PORT; let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const S = {}, TEXTS = [];
const fake = http.createServer((q, r) => { let b = ''; q.on('data', c => b += c); q.on('end', () => { r.setHeader('Content-Type', 'application/json'); const f = new URLSearchParams(b), u = q.url;
  if (u.includes('/Messages.json')) { TEXTS.push({ to: f.get('To'), body: f.get('Body'), from: f.get('From'), auth: q.headers.authorization }); r.statusCode = 201; return r.end('{"sid":"SM1"}'); }
  if (q.method === 'POST' && u === '/checkout/sessions') { const id = 'cs_' + Object.keys(S).length; S[id] = { id, mode: f.get('mode'), status: 'complete', payment_status: 'paid', customer: 'cus_1', metadata: { user: f.get('metadata[user]'), plan: f.get('metadata[plan]') }, subscription: { id: 'sub_1', status: 'active', current_period_end: Date.now() / 1000 + 30 * 86400 } }; return r.end(JSON.stringify({ id, url: 'https://checkout.stripe.com/' + id })); }
  let m = u.match(/^\/checkout\/sessions\/([\w]+)/); if (m) return r.end(JSON.stringify(S[m[1]]));
  if (u.startsWith('/subscriptions')) return r.end(JSON.stringify({ id: 'sub_1', status: 'active', current_period_end: Date.now() / 1000 + 30 * 86400 }));
  r.statusCode = 404; r.end('{}'); }); }).listen(4992);
fs.rmSync('/tmp/slsms', { recursive: true, force: true });
const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: '/tmp/slsms', PUBLIC_URL: B, STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_API: 'http://127.0.0.1:4992/', TWILIO_ACCOUNT_SID: 'AC123', TWILIO_AUTH_TOKEN: 'tok', TWILIO_SMS_FROM: '+447700900000', TWILIO_API: 'http://127.0.0.1:4992/' }, stdio: 'ignore' });
const j = async (p, o = {}, t) => { const r = await fetch(B + '/api/' + p, { method: o.method || (o.body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); return { s: r.status, d: await r.json().catch(() => ({})) }; };
(async () => { try { await new Promise(r => setTimeout(r, 800));
  let r = await j('info'); ok(r.d.sms === true, 'SMS switched on when Twilio is set');
  r = await j('register', { body: { name: 'smshost', password: 'secret1', email: 'h@x.com', tz: 'UTC' } }); const T = r.d.token;
  const all = Object.fromEntries(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map(d => [d, [[0, 1440]]])), sc = await j('schedules', { body: { name: 'Always', tz: 'UTC', rules: all } }, T);
  let { d: { events } } = await j('events', {}, T); let ev = events[0];
  r = await j('events/' + ev.id, { method: 'PUT', body: { ...ev, sms: true, schedule: sc.d.id, notice: 0, increment: 10 } }, T); ev = r.d;
  r = await j('p/smshost/' + ev.slug); ok(r.d.event.sms === false, 'Free plan: no text reminders offered');
  r = await j('billing/checkout', { body: { plan: 'standard' } }, T); const sid = r.d.url.split('/').pop(); r = await j('billing/confirm', { body: { session: sid } }, T); ok(r.d.plan === 'standard', 'host on Standard');
  r = await j('p/smshost/' + ev.slug); ok(r.d.event.sms === true, 'Standard: booking page offers text reminders');
  const now = Date.now(); r = await j(`p/smshost/${ev.slug}/slots?from=${now}&to=${now + 3 * 864e5}&tz=UTC`); const DAY = 864e5;
  const slot = r.d.slots.find(s => s - now > DAY - 28 * 60e3 && s - now <= DAY - 60e3); ok(!!slot, 'a time about 24 h ahead'); if (!slot) console.log('near:', r.d.slots.map(x => ((x - now) / 36e5).toFixed(2)).filter(h => h > 22 && h < 26).join(' '), 'count', r.d.slots.length);
  const later = r.d.slots.find(s => s - now > 2 * DAY);
  r = await j(`p/smshost/${ev.slug}/book`, { body: { name: 'Ana', email: 'ana@x.com', start: slot, tz: 'Europe/London', phone: '+44 7700 900123', smsOk: true } }); ok(r.s === 200, 'invitee books with a mobile and opts in');
  r = await j(`p/smshost/${ev.slug}/book`, { body: { name: 'Bob', email: 'bob@x.com', start: later, tz: 'UTC', phone: '+44 7700 900999', smsOk: false } }); ok(r.s === 200, 'another invitee books without opting in');
  await new Promise(r => setTimeout(r, 65000));
  ok(TEXTS.length === 1 && TEXTS[0].to === '+447700900123' && /Reminder: .* tomorrow/.test(TEXTS[0].body) && TEXTS[0].from === '+447700900000', 'the 24-hour text went to Ana only: ' + JSON.stringify(TEXTS.map(t => t.to + ' ' + t.body.slice(0, 50))));
  ok(TEXTS[0] && TEXTS[0].body.length <= 320 && TEXTS[0].auth === 'Basic ' + Buffer.from('AC123:tok').toString('base64'), 'short text, signed with the Twilio account');
} catch (e) { console.error(e); fail++; } srv.kill(); fake.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); })();
