const money = (n, c) => new Intl.NumberFormat(undefined, { style: 'currency', currency: (c || 'usd').toUpperCase() }).format(n);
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
const LOC = { meet: ['🎥', 'Google Meet'], zoom: ['📹', 'Zoom'], teams: ['🟪', 'Microsoft Teams'], phone: ['📞', 'Phone call'], inperson: ['📍', 'In person'], custom: ['🔗', 'Custom location'], ask: ['❔', 'Invitee chooses location'] };
const locShow = l => { const [i, n] = LOC[l.type] || LOC.custom; return `${i} ${esc(l.type === 'inperson' || l.type === 'custom' ? l.value || n : n)}`; };
const durTxt = m => m < 60 ? m + ' min' : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h${m > 60 ? 'rs' : 'r'}`;

// ---------- landing & auth ----------
function landing() {
  $('#root').innerHTML = `<header class="lhead"><a class="brand" href="/" data-nav><img src="/icon.svg" width="30" height="30" alt="">Slotly</a><span class="sp"></span>${me ? '<a class="btn go" href="/app" data-nav>Open my Slotly</a>' : '<a class="btn ghost" href="/login" data-nav>Log in</a><a class="btn go" href="/signup" data-nav>Sign up free</a>'}</header>
  <section class="lhero"><div><h1>Share a link. Get booked. Skip the back-and-forth.</h1><p>Slotly shows people only the times you're really free, in their own time zone, and puts the meeting in both calendars with a reminder.</p>
    <div class="row"><a class="btn go big" href="/signup" data-nav>Create your link, free</a><a class="btn big" href="#how">How it works</a></div><p class="dim small" style="margin-top:12px">Free forever: unlimited event types and calendar sync. No card needed.</p></div>
    <div class="mock" aria-hidden="true"><div><b>30 Minute Meeting</b><p class="dim" style="margin:2px 0 12px;font-size:13px">🎥 Google Meet · 30 min</p><div class="mcal">${'SMTWTFS'.split('').map(d => `<b>${d}</b>`).join('')}${Array.from({ length: 35 }, (_, i) => { const d = i - 1; return d < 1 || d > 31 ? '<span></span>' : `<span class="${d === 18 ? 's' : [6, 7, 8, 13, 14, 15, 19, 20, 21, 22, 27, 28].includes(d) ? 'a' : ''}">${d}</span>`; }).join('')}</div></div>
      <div class="mt"><b style="font-size:13px">Friday, Dec 18</b>${['9:00am', '9:30am', '11:00am', '2:30pm', '4:00pm'].map((t, i) => `<span class="${i === 2 ? 's' : ''}">${t}</span>`).join('')}</div></div></section>
  <section class="lsec" id="how"><h2>Everything you'd expect from a scheduling tool</h2><div class="feats">
    ${[['Your calendar, respected', 'Connect your Google, Outlook or Apple calendar and Slotly never offers a time you are busy.'], ['Any time zone', 'Invitees see times in their own zone. Daylight saving is handled.'], ['Event types', 'Quick calls, demos, group sessions. Each with its own length, location and questions.'],
      ['Buffers and limits', 'Breaks before and after, minimum notice, a daily cap, and how far ahead people can book.'], ['Invites and reminders', 'Calendar invites for both of you, and e-mail reminders a day and an hour before.'], ['Reschedule or cancel', 'Every invitee gets a link to move or cancel. No e-mail ping-pong.'],
      ['On your website', 'Embed the booking page inline or as a pop-up button with one line of code.'], ['Calendar feed', 'Subscribe to your bookings in any calendar app.'], ['Group events', 'Webinars and classes with a set number of seats.']].map(([t, d]) => `<div class="feat"><h3>${t}</h3><p>${d}</p></div>`).join('')}
  </div></section><footer class="lfoot">© Slotly · <a href="/plans" data-nav>Pricing</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></footer>`;
}
function forgotPage() {
  const t = new URLSearchParams(location.search).get('t'), reset = location.pathname === '/reset';
  $('#root').innerHTML = `<header class="lhead"><a class="brand" href="/" data-nav><img src="/icon.svg" width="30" height="30" alt="">Slotly</a></header><div class="auth"><h1>${reset ? 'Choose a new password' : 'Forgot your password?'}</h1>
    <form id="ff">${reset ? '<label class="lab" for="fp">New password</label><input id="fp" type="password" minlength="6" autocomplete="new-password" required>' : '<p class="dim">Type your link name or the e-mail on your account. We will e-mail you a link to choose a new password.</p><label class="lab" for="fw">Link name or e-mail</label><input id="fw" type="text" autocomplete="username" required>'}
    <div class="row" style="margin-top:18px"><button class="btn go" type="submit">${reset ? 'Save new password' : 'Send me a link'}</button><a href="/login" data-nav>Back to log in</a></div><p id="fm"></p></form></div>`;
  $('#ff').onsubmit = async e => { e.preventDefault(); const m = $('#fm'); m.style.color = ''; try {
    if (reset) { const j = await api('reset', { body: { t, password: $('#fp').value } }); token = j.token; localStorage.setItem('sl_tok', token); me = j.me; go('/app'); }
    else { await api('forgot', { body: { who: $('#fw').value.trim() } }); m.textContent = 'If that account has an e-mail, a link is on its way. Check your inbox (and spam) in a minute.'; }
  } catch (er) { m.style.color = 'var(--red)'; m.textContent = er.message; } };
}
function authPage(isNew) {
  $('#root').innerHTML = `<header class="lhead"><a class="brand" href="/" data-nav><img src="/icon.svg" width="30" height="30" alt="">Slotly</a></header><div class="auth"><h1>${isNew ? 'Create your free account' : 'Log in'}</h1>
    <form id="af">${isNew ? '<label class="lab" for="ad">Your name</label><input id="ad" type="text" maxlength="60" autocomplete="name" required><label class="lab" for="ae">Email <span class="dim">(bookings and password resets)</span></label><input id="ae" type="email" autocomplete="email" required>' : ''}
    <label class="lab" for="au">${isNew ? 'Your link' : 'Link name'}</label>${isNew ? '<div class="row" style="gap:4px;flex-wrap:nowrap"><span class="dim" style="white-space:nowrap">' + esc(location.host) + '/</span><input id="au" type="text" maxlength="30" autocomplete="username" required pattern="[a-z0-9][a-z0-9_\\-]{2,29}"></div>' : '<input id="au" type="text" autocomplete="username" required>'}
    <label class="lab" for="ap">Password</label><input id="ap" type="password" minlength="6" autocomplete="${isNew ? 'new-password' : 'current-password'}" required>
    <div class="row" style="margin-top:18px"><button class="btn go" type="submit">${isNew ? 'Create account' : 'Log in'}</button><a href="${isNew ? '/login' : '/signup'}" data-nav>${isNew ? 'I have an account' : 'Create an account'}</a>${isNew ? '' : '<a href="/forgot" data-nav class="dim">Forgot password?</a>'}</div><p id="aerr" style="color:var(--red)"></p></form></div>`;
  if (isNew) $('#ad').oninput = e => { if (!$('#au').dataset.touched) $('#au').value = e.target.value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30); };
  if (isNew) $('#au').oninput = e => { e.target.dataset.touched = 1; e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''); };
  $('#af').onsubmit = async e => { e.preventDefault(); try { const j = await api(isNew ? 'register' : 'login', { body: { name: $('#au').value.trim().toLowerCase(), password: $('#ap').value, ...(isNew ? { display: $('#ad').value, email: $('#ae').value, tz: myTz() } : {}) } });
    token = j.token; localStorage.setItem('sl_tok', token); me = j.me; go(isNew ? '/app/events?welcome=1' : '/app'); } catch (er) { $('#aerr').textContent = er.message; } };
}

// ---------- host app ----------
const NAV = [['/app', '📅', 'Meetings'], ['/app/events', '🔗', 'Event types'], ['/app/packages', '📦', 'Packages'], ['/app/availability', '🕘', 'Availability'], ['/app/contacts', '👤', 'Contacts'], ['/app/polls', '🗳️', 'Meeting polls'], ['/app/routing', '🧭', 'Routing forms'], ['/app/workflows', '⚡', 'Workflows'], ['/app/team', '👥', 'Team'], ['/app/analytics', '📊', 'Analytics'], ['/app/integrations', '🧩', 'Calendar & embed'], ['/app/settings', '⚙️', 'Settings'], ['/app/billing', '💳', 'Plan & billing']];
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
      return head + `<div class="meet ${b.status === 'cancelled' ? 'cx' : ''}"><div class="t"><span class="dot" style="background:${b.color || '#0b6e4f'}"></span>${fTime(b.start, me.tz)} – ${fTime(b.end, me.tz)}</div><div><b>${esc(b.invitee.name)}</b>${b.noShow ? ' <span class="nsb">No-show</span>' : ''}<br><span class="dim">Event type <b>${esc(b.eventTitle || '')}</b>${b.hostUser && b.hostUser !== me.name ? ` · host <b>${esc(b.hostName)}</b>` : ''}${b.cohosts && b.cohosts.length ? ` · with ${b.cohosts.map(esc).join(', ')}` : ''}</span></div>
        <div class="row">${b.status === 'confirmed' && b.end > now ? `<button class="btn small" data-cx="${b.id}">Cancel</button>` : ''}</div>
        <details><summary>Details</summary><p><b>Email</b> ${esc(b.invitee.email)}<br><b>Location</b> ${esc(b.location || '—')}<br><b>Invitee time zone</b> ${esc(b.invitee.tz || '')}${b.invitee.phone ? `<br><b>Phone</b> ${esc(b.invitee.phone)}` : ''}${b.invitee.guests && b.invitee.guests.length ? `<br><b>Guests</b> ${b.invitee.guests.map(esc).join(', ')}` : ''}${b.invitee.notes ? `<br><b>Notes</b> ${esc(b.invitee.notes)}` : ''}${Object.entries(b.invitee.answers || {}).map(([k, v]) => `<br><b>${esc(k)}</b> ${esc(v)}`).join('')}${b.reason ? `<br><b>Cancel reason</b> ${esc(b.reason)}` : ''}<br><span class="dim small">Booked ${fDay(b.created, me.tz, { month: 'short', day: 'numeric' })}</span></p>
        ${b.status === 'confirmed' && b.end > now ? `<button class="btn small" data-cp="${esc(b.manage)}">Copy reschedule link</button>` : ''}${b.status === 'confirmed' && b.end <= now ? `<button class="btn small" data-ns="${b.id}">${b.noShow ? 'Undo no-show' : 'Mark as no-show'}</button>` : ''}</details></div>`; }).join('') || `<div class="empty">${tab === 0 ? 'No upcoming meetings yet. Share your link to get booked!' : tab === 1 ? 'No past meetings.' : 'No cancelled meetings.'}</div>`;
    $$('[data-cp]').forEach(b => b.onclick = () => copy(b.dataset.cp));
    $$('[data-ns]').forEach(b => b.onclick = async () => { try { const j = await api('bookings/' + b.dataset.ns + '/noshow', { body: {} }); bookings.find(x => x.id === b.dataset.ns).noShow = j.noShow; toast(j.noShow ? 'Marked as no-show' : 'No-show removed'); draw(); } catch (e) { toast(e.message); } });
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
  $$('[data-more]').forEach(b => b.onclick = () => { const e = events.find(x => x.id === b.dataset.more); modal(`<h3>${esc(e.title)}</h3><div class="row"><button class="btn" id="mdup">⧉ Duplicate</button><button class="btn danger" id="mdel">🗑 Delete</button><button class="btn" id="memb">&lt;/&gt; Embed</button><button class="btn" id="monce">🔗 Single-use link</button><button class="btn" id="mshare">✉️ Add times to email</button></div>`);
    $('#monce').onclick = () => onceLinks(e); $('#mshare').onclick = () => shareTimes(e);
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
    <div class="card" id="ehostcard"><h3>Who hosts?</h3><div class="fgrid"><div><label class="lab" for="ekind">Type</label><select id="ekind"><option value="solo" ${(e.kind || 'solo') === 'solo' ? 'selected' : ''}>Just me</option><option value="roundrobin" ${e.kind === 'roundrobin' ? 'selected' : ''}>Round robin: the team takes turns</option><option value="collective" ${e.kind === 'collective' ? 'selected' : ''}>Collective: the whole team together</option></select>
      <p class="hint" id="ekindh"></p></div><div id="ehosts"></div></div></div>
    <div class="card"><h3>Questions for invitees</h3><p class="hint">Name and email are always asked. Add your own:</p><div class="qs" id="eqs"></div><button class="btn small" id="eqadd">＋ Add a question</button></div>
    <div class="card"><h3>💳 Payment</h3><p class="hint">${me.pay.connected ? 'Invitees pay you on Stripe before the time is booked. If you cancel, or they cancel more than 24 hours before, the payment is refunded automatically.' : 'Charge for this meeting: <a href="/app/integrations" data-nav>connect your Stripe account</a> first.'}</p>
      <div class="fgrid"><div><label class="lab" for="eprice">Price</label><input id="eprice" type="number" min="0" step="0.01" value="${e.price || 0}" ${me.pay.connected ? '' : 'disabled'}><p class="hint">0 = free to book</p></div><div><label class="lab" for="ecur">Currency</label><select id="ecur" ${me.pay.connected ? '' : 'disabled'}>${['usd', 'gbp', 'eur', 'inr', 'cad', 'aud'].map(c => `<option value="${c}" ${(e.currency || 'usd') === c ? 'selected' : ''}>${c.toUpperCase()}</option>`).join('')}</select></div></div></div>
    <div class="card"><h3>More options</h3><div class="fgrid"><div><label class="lab" for="eseats">Seats per time slot</label><input id="eseats" type="number" min="1" max="500" value="${e.seats}"><p class="hint">More than 1 makes it a group event (class, webinar).</p></div>
      <div><label class="lab">&nbsp;</label><label class="row"><input type="checkbox" id="esec" ${e.secret ? 'checked' : ''}> Secret: only people with the link can book (hidden on your page)</label><label class="row"><input type="checkbox" id="erem" ${e.reminders ? 'checked' : ''}> E-mail reminders 24 h and 1 h before</label><label class="row"><input type="checkbox" id="esms" ${e.sms ? 'checked' : ''} ${INFO.sms ? '' : 'disabled'}> Text-message reminders too${INFO.sms ? ' (invitees choose to get them)' : ' <span class="hint">(not switched on on this server yet)</span>'}</label><label class="row"><input type="checkbox" id="egst" ${e.guests !== false ? 'checked' : ''}> Invitees can add guests (up to 10)</label></div></div>
      <label class="lab" for="ered">After booking, send people to <span class="dim small">(optional)</span></label><input id="ered" type="url" placeholder="https://yoursite.com/thank-you" value="${esc(e.redirect || '')}"><p class="hint">Their name, email and meeting time are added to the link, so your page can greet them.</p></div>`, '/app/events');
  let color = e.color, qs = (e.questions || []).map(q => ({ ...q }));
  const lochint = () => { const t = $('#eloc').value, v = $('#elocv'); v.style.display = ['meet', 'zoom', 'teams', 'phone', 'inperson', 'custom'].includes(t) ? '' : 'none'; const auto = (t === 'zoom' || t === 'teams') && me.video && me.video[t] && me.video[t].connected;
    v.placeholder = { meet: 'Your Google Meet link (optional)', zoom: auto ? 'Leave empty for a new Zoom link per meeting' : 'Your Zoom link (optional)', teams: auto ? 'Leave empty for a new Teams link per meeting' : 'Your Teams meeting link (optional)', phone: 'Your number, or leave empty to call the invitee', inperson: 'Address', custom: 'Where?' }[t] || '';
    $('#elochint').textContent = { meet: 'Paste your personal Meet link and it goes into the invite.', zoom: auto ? '✓ Zoom is connected: leave the box empty and every booking gets its own Zoom meeting.' : 'Paste your personal Zoom link, or connect Zoom under Calendar & integrations to make a new link for every booking.', teams: auto ? '✓ Teams is connected: leave the box empty and every booking gets its own Teams meeting.' : 'Paste your Teams link, or connect Microsoft Teams under Calendar & integrations to make a new link for every booking.', phone: 'Empty: Slotly asks the invitee for their number.', ask: 'The invitee types where to meet.' }[t] || ''; };
  $('#eloc').onchange = lochint; lochint();
  $('#edur').onchange = () => { $('#edurc').style.display = $('#edur').value === 'custom' ? '' : 'none'; if ($('#edur').value !== 'custom') $('#edurc').value = $('#edur').value; };
  $$('#ecol [data-c]').forEach(b => b.onclick = () => { color = b.dataset.c; $$('#ecol [data-c]').forEach(x => x.style.borderColor = x === b ? '#14161f' : '#fff'); });
  const drawQ = () => { $('#eqs').innerHTML = qs.map((q, i) => `<div class="q"><input type="text" value="${esc(q.label)}" data-ql="${i}" maxlength="120" placeholder="Question" aria-label="Question"><select data-qt="${i}" aria-label="Answer type">${[['text', 'Short answer'], ['textarea', 'Long answer'], ['phone', 'Phone number']].map(([v, n]) => `<option value="${v}" ${q.type === v ? 'selected' : ''}>${n}</option>`).join('')}</select><label class="small row" style="gap:4px"><input type="checkbox" data-qr="${i}" ${q.required ? 'checked' : ''}> Required</label><button class="btn small ghost" data-qd="${i}" aria-label="Remove">✕</button></div>`).join('');
    $$('[data-ql]').forEach(x => x.oninput = () => qs[+x.dataset.ql].label = x.value); $$('[data-qt]').forEach(x => x.onchange = () => qs[+x.dataset.qt].type = x.value); $$('[data-qr]').forEach(x => x.onchange = () => qs[+x.dataset.qr].required = x.checked); $$('[data-qd]').forEach(x => x.onclick = () => { qs.splice(+x.dataset.qd, 1); drawQ(); }); };
  drawQ(); $('#eqadd').onclick = () => { qs.push({ label: '', type: 'text', required: false }); drawQ(); };
  let team = null; try { team = (await api('team')).team; } catch (_) {} let hosts = [...(e.hosts || [])];
  const kindDraw = () => { const k = $('#ekind').value; $('#ekindh').textContent = { solo: 'Only you take these meetings.', roundrobin: 'Each booking goes to whoever is free, spreading meetings evenly across the team.', collective: 'Shows only times when everyone is free, and invites the whole team.' }[k] + (k !== 'solo' && me.plan !== 'teams' ? ' Team events are part of the Teams plan.' : '');
    const act = team ? team.members.filter(x => x.status === 'active') : []; $('#ehosts').innerHTML = k === 'solo' ? '' : act.length ? `<label class="lab">Hosts</label><label class="row"><input type="checkbox" checked disabled> ${esc(me.display)} (you)</label>${act.map(x => `<label class="row"><input type="checkbox" data-h="${x.name}" ${!hosts.length || hosts.includes(x.name) ? 'checked' : ''}> ${esc(x.display)}</label>`).join('')}` : `<p class="hint">Add people on the <a href="/app/team" data-nav>Team</a> page first.</p>`;
    $$('[data-h]').forEach(c => c.onchange = () => { hosts = [me.name, ...$$('[data-h]').filter(x => x.checked).map(x => x.dataset.h)]; }); };
  $('#ekind').onchange = kindDraw; kindDraw();
  $('#esave').onclick = async () => {
    const body = { title: $('#et').value, slug: $('#eslug').value, duration: +$('#edurc').value, description: $('#edesc').value, color, location: { type: $('#eloc').value, value: $('#elocv').value }, schedule: $('#esch').value, window: +$('#ewin').value, notice: +$('#enot').value,
      bufBefore: +$('#ebb').value, bufAfter: +$('#eba').value, maxPerDay: +$('#emax').value, increment: +$('#einc').value, questions: qs, seats: +$('#eseats').value, secret: $('#esec').checked, reminders: $('#erem').checked, sms: !!($('#esms') && $('#esms').checked), guests: $('#egst').checked, redirect: $('#ered').value.trim(), price: +($('#eprice') || {}).value || 0, currency: ($('#ecur') || {}).value || 'usd', active: e.active, kind: $('#ekind').value, hosts: hosts.length ? hosts : [] };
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
  const VNAME = { zoom: 'Zoom', teams: 'Microsoft Teams' }, vq = new URLSearchParams(location.search);
  const VCARD = (k, ic) => { const v = (me.video || {})[k] || {}; if (!v.ready && !v.connected) return '';
    return `<div class="card"><h3>${ic} ${VNAME[k]}</h3>${v.connected ? `<p>✓ Connected${v.email ? ' as <b>' + esc(v.email) + '</b>' : ''}. Event types set to ${VNAME[k]} with no fixed link now get a new ${VNAME[k]} meeting for every booking, and it is removed if the booking is cancelled.</p>${v.error ? `<p class="hint" style="color:var(--red)">⚠ ${esc(v.error)}</p>` : ''}<button class="btn" data-vdis="${k}">Disconnect</button>`
      : `<p class="hint">Connect your ${VNAME[k]} account and every booking gets its own meeting link, added to the invitation and the e-mails.</p><button class="btn go" data-vcon="${k}">Connect ${VNAME[k]}</button>`}<p class="hint" id="vmsg_${k}">${vq.get('p') === k ? ({ ok: '✓ Connected.', cancelled: 'You cancelled the sign-in.', expired: 'That sign-in took too long. Try again.', failed: 'Could not connect. Try again.' }[vq.get('video')] || '') : ''}</p></div>`; };
  const GCARD = () => `<div class="card"><h3>📆 Google Calendar</h3>${me.google.connected ? `<p>✓ Connected${me.google.email ? ' as <b>' + esc(me.google.email) + '</b>' : ''}. Slotly hides times you're busy, adds every booking to your calendar and makes a Google Meet link when the event uses Meet.</p><button class="btn" id="gdis">Disconnect</button>` : `<p class="hint">One click: Slotly checks your Google calendars for busy times, puts each booking into your calendar, and makes a Google Meet link for Meet events.</p>${me.google.error ? '<p class="hint" style="color:var(--red)">⚠ ' + esc(me.google.error) + '</p>' : ''}<button class="btn go" id="gcon" ${me.google.ready ? '' : 'disabled'}>Connect Google Calendar</button>${me.google.ready ? '' : '<p class="hint">Google sign-in is not switched on on this server yet. Use a calendar link below meanwhile.</p>'}`}<p class="hint" id="gmsg"></p></div>`;
  shell(`<h1>Calendar & embed</h1>
    ${me.google.ready || me.google.connected ? GCARD() : ''}${VCARD('zoom', '📹')}${VCARD('teams', '🟪')}
    <div class="card"><h3>📆 Check my calendar for conflicts</h3><p class="hint">Paste the <b>secret iCal address</b> of your calendar. Slotly then hides any time you're already busy.</p>
      <details class="hint"><summary>Where do I find it?</summary><p><b>Google Calendar:</b> Settings → your calendar → Integrate calendar → "Secret address in iCal format".<br><b>Outlook:</b> Settings → Calendar → Shared calendars → Publish a calendar → ICS link.<br><b>Apple iCloud:</b> Calendar → share → Public calendar → copy link.</p></details>
      <div class="row" style="flex-wrap:nowrap"><input id="ics" type="url" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" value="${esc(me.ics)}"><button class="btn go" id="icss">Connect</button></div>
      <p class="hint" id="icsm">${me.ics ? (me.icsError ? '⚠ ' + esc(me.icsError) : '✓ Connected. Busy times are checked every 10 minutes.') : ''}</p></div>
    <div class="card"><h3>📥 Add Slotly bookings to my calendar</h3><p class="hint">Subscribe to this link in Google Calendar ("Other calendars → From URL"), Outlook or Apple Calendar. New bookings show up automatically.</p>
      <div class="row" style="flex-wrap:nowrap"><input type="text" readonly value="${esc(feed)}" aria-label="Calendar feed link"><button class="btn" id="fcp">Copy</button></div><p class="hint"><a href="#" id="fre">Make a new private link</a> (the old one stops working)</p></div>
    <div class="card"><h3>&lt;/&gt; Put booking on your website</h3><label class="lab" for="embev">Event</label><select id="embev"><option value="">My whole page</option>${events.map(e => `<option value="${e.slug}" ${e.slug === pick ? 'selected' : ''}>${esc(e.title)}</option>`).join('')}</select>
      <label class="lab">Inline (the booking page inside your page)</label><textarea id="emb1" rows="2" readonly></textarea><label class="lab">Pop-up button</label><textarea id="emb2" rows="2" readonly></textarea><label class="lab">Plain link</label><input id="emb3" type="text" readonly></div>
    <div class="card"><h3>💳 Take payments</h3>${me.pay.connected ? `<p>✓ Connected${me.pay.account ? ' to <b>' + esc(me.pay.account) + '</b>' : ''}${me.pay.test ? ' <span class="pill">test mode</span>' : ''}. Set a price on any event type and invitees pay you before the time is booked. Money goes straight to your Stripe account.</p><button class="btn" id="sdis">Disconnect</button>`
      : `<p class="hint">Charge for consultations, lessons or coaching. Paste a <b>secret key</b> from your own Stripe account (Developers → API keys). A restricted key works too if it can write Checkout Sessions and Refunds. ${me.plan === 'free' ? 'Part of the Standard plan.' : ''}</p><div class="row" style="flex-wrap:nowrap"><input id="skey" type="password" autocomplete="off" placeholder="sk_live_… or rk_live_…" aria-label="Stripe secret key"><button class="btn go" id="sconn">Connect</button></div><p class="hint" id="smsg"></p>`}</div>
    <div class="card" id="hooks"><h3>🪝 Webhooks</h3><p class="hint">Send every new booking, cancellation and no-show to Zapier, Make, n8n or your own server. Slotly POSTs JSON and signs it with your secret (header <code>Slotly-Signature</code>).</p><div id="hlist" class="hint">Loading…</div>
      <div class="row" style="flex-wrap:nowrap;margin-top:8px"><input id="hurl" type="url" placeholder="https://hooks.zapier.com/hooks/catch/…" aria-label="Webhook address"><button class="btn go" id="hadd">Add</button></div>
      <div class="row small" style="gap:14px;margin-top:6px"><label><input type="checkbox" class="hev" value="invitee.created" checked> Booked</label><label><input type="checkbox" class="hev" value="invitee.canceled" checked> Cancelled</label><label><input type="checkbox" class="hev" value="invitee.no_show" checked> No-show</label></div><p class="hint" id="hmsg"></p></div>
    <div class="card"><h3>✉️ E-mail notifications</h3><p class="hint">${me.email_on ? 'On: you and your invitees get confirmations, cancellations and reminders.' : 'E-mails are not switched on on this server yet: invitees still get the calendar file and the reschedule link on the confirmation page.'}</p></div>`, '/app/integrations');
  const emb = () => { const u = location.origin + '/' + me.name + ($('#embev').value ? '/' + $('#embev').value : ''); $('#emb1').value = `<script src="${location.origin}/embed.js" data-url="${u}"></` + 'script>'; $('#emb2').value = `<script src="${location.origin}/embed.js" data-url="${u}" data-mode="popup" data-text="Book a time"></` + 'script>'; $('#emb3').value = u; };
  const HL = { 'invitee.created': 'Booked', 'invitee.canceled': 'Cancelled', 'invitee.no_show': 'No-show' };
  const hooks = async () => { const { hooks } = await api('webhooks'); $('#hlist').innerHTML = hooks.length ? hooks.map(h => `<div class="hook"><div><b>${esc(h.url)}</b><br><span class="dim small">${h.events.map(e => HL[e]).join(', ')} · ${h.last ? (h.last.ok ? '✓ ' : '⚠ ') + esc(h.last.status) + ' ' + new Date(h.last.at).toLocaleString() : 'Not sent yet'}</span><br><span class="dim small">Secret: <code>${esc(h.secret)}</code></span></div><div class="row"><button class="btn sm" data-ht="${h.id}">Send test</button><button class="btn sm" data-hd="${h.id}">Remove</button></div></div>`).join('') : 'No webhooks yet.';
    $$('[data-ht]').forEach(x => x.onclick = async () => { x.disabled = true; x.textContent = 'Sending…'; try { const j = await api('webhooks/' + x.dataset.ht + '/test', { method: 'POST', body: {} }); toast(j.last.ok ? 'Test sent: ' + j.last.status : 'Test failed: ' + j.last.status); } catch (e) { toast(e.message); } hooks(); });
    $$('[data-hd]').forEach(x => x.onclick = async () => { if (!confirm('Remove this webhook? Slotly stops sending to it.')) return; await api('webhooks/' + x.dataset.hd, { method: 'DELETE' }); hooks(); }); };
  hooks().catch(() => {}); $('#hadd').onclick = async () => { $('#hmsg').textContent = ''; try { await api('webhooks', { method: 'POST', body: { url: $('#hurl').value.trim(), events: $$('.hev').filter(x => x.checked).map(x => x.value) } }); $('#hurl').value = ''; toast('Webhook added'); hooks(); } catch (e) { $('#hmsg').textContent = '⚠ ' + e.message; } };
  $('#embev').onchange = emb; emb(); ['emb1', 'emb2', 'emb3'].forEach(i => $('#' + i).onclick = e => { e.target.select(); copy(e.target.value, 'Copied'); });
  const gq = new URLSearchParams(location.search).get('google'); if (gq && $('#gmsg')) { $('#gmsg').textContent = { ok: '✓ Google Calendar connected.', cancelled: 'You cancelled the Google sign-in.', expired: 'That sign-in took too long. Try again.', failed: '⚠ Google did not connect. Try again.' }[gq] || ''; history.replaceState(null, '', '/app/integrations'); }
  $$('[data-vcon]').forEach(x => x.onclick = async () => { try { const j = await api('video/' + x.dataset.vcon + '/connect', { method: 'POST', body: {} }); location.href = j.url; } catch (e) { $('#vmsg_' + x.dataset.vcon).textContent = '⚠ ' + e.message; } });
  $$('[data-vdis]').forEach(x => x.onclick = async () => { if (!confirm(`Disconnect ${VNAME[x.dataset.vdis]}? New bookings will not get their own meeting link.`)) return; me = await api('video/' + x.dataset.vdis + '/disconnect', { method: 'POST', body: {} }); integrations(); });
  if ($('#gcon')) $('#gcon').onclick = async () => { try { const j = await api('google/connect', { method: 'POST', body: {} }); location.href = j.url; } catch (e) { $('#gmsg').textContent = '⚠ ' + e.message; } };
  if ($('#sconn')) $('#sconn').onclick = async () => { $('#smsg').textContent = 'Checking with Stripe…'; try { me = await api('me', { method: 'PUT', body: { stripeKey: $('#skey').value } }); toast('Stripe connected'); integrations(); } catch (e) { $('#smsg').textContent = '⚠ ' + e.message; } };
  if ($('#sdis')) $('#sdis').onclick = async () => { if (!confirm('Disconnect Stripe? Paid event types will not take new bookings until you connect again.')) return; me = await api('me', { method: 'PUT', body: { stripeKey: '' } }); integrations(); };
  if ($('#gdis')) $('#gdis').onclick = async () => { if (!confirm('Disconnect Google Calendar? Slotly stops checking it and stops adding bookings to it.')) return; me = await api('google/disconnect', { method: 'POST', body: {} }); integrations(); };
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
  const perks = { free: ['Unlimited event types', 'Unlimited bookings', INFO.google ? 'Google Calendar sync and Meet links' : 'Calendar conflict check (Google, Outlook, Apple)', 'Time zones, buffers, limits', 'Embed on your website'], standard: ['Everything in Free', 'E-mail reminders and workflows', 'Routing forms', 'Your brand color', 'No Slotly branding'], teams: ['Everything in Standard', 'Round robin and collective team events', 'Team pages'] };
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
  const once = new URLSearchParams(location.search).get('once') || '';
  let d; try { d = await api(`p/${name}/${slug}${once ? '?once=' + encodeURIComponent(once) : ''}`); } catch (e) { return notFound(e.message); }
  const ev = d.event, host = d.host, q = new URLSearchParams(location.search), resch = q.get('reschedule'), rtok = q.get('t');
  document.documentElement.style.setProperty('--brand', host.color);
  let tz = localStorage.getItem('sl_tz') || myTz(); if (!TZS.includes(tz)) tz = myTz();
  let h24 = localStorage.getItem('sl_h24') === '1', now = new Date(), view = { y: now.getFullYear(), m: now.getMonth() }, all = [], byDay = {}, selDay = null, selTime = null, step = 'pick', loaded = {}, old = null, jumped = false;
  if (resch && rtok) { try { old = await api(`booking/${resch}?t=${encodeURIComponent(rtok)}`); } catch (_) {} }
  let PB = null; if (q.get('pass') && q.get('pt') && !old) { try { PB = (await api(`pkgbuy/${encodeURIComponent(q.get('pass'))}?t=${encodeURIComponent(q.get('pt'))}`)).buy; } catch (_) {} if (PB && PB.left < 1) return notFound('You have used all the sessions in this package.'); }
  const info = () => `<div class="info"><div class="av">${esc(host.display[0].toUpperCase())}</div><div class="host">${esc(host.display)}</div><h1>${esc(ev.title)}</h1><div class="meta"><span>🕑 ${durTxt(ev.duration)}</span>${PB ? `<span>📦 ${esc(PB.package.title)}: ${PB.left} of ${PB.sessions} sessions left</span>` : ev.price > 0 ? `<span>💳 ${money(ev.price, ev.currency)}</span>` : ''}<span>${locShow(ev.location)}</span>${ev.seats > 1 ? `<span>👥 Group event</span>` : ''}${selTime ? `<span>📅 ${fTime(selTime, tz, h24)} – ${fTime(selTime + ev.duration * 6e4, tz, h24)}, ${fDay(selTime, tz)}</span><span>🌐 ${esc(tzLabel(tz, selTime))}</span>` : ''}</div>${ev.description && step !== 'done' ? `<div class="desc">${esc(ev.description)}</div>` : ''}</div>`;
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
        <form id="bf"><label class="lab" for="bn">Name *</label><input id="bn" type="text" maxlength="80" required autocomplete="name" value="${esc(old ? old.booking.invitee.name : (new URLSearchParams(location.search).get('name') || ''))}">
        <label class="lab" for="be">Email *</label><input id="be" type="email" maxlength="120" required autocomplete="email" value="${esc(old ? old.booking.invitee.email : (new URLSearchParams(location.search).get('email') || ''))}">
        ${L.type === 'phone' && !L.value ? '<label class="lab" for="bp">Phone number *</label><input id="bp" type="tel" maxlength="40" required autocomplete="tel">' : ev.sms ? '<label class="lab" for="bp">Mobile number <span class="hint">(optional, with country code)</span></label><input id="bp" type="tel" maxlength="40" autocomplete="tel" placeholder="+44 7700 900123">' : ''}${ev.sms ? '<label class="row"><input type="checkbox" id="bsms"> Text me a reminder a day and an hour before</label><p class="hint" style="margin:2px 0 0">Up to 2 texts for this booking, nothing else. Message and data rates may apply. Reply STOP to stop. See our <a href="/privacy.html" target="_blank" rel="noopener">privacy policy</a>.</p>' : ''}${L.type === 'ask' ? '<label class="lab" for="bl">Where should we meet? *</label><input id="bl" type="text" maxlength="200" required>' : ''}
        ${(ev.questions || []).map(qq => `<label class="lab" for="q_${qq.id}">${esc(qq.label)}${qq.required ? ' *' : ''}</label>${qq.type === 'textarea' ? `<textarea id="q_${qq.id}" rows="3" ${qq.required ? 'required' : ''}></textarea>` : `<input id="q_${qq.id}" type="${qq.type === 'phone' ? 'tel' : 'text'}" ${qq.required ? 'required' : ''}>`}`).join('')}
        ${ev.guests !== false ? `<div id="gwrap"><button type="button" class="btn small" id="addg">＋ Add guests</button></div>` : ''}
        <label class="lab" for="bnotes">Please share anything that will help prepare for our meeting.</label><textarea id="bnotes" rows="3" maxlength="1000"></textarea>
        <p class="hint">By booking you agree to receive e-mails about this meeting.</p><button class="btn go big" type="submit" id="bgo" style="margin-top:8px">${old ? 'Reschedule Event' : PB ? 'Book with my package' : ev.price > 0 ? 'Continue to payment · ' + money(ev.price, ev.currency) : 'Schedule Event'}</button><p id="berr" style="color:var(--red)"></p></form></div></div></div>`;
      $('#back').onclick = () => { step = 'pick'; draw(); };
      if ($('#addg')) $('#addg').onclick = () => { $('#gwrap').innerHTML = '<label class="lab" for="bg">Guest email(s)</label><textarea id="bg" rows="2" maxlength="1300" placeholder="name@example.com, other@example.com"></textarea><p class="hint">Separate with commas. Up to 10 guests; they get the invitation too.</p>'; $('#bg').focus(); };
      $('#bf').onsubmit = async e => { e.preventDefault(); $('#bgo').disabled = true; $('#berr').textContent = '';
        const answers = {}; (ev.questions || []).forEach(qq => answers[qq.id] = $('#q_' + qq.id).value);
        try { window._who = { name: $('#bn').value, email: ($('#be') || {}).value || '' }; const r = await api(`p/${name}/${slug}/book`, { body: { once: once || undefined, name: $('#bn').value, email: $('#be').value, start: selTime, tz, notes: $('#bnotes').value, guests: $('#bg') ? $('#bg').value : '', phone: $('#bp') ? $('#bp').value : '', smsOk: !!($('#bsms') && $('#bsms').checked), location: $('#bl') ? $('#bl').value : '', answers, form: new URLSearchParams(location.search).get('form') || '', ...(PB ? { pass: PB.id, passToken: q.get('pt') } : {}), ...(old ? { reschedule: resch, token: rtok } : {}) } });
          if (r.pay) { $('#bgo').textContent = 'Opening secure payment…'; (EMBED ? window.top : window).location.href = r.pay; return; }
          step = 'done'; window._bk = r; draw(); } catch (er) { $('#berr').textContent = er.message; $('#bgo').disabled = false; if (er.status === 409) { loaded = {}; all = []; await load(view.y, view.m); setTimeout(() => { step = 'pick'; selTime = null; draw(); }, 1500); } } };
      if (PB) { if (!$('#bn').value) $('#bn').value = PB.name; if ($('#be') && !$('#be').value) $('#be').value = PB.email; }
      $('#bn').focus();
    } else {
      const r = window._bk.booking, end = r.end, Z = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''), title = `${ev.title} with ${host.display}`, details = `${ev.description || ''}\n\nReschedule or cancel: ${r.manage}`;
      const g = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${Z(r.start)}/${Z(end)}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(r.location || '')}`;
      const o = `https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=${encodeURIComponent(title)}&startdt=${new Date(r.start).toISOString()}&enddt=${new Date(end).toISOString()}&body=${encodeURIComponent(details)}&location=${encodeURIComponent(r.location || '')}`;
      root.innerHTML = `<div class="pub ${EMBED ? 'emb' : ''}"><div class="bk" style="grid-template-columns:1fr;max-width:680px;min-height:0"><div class="done"><div class="tick">✓</div><h1>${old ? 'Your meeting was rescheduled' : 'You are scheduled'}</h1><p class="dim">${window._bk.emailed ? 'A calendar invitation has been sent to your email address.' : 'Add it to your calendar below so you don\'t forget.'}</p>
        <div class="box"><b>${esc(ev.title)}</b><div class="meta" style="margin-top:8px"><span>👤 ${esc(host.display)}</span><span>📅 ${fTime(r.start, tz, h24)} – ${fTime(end, tz, h24)}, ${fDay(r.start, tz)}</span><span>🌐 ${esc(tzLabel(tz, r.start))}</span><span>${locShow(ev.location)}${r.location && !['meet', 'zoom'].includes(ev.location.type) ? '' : ''}</span></div></div>
        <div class="row" style="justify-content:center"><a class="btn" href="${g}" target="_blank" rel="noopener">Google Calendar</a><a class="btn" href="${o}" target="_blank" rel="noopener">Outlook</a><a class="btn" href="/ics/${r.id}.ics?t=${encodeURIComponent(r.token)}">Apple / .ics</a></div>
        <p class="hint" style="margin-top:18px">Need to make a change? <a href="${esc(r.manage)}">Reschedule or cancel</a></p></div></div>${d.branding && !EMBED ? '<a class="powered" href="/signup" data-nav>Get your own free booking page with Slotly</a>' : ''}</div>`;
      if (ev.redirect) { // the host's own thank-you page, with the details added so it can greet them
        const u = new URL(ev.redirect), who = window._who || {}; u.searchParams.set('name', who.name || ''); u.searchParams.set('email', who.email || ''); u.searchParams.set('event', ev.title); u.searchParams.set('start', new Date(r.start).toISOString());
        $('.done h1').insertAdjacentHTML('afterend', '<p class="hint" id="redir">Taking you on in a moment…</p>'); setTimeout(() => { if (!EMBED) location.href = u.toString(); else window.top.location.href = u.toString(); }, 2200); }
    }
  }
  await draw(); await load(view.y, view.m);
  const firstDay = () => Object.keys(byDay).sort()[0];
  if (!Object.keys(byDay).some(k => k.startsWith(`${view.y}-${String(view.m + 1).padStart(2, '0')}`)) && !jumped) { jumped = true; view.m++; if (view.m > 11) { view.m = 0; view.y++; } await load(view.y, view.m); }
  const f = Object.keys(byDay).filter(k => k.startsWith(`${view.y}-${String(view.m + 1).padStart(2, '0')}`)).sort()[0]; if (f && window.innerWidth > 980) selDay = f; void firstDay;
  const at = +q.get('at'); // a time picked in an e-mail (Share times): open straight on it
  if (at > Date.now()) { const k = dayKey(at, tz), [ay, am] = k.split('-').map(Number); view = { y: ay, m: am - 1 }; await load(view.y, view.m);
    if ((byDay[k] || []).includes(at)) { selDay = k; selTime = at; } else { selDay = byDay[k] ? k : selDay; toast('That time is no longer free. Please pick another.', 4000); } }
  draw();
}
async function manage(bid) {
  const q = new URLSearchParams(location.search), t = q.get('t'); let d;
  if (q.get('paid')) { $('#root').innerHTML = '<div class="pub"><div class="card" style="max-width:560px;width:100%"><h1>Confirming your payment…</h1></div></div>'; let msg = '';
    for (let i = 0; i < 5; i++) { try { await api(`booking/${bid}/paid`, { body: { token: t } }); msg = ''; break; } catch (e) { msg = e.message; if (e.status !== 402) break; await new Promise(r => setTimeout(r, 2000)); } }
    history.replaceState(null, '', `/booking/${bid}?t=${encodeURIComponent(t)}`); if (msg) toast(msg); else toast('Payment received. You are scheduled ✓'); } try { d = await api(`booking/${bid}?t=${encodeURIComponent(t)}`); } catch (e) { return notFound(e.message); }
  const b = d.booking, tz = (b.invitee && b.invitee.tz) || myTz(), past = b.end < Date.now();
  if (b.status === 'pending' || b.status === 'expired') { $('#root').innerHTML = `<div class="pub"><div class="card" style="max-width:560px;width:100%"><h1>Waiting for payment</h1><p class="hint">This time is not booked until the payment goes through.</p><p><a class="btn go" href="/${d.host.name}/${d.event.slug}" data-nav>Pick a time again</a></p></div></div>`; return; }
  $('#root').innerHTML = `<div class="pub"><div class="card" style="max-width:560px;width:100%"><h1>${b.status === 'cancelled' ? 'This meeting is cancelled' : esc(d.event.title)}</h1>
    <div class="meta"><span>👤 ${esc(d.host.display)}</span><span>📅 ${fTime(b.start, tz)} – ${fTime(b.end, tz)}, ${fDay(b.start, tz)}</span><span>🌐 ${esc(tzLabel(tz, b.start))}</span>${b.location ? `<span>📍 ${esc(b.location)}</span>` : ''}${b.paid ? `<span>💳 ${money(b.paid.amount, b.paid.currency)} ${b.paid.refunded ? 'refunded' : 'paid'}</span>` : ''}</div>
    ${b.status === 'cancelled' ? (d.rescheduledTo ? '<p class="hint">It was moved to a new time.</p>' : b.reason ? `<p class="hint">Reason: ${esc(b.reason)}</p>` : '') + `<p><a class="btn go" href="/${d.host.name}/${d.event.slug}" data-nav>Book a new time</a></p>` : past ? '<p class="hint">This meeting is in the past.</p>' : `
    <div class="row" style="margin-top:18px"><a class="btn go" href="/${d.host.name}/${d.event.slug}?reschedule=${b.id}&t=${encodeURIComponent(t)}" data-nav>Reschedule</a><button class="btn danger" id="cx">Cancel meeting</button><a class="btn" href="/ics/${b.id}.ics?t=${encodeURIComponent(t)}">Add to calendar</a></div>`}</div></div>`;
  if ($('#cx')) $('#cx').onclick = () => { modal(`<h3>Cancel this meeting?</h3><label class="lab" for="cr">Reason for cancelling (optional)</label><textarea id="cr" rows="3" maxlength="500"></textarea><div class="row" style="margin-top:14px"><button class="btn go" id="cok" style="background:var(--red);border-color:var(--red)">Cancel meeting</button><button class="btn" id="cno">Keep it</button></div>`);
    $('#cno').onclick = closeModal; $('#cok').onclick = async () => { try { await api(`booking/${bid}/cancel`, { body: { token: t, reason: $('#cr').value } }); closeModal(); toast('Cancelled'); manage(bid); } catch (e) { toast(e.message); } }; };
}

