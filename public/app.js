// Slotly front end: landing, sign up / log in, the host app (meetings, event types, availability, integrations,
// settings, billing) and the public pages (profile, booking flow, reschedule / cancel).
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let token = localStorage.getItem('sl_tok') || '', me = null, INFO = {};
const EMBED = new URLSearchParams(location.search).get('embed') === '1';
async function api(path, opts = {}) {
  const r = await fetch('/api/' + path, { method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({})); if (r.status === 401 && token && !/login|register/.test(path)) { token = ''; localStorage.removeItem('sl_tok'); me = null; }
  if (!r.ok) { const e = new Error(j.error || 'Something went wrong'); Object.assign(e, j, { status: r.status }); throw e; } return j;
}
function toast(m, ms = 2600) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), ms); }
function modal(html) { $('#mcard').innerHTML = html; $('#modal').hidden = false; setTimeout(() => { const f = $('#mcard input,#mcard textarea,#mcard button'); f && f.focus(); }, 0); }
const closeModal = () => { $('#modal').hidden = true; };
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
function go(p) { history.pushState(null, '', p); route(); }
document.addEventListener('click', e => { const a = e.target.closest('a[data-nav]'); if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); go(a.getAttribute('href')); } });
window.addEventListener('popstate', route);
const copy = async (t, msg = 'Link copied') => { try { await navigator.clipboard.writeText(t); toast(msg); } catch (_) { prompt('Copy this:', t); } };

