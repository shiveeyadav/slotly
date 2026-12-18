// Single-use links. Server: DATA_DIR=/tmp/slo PORT=3971 node server.js
const B='http://localhost:3971/api/', out=[]; const ok=(n,c,i='')=>out.push((c?'PASS ':'FAIL ')+n+(i?' — '+i:''));
const call=async(p,b,t,m)=>{const r=await fetch(B+p,{method:m||(b===undefined?'GET':'POST'),headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})},body:b===undefined?undefined:JSON.stringify(b)});return {s:r.status,j:await r.json().catch(()=>null)}};
(async()=>{ const u='once'+Math.floor(Math.random()*1e5), T=(await call('register',{name:u,password:'secret123',email:u+'@x.io'})).j.token;
  let ev=(await call('events',undefined,T)).j.events[0]; if(!ev) ev=(await call('events',{title:'Chat',duration:30},T)).j.event;
  const L=(await call('events/'+ev.id+'/once',{note:'For Maria'},T)).j; ok('create link',/\?once=/.test(L.url),L.url);
  const tok=L.url.split('once=')[1]; ok('event opens with link',(await call(`p/${u}/${ev.slug}?once=${tok}`)).s===200); ok('bad token rejected',(await call(`p/${u}/${ev.slug}?once=nope`)).s===404);
  const sl=(await call(`p/${u}/${ev.slug}/slots`)).j.slots; ok('has slots',sl.length>1,String(sl.length));
  const b1=await call(`p/${u}/${ev.slug}/book`,{once:tok,name:'Maria',email:'m@x.io',start:sl[0],tz:'UTC'}); ok('first booking works',b1.s===200,JSON.stringify(b1.j&&b1.j.error||''));
  ok('link now used',(await call(`p/${u}/${ev.slug}?once=${tok}`)).s===410);
  ok('second booking blocked',(await call(`p/${u}/${ev.slug}/book`,{once:tok,name:'X',email:'x@x.io',start:sl[1],tz:'UTC'})).s===410);
  const li=(await call('events/'+ev.id+'/once',undefined,T)).j.links; ok('owner sees it used',li[0].used&&li[0].note==='For Maria');
  console.log(out.join('\n')); })();