// ---------- router ----------

// ---------- analytics ----------
async function analytics(days = 90) {
  shell(`<div class="row between"><h1>Analytics</h1><select id="adays" aria-label="Period" style="width:auto">${[[30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last 12 months']].map(([v, n]) => `<option value="${v}" ${v === days ? 'selected' : ''}>${n}</option>`).join('')}</select></div><div id="an"><p class="dim">Loading…</p></div>`, '/app/analytics');
  const a = await api('analytics?days=' + days); $('#adays').onchange = e => analytics(+e.target.value);
  const bar = (n, max) => `<i style="width:${max && n ? Math.max(3, n / max * 100) : 0}%"></i>`, mx = arr => Math.max(1, ...arr), WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const kpi = [['Meetings booked', a.total], ['Upcoming', a.upcoming], ['Completed', a.completed], ['Cancelled', a.cancelled], ['Rescheduled', a.rescheduled], ['No-shows', a.noShow]];
  const hrs = a.byHour.map((n, h) => ({ h, n })).filter(x => x.n), hm = mx(a.byHour);
  $('#an').innerHTML = `<div class="kpis">${kpi.map(([k, v]) => `<div class="kpi"><b>${v}</b><span>${k}</span></div>`).join('')}</div>
    <div class="agrid"><div class="card"><h3>Bookings per week</h3>${a.byWeek.length ? `<div class="cols">${a.byWeek.map(w => `<div class="col"><div class="cb"><i style="height:${w.n / mx(a.byWeek.map(x => x.n)) * 100}%"></i></div><b>${w.n}</b><span>${new Date(w.w).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></div>`).join('')}</div>` : '<p class="dim">No bookings yet in this period.</p>'}</div>
    <div class="card"><h3>Popular event types</h3>${a.byEvent.map(x => `<div class="hb"><span><span class="dot" style="background:${x.color}"></span>${esc(x.title)}</span>${bar(x.n, a.byEvent[0].n)}<b>${x.n}</b></div>`).join('') || '<p class="dim">Nothing yet.</p>'}</div>
    <div class="card"><h3>Busiest days</h3>${a.byWeekday.map((x, i) => `<div class="hb"><span>${WD[i]}</span>${bar(x.n, mx(a.byWeekday.map(y => y.n)))}<b>${x.n}</b></div>`).join('')}</div>
    <div class="card"><h3>Popular start times</h3><p class="hint">In your time zone (${esc(me.tz)})</p>${hrs.map(x => `<div class="hb"><span>${String(x.h).padStart(2, '0')}:00</span>${bar(x.n, hm)}<b>${x.n}</b></div>`).join('') || '<p class="dim">Nothing yet.</p>'}</div>
    ${a.byHost.length > 1 ? `<div class="card"><h3>Meetings per host</h3>${a.byHost.map(x => `<div class="hb"><span>${esc(x.name)}</span>${bar(x.n, mx(a.byHost.map(y => y.n)))}<b>${x.n}</b></div>`).join('')}</div>` : ''}
    ${a.forms.length ? `<div class="card"><h3>Routing forms</h3>${a.forms.map(f => `<div class="hb"><span>${esc(f.title)}</span><span class="dim">${f.submits} answered · ${f.booked} booked · ${f.submits ? Math.round(f.booked / f.submits * 100) : 0}% conversion</span></div>`).join('')}</div>` : ''}</div>`;
}