// ---------- time ----------
const myTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (_) { return 'UTC'; } };
const TZS = (() => { try { return Intl.supportedValuesOf('timeZone'); } catch (_) { return ['UTC', 'Europe/London', 'Europe/Lisbon', 'Europe/Paris', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Sao_Paulo']; } })();
const tzLabel = (tz, t = Date.now()) => { let off = ''; try { off = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date(t)).find(p => p.type === 'timeZoneName').value; } catch (_) {} return `${tz.replace(/_/g, ' ')} (${off.replace('GMT', 'UTC')})`; };
const tzSelect = (sel, id = 'tz') => `<select id="${id}" aria-label="Time zone">${(TZS.includes(sel) ? TZS : [sel, ...TZS]).map(z => `<option value="${z}" ${z === sel ? 'selected' : ''}>${esc(tzLabel(z))}</option>`).join('')}</select>`;
const dayKey = (t, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
const fTime = (t, tz, h24) => new Intl.DateTimeFormat(h24 ? 'en-GB' : 'en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: !h24 }).format(new Date(t)).toLowerCase().replace(' ', '');
const fDay = (t, tz, o = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) => new Intl.DateTimeFormat('en-US', { timeZone: tz, ...o }).format(new Date(t));
const minToT = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, tToMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const LOC = { meet: ['🎥', 'Google Meet'], zoom: ['📹', 'Zoom'], phone: ['📞', 'Phone call'], inperson: ['📍', 'In person'], custom: ['🔗', 'Custom location'], ask: ['❔', 'Invitee chooses location'] };
const locShow = l => { const [i, n] = LOC[l.type] || LOC.custom; return `${i} ${esc(l.type === 'inperson' || l.type === 'custom' ? l.value || n : n)}`; };
const durTxt = m => m < 60 ? m + ' min' : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h${m > 60 ? 'rs' : 'r'}`;

// ---------- landing & auth ----------
function landing() {
  $('#root').innerHTML = `<header class="lhead"><a class="brand" href="/" data-nav><img src="/icon.svg" width="30" height="30" alt="">Slotly</a><span class="sp"></span>${me ? '<a class="btn go" href="/app" data-nav>Open my Slotly</a>' : '<a class="btn ghost" href="/login" data-nav>Log in</a><a class="btn go" href="/signup" data-nav>Sign up free</a>'}</header>
  <section class="lhero"><div><h1>Share a link. Get booked. Skip the back-and-forth.</h1><p>Slotly shows people only the times you're really free, in their own time zone, and puts the meeting in both calendars with a reminder.</p>
    <div class="row"><a class="btn go big" href="/signup" data-nav>Create your link, free</a><a class="btn big" href="#how">How it works</a></div></div>
    <div class="mock" aria-hidden="true"><div><b>30 Minute Meeting</b><p class="dim" style="margin:2px 0 12px;font-size:13px">🎥 Google Meet · 30 min</p><div class="mcal">${'SMTWTFS'.split('').map(d => `<b>${d}</b>`).join('')}${Array.from({ length: 35 }, (_, i) => { const d = i - 1; return d < 1 || d > 31 ? '<span></span>' : `<span class="${d === 18 ? 's' : [6, 7, 8, 13, 14, 15, 19, 20, 21, 22, 27, 28].includes(d) ? 'a' : ''}">${d}</span>`; }).join('')}</div></div>
      <div class="mt"><b style="font-size:13px">Friday, Dec 18</b>${['9:00am', '9:30am', '11:00am', '2:30pm', '4:00pm'].map((t, i) => `<span class="${i === 2 ? 's' : ''}">${t}</span>`).join('')}</div></div></section>
  <section class="lsec" id="how"><h2>Everything you'd expect from a scheduling tool</h2><div class="feats">
    ${[['Your calendar, respected', 'Connect your Google, Outlook or Apple calendar link and Slotly never offers a time you are busy.'], ['Any time zone', 'Invitees see times in their own zone. Daylight saving is handled.'], ['Event types', 'Quick calls, demos, group sessions. Each with its own length, location and questions.'],
      ['Buffers and limits', 'Breaks before and after, minimum notice, a daily cap, and how far ahead people can book.'], ['Invites and reminders', 'Calendar invites for both of you, and e-mail reminders a day and an hour before.'], ['Reschedule or cancel', 'Every invitee gets a link to move or cancel. No e-mail ping-pong.'],
      ['On your website', 'Embed the booking page inline or as a pop-up button with one line of code.'], ['Calendar feed', 'Subscribe to your bookings in any calendar app.'], ['Group events', 'Webinars and classes with a set number of seats.']].map(([t, d]) => `<div class="feat"><h3>${t}</h3><p>${d}</p></div>`).join('')}
  </div></section><footer class="lfoot">© Slotly · <a href="/plans" data-nav>Pricing</a></footer>`;
}
function authPage(isNew) {
  $('#root').innerHTML = `<header class="lhead"><a class="brand" href="/" data-nav><img src="/icon.svg" width="30" height="30" alt="">Slotly</a></header><div class="auth"><h1>${isNew ? 'Create your free account' : 'Log in'}</h1>
    <form id="af">${isNew ? '<label class="lab" for="ad">Your name</label><input id="ad" type="text" maxlength="60" autocomplete="name" required><label class="lab" for="ae">Email <span class="dim">(for booking notifications)</span></label><input id="ae" type="email" autocomplete="email">' : ''}
    <label class="lab" for="au">${isNew ? 'Your link' : 'Link name'}</label>${isNew ? '<div class="row" style="gap:4px;flex-wrap:nowrap"><span class="dim" style="white-space:nowrap">' + esc(location.host) + '/</span><input id="au" type="text" maxlength="30" autocomplete="username" required pattern="[a-z0-9][a-z0-9_\\-]{2,29}"></div>' : '<input id="au" type="text" autocomplete="username" required>'}
    <label class="lab" for="ap">Password</label><input id="ap" type="password" minlength="6" autocomplete="${isNew ? 'new-password' : 'current-password'}" required>
    <div class="row" style="margin-top:18px"><button class="btn go" type="submit">${isNew ? 'Create account' : 'Log in'}</button><a href="${isNew ? '/login' : '/signup'}" data-nav>${isNew ? 'I have an account' : 'Create an account'}</a></div><p id="aerr" style="color:var(--red)"></p></form></div>`;
  if (isNew) $('#ad').oninput = e => { if (!$('#au').dataset.touched) $('#au').value = e.target.value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30); };
  if (isNew) $('#au').oninput = e => { e.target.dataset.touched = 1; e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''); };
  $('#af').onsubmit = async e => { e.preventDefault(); try { const j = await api(isNew ? 'register' : 'login', { body: { name: $('#au').value.trim().toLowerCase(), password: $('#ap').value, ...(isNew ? { display: $('#ad').value, email: $('#ae').value, tz: myTz() } : {}) } });
    token = j.token; localStorage.setItem('sl_tok', token); me = j.me; go(isNew ? '/app/events?welcome=1' : '/app'); } catch (er) { $('#aerr').textContent = er.message; } };
}

// ---------- host app ----------
const NAV = [['/app', '📅', 'Meetings'], ['/app/events', '🔗', 'Event types'], ['/app/availability', '🕘', 'Availability'], ['/app/integrations', '🧩', 'Calendar & embed'], ['/app/settings', '⚙️', 'Settings'], ['/app/billing', '💳', 'Plan & billing']];
const myLink = () => location.origin + '/' + me.name;
function shell(inner, active) {
  $('#root').innerHTML = `<div class="shell"><nav class="side" id="side" aria-label="Main"><a class="brand" href="/app" data-nav><img src="/icon.svg" width="28" height="28" alt="">Slotly</a>
    ${NAV.map(([h, i, n]) => `<a class="nav ${h === active ? 'on' : ''}" href="${h}" data-nav><span>${i}</span>${n}</a>`).join('')}
    <div class="bot"><b>${esc(me.display)}</b><br>${me.plan === 'free' ? 'Free plan · <a href="/app/billing" data-nav>Upgrade</a>' : (me.plan === 'teams' ? 'Teams' : 'Standard') + ' plan'}<br><a href="#" id="lo">Log out</a></div></nav>
    <main class="main"><div class="row" style="margin-bottom:6px"><button class="btn small mob" id="mnu" aria-label="Menu">☰</button></div>
      <div class="linkbar"><span>Your page:</span><code>${esc(myLink().replace(/^https?:\/\//, ''))}</code><button class="btn small" id="cpl">Copy link</button><a class="btn small" href="/${me.name}" target="_blank" rel="noopener">View ↗</a></div>${inner}</main></div>`;
  $('#cpl').onclick = () => copy(myLink()); $('#lo').onclick = async e => { e.preventDefault(); try { await api('logout', { body: {} }); } catch (_) {} token = ''; localStorage.removeItem('sl_tok'); me = null; go('/'); };
  $('#mnu').onclick = () => $('#side').classList.toggle('open');
}
async function meetings() {
  shell(`<h1>Meetings</h1><div class="tabs" role="tablist">${['Upcoming', 'Past', 'Cancelled'].map((t, i) => `<button data-tab="${i}" role="tab">${t}</button>`).join('')}</div><div id="ml"><p class="dim">Loading…</p></div>`, '/app');
  const { bookings } = await api('bookings'); let tab = 0;
  const draw = () => { $$('.tabs button').forEach(b => b.classList.toggle('on', +b.dataset.tab === tab));
    const now = Date.now(), list = bookings.filter(b => tab === 2 ? b.status === 'cancelled' : b.status === 'confirmed' && (tab === 0 ? b.end > now : b.end <= now)); if (tab === 1) list.reverse();
    let last = ''; $('#ml').innerHTML = list.map(b => { const d = fDay(b.start, me.tz); const head = d !== last ? `<div class="day">${d.toUpperCase()}</div>` : ''; last = d;
      return head + `<div class="meet ${b.status === 'cancelled' ? 'cx' : ''}"><div class="t"><span class="dot" style="background:${b.color || '#0b6e4f'}"></span>${fTime(b.start, me.tz)} – ${fTime(b.end, me.tz)}</div><div><b>${esc(b.invitee.name)}</b><br><span class="dim">Event type <b>${esc(b.eventTitle || '')}</b></span></div>
        <div class="row">${b.status === 'confirmed' && b.end > now ? `<button class="btn small" data-cx="${b.id}">Cancel</button>` : ''}</div>
        <details><summary>Details</summary><p><b>Email</b> ${esc(b.invitee.email)}<br><b>Location</b> ${esc(b.location || '—')}<br><b>Invitee time zone</b> ${esc(b.invitee.tz || '')}${b.invitee.phone ? `<br><b>Phone</b> ${esc(b.invitee.phone)}` : ''}${b.invitee.notes ? `<br><b>Notes</b> ${esc(b.invitee.notes)}` : ''}${Object.entries(b.invitee.answers || {}).map(([k, v]) => `<br><b>${esc(k)}</b> ${esc(v)}`).join('')}${b.reason ? `<br><b>Cancel reason</b> ${esc(b.reason)}` : ''}<br><span class="dim small">Booked ${fDay(b.created, me.tz, { month: 'short', day: 'numeric' })}</span></p>
        ${b.status === 'confirmed' ? `<button class="btn small" data-cp="${esc(b.manage)}">Copy reschedule link</button>` : ''}</details></div>`; }).join('') || `<div class="empty">${tab === 0 ? 'No upcoming meetings yet. Share your link to get booked!' : tab === 1 ? 'No past meetings.' : 'No cancelled meetings.'}</div>`;
    $$('[data-cp]').forEach(b => b.onclick = () => copy(b.dataset.cp));
    $$('[data-cx]').forEach(b => b.onclick = () => { modal(`<h3>Cancel this meeting?</h3><p class="dim">${esc(bookings.find(x => x.id === b.dataset.cx).invitee.name)} will get an e-mail.</p><label class="lab" for="cr">Reason (optional)</label><textarea id="cr" rows="3" maxlength="500"></textarea><div class="row" style="margin-top:14px"><button class="btn go" id="cok" style="background:var(--red);border-color:var(--red)">Cancel meeting</button><button class="btn" id="cno">Keep it</button></div>`);
      $('#cno').onclick = closeModal; $('#cok').onclick = async () => { try { const j = await api('bookings/' + b.dataset.cx + '/cancel', { body: { reason: $('#cr').value } }); Object.assign(bookings.find(x => x.id === j.id), j); closeModal(); toast('Meeting cancelled'); draw(); } catch (e) { toast(e.message); } }; }); };
  $$('.tabs button').forEach(b => b.onclick = () => { tab = +b.dataset.tab; draw(); }); draw();
}
async function eventTypes() {
  shell(`<div class="row between"><h1>Event types</h1><button class="btn go" id="newev">＋ New event type</button></div>${new URLSearchParams(location.search).has('welcome') ? `<div class="card" style="background:var(--gs);border-color:#cde6da"><h3>Welcome to Slotly 🎉</h3><p style="margin:0">We made a 30-minute meeting and set your hours to Monday–Friday, 9 am–5 pm. Copy your link above and share it, or change your <a href="/app/availability" data-nav>availability</a>.</p></div>` : ''}<div class="evgrid" id="eg"></div>`, '/app/events');
  const { events } = await api('events');
  $('#eg').innerHTML = events.map(e => `<div class="evc ${e.active ? '' : 'off'}"><div class="bar" style="background:${e.color}"></div><div class="in"><h3>${esc(e.title)}</h3><p class="dim" style="margin:0">${durTxt(e.duration)} · ${e.seats > 1 ? `Group (${e.seats} seats)` : 'One-on-one'}${e.secret ? ' · Secret' : ''}</p><p class="dim small" style="margin:6px 0 0">${locShow(e.location)}</p><a href="/${me.name}/${e.slug}" target="_blank" rel="noopener" class="small">/${me.name}/${e.slug}</a></div>
    <div class="ft"><label class="sw" title="On / off"><input type="checkbox" data-tg="${e.id}" ${e.active ? 'checked' : ''} aria-label="Turn ${esc(e.title)} on or off"><span></span></label><div class="row" style="gap:4px"><button class="btn small" data-cp="${e.slug}">Copy link</button><a class="btn small" href="/app/events/${e.id}" data-nav>Edit</a><button class="btn small ghost" data-more="${e.id}" aria-label="More">⋯</button></div></div></div>`).join('') || '<div class="empty">No event types yet.</div>';
  $('#newev').onclick = () => go('/app/events/new');
  $$('[data-cp]').forEach(b => b.onclick = () => copy(myLink() + '/' + b.dataset.cp));
  $$('[data-tg]').forEach(i => i.onchange = async () => { const e = events.find(x => x.id === i.dataset.tg); try { await api('events/' + e.id, { method: 'PUT', body: { ...e, active: i.checked } }); e.active = i.checked; i.closest('.evc').classList.toggle('off', !i.checked); } catch (er) { i.checked = !i.checked; er.needPlan ? planNudge(er.message) : toast(er.message); } });
  $$('[data-more]').forEach(b => b.onclick = () => { const e = events.find(x => x.id === b.dataset.more); modal(`<h3>${esc(e.title)}</h3><div class="row"><button class="btn" id="mdup">⧉ Duplicate</button><button class="btn danger" id="mdel">🗑 Delete</button><button class="btn" id="memb">&lt;/&gt; Embed</button></div>`);
    $('#mdup').onclick = async () => { try { await api('events', { body: { ...e, title: e.title + ' (copy)', slug: e.slug + '-copy', active: false } }); closeModal(); eventTypes(); } catch (er) { toast(er.message); } };
    $('#mdel').onclick = async () => { if (!confirm('Delete this event type? Booked meetings stay.')) return; await api('events/' + e.id, { method: 'DELETE' }); closeModal(); eventTypes(); };
    $('#memb').onclick = () => { closeModal(); go('/app/integrations?ev=' + e.slug); }; });
}
function planNudge(msg) { modal(`<h3>Upgrade to Standard</h3><p>${esc(msg)}</p><div class="row"><a class="btn go" href="/app/billing" data-nav id="pn">See plans</a><button class="btn" id="pc">Not now</button></div>`); $('#pc').onclick = closeModal; $('#pn').onclick = e => { e.preventDefault(); closeModal(); go('/app/billing'); }; }
async function eventEditor(eid) {
  const [{ events }, { schedules }] = await Promise.all([api('events'), api('schedules')]);
  const e = eid === 'new' ? { title: '', duration: 30, description: '', color: '#0b6e4f', location: { type: 'meet', value: '' }, schedule: schedules[0] && schedules[0].id, bufBefore: 0, bufAfter: 0, notice: 240, maxPerDay: 0, window: 60, increment: 0, questions: [], seats: 1, active: true, secret: false, reminders: true } : events.find(x => x.id === eid);
  if (!e) return go('/app/events');
  const colors = ['#0b6e4f', '#1d4ed8', '#7c3aed', '#db2777', '#ea580c', '#ca8a04', '#0891b2', '#14161f'];
  shell(`<div class="row between"><h1>${eid === 'new' ? 'New event type' : 'Edit event type'}</h1><div class="row"><a class="btn" href="/app/events" data-nav>Cancel</a><button class="btn go" id="esave">Save</button></div></div>
    <div class="card"><h3>What is this event?</h3><label class="lab" for="et">Event name</label><input id="et" type="text" maxlength="80" value="${esc(e.title)}" placeholder="e.g. Intro call">
      <div class="fgrid"><div><label class="lab" for="edur">Duration</label><select id="edur">${[15, 20, 30, 45, 60, 90, 120].map(d => `<option value="${d}" ${e.duration === d ? 'selected' : ''}>${durTxt(d)}</option>`).join('')}<option value="custom" ${[15, 20, 30, 45, 60, 90, 120].includes(e.duration) ? '' : 'selected'}>Custom…</option></select><input id="edurc" type="number" min="5" max="720" value="${e.duration}" style="margin-top:6px;${[15, 20, 30, 45, 60, 90, 120].includes(e.duration) ? 'display:none' : ''}" aria-label="Minutes"></div>
      <div><label class="lab" for="eslug">Link</label><div class="row" style="gap:4px;flex-wrap:nowrap"><span class="dim small" style="white-space:nowrap">/${me.name}/</span><input id="eslug" type="text" maxlength="40" value="${esc(e.slug || '')}" placeholder="intro-call"></div></div></div>
      <label class="lab">Location</label><div class="fgrid"><select id="eloc">${Object.entries(LOC).map(([k, [i, n]]) => `<option value="${k}" ${e.location.type === k ? 'selected' : ''}>${i} ${n}</option>`).join('')}</select><input id="elocv" type="text" maxlength="300" value="${esc(e.location.value || '')}" placeholder=""></div><p class="hint" id="elochint"></p>
      <label class="lab" for="edesc">Description</label><textarea id="edesc" rows="4" maxlength="2000" placeholder="What will you talk about? Anything to prepare?">${esc(e.description)}</textarea>
      <label class="lab">Color</label><div class="row" id="ecol">${colors.map(c => `<button type="button" data-c="${c}" style="width:30px;height:30px;border-radius:50%;border:3px solid ${c === e.color ? '#14161f' : '#fff'};background:${c};cursor:pointer;box-shadow:0 0 0 1px #ddd" aria-label="${c}"></button>`).join('')}</div></div>
    <div class="card"><h3>When can people book?</h3><label class="lab" for="esch">Availability</label><select id="esch">${schedules.map(s => `<option value="${s.id}" ${s.id === e.schedule ? 'selected' : ''}>${esc(s.name)} · ${esc(s.tz)}</option>`).join('')}</select><p class="hint"><a href="/app/availability" data-nav>Edit availability</a></p>
      <div class="fgrid"><div><label class="lab" for="ewin">Booking window</label><div class="row" style="flex-wrap:nowrap"><input id="ewin" type="number" min="1" max="365" value="${e.window}"><span class="dim">days into the future</span></div></div>
      <div><label class="lab" for="enot">Minimum notice</label><select id="enot">${[[0, 'None'], [30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [720, '12 hours'], [1440, '1 day'], [2880, '2 days'], [10080, '1 week']].map(([v, n]) => `<option value="${v}" ${e.notice === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label class="lab" for="ebb">Buffer before</label><select id="ebb">${[0, 5, 10, 15, 30, 45, 60].map(v => `<option value="${v}" ${e.bufBefore === v ? 'selected' : ''}>${v ? v + ' min' : 'None'}</option>`).join('')}</select></div>
      <div><label class="lab" for="eba">Buffer after</label><select id="eba">${[0, 5, 10, 15, 30, 45, 60].map(v => `<option value="${v}" ${e.bufAfter === v ? 'selected' : ''}>${v ? v + ' min' : 'None'}</option>`).join('')}</select></div>
      <div><label class="lab" for="emax">Max meetings a day</label><input id="emax" type="number" min="0" max="100" value="${e.maxPerDay}"><p class="hint">0 = no limit</p></div>
      <div><label class="lab" for="einc">Start times every</label><select id="einc">${[[0, 'Event length'], [10, '10 min'], [15, '15 min'], [20, '20 min'], [30, '30 min'], [60, '60 min']].map(([v, n]) => `<option value="${v}" ${e.increment === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div></div>
    <div class="card"><h3>Questions for invitees</h3><p class="hint">Name and email are always asked. Add your own:</p><div class="qs" id="eqs"></div><button class="btn small" id="eqadd">＋ Add a question</button></div>
    <div class="card"><h3>More options</h3><div class="fgrid"><div><label class="lab" for="eseats">Seats per time slot</label><input id="eseats" type="number" min="1" max="500" value="${e.seats}"><p class="hint">More than 1 makes it a group event (class, webinar).</p></div>
      <div><label class="lab">&nbsp;</label><label class="row"><input type="checkbox" id="esec" ${e.secret ? 'checked' : ''}> Secret: only people with the link can book (hidden on your page)</label><label class="row"><input type="checkbox" id="erem" ${e.reminders ? 'checked' : ''}> E-mail reminders 24 h and 1 h before</label></div></div></div>`, '/app/events');
  let color = e.color, qs = (e.questions || []).map(q => ({ ...q }));
  const lochint = () => { const t = $('#eloc').value, v = $('#elocv'); v.style.display = ['meet', 'zoom', 'phone', 'inperson', 'custom'].includes(t) ? '' : 'none';
    v.placeholder = { meet: 'Your Google Meet link (optional)', zoom: 'Your Zoom link (optional)', phone: 'Your number, or leave empty to call the invitee', inperson: 'Address', custom: 'Where?' }[t] || '';
    $('#elochint').textContent = { meet: 'Paste your personal Meet link and it goes into the invite.', zoom: 'Paste your personal Zoom link and it goes into the invite.', phone: 'Empty: Slotly asks the invitee for their number.', ask: 'The invitee types where to meet.' }[t] || ''; };
  $('#eloc').onchange = lochint; lochint();
  $('#edur').onchange = () => { $('#edurc').style.display = $('#edur').value === 'custom' ? '' : 'none'; if ($('#edur').value !== 'custom') $('#edurc').value = $('#edur').value; };
  $$('#ecol [data-c]').forEach(b => b.onclick = () => { color = b.dataset.c; $$('#ecol [data-c]').forEach(x => x.style.borderColor = x === b ? '#14161f' : '#fff'); });
  const drawQ = () => { $('#eqs').innerHTML = qs.map((q, i) => `<div class="q"><input type="text" value="${esc(q.label)}" data-ql="${i}" maxlength="120" placeholder="Question" aria-label="Question"><select data-qt="${i}" aria-label="Answer type">${[['text', 'Short answer'], ['textarea', 'Long answer'], ['phone', 'Phone number']].map(([v, n]) => `<option value="${v}" ${q.type === v ? 'selected' : ''}>${n}</option>`).join('')}</select><label class="small row" style="gap:4px"><input type="checkbox" data-qr="${i}" ${q.required ? 'checked' : ''}> Required</label><button class="btn small ghost" data-qd="${i}" aria-label="Remove">✕</button></div>`).join('');
    $$('[data-ql]').forEach(x => x.oninput = () => qs[+x.dataset.ql].label = x.value); $$('[data-qt]').forEach(x => x.onchange = () => qs[+x.dataset.qt].type = x.value); $$('[data-qr]').forEach(x => x.onchange = () => qs[+x.dataset.qr].required = x.checked); $$('[data-qd]').forEach(x => x.onclick = () => { qs.splice(+x.dataset.qd, 1); drawQ(); }); };
  drawQ(); $('#eqadd').onclick = () => { qs.push({ label: '', type: 'text', required: false }); drawQ(); };
  $('#esave').onclick = async () => {
    const body = { title: $('#et').value, slug: $('#eslug').value, duration: +$('#edurc').value, description: $('#edesc').value, color, location: { type: $('#eloc').value, value: $('#elocv').value }, schedule: $('#esch').value, window: +$('#ewin').value, notice: +$('#enot').value,
      bufBefore: +$('#ebb').value, bufAfter: +$('#eba').value, maxPerDay: +$('#emax').value, increment: +$('#einc').value, questions: qs, seats: +$('#eseats').value, secret: $('#esec').checked, reminders: $('#erem').checked, active: e.active };
    try { await api(eid === 'new' ? 'events' : 'events/' + eid, { method: eid === 'new' ? 'POST' : 'PUT', body }); toast('Saved'); go('/app/events'); } catch (er) { er.needPlan ? planNudge(er.message) : toast(er.message, 4000); }
  };
}
async function availability() {
  const { schedules } = await api('schedules'); let cur = schedules[0];
  const DN = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
  const draw = () => {
    shell(`<div class="row between"><h1>Availability</h1><div class="row"><select id="schs" aria-label="Schedule">${schedules.map(s => `<option value="${s.id}" ${s.id === cur.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select><button class="btn" id="schn">＋ New schedule</button></div></div>
      <div class="card"><div class="fgrid"><div><label class="lab" for="schname">Schedule name</label><input id="schname" type="text" maxlength="60" value="${esc(cur.name)}"></div><div><label class="lab" for="tz">Time zone</label>${tzSelect(cur.tz)}</div></div></div>
      <div class="card hours"><h3>Weekly hours</h3>${DN.map(([k, n]) => `<div class="r"><label class="row"><input type="checkbox" data-day="${k}" ${(cur.rules[k] || []).length ? 'checked' : ''}> <b>${n}</b></label><div>${(cur.rules[k] || []).map(([a, b], i) => `<div class="iv"><input type="time" value="${minToT(a)}" data-a="${k}:${i}" aria-label="${n} from"> – <input type="time" value="${minToT(b)}" data-b="${k}:${i}" aria-label="${n} to"><button class="btn small ghost" data-rm="${k}:${i}" aria-label="Remove">✕</button></div>`).join('') || '<span class="dim">Unavailable</span>'}</div>
        <div class="row" style="gap:4px"><button class="btn small ghost" data-add="${k}" title="Add hours" aria-label="Add hours on ${n}">＋</button><button class="btn small ghost" data-copy="${k}" title="Copy to all days" aria-label="Copy ${n} to all days">⧉</button></div></div>`).join('')}</div>
      <div class="card"><h3>Date overrides</h3><p class="hint">Days off or different hours on specific dates.</p><div id="ovl">${Object.entries(cur.overrides || {}).sort().map(([d, iv]) => `<div class="row" style="justify-content:space-between;border-bottom:1px solid #f0eee8;padding:8px 0"><span><b>${fDay(Date.parse(d + 'T12:00:00Z'), 'UTC', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</b> · ${iv.length ? iv.map(([a, b]) => minToT(a) + '–' + minToT(b)).join(', ') : 'Unavailable'}</span><button class="btn small ghost" data-ovd="${d}">✕</button></div>`).join('') || '<p class="dim">No overrides.</p>'}</div>
        <div class="row" style="margin-top:10px"><input type="date" id="ovd" style="width:auto" aria-label="Date"><label class="row small"><input type="checkbox" id="ovoff" checked> Day off</label><span id="ovt" style="display:none"><input type="time" id="ova" value="10:00" style="width:110px" aria-label="From"> – <input type="time" id="ovb" value="14:00" style="width:110px" aria-label="To"></span><button class="btn small" id="ovadd">Add</button></div></div>
      <div class="row"><button class="btn go" id="schsave">Save availability</button>${schedules.length > 1 ? '<button class="btn danger" id="schdel">Delete schedule</button>' : ''}</div>`, '/app/availability');
    const read = () => { cur.name = $('#schname').value; cur.tz = $('#tz').value; DN.forEach(([k]) => { const on = $(`[data-day=${k}]`).checked; if (!on) { cur.rules[k] = []; return; } cur.rules[k] = (cur.rules[k] || []).map((_, i) => [tToMin($(`[data-a="${k}:${i}"]`).value || '09:00'), tToMin($(`[data-b="${k}:${i}"]`).value || '17:00')]); }); };
    $$('[data-day]').forEach(c => c.onchange = () => { read(); const k = c.dataset.day; cur.rules[k] = c.checked ? [[540, 1020]] : []; draw(); });
    $$('[data-add]').forEach(b => b.onclick = () => { read(); const k = b.dataset.add, l = cur.rules[k] || [], last = l[l.length - 1]; l.push(last ? [Math.min(1380, last[1] + 60), Math.min(1440, last[1] + 120)] : [540, 1020]); cur.rules[k] = l; draw(); });
    $$('[data-rm]').forEach(b => b.onclick = () => { read(); const [k, i] = b.dataset.rm.split(':'); cur.rules[k].splice(+i, 1); draw(); });
    $$('[data-copy]').forEach(b => b.onclick = () => { read(); const src = cur.rules[b.dataset.copy] || []; DN.forEach(([k]) => { if (k !== 'sat' && k !== 'sun' || src.length && false) cur.rules[k] = src.map(x => [...x]); }); toast('Copied to Monday–Friday'); draw(); });
    $('#ovoff').onchange = e => $('#ovt').style.display = e.target.checked ? 'none' : '';
    $('#ovadd').onclick = () => { read(); const d = $('#ovd').value; if (!d) return toast('Pick a date'); cur.overrides = cur.overrides || {}; cur.overrides[d] = $('#ovoff').checked ? [] : [[tToMin($('#ova').value), tToMin($('#ovb').value)]]; draw(); };
    $$('[data-ovd]').forEach(b => b.onclick = () => { read(); delete cur.overrides[b.dataset.ovd]; draw(); });
    $('#schs').onchange = e => { read(); cur = schedules.find(s => s.id === e.target.value); draw(); };
    $('#schn').onclick = async () => { const s = await api('schedules', { body: { name: 'New schedule', tz: me.tz, rules: { mon: [[540, 1020]], tue: [[540, 1020]], wed: [[540, 1020]], thu: [[540, 1020]], fri: [[540, 1020]] } } }); schedules.push(s); cur = s; draw(); };
    $('#schsave').onclick = async () => { read(); for (const k in cur.rules) for (const [a, b] of cur.rules[k]) if (b <= a) return toast('An end time is before its start time.'); try { Object.assign(cur, await api('schedules/' + cur.id, { method: 'PUT', body: cur })); toast('Availability saved'); } catch (e) { toast(e.message); } };
    if ($('#schdel')) $('#schdel').onclick = async () => { try { await api('schedules/' + cur.id, { method: 'DELETE' }); schedules.splice(schedules.indexOf(cur), 1); cur = schedules[0]; draw(); } catch (e) { toast(e.message, 4000); } };
  };
  draw();
}
async function integrations() {
  const { events } = await api('events'), pick = new URLSearchParams(location.search).get('ev') || (events[0] && events[0].slug) || '';
  const feed = location.origin + '/cal/' + me.feed + '.ics';
  shell(`<h1>Calendar & embed</h1>
    <div class="card"><h3>📆 Check my calendar for conflicts ${me.plan === 'free' ? '<span class="dim small">· Standard</span>' : ''}</h3><p class="hint">Paste the <b>secret iCal address</b> of your calendar. Slotly then hides any time you're already busy.</p>
      <details class="hint"><summary>Where do I find it?</summary><p><b>Google Calendar:</b> Settings → your calendar → Integrate calendar → "Secret address in iCal format".<br><b>Outlook:</b> Settings → Calendar → Shared calendars → Publish a calendar → ICS link.<br><b>Apple iCloud:</b> Calendar → share → Public calendar → copy link.</p></details>
      <div class="row" style="flex-wrap:nowrap"><input id="ics" type="url" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" value="${esc(me.ics)}"><button class="btn go" id="icss">Connect</button></div>
      <p class="hint" id="icsm">${me.ics ? (me.icsError ? '⚠ ' + esc(me.icsError) : '✓ Connected. Busy times are checked every 10 minutes.') : ''}</p></div>
    <div class="card"><h3>📥 Add Slotly bookings to my calendar</h3><p class="hint">Subscribe to this link in Google Calendar ("Other calendars → From URL"), Outlook or Apple Calendar. New bookings show up automatically.</p>
      <div class="row" style="flex-wrap:nowrap"><input type="text" readonly value="${esc(feed)}" aria-label="Calendar feed link"><button class="btn" id="fcp">Copy</button></div><p class="hint"><a href="#" id="fre">Make a new private link</a> (the old one stops working)</p></div>
    <div class="card"><h3>&lt;/&gt; Put booking on your website</h3><label class="lab" for="embev">Event</label><select id="embev"><option value="">My whole page</option>${events.map(e => `<option value="${e.slug}" ${e.slug === pick ? 'selected' : ''}>${esc(e.title)}</option>`).join('')}</select>
      <label class="lab">Inline (the booking page inside your page)</label><textarea id="emb1" rows="2" readonly></textarea><label class="lab">Pop-up button</label><textarea id="emb2" rows="2" readonly></textarea><label class="lab">Plain link</label><input id="emb3" type="text" readonly></div>
    <div class="card"><h3>✉️ E-mail notifications</h3><p class="hint">${me.email_on ? 'On: you and your invitees get confirmations, cancellations and reminders.' : 'E-mails are not switched on on this server yet: invitees still get the calendar file and the reschedule link on the confirmation page.'}</p></div>`, '/app/integrations');
  const emb = () => { const u = location.origin + '/' + me.name + ($('#embev').value ? '/' + $('#embev').value : ''); $('#emb1').value = `<script src="${location.origin}/embed.js" data-url="${u}"></` + 'script>'; $('#emb2').value = `<script src="${location.origin}/embed.js" data-url="${u}" data-mode="popup" data-text="Book a time"></` + 'script>'; $('#emb3').value = u; };
  $('#embev').onchange = emb; emb(); ['emb1', 'emb2', 'emb3'].forEach(i => $('#' + i).onclick = e => { e.target.select(); copy(e.target.value, 'Copied'); });
  $('#fcp').onclick = () => copy(feed); $('#fre').onclick = async e => { e.preventDefault(); me = await api('me', { method: 'PUT', body: { feedReset: true } }); integrations(); };
  $('#icss').onclick = async () => { $('#icsm').innerHTML = '<span class="spinner"></span> Checking your calendar…'; try { const j = await api('me', { method: 'PUT', body: { ics: $('#ics').value.trim() } }); me = j; $('#icsm').textContent = j.ics ? `✓ Connected. Found ${j.busyCount} busy times in the next two weeks.` : 'Disconnected.'; } catch (e) { $('#icsm').textContent = '⚠ ' + e.message; if (e.needPlan) planNudge(e.message); } };
}
function settings() {
  shell(`<h1>Settings</h1><div class="card" style="max-width:640px"><label class="lab" for="sd">Name</label><input id="sd" type="text" maxlength="60" value="${esc(me.display)}">
    <label class="lab" for="se">Email for notifications</label><input id="se" type="email" value="${esc(me.email)}"><label class="row small" style="margin-top:6px"><input type="checkbox" id="sn" ${me.notify ? 'checked' : ''}> E-mail me when someone books or cancels</label>
    <label class="lab" for="sw">Welcome message on your page</label><textarea id="sw" rows="3" maxlength="500" placeholder="Welcome! Pick an event to book time with me.">${esc(me.welcome)}</textarea>
    <label class="lab" for="tz">Time zone</label>${tzSelect(me.tz)}<label class="lab" for="sc">Brand color ${me.plan === 'free' ? '<span class="dim small">· Standard</span>' : ''}</label><input type="color" id="sc" value="${me.color}" ${me.plan === 'free' ? 'disabled' : ''}>
    <div class="row" style="margin-top:18px"><button class="btn go" id="ss">Save</button></div></div>`, '/app/settings');
  $('#ss').onclick = async () => { try { me = await api('me', { method: 'PUT', body: { display: $('#sd').value, email: $('#se').value, notify: $('#sn').checked, welcome: $('#sw').value, tz: $('#tz').value, ...(me.plan !== 'free' ? { color: $('#sc').value } : {}) } }); toast('Saved'); } catch (e) { toast(e.message); } };
}
async function billing() {
  const q = new URLSearchParams(location.search); if (q.get('paid')) { try { me = await api('billing/confirm', { body: { session: q.get('paid') } }); toast(`Welcome to ${me.plan === 'teams' ? 'Teams' : 'Standard'}!`, 4000); } catch (e) { toast(e.message); } history.replaceState(null, '', '/app/billing'); }
  shell(plansHtml(true), '/app/billing'); bindPlans();
}
function plansHtml(inApp) {
  const P = INFO.plans || [], cur = me ? me.plan : null, money = n => new Intl.NumberFormat(undefined, { style: 'currency', currency: (INFO.currency || 'usd').toUpperCase(), maximumFractionDigits: 0 }).format(n);
  const perks = { free: ['1 active event type', 'Unlimited bookings', 'Time zones, buffers, limits', 'Calendar invites (.ics) and feed', 'Embed on your website'], standard: ['Unlimited event types', 'Check your calendar for conflicts', 'E-mail reminders', 'Your brand color', 'No Slotly branding'], teams: ['Everything in Standard', 'Group events with many seats', 'Priority support'] };
  return `<h1>${inApp ? 'Plan & billing' : 'Pricing'}</h1>${me && me.plan !== 'free' ? `<p>You're on <b>${me.plan === 'teams' ? 'Teams' : 'Standard'}</b> until ${new Date(me.planUntil).toLocaleDateString()} (renews automatically). ${me.canManage ? '<button class="btn small" id="manage">Manage billing</button>' : ''}</p>` : ''}
    <div class="plans">${P.map(p => `<div class="plan ${p.id === 'standard' ? 'pop' : ''}"><h2>${p.name}</h2><div class="price">${money(p.price)}<small class="dim" style="font-size:14px">${p.price ? ' /month' : ' forever'}</small></div><ul>${perks[p.id].map(x => `<li>${x}</li>`).join('')}</ul>
      ${cur === p.id ? '<button class="btn" disabled>Your plan</button>' : p.id === 'free' ? (me ? '' : '<a class="btn" href="/signup" data-nav>Sign up free</a>') : `<button class="btn go" data-plan="${p.id}" ${INFO.payments ? '' : 'disabled'}>${INFO.payments ? 'Get ' + p.name : 'Coming soon'}</button>`}</div>`).join('')}</div>`;
}
function bindPlans() {
  $$('[data-plan]').forEach(b => b.onclick = async () => { if (!me) return go('/signup'); b.disabled = true; try { const j = await api('billing/checkout', { body: { plan: b.dataset.plan } }); location.href = j.url; } catch (e) { toast(e.message); b.disabled = false; } });
  if ($('#manage')) $('#manage').onclick = async () => { try { const j = await api('billing/portal', { body: {} }); location.href = j.url; } catch (e) { toast(e.message); } };
}

// ---------- public: profile page ----------
async function profile(name) {
  let d; try { d = await api('p/' + name); } catch (e) { return notFound(e.message); }
  document.documentElement.style.setProperty('--brand', d.host.color);
  $('#root').innerHTML = `<div class="pub ${EMBED ? 'emb' : ''}"><div class="prof"><div class="av" style="margin:0 auto 12px">${esc(d.host.display[0].toUpperCase())}</div><h1>${esc(d.host.display)}</h1><p class="dim">${esc(d.host.welcome || 'Welcome! Pick an event below to book time with me.')}</p>
    <div class="evlist">${d.events.map(e => `<a href="/${name}/${e.slug}${EMBED ? '?embed=1' : ''}" data-nav style="border-top-color:${e.color}"><h3 style="font-family:var(--f);font-weight:800;font-size:18px;margin:0 0 4px">${esc(e.title)}</h3><span class="dim">🕑 ${durTxt(e.duration)} · ${locShow(e.location)}</span>${e.description ? `<p class="dim small" style="margin:8px 0 0">${esc(e.description.slice(0, 120))}</p>` : ''}</a>`).join('') || '<p class="dim">No events to book right now.</p>'}</div></div>
    ${d.branding ? '<a class="powered" href="/" target="_blank" rel="noopener">Powered by Slotly</a>' : ''}</div>`;
}
function notFound(msg) { $('#root').innerHTML = `<div class="pub"><div class="card" style="max-width:480px;text-align:center"><h1>Not found</h1><p class="dim">${esc(msg || 'This page does not exist.')}</p><a class="btn" href="/" data-nav>Go to Slotly</a></div></div>`; }

// ---------- public: booking flow ----------
async function booking(name, slug) {
  let d; try { d = await api(`p/${name}/${slug}`); } catch (e) { return notFound(e.message); }
  const ev = d.event, host = d.host, q = new URLSearchParams(location.search), resch = q.get('reschedule'), rtok = q.get('t');
  document.documentElement.style.setProperty('--brand', host.color);
  let tz = localStorage.getItem('sl_tz') || myTz(); if (!TZS.includes(tz)) tz = myTz();
  let h24 = localStorage.getItem('sl_h24') === '1', now = new Date(), view = { y: now.getFullYear(), m: now.getMonth() }, all = [], byDay = {}, selDay = null, selTime = null, step = 'pick', loaded = {}, old = null, jumped = false;
  if (resch && rtok) { try { old = await api(`booking/${resch}?t=${encodeURIComponent(rtok)}`); } catch (_) {} }
  const info = () => `<div class="info"><div class="av">${esc(host.display[0].toUpperCase())}</div><div class="host">${esc(host.display)}</div><h1>${esc(ev.title)}</h1><div class="meta"><span>🕑 ${durTxt(ev.duration)}</span><span>${locShow(ev.location)}</span>${ev.seats > 1 ? `<span>👥 Group event</span>` : ''}${selTime ? `<span>📅 ${fTime(selTime, tz, h24)} – ${fTime(selTime + ev.duration * 6e4, tz, h24)}, ${fDay(selTime, tz)}</span><span>🌐 ${esc(tzLabel(tz, selTime))}</span>` : ''}</div>${ev.description && step !== 'done' ? `<div class="desc">${esc(ev.description)}</div>` : ''}</div>`;
  async function load(y, m) { // slots for a month (plus a day each side, because of time zones)
    const k = y + '-' + m; if (loaded[k]) return; loaded[k] = 1; const from = Date.UTC(y, m, 1) - 864e5, to = Date.UTC(y, m + 1, 1) + 864e5;
    const r = await api(`p/${name}/${slug}/slots?from=${from}&to=${to}${old ? '&reschedule=' + resch : ''}`); all = [...new Set(all.concat(r.slots))].sort((a, b) => a - b); index();
  }
  const index = () => { byDay = {}; all.forEach(t => (byDay[dayKey(t, tz)] = byDay[dayKey(t, tz)] || []).push(t)); };
  async function draw() {
    const root = $('#root'); const banner = old ? `<div class="banner">Rescheduling your meeting from <b>${fDay(old.booking.start, tz)}, ${fTime(old.booking.start, tz, h24)}</b>. Pick a new time.</div>` : '';
    if (step === 'pick') {
      const first = new Date(Date.UTC(view.y, view.m, 1)), days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate(), lead = first.getUTCDay(), todayK = dayKey(Date.now(), tz);
      const cells = Array.from({ length: lead }, () => '<span></span>').concat(Array.from({ length: days }, (_, i) => { const k = `${view.y}-${String(view.m + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`, a = !!byDay[k];
        return `<button ${a ? `data-day="${k}" class="av1 ${k === selDay ? 'sel' : ''} ${k === todayK ? 'today' : ''}" aria-label="${fDay(Date.parse(k + 'T12:00:00Z'), 'UTC')}${a ? ', times available' : ''}"` : `disabled class="${k === todayK ? 'today' : ''}" aria-label="${fDay(Date.parse(k + 'T12:00:00Z'), 'UTC')}, no times"`}>${i + 1}</button>`; }));
      const times = selDay && byDay[selDay] || [];
      root.innerHTML = `<div class="pub ${EMBED ? 'emb' : ''}">${banner}<div class="bk ${selDay ? 'pick' : ''}">${info()}<div class="calw"><h2>Select a Date & Time</h2>
        <div class="calhead"><button class="btn small ghost" id="pm" aria-label="Previous month" ${view.y === now.getFullYear() && view.m === now.getMonth() ? 'disabled' : ''}>‹</button><b>${new Date(Date.UTC(view.y, view.m, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</b><button class="btn small ghost" id="nm" aria-label="Next month">›</button></div>
        <div class="cal">${'SUN MON TUE WED THU FRI SAT'.split(' ').map(x => `<span class="wd">${x}</span>`).join('')}${cells.join('')}</div>
        <div class="tzrow"><label class="lab" for="tz">Time zone</label>${tzSelect(tz)}</div>${Object.keys(byDay).length ? '' : `<p class="hint" id="noav">${loaded[view.y + '-' + view.m] ? 'No open times this month.' : '<span class="spinner"></span>'}</p>`}</div>
        ${selDay ? `<div class="times"><h3>${fDay(Date.parse(selDay + 'T12:00:00Z'), 'UTC', { weekday: 'long', month: 'long', day: 'numeric' })}</h3><div class="row" style="margin-bottom:10px"><div class="tabs" style="margin:0;border:0">${['12h', '24h'].map((x, i) => `<button class="${(i === 1) === h24 ? 'on' : ''}" data-h="${i}">${x}</button>`).join('')}</div></div>
          <div class="tlist">${times.map(t => `<div class="slot ${t === selTime ? 'chosen' : ''}">${t === selTime ? `<button class="t" disabled>${fTime(t, tz, h24)}</button><button class="nx" id="next">Next</button>` : `<button class="t" data-t="${t}">${fTime(t, tz, h24)}</button>`}</div>`).join('')}</div></div>` : ''}</div>
        ${d.branding && !EMBED ? '<a class="powered" href="/" target="_blank" rel="noopener">Powered by Slotly</a>' : ''}</div>`;
      $$('[data-day]').forEach(b => b.onclick = () => { selDay = b.dataset.day; selTime = null; draw(); });
      $('#pm').onclick = async () => { view.m--; if (view.m < 0) { view.m = 11; view.y--; } selDay = null; draw(); await load(view.y, view.m); draw(); };
      $('#nm').onclick = async () => { view.m++; if (view.m > 11) { view.m = 0; view.y++; } selDay = null; draw(); await load(view.y, view.m); draw(); };
      $('#tz').onchange = e => { tz = e.target.value; localStorage.setItem('sl_tz', tz); index(); selDay = null; selTime = null; draw(); };
      $$('[data-h]').forEach(b => b.onclick = () => { h24 = b.dataset.h === '1'; localStorage.setItem('sl_h24', h24 ? '1' : '0'); draw(); });
      $$('[data-t]').forEach(b => b.onclick = () => { selTime = +b.dataset.t; draw(); }); if ($('#next')) $('#next').onclick = () => { step = 'form'; draw(); };
    } else if (step === 'form') {
      const L = ev.location || {};
      root.innerHTML = `<div class="pub ${EMBED ? 'emb' : ''}">${banner}<div class="bk">${info()}<div class="form"><button class="btn small ghost" id="back">← Back</button><h2 style="font-family:var(--f);font-weight:800;font-size:20px;margin-top:10px">Enter details</h2>
        <form id="bf"><label class="lab" for="bn">Name *</label><input id="bn" type="text" maxlength="80" required autocomplete="name" value="${esc(old ? old.booking.invitee.name : '')}">
        <label class="lab" for="be">Email *</label><input id="be" type="email" maxlength="120" required autocomplete="email" value="${esc(old ? old.booking.invitee.email : '')}">
        ${L.type === 'phone' && !L.value ? '<label class="lab" for="bp">Phone number *</label><input id="bp" type="tel" maxlength="40" required autocomplete="tel">' : ''}${L.type === 'ask' ? '<label class="lab" for="bl">Where should we meet? *</label><input id="bl" type="text" maxlength="200" required>' : ''}
        ${(ev.questions || []).map(qq => `<label class="lab" for="q_${qq.id}">${esc(qq.label)}${qq.required ? ' *' : ''}</label>${qq.type === 'textarea' ? `<textarea id="q_${qq.id}" rows="3" ${qq.required ? 'required' : ''}></textarea>` : `<input id="q_${qq.id}" type="${qq.type === 'phone' ? 'tel' : 'text'}" ${qq.required ? 'required' : ''}>`}`).join('')}
        <label class="lab" for="bnotes">Please share anything that will help prepare for our meeting.</label><textarea id="bnotes" rows="3" maxlength="1000"></textarea>
        <p class="hint">By booking you agree to receive e-mails about this meeting.</p><button class="btn go big" type="submit" id="bgo" style="margin-top:8px">${old ? 'Reschedule Event' : 'Schedule Event'}</button><p id="berr" style="color:var(--red)"></p></form></div></div></div>`;
      $('#back').onclick = () => { step = 'pick'; draw(); };
      $('#bf').onsubmit = async e => { e.preventDefault(); $('#bgo').disabled = true; $('#berr').textContent = '';
        const answers = {}; (ev.questions || []).forEach(qq => answers[qq.id] = $('#q_' + qq.id).value);
        try { const r = await api(`p/${name}/${slug}/book`, { body: { name: $('#bn').value, email: $('#be').value, start: selTime, tz, notes: $('#bnotes').value, phone: $('#bp') ? $('#bp').value : '', location: $('#bl') ? $('#bl').value : '', answers, ...(old ? { reschedule: resch, token: rtok } : {}) } });
          step = 'done'; window._bk = r; draw(); } catch (er) { $('#berr').textContent = er.message; $('#bgo').disabled = false; if (er.status === 409) { loaded = {}; all = []; await load(view.y, view.m); setTimeout(() => { step = 'pick'; selTime = null; draw(); }, 1500); } } };
      $('#bn').focus();
    } else {
      const r = window._bk.booking, end = r.end, Z = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''), title = `${ev.title} with ${host.display}`, details = `${ev.description || ''}\n\nReschedule or cancel: ${r.manage}`;
      const g = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${Z(r.start)}/${Z(end)}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(r.location || '')}`;
      const o = `https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=${encodeURIComponent(title)}&startdt=${new Date(r.start).toISOString()}&enddt=${new Date(end).toISOString()}&body=${encodeURIComponent(details)}&location=${encodeURIComponent(r.location || '')}`;
      root.innerHTML = `<div class="pub ${EMBED ? 'emb' : ''}"><div class="bk" style="grid-template-columns:1fr;max-width:680px;min-height:0"><div class="done"><div class="tick">✓</div><h1>${old ? 'Your meeting was rescheduled' : 'You are scheduled'}</h1><p class="dim">${window._bk.emailed ? 'A calendar invitation has been sent to your email address.' : 'Add it to your calendar below so you don\'t forget.'}</p>
        <div class="box"><b>${esc(ev.title)}</b><div class="meta" style="margin-top:8px"><span>👤 ${esc(host.display)}</span><span>📅 ${fTime(r.start, tz, h24)} – ${fTime(end, tz, h24)}, ${fDay(r.start, tz)}</span><span>🌐 ${esc(tzLabel(tz, r.start))}</span><span>${locShow(ev.location)}${r.location && !['meet', 'zoom'].includes(ev.location.type) ? '' : ''}</span></div></div>
        <div class="row" style="justify-content:center"><a class="btn" href="${g}" target="_blank" rel="noopener">Google Calendar</a><a class="btn" href="${o}" target="_blank" rel="noopener">Outlook</a><a class="btn" href="/ics/${r.id}.ics?t=${encodeURIComponent(r.token)}">Apple / .ics</a></div>
        <p class="hint" style="margin-top:18px">Need to make a change? <a href="${esc(r.manage)}">Reschedule or cancel</a></p></div></div>${d.branding && !EMBED ? '<a class="powered" href="/signup" data-nav>Get your own free booking page with Slotly</a>' : ''}</div>`;
    }
  }
  await draw(); await load(view.y, view.m);
  const firstDay = () => Object.keys(byDay).sort()[0];
  if (!Object.keys(byDay).some(k => k.startsWith(`${view.y}-${String(view.m + 1).padStart(2, '0')}`)) && !jumped) { jumped = true; view.m++; if (view.m > 11) { view.m = 0; view.y++; } await load(view.y, view.m); }
  const f = Object.keys(byDay).filter(k => k.startsWith(`${view.y}-${String(view.m + 1).padStart(2, '0')}`)).sort()[0]; if (f && window.innerWidth > 980) selDay = f; void firstDay; draw();
}
async function manage(bid) {
  const t = new URLSearchParams(location.search).get('t'); let d; try { d = await api(`booking/${bid}?t=${encodeURIComponent(t)}`); } catch (e) { return notFound(e.message); }
  const b = d.booking, tz = (b.invitee && b.invitee.tz) || myTz(), past = b.end < Date.now();
  $('#root').innerHTML = `<div class="pub"><div class="card" style="max-width:560px;width:100%"><h1>${b.status === 'cancelled' ? 'This meeting is cancelled' : esc(d.event.title)}</h1>
    <div class="meta"><span>👤 ${esc(d.host.display)}</span><span>📅 ${fTime(b.start, tz)} – ${fTime(b.end, tz)}, ${fDay(b.start, tz)}</span><span>🌐 ${esc(tzLabel(tz, b.start))}</span>${b.location ? `<span>📍 ${esc(b.location)}</span>` : ''}</div>
    ${b.status === 'cancelled' ? (d.rescheduledTo ? '<p class="hint">It was moved to a new time.</p>' : b.reason ? `<p class="hint">Reason: ${esc(b.reason)}</p>` : '') + `<p><a class="btn go" href="/${d.host.name}/${d.event.slug}" data-nav>Book a new time</a></p>` : past ? '<p class="hint">This meeting is in the past.</p>' : `
    <div class="row" style="margin-top:18px"><a class="btn go" href="/${d.host.name}/${d.event.slug}?reschedule=${b.id}&t=${encodeURIComponent(t)}" data-nav>Reschedule</a><button class="btn danger" id="cx">Cancel meeting</button><a class="btn" href="/ics/${b.id}.ics?t=${encodeURIComponent(t)}">Add to calendar</a></div>`}</div></div>`;
  if ($('#cx')) $('#cx').onclick = () => { modal(`<h3>Cancel this meeting?</h3><label class="lab" for="cr">Reason for cancelling (optional)</label><textarea id="cr" rows="3" maxlength="500"></textarea><div class="row" style="margin-top:14px"><button class="btn go" id="cok" style="background:var(--red);border-color:var(--red)">Cancel meeting</button><button class="btn" id="cno">Keep it</button></div>`);
    $('#cno').onclick = closeModal; $('#cok').onclick = async () => { try { await api(`booking/${bid}/cancel`, { body: { token: t, reason: $('#cr').value } }); closeModal(); toast('Cancelled'); manage(bid); } catch (e) { toast(e.message); } }; };
}

// ---------- router ----------
async function route() {
  const p = location.pathname; closeModal(); scrollTo(0, 0); let m;
  if (p === '/') return landing(); if (p === '/login') return authPage(false); if (p === '/signup') return authPage(true);
  if (p === '/plans') { $('#root').innerHTML = `<header class="lhead"><a class="brand" href="/" data-nav><img src="/icon.svg" width="30" height="30" alt="">Slotly</a></header><main class="lsec">${plansHtml(false)}</main>`; return bindPlans(); }
  if ((m = p.match(/^\/booking\/([\w-]+)$/))) return manage(m[1]);
  if (p.startsWith('/app')) { if (!me) return go('/login');
    if (p === '/app') return meetings(); if (p === '/app/events') return eventTypes(); if ((m = p.match(/^\/app\/events\/([\w-]+)$/))) return eventEditor(m[1]);
    if (p === '/app/availability') return availability(); if (p === '/app/integrations') return integrations(); if (p === '/app/settings') return settings(); if (p === '/app/billing') return billing(); return meetings(); }
  if ((m = p.match(/^\/([a-z0-9_-]+)\/([a-z0-9-]+)\/?$/))) return booking(m[1], m[2]);
  if ((m = p.match(/^\/([a-z0-9_-]+)\/?$/))) return profile(m[1]);
  notFound();
}
(async () => { try { INFO = await (await fetch('/api/info')).json(); } catch (_) {} if (token) { try { me = await api('me'); } catch (_) {} } route(); })();
