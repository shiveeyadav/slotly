// Google Calendar sync against a fake Google. Run: node tools/google-test.js  (starts its own servers)
const http=require('http'),{spawn}=require('child_process'),out=[];const ok=(n,c,i='')=>out.push((c?'PASS ':'FAIL ')+n+(i?' — '+i:''));
let busy=[],made=[],deleted=[],tokenCalls=0,lastBody=null;
const G=http.createServer((q,r)=>{let d='';q.on('data',c=>d+=c);q.on('end',()=>{const j=(s,o)=>{r.writeHead(s,{'Content-Type':'application/json'});r.end(JSON.stringify(o))};
  if(q.url==='/token'){tokenCalls++;const p=new URLSearchParams(d);if(p.get('grant_type')==='authorization_code')return p.get('code')==='good'?j(200,{access_token:'A1',refresh_token:'R1',expires_in:3600,id_token:'x.'+Buffer.from(JSON.stringify({email:'host@gmail.com'})).toString('base64url')+'.y'}):j(400,{error:'invalid_grant'});return j(200,{access_token:'A2',expires_in:3600})}
  if(q.headers.authorization!=='Bearer A1'&&q.headers.authorization!=='Bearer A2')return j(401,{error:{message:'bad token'}});
  if(q.url==='/cal/freeBusy'){const b=JSON.parse(d);return j(200,{calendars:{primary:{busy:busy.map(([s,e])=>({start:new Date(s).toISOString(),end:new Date(e).toISOString()}))}}})}
  if(q.url.startsWith('/cal/calendars/primary/events')&&q.method==='POST'){lastBody=JSON.parse(d);made.push(lastBody);return j(200,{id:'gev'+made.length,hangoutLink:lastBody.conferenceData?'https://meet.google.com/abc-defg-hij':undefined})}
  if(q.method==='DELETE'){deleted.push(q.url);r.writeHead(204);return r.end()}
  j(404,{})})}).listen(3976);
const S=spawn('node',['server.js'],{env:{...process.env,PORT:'3975',DATA_DIR:'/tmp/slg',GOOGLE_CLIENT_ID:'cid',GOOGLE_CLIENT_SECRET:'sec',GOOGLE_TOKEN_URL:'http://localhost:3976/token',GOOGLE_API:'http://localhost:3976/cal/',GOOGLE_AUTH_URL:'http://localhost:3976/auth'},stdio:'inherit'});
const B='http://localhost:3975/api/',sleep=ms=>new Promise(r=>setTimeout(r,ms));
const call=async(p,b,t,m)=>{const r=await fetch(B+p,{method:m||(b===undefined?'GET':'POST'),headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})},body:b===undefined?undefined:JSON.stringify(b)});return {s:r.status,j:await r.json().catch(()=>null)}};
(async()=>{try{await sleep(700);const u='g'+Math.floor(Math.random()*1e6),T=(await call('register',{name:u,password:'secret123',email:u+'@x.io'})).j.token;
  let me=(await call('me',undefined,T)).j;ok('google ready, not connected',me.google.ready&&!me.google.connected);
  const c=(await call('google/connect',{},T)).j;ok('connect gives Google URL',/^http:\/\/localhost:3976\/auth\?/.test(c.url)&&/access_type=offline/.test(c.url)&&/calendar.events/.test(decodeURIComponent(c.url)));
  const st=new URL(c.url).searchParams.get('state');
  let r=await fetch('http://localhost:3975/google/callback?state=nope&code=good',{redirect:'manual'});ok('bad state refused',/google=expired/.test(r.headers.get('location')));
  r=await fetch('http://localhost:3975/google/callback?state='+st+'&code=good',{redirect:'manual'});ok('callback connects',/integrations\?google=ok/.test(r.headers.get('location')),r.headers.get('location'));
  r=await fetch('http://localhost:3975/google/callback?state='+st+'&code=good',{redirect:'manual'});ok('state works once',/google=expired/.test(r.headers.get('location')));
  me=(await call('me',undefined,T)).j;ok('shows connected email',me.google.connected&&me.google.email==='host@gmail.com');
  ok('free plan can have 3 event types',(await call('events',{title:'Two',duration:30},T)).s===200&&(await call('events',{title:'Three',duration:45},T)).s===200);
  const ev=(await call('events',undefined,T)).j.events.find(e=>e.slug==='30min')||(await call('events',undefined,T)).j.events[0];
  let sl=(await call(`p/${u}/${ev.slug}/slots`)).j.slots;ok('has slots',sl.length>3);
  const b=await call(`p/${u}/${ev.slug}/book`,{name:'Maria Lopez',email:'m@x.io',start:sl[0],tz:'UTC',notes:'Hi'});ok('booking works',b.s===200,JSON.stringify(b.j&&b.j.error||''));
  await sleep(500);ok('event written to Google',made.length===1&&made[0].attendees[0].email==='m@x.io'&&/Maria Lopez/.test(made[0].summary));
  ok('Meet link requested',!!(made[0].conferenceData&&made[0].conferenceData.createRequest));
  const list=(await call('bookings',undefined,T)).j;const bk=(list.bookings||list.upcoming||[]).find?.(x=>x.invitee&&x.invitee.email==='m@x.io')||null;
  ok('booking shows Meet link',bk&&/meet.google.com\/abc-defg-hij/.test(bk.location),bk&&bk.location);
  if(bk){const cx=await call('bookings/'+bk.id+'/cancel',{reason:'x'},T);await sleep(400);ok('cancel removes from Google',deleted.length===1&&/gev1/.test(deleted[0]),cx.s+' '+deleted.join(','));}
  me=(await call('google/disconnect',{},T)).j;ok('disconnect',!me.google.connected);
  const u2=(await call('register',{name:u+'b',password:'secret123',email:u+'b@x.io'})).j.token;const t2=(await call('events',undefined,u2)).j.events[0];
  const s3=(await call(`p/${u}b/${t2.slug}/slots`)).j.slots;busy=[[s3[2],s3[2]+30*60e3]];
  const c2=(await call('google/connect',{},u2)).j;await fetch('http://localhost:3975/google/callback?state='+new URL(c2.url).searchParams.get('state')+'&code=good',{redirect:'manual'});
  const s4=(await call(`p/${u}b/${t2.slug}/slots`)).j.slots;ok('busy Google time is hidden',s4.includes(s3[1])&&!s4.includes(s3[2]));
}catch(e){ok('no crash',false,e.stack)}console.log(out.join('\n'));S.kill();G.close();process.exit(0)})();