// ---------- workflows ----------
const WF_TPL = [
  { name: 'Thank-you e-mail after the meeting', when: 'after', minutes: 60, to: 'invitee', subject: 'Thanks for meeting, {{invitee_first}}!', body: 'Hi {{invitee_first}},\n\nThanks for your time today in our {{event}}. If you want to talk again, you can book here: {{book_again}}\n\n{{host}}' },
  { name: 'Get ready: 2 hours before', when: 'before', minutes: 120, to: 'invitee', subject: 'Starting soon: {{event}} with {{host}}', body: 'Hi {{invitee_first}},\n\nWe meet at {{time}}.\nWhere: {{location}}\n\nNeed to change it? {{manage_link}}' },
  { name: 'Text-style nudge 15 minutes before', when: 'before', minutes: 15, to: 'invitee', subject: '{{event}} in 15 minutes', body: 'See you in 15 minutes, {{invitee_first}}! Join here: {{location}}' },
  { name: 'Tell me when someone books', when: 'booked', minutes: 0, to: 'host', subject: 'New booking: {{invitee_name}}', body: '{{invitee_name}} ({{invitee_email}}) booked {{event}} for {{host_time}}.' },
  { name: 'Win them back after a cancellation', when: 'cancelled', minutes: 0, to: 'invitee', subject: 'Sorry we missed you, {{invitee_first}}', body: 'Hi {{invitee_first}},\n\nNo problem about cancelling. Pick another time whenever it suits you: {{book_again}}\n\n{{host}}' }];
