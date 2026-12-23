# Calendly-style extras: team + round robin, routing form -> booking, workflows, analytics.
# Run: python3 tools/pro-test.py   (starts its own server on :3989 with DATA_DIR=/tmp/slp)
import json, subprocess, time, urllib.request, os, shutil
from playwright.sync_api import sync_playwright
U='http://localhost:3989'; D='/tmp/slp'; ok=lambda c,m: print(('PASS ' if c else 'FAIL ')+m)
def start(): return subprocess.Popen(['node','server.js'],env={**os.environ,'DATA_DIR':D,'PORT':'3989'},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
def post(p,b,t=None):
    r=urllib.request.Request(U+p,data=json.dumps(b).encode(),headers={'Content-Type':'application/json',**({'Authorization':'Bearer '+t} if t else {})}); return json.load(urllib.request.urlopen(r))
shutil.rmtree(D,ignore_errors=True); srv=start(); time.sleep(1)
for n in ['owner1','member1']: post('/api/register',{'name':n,'password':'secret123','email':n+'@x.io','tz':'Europe/London','display':n.title()})
time.sleep(.6); srv.terminate(); time.sleep(.5); db=json.load(open(D+'/db.json')); db['users']['owner1'].update(plan='teams',planUntil=4102444800000); json.dump(db,open(D+'/db.json','w')); srv=start(); time.sleep(1)
tok={n:post('/api/login',{'name':n,'password':'secret123'})['token'] for n in ['owner1','member1']}
with sync_playwright() as p:
    br=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,vp in [('desk',{'width':1400,'height':900}),('phone',{'width':390,'height':844})]:
        if name=='phone':
            time.sleep(.6); srv.terminate(); time.sleep(.5); db=json.load(open(D+'/db.json')); db['teams']={}; db['forms']={}; db['workflows']={}; db['bookings']={}; db['events']={k:v for k,v in db['events'].items() if v.get('kind','solo')=='solo'}; json.dump(db,open(D+'/db.json','w')); srv=start(); time.sleep(1)
            tok={n:post('/api/login',{'name':n,'password':'secret123'})['token'] for n in ['owner1','member1']}
        ctx=br.new_context(viewport=vp); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=''))
        def as_(n): pg.goto(U+'/'); pg.evaluate(f"localStorage.setItem('sl_tok','{tok[n]}')")
        as_('owner1'); pg.goto(U+'/app/team'); pg.wait_for_selector('#tmk'); pg.fill('#tnm','Sales team'); pg.click('#tmk'); pg.wait_for_selector('#tin'); pg.fill('#tin','member1'); pg.click('#tadd'); pg.wait_for_selector('.pill:text("Invited")'); ok(True,name+' team created, member invited')
        as_('member1'); pg.goto(U+'/app/team'); pg.wait_for_selector('[data-acc]'); pg.click('[data-acc]'); pg.wait_for_selector('.pill:text("Member")'); ok(True,name+' member accepted the invite')
        as_('owner1'); pg.goto(U+'/app/events/new'); pg.wait_for_selector('#ekind'); pg.fill('#et','Sales demo'); pg.select_option('#ekind','roundrobin'); pg.wait_for_selector('[data-h="member1"]'); pg.click('#esave'); pg.wait_for_url('**/app/events'); pg.wait_for_timeout(600); evs0=json.load(urllib.request.urlopen(urllib.request.Request(U+'/api/events',headers={'Authorization':'Bearer '+tok['owner1']})))['events']; ok(any(e['title']=='Sales demo' and e['kind']=='roundrobin' for e in evs0),name+' round robin event saved')
        pg.goto(U+'/app/routing/new'); pg.wait_for_selector('#fra'); pg.click('#fra'); pg.wait_for_selector('[data-rv="0"]'); pg.fill('[data-rv="0"]','A demo')
        evs=json.load(urllib.request.urlopen(urllib.request.Request(U+'/api/events',headers={'Authorization':'Bearer '+tok['owner1']})))['events']; demo=[e for e in evs if e['title']=='Sales demo'][0]
        pg.select_option('[data-ra0v]',demo['id']); pg.click('#fsv'); pg.wait_for_url('**/app/routing'); pg.wait_for_selector('[data-fc]'); ok(True,name+' routing form saved with a rule')
        pg.goto(U+'/app/workflows'); pg.wait_for_selector('[data-wt]'); pg.click('[data-wt="0"]'); pg.wait_for_selector('#wsv'); pg.click('#wsv'); pg.wait_for_selector('[data-we]'); ok(True,name+' workflow from template')
        # invitee: routing form -> booking
        pg.evaluate("localStorage.removeItem('sl_tok')"); pg.goto(U+'/f/owner1/contact-us'); pg.wait_for_selector('#pf')
        pg.fill('#pq_n','Zara Lee'); pg.fill('#pq_e','zara@example.com'); pg.click('.opt:has-text("A demo")'); pg.click('#pgo'); pg.wait_for_url('**/owner1/sales-demo**'); ok(True,name+' routing form sent the invitee to the Sales demo')
        pg.wait_for_selector('.cal button.av1',timeout=15000)
        if not pg.locator('[data-t]').count(): pg.click('.cal button.av1 >> nth=0')
        pg.wait_for_selector('[data-t]'); pg.click('[data-t] >> nth=0'); pg.click('#next')
        pg.wait_for_selector('#bn'); ok(pg.input_value('#bn')=='Zara Lee' and pg.input_value('#be')=='zara@example.com',name+' name and email filled in from the form'); pg.click('#bgo'); pg.wait_for_selector('.done',timeout=15000); ok(True,name+' booked')
        bk=json.load(urllib.request.urlopen(urllib.request.Request(U+'/api/bookings',headers={'Authorization':'Bearer '+tok['owner1']})))['bookings']; ok(len(bk)==1 and bk[0]['hostUser'] in ('owner1','member1'),name+' booking assigned to '+(bk[0]['hostUser'] if bk else '?'))
        as_('owner1'); pg.goto(U+'/app/analytics'); pg.wait_for_selector('.kpi'); t=pg.text_content('#an'); ok('100% conversion' in t and 'Sales demo' in t,name+' analytics: bookings, events and form conversion'); pg.screenshot(path=f'/tmp/sl_{name}_analytics.png',full_page=True)
        ok(not errs,name+' no errors '+str(errs[:2])); ctx.close()
    br.close()
srv.terminate()