const whenTxt = w => w.when === 'booked' ? 'right after someone books' : w.when === 'cancelled' ? 'when a meeting is cancelled' : `${durTxt(w.minutes)} ${w.when} the meeting`;
async function workflows() {
  shell(`<div class="row between"><h1>Workflows</h1><button class="btn go" id="wnew">＋ New workflow</button></div><p class="dim">Your own e-mails, sent automatically before or after meetings.${INFO.email ? '' : ' <b>E-mail sending is not switched on yet on this server.</b>'}</p><div id="wl"><p class="dim">Loading…</p></div>`, '/app/workflows');
  const [{ workflows: list }, { events }] = await Promise.all([api('workflows'), api('events')]);
  const draw = () => { $('#wl').innerHTML = (list.length ? list.map(w => `<div class="card wf"><div><b>${esc(w.name)}</b><p class="dim small">⚡ ${esc(whenTxt(w))} · to ${w.to === 'host' ? 'you' : 'the invitee'} · ${w.events.length ? w.events.length + ' event type(s)' : 'all event types'} · sent ${w.sent || 0}×</p></div><div class="row"><label class="row small"><input type="checkbox" data-wa="${w.id}" ${w.active ? 'checked' : ''}> On</label><button class="btn small" data-we="${w.id}">Edit</button><button class="btn small danger" data-wd="${w.id}">Delete</button></div></div>`).join('') : '<div class="empty">No workflows yet. Start from one of these:</div>')
    + `<h3 style="margin-top:22px">Templates</h3><div class="tgrid">${WF_TPL.map((t, i) => `<button class="card tpl" data-wt="${i}"><b>${esc(t.name)}</b><span class="dim small">⚡ ${esc(whenTxt(t))}</span></button>`).join('')}</div>`;
    $$('[data-wt]').forEach(b => b.onclick = () => edit({ ...WF_TPL[+b.dataset.wt], events: [], active: true }));
    $$('[data-we]').forEach(b => b.onclick = () => edit(list.find(w => w.id === b.dataset.we)));
    $$('[data-wd]').forEach(b => b.onclick = async () => { if (!confirm('Delete this workflow?')) return; await api('workflows/' + b.dataset.wd, { method: 'DELETE' }); list.splice(list.findIndex(w => w.id === b.dataset.wd), 1); draw(); });
    $$('[data-wa]').forEach(c => c.onchange = async () => { const w = list.find(x => x.id === c.dataset.wa); try { Object.assign(w, await api('workflows/' + w.id, { method: 'PUT', body: { ...w, active: c.checked } })); } catch (e) { e.needPlan ? planNudge(e.message) : toast(e.message); } }); };
  const edit = w => { modal(`<h3>${w.id ? 'Edit workflow' : 'New workflow'}</h3><label class="lab" for="wn">Name</label><input id="wn" value="${esc(w.name || '')}" maxlength="80">
    <div class="fgrid"><div><label class="lab" for="ww">When</label><select id="ww">${[['before', 'Before the meeting'], ['after', 'After the meeting'], ['booked', 'Right after booking'], ['cancelled', 'When cancelled']].map(([v, n]) => `<option value="${v}" ${w.when === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div><label class="lab" for="wm">How long</label><select id="wm">${[[0, 'Straight away'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [1440, '1 day'], [2880, '2 days'], [10080, '1 week']].map(([v, n]) => `<option value="${v}" ${+w.minutes === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div><label class="lab" for="wt">Send to</label><select id="wt"><option value="invitee">The invitee</option><option value="host" ${w.to === 'host' ? 'selected' : ''}>Me</option></select></div></div>
    <label class="lab">Event types</label><div class="row" style="flex-wrap:wrap">${events.map(ev => `<label class="row small"><input type="checkbox" data-wev="${ev.id}" ${!w.events.length || w.events.includes(ev.id) ? 'checked' : ''}> ${esc(ev.title)}</label>`).join('')}</div>
    <label class="lab" for="ws">Subject</label><input id="ws" value="${esc(w.subject || '')}" maxlength="150"><label class="lab" for="wb">Message</label><textarea id="wb" rows="7" maxlength="4000">${esc(w.body || '')}</textarea>
    <p class="hint">You can use: ${['invitee_name', 'invitee_first', 'event', 'time', 'location', 'host', 'manage_link', 'book_again'].map(v => `<code>{{${v}}}</code>`).join(' ')}</p>
    <div class="row"><button class="btn go" id="wsv">Save workflow</button><button class="btn" id="wx">Cancel</button></div>`);
    $('#wx').onclick = closeModal; $('#wsv').onclick = async () => { const evs = $$('[data-wev]'), sel = evs.filter(c => c.checked).map(c => c.dataset.wev);
      const body = { name: $('#wn').value, when: $('#ww').value, minutes: +$('#wm').value, to: $('#wt').value, subject: $('#ws').value, body: $('#wb').value, events: sel.length === evs.length ? [] : sel, active: w.active !== false };
      try { const r = await api(w.id ? 'workflows/' + w.id : 'workflows', { method: w.id ? 'PUT' : 'POST', body }); if (w.id) Object.assign(list.find(x => x.id === w.id), r); else list.push(r); closeModal(); toast('Workflow saved'); draw(); } catch (e) { closeModal(); e.needPlan ? planNudge(e.message) : toast(e.message, 4000); } }; };
  draw();
}

// ---------- team ----------
async function teamPage() {
  shell(`<h1>Team</h1><p class="dim">Invite colleagues to share round robin and collective event types, like a sales or support team.</p><div id="tm"><p class="dim">Loading…</p></div>`, '/app/team');
  const draw = async () => { const { team, memberOf } = await api('team');
    $('#tm').innerHTML = `${memberOf.length ? `<div class="card"><h3>Teams you were invited to</h3>${memberOf.map(t => `<div class="row between tmr"><span><b>${esc(t.name)}</b> <span class="dim">by ${esc(t.ownerDisplay)}</span></span><span class="row">${t.status === 'invited' ? `<button class="btn small go" data-acc="${t.owner}">Accept</button>` : '<span class="pill">Member</span>'}<button class="btn small" data-lv="${t.owner}">${t.status === 'invited' ? 'Decline' : 'Leave'}</button></span></div>`).join('')}</div>` : ''}
      <div class="card"><h3>${team ? esc(team.name) : 'Your team'}</h3>${team ? `<div class="row"><input id="tin" placeholder="Their Slotly link name, e.g. maria" maxlength="60"><button class="btn go" id="tadd">Invite</button></div>
        ${team.members.length ? team.members.map(x => `<div class="row between tmr"><span><b>${esc(x.display)}</b> <span class="dim">/${esc(x.name)}</span></span><span class="row"><span class="pill ${x.status === 'active' ? 'ok' : ''}">${x.status === 'active' ? 'Active' : 'Invited'}</span><button class="btn small" data-rm="${x.name}">Remove</button></span></div>`).join('') : '<p class="hint">No members yet. They need a free Slotly account, then they accept your invite on their Team page.</p>'}
        <p class="hint" style="margin-top:12px">Next: open an event type and choose <b>Round robin</b> or <b>Collective</b> under "Who hosts?".</p>`
        : `<label class="lab" for="tnm">Team name</label><div class="row"><input id="tnm" placeholder="e.g. Sales team" maxlength="60"><button class="btn go" id="tmk">Create team</button></div>${me.plan !== 'teams' ? '<p class="hint">Teams are part of the Teams plan.</p>' : ''}`}</div>`;
    $('#tmk') && ($('#tmk').onclick = async () => { try { await api('team', { body: { name: $('#tnm').value } }); draw(); } catch (e) { e.needPlan ? planNudge(e.message) : toast(e.message); } });
    $('#tadd') && ($('#tadd').onclick = async () => { try { await api('team/invite', { body: { name: $('#tin').value } }); toast('Invitation sent'); draw(); } catch (e) { toast(e.message, 4000); } });
    $$('[data-rm]').forEach(b => b.onclick = async () => { await api('team/remove', { body: { name: b.dataset.rm } }); draw(); });
    $$('[data-acc]').forEach(b => b.onclick = async () => { await api('team/accept', { body: { owner: b.dataset.acc } }); toast('You joined the team'); draw(); });
    $$('[data-lv]').forEach(b => b.onclick = async () => { await api('team/leave', { body: { owner: b.dataset.lv } }); draw(); }); };
  draw();
}

// ---------- routing forms ----------
async function routingForms() {
  shell(`<div class="row between"><h1>Routing forms</h1><a class="btn go" href="/app/routing/new" data-nav>＋ New form</a></div><p class="dim">Ask a few questions first, then send each person to the right meeting, a web page or a message.</p><div id="fl"><p class="dim">Loading…</p></div>`, '/app/routing');
  const { forms } = await api('forms');
  $('#fl').innerHTML = forms.map(f => `<div class="card wf"><div><b>${esc(f.title)}</b><p class="dim small">${f.questions.length} question(s) · ${f.rules.length} rule(s) · answered ${(f.stats || {}).submits || 0}×</p><code class="small">${esc(location.host)}/f/${esc(me.name)}/${esc(f.slug)}</code></div><div class="row"><button class="btn small" data-fc="/f/${me.name}/${f.slug}">Copy link</button><a class="btn small" href="/f/${me.name}/${f.slug}" target="_blank" rel="noopener">View ↗</a><a class="btn small" href="/app/routing/${f.id}" data-nav>Edit</a></div></div>`).join('') || '<div class="empty">No routing forms yet.</div>';
  $$('[data-fc]').forEach(b => b.onclick = () => copy(location.origin + b.dataset.fc));
}
async function formEditor(fid) {
  const [{ forms }, { events }] = await Promise.all([api('forms'), api('events')]);
  const f = fid === 'new' ? { title: 'Contact us', intro: 'Answer a couple of questions and we will find the right person for you.', questions: [{ id: 'n', label: 'Your name', type: 'name', required: true }, { id: 'e', label: 'Your work email', type: 'email', required: true }, { id: 'q1', label: 'What do you need?', type: 'select', options: ['A demo', 'Help with my account', 'Something else'], required: true }], rules: [], fallback: { type: 'message', value: 'Thanks! We will e-mail you soon.' } } : JSON.parse(JSON.stringify(forms.find(x => x.id === fid) || null));
  if (!f) return go('/app/routing');
  const actSel = (a, k) => `<select data-${k}t>${[['event', 'Book a meeting'], ['url', 'Open a web page'], ['message', 'Show a message']].map(([v, n]) => `<option value="${v}" ${a.type === v ? 'selected' : ''}>${n}</option>`).join('')}</select>${a.type === 'event' ? `<select data-${k}v>${events.map(ev => `<option value="${ev.id}" ${a.value === ev.id ? 'selected' : ''}>${esc(ev.title)}</option>`).join('')}</select>` : `<input data-${k}v value="${esc(a.value || '')}" placeholder="${a.type === 'url' ? 'https://…' : 'Message'}">`}`;
  const draw = () => { shell(`<div class="row between"><h1>${fid === 'new' ? 'New routing form' : 'Edit routing form'}</h1><div class="row"><a class="btn" href="/app/routing" data-nav>Cancel</a>${fid !== 'new' ? '<button class="btn danger" id="fdel">Delete</button>' : ''}<button class="btn go" id="fsv">Save</button></div></div>
    <div class="card"><label class="lab" for="ft">Title</label><input id="ft" value="${esc(f.title)}" maxlength="100"><label class="lab" for="fi">Intro</label><textarea id="fi" rows="2" maxlength="500">${esc(f.intro || '')}</textarea></div>
    <div class="card"><h3>Questions</h3>${f.questions.map((q, i) => `<div class="fq"><input data-ql="${i}" value="${esc(q.label)}" placeholder="Question" maxlength="150"><select data-qt="${i}">${[['select', 'Choose one'], ['text', 'Short answer'], ['name', 'Name'], ['email', 'Email']].map(([v, n]) => `<option value="${v}" ${q.type === v ? 'selected' : ''}>${n}</option>`).join('')}</select><label class="row small"><input type="checkbox" data-qr="${i}" ${q.required ? 'checked' : ''}> Required</label><button class="btn small" data-qd="${i}" aria-label="Remove question">✕</button>
      ${q.type === 'select' ? `<input data-qo="${i}" value="${esc((q.options || []).join(', '))}" placeholder="Answers, separated by commas" class="wide">` : ''}</div>`).join('')}<button class="btn small" id="fqa">＋ Add question</button></div>
    <div class="card"><h3>Routing rules</h3><p class="hint">Checked from top to bottom; the first rule that matches wins.</p>${f.rules.map((r, i) => `<div class="fr">If <select data-rq="${i}">${f.questions.map(q => `<option value="${q.id}" ${r.q === q.id ? 'selected' : ''}>${esc(q.label || 'Question')}</option>`).join('')}</select><select data-ro="${i}">${[['is', 'is'], ['not', 'is not'], ['contains', 'contains']].map(([v, n]) => `<option value="${v}" ${r.op === v ? 'selected' : ''}>${n}</option>`).join('')}</select><input data-rv="${i}" value="${esc(r.value)}" placeholder="answer" list="fopts${i}"><datalist id="fopts${i}">${((f.questions.find(q => q.id === r.q) || {}).options || []).map(o => `<option value="${esc(o)}">`).join('')}</datalist> then ${actSel(r.action, 'ra' + i)}<button class="btn small" data-rd="${i}" aria-label="Remove rule">✕</button></div>`).join('')}<button class="btn small" id="fra">＋ Add rule</button>
      <div class="fr" style="margin-top:14px"><b>Otherwise</b> ${actSel(f.fallback, 'fb')}</div></div>`, '/app/routing');
    const sync = () => { f.title = $('#ft').value; f.intro = $('#fi').value; f.questions.forEach((q, i) => { q.label = $(`[data-ql="${i}"]`).value; q.type = $(`[data-qt="${i}"]`).value; q.required = $(`[data-qr="${i}"]`).checked; const o = $(`[data-qo="${i}"]`); if (o) q.options = o.value.split(',').map(x => x.trim()).filter(Boolean); });
      f.rules.forEach((r, i) => { r.q = $(`[data-rq="${i}"]`).value; r.op = $(`[data-ro="${i}"]`).value; r.value = $(`[data-rv="${i}"]`).value; r.action = { type: $(`[data-ra${i}t]`).value, value: $(`[data-ra${i}v]`).value }; }); f.fallback = { type: $('[data-fbt]').value, value: $('[data-fbv]').value }; };
    $$('select[data-qt],select[data-rq],select[data-fbt],' + f.rules.map((_, i) => `select[data-ra${i}t]`).concat(['x']).join(',')).forEach(x => x.onchange = () => { sync(); if (x.matches('[data-fbt]')) f.fallback.value = ''; f.rules.forEach((r, i) => { if (x.matches(`[data-ra${i}t]`)) r.action.value = r.action.type === 'event' && events[0] ? events[0].id : ''; }); if (x.matches('[data-fbt]') && f.fallback.type === 'event' && events[0]) f.fallback.value = events[0].id; draw(); });
    $('#fqa').onclick = () => { sync(); f.questions.push({ id: 'q' + Date.now().toString(36), label: '', type: 'select', options: [], required: true }); draw(); };
    $$('[data-qd]').forEach(b => b.onclick = () => { sync(); f.questions.splice(+b.dataset.qd, 1); draw(); });
    $('#fra').onclick = () => { sync(); const q = f.questions.find(x => x.type === 'select') || f.questions[0]; if (!q) return toast('Add a question first.'); f.rules.push({ q: q.id, op: 'is', value: (q.options || [])[0] || '', action: { type: 'event', value: events[0] ? events[0].id : '' } }); draw(); };
    $$('[data-rd]').forEach(b => b.onclick = () => { sync(); f.rules.splice(+b.dataset.rd, 1); draw(); });
    $('#fdel') && ($('#fdel').onclick = async () => { if (!confirm('Delete this form?')) return; await api('forms/' + fid, { method: 'DELETE' }); go('/app/routing'); });
    $('#fsv').onclick = async () => { sync(); try { await api(fid === 'new' ? 'forms' : 'forms/' + fid, { method: fid === 'new' ? 'POST' : 'PUT', body: f }); toast('Form saved'); go('/app/routing'); } catch (e) { e.needPlan ? planNudge(e.message) : toast(e.message, 4000); } }; };
  draw();
}
async function publicForm(name, slug) {
  let d; try { d = await (await fetch(`/api/f/${name}/${slug}`)).json(); } catch (_) {} if (!d || d.error) return notFound(d && d.error);
  const F = d.form; $('#root').innerHTML = `<div class="pub"><div class="card pform" style="max-width:560px"><div class="row"><span class="av" style="background:${d.host.color}">${esc(d.host.display[0] || '?').toUpperCase()}</span><span class="dim">${esc(d.host.display)}</span></div><h1>${esc(F.title)}</h1>${F.intro ? `<p class="dim">${esc(F.intro)}</p>` : ''}
    <form id="pf">${F.questions.map(q => `<label class="lab" for="pq_${q.id}">${esc(q.label)}${q.required ? ' *' : ''}</label>${q.type === 'select' ? `<div class="opts" role="radiogroup">${q.options.map((o, i) => `<label class="opt"><input type="radio" name="pq_${q.id}" value="${esc(o)}" ${q.required && !i ? 'required' : ''}> ${esc(o)}</label>`).join('')}</div>` : `<input id="pq_${q.id}" type="${q.type === 'email' ? 'email' : 'text'}" ${q.required ? 'required' : ''} autocomplete="${q.type === 'email' ? 'email' : q.type === 'name' ? 'name' : 'off'}">`}`).join('')}
    <button class="btn go big" type="submit" id="pgo" style="margin-top:14px">Continue</button><p id="perr" style="color:var(--red)"></p></form><div id="pmsg"></div></div>${d.branding ? '<p class="dim small" style="text-align:center">Powered by <a href="/">Slotly</a></p>' : ''}</div>`;
  $('#pf').onsubmit = async e => { e.preventDefault(); const answers = {}; F.questions.forEach(q => { answers[q.id] = q.type === 'select' ? (($(`[name="pq_${q.id}"]:checked`) || {}).value || '') : $('#pq_' + q.id).value; }); $('#pgo').disabled = true;
    try { const r = await fetch(`/api/f/${name}/${slug}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers }) }), j = await r.json(); if (!r.ok) throw new Error(j.error);
      if (j.action.type === 'event') return go(j.action.value); if (j.action.type === 'url') { location.href = j.action.value; return; } $('#pf').hidden = true; $('#pmsg').innerHTML = `<div class="done"><div class="ok">✓</div><p>${esc(j.action.value)}</p></div>`; } catch (er) { $('#perr').textContent = er.message; $('#pgo').disabled = false; } };
}
// single-use links: each one books once, then stops working (like Calendly's one-off links)
async function onceLinks(e) {
  const draw = async () => { let L = []; try { L = (await api('events/' + e.id + '/once')).links; } catch (er) { return toast(er.message); }
    modal(`<h3>🔗 Single-use links · ${esc(e.title)}</h3><p class="dim small">Send one to a person: they can book one meeting with it, then the link stops working. Handy for VIPs and secret events.</p>
      <div class="row"><input id="onote" placeholder="Who is it for? (optional)" maxlength="80"><button class="btn go" id="onew">Create link</button></div>
      <div class="olist">${L.map(x => `<div class="oli ${x.used ? 'used' : ''}"><div><b>${esc(x.note || 'Single-use link')}</b><small class="dim">${x.used ? 'Used ' + new Date(x.used).toLocaleDateString() : 'Not used yet · made ' + new Date(x.created).toLocaleDateString()}</small></div>${x.used ? '<span class="pill">Used</span>' : `<button class="btn small" data-oc="${esc(x.url)}">Copy</button>`}</div>`).join('') || '<p class="dim">No single-use links yet.</p>'}</div>
      <div class="row"><button class="btn ghost" id="ox">Close</button></div>`);
    $('#ox').onclick = closeModal; $$('[data-oc]').forEach(b => b.onclick = () => copy(b.dataset.oc));
    $('#onew').onclick = async () => { try { const r = await api('events/' + e.id + '/once', { body: { note: $('#onote').value } }); copy(r.url); toast('Link copied: it works for one booking'); draw(); } catch (er) { toast(er.message); } }; };
  draw();
}
// ---------- Meeting polls ----------
// Calendly's "add times to email": pick a few open times, paste them into an e-mail; each time opens the booking page on it
async function shareTimes(e) {
  modal(`<h3>Add times to email</h3><p class="dim" id="stw"><span class="spinner"></span> Finding open times…</p>`);
  let slots = []; try { const now = Date.now(); slots = (await api(`p/${me.name}/${e.slug}/slots?from=${now}&to=${now + 14 * 864e5}`)).slots || []; } catch (er) { $('#stw').textContent = er.message; return; }
  if (!slots.length) { $('#stw').textContent = 'No open times in the next two weeks. Check this event\'s availability.'; return; }
  const days = {}; slots.forEach(t => (days[dayKey(t, me.tz)] = days[dayKey(t, me.tz)] || []).push(t));
  const keys = Object.keys(days).sort().slice(0, 7), picked = new Set();
  const link = t => `${myLink()}/${e.slug}?at=${t}`;
  const out = () => { const by = {}; [...picked].sort((a, b) => a - b).forEach(t => (by[dayKey(t, me.tz)] = by[dayKey(t, me.tz)] || []).push(t)); return by; };
  const textOf = () => { const by = out(); return `${e.title} (${durTxt(e.duration)}). Times are in ${tzLabel(me.tz, Date.now())}. Pick one to book it:\n\n` + Object.entries(by).map(([k, ts]) => fDay(ts[0], me.tz) + '\n' + ts.map(t => `  ${fTime(t, me.tz)}: ${link(t)}`).join('\n')).join('\n\n') + `\n\nNone of these work? See all times: ${myLink()}/${e.slug}`; };
  const htmlOf = () => { const by = out(); return `<div style="font-family:Arial,sans-serif"><p><b>${esc(e.title)}</b> (${durTxt(e.duration)})<br><span style="color:#666">Times are in ${esc(tzLabel(me.tz, Date.now()))}</span></p>` + Object.entries(by).map(([k, ts]) => `<p style="margin:10px 0 4px"><b>${fDay(ts[0], me.tz)}</b></p><p style="margin:0">${ts.map(t => `<a href="${esc(link(t))}" style="display:inline-block;margin:0 6px 6px 0;padding:6px 12px;border:1px solid ${e.color};border-radius:6px;color:${e.color};text-decoration:none;font-weight:bold">${fTime(t, me.tz)}</a>`).join('')}</p>`).join('') + `<p style="margin-top:12px"><a href="${esc(myLink() + '/' + e.slug)}">See all available times</a></p></div>`; };
  const draw = () => { $('#mcard').innerHTML = `<h3>Add times to email</h3><p class="dim small">Pick up to 12 times for <b>${esc(e.title)}</b>. People click one and it opens your booking page on that time.</p>
    <div class="sttimes">${keys.map(k => `<div><b class="small">${fDay(days[k][0], me.tz)}</b><div class="row" style="gap:6px;flex-wrap:wrap;margin:6px 0 12px">${days[k].map(t => `<button class="btn small ${picked.has(t) ? 'go' : ''}" data-st="${t}" aria-pressed="${picked.has(t)}">${fTime(t, me.tz)}</button>`).join('')}</div></div>`).join('')}</div>
    ${picked.size ? `<label class="lab">Preview</label><div class="stprev" id="stprev">${htmlOf()}</div>` : ''}
    <div class="row" style="margin-top:14px"><button class="btn go" id="stcopy" ${picked.size ? '' : 'disabled'}>Copy times (${picked.size})</button><button class="btn" id="stclose">Close</button></div>`;
    $$('[data-st]').forEach(b => b.onclick = () => { const t = +b.dataset.st; picked.has(t) ? picked.delete(t) : picked.size < 12 ? picked.add(t) : toast('Up to 12 times'); draw(); });
    $('#stclose').onclick = closeModal;
    $('#stcopy').onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([htmlOf()], { type: 'text/html' }), 'text/plain': new Blob([textOf()], { type: 'text/plain' }) })]); toast('Copied. Paste it into your e-mail'); } catch (_) { copy(textOf(), 'Copied. Paste it into your e-mail'); } }; };
  draw();
}
// Contacts: everyone who has booked with you, with their meetings (Calendly's Contacts)
async function contacts() {
  shell(`<div class="row between"><h1>Contacts</h1><input id="csearch" type="search" placeholder="Search name or email" aria-label="Search contacts" style="max-width:260px"></div><div id="cl"><p class="dim">Loading…</p></div>`, '/app/contacts');
  const [{ bookings }, { events }] = await Promise.all([api('bookings'), api('events')]); const now = Date.now(), map = {};
  bookings.forEach(b => { const k = (b.invitee.email || '').toLowerCase(); if (!k) return; const c = map[k] = map[k] || { email: k, name: b.invitee.name, list: [] }; c.list.push(b); if (b.created >= (c.latest || 0)) { c.latest = b.created; c.name = b.invitee.name; c.phone = b.invitee.phone || c.phone; c.tz = b.invitee.tz; } });
  const all = Object.values(map).map(c => { const ok = c.list.filter(b => b.status === 'confirmed'); c.next = ok.filter(b => b.end > now).sort((a, b) => a.start - b.start)[0]; c.last = ok.filter(b => b.end <= now).sort((a, b) => b.start - a.start)[0]; c.count = ok.length; c.noshow = c.list.filter(b => b.noShow).length; return c; })
    .sort((a, b) => (b.next ? 1 : 0) - (a.next ? 1 : 0) || ((b.last || b.next || {}).start || 0) - ((a.last || a.next || {}).start || 0));
  const draw = () => { const q = $('#csearch').value.trim().toLowerCase(), list = all.filter(c => !q || c.name.toLowerCase().includes(q) || c.email.includes(q));
    $('#cl').innerHTML = list.length ? `<div class="ctable" role="table"><div class="crow chead" role="row"><span>Name</span><span>Meetings</span><span>Last meeting</span><span>Next meeting</span></div>${list.map(c => `<button class="crow" role="row" data-c="${esc(c.email)}"><span><b>${esc(c.name)}</b><br><span class="dim small">${esc(c.email)}</span></span><span>${c.count}${c.noshow ? ` <span class="dim small">· ${c.noshow} no-show</span>` : ''}</span><span>${c.last ? fDay(c.last.start, me.tz, { month: 'short', day: 'numeric' }) : '—'}</span><span>${c.next ? `${fDay(c.next.start, me.tz, { month: 'short', day: 'numeric' })}, ${fTime(c.next.start, me.tz)}` : '—'}</span></button>`).join('')}</div>`
      : `<div class="empty">${all.length ? 'No contact matches that.' : 'People who book with you show up here.'}</div>`;
    $$('[data-c]').forEach(b => b.onclick = () => { const c = map[b.dataset.c], act = events.filter(x => x.active);
      modal(`<h3>${esc(c.name)}</h3><p class="dim" style="margin-top:-6px">${esc(c.email)}${c.phone ? ' · ' + esc(c.phone) : ''}${c.tz ? ' · ' + esc(c.tz) : ''}</p>
        <div class="row" style="margin:10px 0"><a class="btn small" href="mailto:${esc(c.email)}">✉️ Email</a>${act.length ? `<select id="cev" aria-label="Event type">${act.map(x => `<option value="${esc(x.slug)}">${esc(x.title)}</option>`).join('')}</select><button class="btn small go" id="cbook">Copy booking link for ${esc(c.name.split(' ')[0])}</button>` : ''}</div>
        <p class="hint">The link opens with their name and email already filled in.</p>
        <label class="lab">Meetings</label><div class="clist">${c.list.sort((a, b) => b.start - a.start).map(b => `<div class="cm ${b.status === 'cancelled' ? 'cx' : ''}"><span class="dot" style="background:${b.color || '#0b6e4f'}"></span><span><b>${esc(b.eventTitle || 'Meeting')}</b><br><span class="dim small">${fDay(b.start, me.tz)}, ${fTime(b.start, me.tz)}${b.status === 'cancelled' ? ' · cancelled' : b.noShow ? ' · no-show' : b.end > now ? ' · upcoming' : ''}</span></span></div>`).join('')}</div>
        <div class="row" style="margin-top:14px"><button class="btn" id="cclose">Close</button></div>`);
      $('#cclose').onclick = closeModal;
      if ($('#cbook')) $('#cbook').onclick = () => copy(`${myLink()}/${$('#cev').value}?name=${encodeURIComponent(c.name)}&email=${encodeURIComponent(c.email)}`); }); };
  $('#csearch').oninput = draw; draw();
}
async function polls() {
  let L = []; try { L = (await api('polls')).polls; } catch (e) { return toast(e.message); }
  const tz = me.tz || Intl.DateTimeFormat().resolvedOptions().timeZone, h24 = me.h24, when = t => `${fDay(t, tz, { weekday: 'short', month: 'short', day: 'numeric' })}, ${fTime(t, tz, h24)}`;
  shell(`<div class="row between"><h1>Meeting polls</h1><button class="btn go" id="pnew">＋ New poll</button></div><p class="dim">Find a time that works for a group: offer a few times, everyone votes, you book the winner.</p>
    <div id="pl">${L.map(p => { const best = Math.max(...p.counts), n = p.votes.length, link = location.origin + '/poll/' + p.id;
      return `<div class="card poll"><div class="row between"><div><b>${esc(p.title)}</b> <span class="dim small">· ${durTxt(p.duration)} · ${n} vote${n === 1 ? '' : 's'}</span></div>${p.status === 'booked' ? `<span class="tag ok">Booked: ${when(p.options[p.booked])}</span>` : `<div class="row"><button class="btn small" data-pc="${esc(link)}">Copy link</button><button class="btn small" data-pd="${p.id}">Delete</button></div>`}</div>
        <div class="pgrid">${p.options.map((t, i) => `<div class="popt ${p.counts[i] === best && best ? 'best' : ''} ${p.booked === i ? 'won' : ''}"><b>${when(t)}</b><span>${'●'.repeat(p.counts[i])}${'○'.repeat(Math.max(0, n - p.counts[i]))} ${p.counts[i]}/${n}</span><small class="dim">${p.votes.filter(v => v.yes.includes(i)).map(v => esc(v.name)).join(', ') || '&nbsp;'}</small>${p.status === 'open' && n ? `<button class="btn small ${p.counts[i] === best ? 'go' : ''}" data-pb="${p.id}:${i}">Book this time</button>` : ''}</div>`).join('')}</div></div>`; }).join('') || '<div class="empty">No polls yet. Make one and share the link with your group.</div>'}</div>`, '/app/polls');
  $$('[data-pc]').forEach(b => b.onclick = () => copy(b.dataset.pc));
  $$('[data-pd]').forEach(b => b.onclick = async () => { if (!confirm('Delete this poll?')) return; await api('polls/' + b.dataset.pd, { method: 'DELETE' }); polls(); });
  $$('[data-pb]').forEach(b => b.onclick = async () => { const [pid, i] = b.dataset.pb.split(':'); if (!confirm('Book this time and tell everyone who voted?')) return; try { await api(`polls/${pid}/book`, { body: { option: +i } }); toast('Booked! It is in your meetings.'); polls(); } catch (e) { toast(e.message); } });
  $('#pnew').onclick = () => { const opts = [];
    const drawM = () => { modal(`<h3>🗳️ New meeting poll</h3><label class="lab" for="pt">What is the meeting?</label><input id="pt" placeholder="Team planning" value="${esc($('#pt') ? $('#pt').value : '')}">
      <label class="lab" for="pdur">How long?</label><select id="pdur">${[15, 30, 45, 60, 90, 120].map(d => `<option value="${d}" ${d === 30 ? 'selected' : ''}>${durTxt(d)}</option>`).join('')}</select>
      <label class="lab">Times to offer <span class="dim small">(your time zone: ${esc(tz)})</span></label><div class="row"><input type="date" id="pdt"><input type="time" id="ptm" value="10:00" step="900"><button class="btn small" id="padd">Add</button></div>
      <div class="ptimes">${opts.map((t, i) => `<span class="chip">${when(t)} <button data-px="${i}" aria-label="Remove">✕</button></span>`).join('') || '<p class="hint">Add at least two times.</p>'}</div>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="pcan">Cancel</button><button class="btn go" id="psave" ${opts.length >= 2 ? '' : 'disabled'}>Create poll</button></div>`);
      $('#pcan').onclick = closeModal;
      $('#padd').onclick = () => { const d = $('#pdt').value, t = $('#ptm').value; if (!d || !t) return toast('Pick a day and a time'); const [y, mo, da] = d.split('-').map(Number), [hh, mm] = t.split(':').map(Number);
        const ms = zonedMs(y, mo, da, hh * 60 + mm, tz); if (ms < Date.now()) return toast('Pick a time in the future'); if (!opts.includes(ms)) opts.push(ms); opts.sort((a, b) => a - b); const keep = $('#pt').value; drawM(); $('#pt').value = keep; };
      $$('[data-px]').forEach(b => b.onclick = () => { const keep = $('#pt').value; opts.splice(+b.dataset.px, 1); drawM(); $('#pt').value = keep; });
      $('#psave').onclick = async () => { try { const j = await api('polls', { body: { title: $('#pt').value, duration: +$('#pdur').value, options: opts } }); closeModal(); copy(location.origin + '/poll/' + j.poll.id); toast('Poll created, link copied'); polls(); } catch (e) { toast(e.message); } }; };
    drawM(); };
}
// local wall time in a time zone -> UTC ms (same idea as the server)
function zonedMs(y, m, d, mins, tz) { const g = Date.UTC(y, m - 1, d, 0, mins), off = t => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).map(x => [x.type, x.value])); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(t / 6e4) * 6e4; };
  let t = g - off(g); const o2 = off(t); if (o2 !== g - t) t = g - o2; return t; }
async function publicPoll(pid) {
  let d; try { d = await (await fetch('/api/poll/' + pid)).json(); } catch (_) {} if (!d || d.error) return notFound(d && d.error);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone, mine = new Set(), P = d.poll;
  const draw = (msg) => { $('#root').innerHTML = `<div class="pub"><div class="bk" style="grid-template-columns:1fr;max-width:640px;min-height:0"><div class="pollv"><p class="dim">${esc(d.host.display)} is finding a time for</p><h1>${esc(P.title)}</h1><p class="dim">${durTxt(P.duration)} · times shown in ${esc(tzLabel(tz))}</p>${P.note ? `<p>${esc(P.note)}</p>` : ''}
    ${P.status === 'booked' ? `<div class="box"><b>✓ Booked for ${fDay(P.options[P.booked], tz)}, ${fTime(P.options[P.booked], tz)}</b></div>` : msg ? `<div class="box"><b>✓ Thanks, your vote is in.</b><p class="dim">${esc(d.host.display)} will pick the time that suits most people and let you know.</p></div>` : `
    <p><b>Tick every time that works for you</b></p><div class="vopts">${P.options.map((t, i) => `<label class="vopt"><input type="checkbox" data-v="${i}" ${mine.has(i) ? 'checked' : ''}><span><b>${fDay(t, tz, { weekday: 'long', month: 'long', day: 'numeric' })}</b><br>${fTime(t, tz)} – ${fTime(t + P.duration * 6e4, tz)}</span><em>${P.counts[i]} yes</em></label>`).join('')}</div>
    <label class="lab" for="vn">Your name</label><input id="vn" autocomplete="name"><label class="lab" for="ve">Email</label><input id="ve" type="email" autocomplete="email"><p class="err" id="verr" hidden></p><button class="btn go" id="vgo" style="margin-top:14px;width:100%">Send my vote</button>`}</div></div></div>`;
    $$('[data-v]').forEach(c => c.onchange = () => { c.checked ? mine.add(+c.dataset.v) : mine.delete(+c.dataset.v); });
    $('#vgo') && ($('#vgo').onclick = async () => { try { const r = await fetch(`/api/poll/${pid}/vote`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: $('#vn').value, email: $('#ve').value, yes: [...mine] }) }), j = await r.json(); if (!r.ok) throw new Error(j.error); Object.assign(P, j.poll); draw(true); } catch (e) { $('#verr').textContent = e.message; $('#verr').hidden = false; } }); };
  draw();
}
async function route() {
  const p = location.pathname; closeModal(); scrollTo(0, 0); let m;
  if (p === '/') return landing(); if (p === '/login') return authPage(false); if (p === '/forgot' || p === '/reset') return forgotPage(); if (p === '/signup') return authPage(true);
  if (p === '/plans') { $('#root').innerHTML = `<header class="lhead"><a class="brand" href="/" data-nav><img src="/icon.svg" width="30" height="30" alt="">Slotly</a></header><main class="lsec">${plansHtml(false)}</main>`; return bindPlans(); }
  if ((m = p.match(/^\/booking\/([\w-]+)$/))) return manage(m[1]);
  if (p.startsWith('/app')) { if (!me) return go('/login');
    if (p === '/app') return meetings(); if (p === '/app/events') return eventTypes(); if ((m = p.match(/^\/app\/events\/([\w-]+)$/))) return eventEditor(m[1]);
    if (p === '/app/packages') return packagesPage();
    if (p === '/app/availability') return availability(); if (p === '/app/contacts') return contacts(); if (p === '/app/analytics') return analytics(); if (p === '/app/workflows') return workflows(); if (p === '/app/team') return teamPage(); if (p === '/app/routing') return routingForms(); if (p === '/app/polls') return polls(); if ((m = p.match(/^\/app\/routing\/([\w-]+)$/))) return formEditor(m[1]); if (p === '/app/integrations') return integrations(); if (p === '/app/settings') return settings(); if (p === '/app/billing') return billing(); return meetings(); }
  if ((m = p.match(/^\/poll\/([\w-]+)\/?$/))) return publicPoll(m[1]);
  if ((m = p.match(/^\/pkg\/([\w-]+)\/?$/))) return publicPkg(m[1]);
  if ((m = p.match(/^\/f\/([a-z0-9_-]+)\/([a-z0-9-]+)\/?$/))) return publicForm(m[1], m[2]);
  if ((m = p.match(/^\/([a-z0-9_-]+)\/([a-z0-9-]+)\/?$/))) return booking(m[1], m[2]);
  if ((m = p.match(/^\/([a-z0-9_-]+)\/?$/))) return profile(m[1]);
  notFound();
}
(async () => { try { INFO = await (await fetch('/api/info')).json(); } catch (_) {} if (token) { try { me = await api('me'); } catch (_) {} } route(); })();


// ---------- meeting packages (host) ----------
async function packagesPage() {
  const [{ packages }, { events }] = await Promise.all([api('packages'), api('events')]); const mine = events.filter(e => !e.kind || e.kind === 'solo');
  shell(`<div class="row" style="justify-content:space-between;align-items:center"><h1>Packages</h1><button class="btn go" id="pnew">+ New package</button></div>
    <p class="hint">Sell several sessions at once, like "5 coaching calls". The buyer pays once, then books each session from their own link.${me.pay.connected ? '' : ' Free packages work right away; to charge for them, connect Stripe under Calendar &amp; integrations.'}</p>
    ${packages.length ? `<div class="cards">${packages.map(x => `<div class="card pkg ${x.active ? '' : 'off'}"><h3>📦 ${esc(x.title)}</h3><p class="dim">${x.sessions} × ${esc(x.eventTitle)}${x.days ? ` · use within ${x.days} days` : ''}</p>
      <p class="big">${x.price > 0 ? money(x.price, x.currency) : 'Free'}</p><p class="hint">${x.sold} sold · ${x.used} session${x.used === 1 ? '' : 's'} booked${x.active ? '' : ' · <b>not on sale</b>'}</p>
      <div class="row"><button class="btn sm" data-pc="${x.id}">Copy link</button><button class="btn sm" data-pe="${x.id}">Edit</button><button class="btn sm" data-pb="${x.id}">Buyers</button><button class="btn sm" data-pd="${x.id}">Delete</button></div></div>`).join('')}</div>`
      : `<div class="card" style="text-align:center"><p>No packages yet.</p><button class="btn go" id="pnew2">Create your first package</button></div>`}`, '/app/packages');
  const edit = x => { x = x || { title: '', sessions: 5, price: 0, currency: 'usd', days: 0, description: '', event: (mine[0] || {}).id, active: true };
    if (!mine.length) return toast('Make an event type first.');
    modal(`<h3>${x.id ? 'Edit package' : 'New package'}</h3><label class="lab" for="pt">Name</label><input id="pt" type="text" maxlength="100" value="${esc(x.title)}" placeholder="5 coaching sessions">
      <label class="lab" for="pev">Event type</label><select id="pev">${mine.map(e => `<option value="${e.id}" ${e.id === x.event ? 'selected' : ''}>${esc(e.title)} (${durTxt(e.duration)})</option>`).join('')}</select>
      <div class="fgrid"><div><label class="lab" for="ps">Sessions</label><input id="ps" type="number" min="1" max="50" value="${x.sessions}"></div><div><label class="lab" for="pdays">Use within (days)</label><input id="pdays" type="number" min="0" max="730" value="${x.days || 0}"><p class="hint">0 = no end date</p></div></div>
      <div class="fgrid"><div><label class="lab" for="pp">Price</label><input id="pp" type="number" min="0" step="0.01" value="${x.price}" ${me.pay.connected ? '' : 'disabled'}><p class="hint">${me.pay.connected ? '0 = free' : 'Connect Stripe to charge'}</p></div><div><label class="lab" for="pcur">Currency</label><select id="pcur">${['usd', 'gbp', 'eur', 'inr', 'cad', 'aud'].map(k => `<option ${k === x.currency ? 'selected' : ''}>${k}</option>`).join('')}</select></div></div>
      <label class="lab" for="pdesc">Description</label><textarea id="pdesc" rows="3" maxlength="1000" placeholder="What is included?">${esc(x.description)}</textarea>
      ${x.id ? `<label class="row small"><input type="checkbox" id="pact" ${x.active ? 'checked' : ''}> On sale</label>` : ''}<p id="perr" style="color:var(--red)"></p>
      <div class="row"><button class="btn go" id="psave">${x.id ? 'Save' : 'Create package'}</button><button class="btn" onclick="closeModal()">Cancel</button></div>`);
    $('#psave').onclick = async () => { $('#perr').textContent = ''; const body = { title: $('#pt').value, event: $('#pev').value, sessions: +$('#ps').value, days: +$('#pdays').value, price: +$('#pp').value || 0, currency: $('#pcur').value, description: $('#pdesc').value, ...($('#pact') ? { active: $('#pact').checked } : {}) };
      try { await api(x.id ? 'packages/' + x.id : 'packages', { method: x.id ? 'PUT' : 'POST', body }); closeModal(); toast(x.id ? 'Package saved' : 'Package created'); packagesPage(); } catch (e) { $('#perr').textContent = e.message; if (e.status === 402) { closeModal(); go('/app/billing'); } } }; };
  [$('#pnew'), $('#pnew2')].forEach(x => x && (x.onclick = () => edit()));
  $$('[data-pe]').forEach(b => b.onclick = () => edit(packages.find(x => x.id === b.dataset.pe)));
  $$('[data-pc]').forEach(b => b.onclick = () => copy(packages.find(x => x.id === b.dataset.pc).url, 'Link copied'));
  $$('[data-pd]').forEach(b => b.onclick = async () => { const x = packages.find(y => y.id === b.dataset.pd); if (!confirm(x.sold ? 'People bought this package, so it is taken off sale; their sessions still work. Continue?' : 'Delete this package?')) return; await api('packages/' + x.id, { method: 'DELETE' }); packagesPage(); });
  $$('[data-pb]').forEach(b => b.onclick = async () => { const { buyers } = await api('packages/' + b.dataset.pb + '/buyers');
    modal(`<h3>Buyers</h3>${buyers.length ? `<table class="tbl"><tr><th>Name</th><th>Sessions left</th><th>Bought</th></tr>${buyers.map(x => `<tr><td>${esc(x.name)}<br><span class="dim small">${esc(x.email)}</span></td><td>${x.left} of ${x.sessions}</td><td>${new Date(x.created).toLocaleDateString()}</td></tr>`).join('')}</table>` : '<p class="dim">Nobody has bought it yet.</p>'}<div class="row"><button class="btn" onclick="closeModal()">Close</button></div>`); });
}

// ---------- meeting packages (public buy page) ----------
async function publicPkg(pid) {
  const q = new URLSearchParams(location.search); let d; try { d = await api('pkg/' + pid); } catch (e) { if (!q.get('b')) return notFound(e.message); d = null; }
  const color = d ? d.host.color : '#0b6e4f'; document.documentElement.style.setProperty('--brand', color);
  const done = B => { $('#root').innerHTML = `<div class="pub"><div class="card" style="max-width:520px;text-align:center"><div style="font-size:44px">📦</div><h1>You're all set</h1><p>${esc(B.package.title)} with ${esc(B.package.host)}</p>
      <p class="big">${B.left} of ${B.sessions} session${B.sessions === 1 ? '' : 's'} left</p>${B.expires ? `<p class="hint">Use them by ${new Date(B.expires).toLocaleDateString()}.</p>` : ''}
      ${B.left > 0 && B.useUrl ? `<a class="btn go big" href="${esc(B.useUrl)}">Book a session</a>` : ''}<p class="hint">We e-mailed this link to ${esc(B.email)}. Keep it: you book every session from it.</p>
      ${B.bookings.length ? `<div style="text-align:left;margin-top:12px"><b>Your sessions</b>${B.bookings.map(x => `<p class="small">${new Date(x.start).toLocaleString()} · ${x.status === 'confirmed' ? `<a href="${esc(x.manage)}">manage</a>` : x.status}</p>`).join('')}</div>` : ''}</div></div>`; };
  if (q.get('b') && q.get('t')) { try { const j = q.get('paid') ? await api('pkgbuy/' + q.get('b') + '/paid', { body: { token: q.get('t') } }) : await api('pkgbuy/' + q.get('b') + '?t=' + encodeURIComponent(q.get('t'))); return done(j.buy); }
    catch (e) { if (!d) return notFound(e.message); toast(e.message); } }
  const P = d.package;
  $('#root').innerHTML = `<div class="pub"><div class="card" style="max-width:520px"><p class="dim">${esc(d.host.display)}</p><h1>📦 ${esc(P.title)}</h1>
    <div class="meta"><span>🗓 ${P.sessions} × ${esc(P.event.title)}</span><span>🕑 ${durTxt(P.event.duration)} each</span>${P.event.location ? `<span>📍 ${esc(P.event.location)}</span>` : ''}${P.days ? `<span>⏳ use within ${P.days} days</span>` : ''}</div>
    ${P.description ? `<p style="white-space:pre-wrap">${esc(P.description)}</p>` : ''}<p class="big">${P.price > 0 ? money(P.price, P.currency) : 'Free'}${P.price > 0 && P.sessions > 1 ? ` <span class="dim small">(${money(P.price / P.sessions, P.currency)} a session)</span>` : ''}</p>
    <form id="pf"><label class="lab" for="pn">Name</label><input id="pn" type="text" required maxlength="80" autocomplete="name"><label class="lab" for="pe">Email</label><input id="pe" type="email" required maxlength="120" autocomplete="email">
      <button class="btn go big" id="pgo" style="margin-top:12px">${P.price > 0 ? 'Buy for ' + money(P.price, P.currency) : 'Get the package'}</button><p id="perr" style="color:var(--red)"></p></form></div></div>`;
  $('#pf').onsubmit = async e => { e.preventDefault(); $('#pgo').disabled = true; $('#perr').textContent = '';
    try { const j = await api('pkg/' + pid + '/buy', { body: { name: $('#pn').value, email: $('#pe').value } }); if (j.pay) { $('#pgo').textContent = 'Opening secure payment…'; location.href = j.pay; return; }
      history.replaceState(null, '', `/pkg/${pid}?b=${j.buy.id}&t=${j.token}`); done(j.buy); } catch (er) { $('#perr').textContent = er.message; $('#pgo').disabled = false; } };
}
