# Meeting polls + redirect after booking. Server: DATA_DIR=/tmp/slp PORT=3972 node server.js
from playwright.sync_api import sync_playwright
import random,json,urllib.request,time
U='http://localhost:3972'; ok=lambda c,m: print(('PASS ' if c else 'FAIL ')+m)
def api(p,b=None,t='',method=None):
    r=urllib.request.Request(U+'/api/'+p,data=json.dumps(b).encode() if b is not None else None,method=method,headers={'Content-Type':'application/json','Authorization':'Bearer '+t})
    try: return json.loads(urllib.request.urlopen(r).read())
    except urllib.error.HTTPError as e: return {'_s':e.code,**json.loads(e.read())}
with sync_playwright() as p:
    br=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for tag,vp in [('desk',{'width':1300,'height':880}),('phone',{'width':390,'height':844})]:
        ctx=br.new_context(viewport=vp,timezone_id='Europe/London'); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
        name='host'+str(random.randint(1000,9999)); r=api('register',{'name':name,'password':'secret123','email':name+'@x.io','tz':'Europe/London'}); T=r['token']
        pg.goto(U+'/'); pg.evaluate(f"localStorage.setItem('sl_tok','{T}')"); pg.goto(U+'/app/polls'); pg.wait_for_selector('#pnew'); pg.click('#pnew')
        pg.fill('#pt','Team planning'); d1=time.strftime('%Y-%m-%d',time.gmtime(time.time()+3*86400)); d2=time.strftime('%Y-%m-%d',time.gmtime(time.time()+4*86400))
        for d,t in [(d1,'10:00'),(d1,'15:00'),(d2,'11:30')]: pg.fill('#pdt',d); pg.fill('#ptm',t); pg.click('#padd')
        ok(pg.locator('.ptimes .chip').count()==3 and pg.input_value('#pt')=='Team planning',tag+' 3 times added, title kept'); pg.click('#psave'); pg.wait_for_selector('.poll'); ok(True,tag+' poll created')
        pid=api('polls',t=T)['polls'][0]['id']; ok(api('polls',t=T)['polls'][0]['options'][0]%60000==0,tag+' times saved')
        v=ctx.new_page(); v.on('pageerror',lambda e:errs.append(str(e))); v.goto(U+'/poll/'+pid); v.wait_for_selector('.vopt'); ok(v.locator('.vopt').count()==3,tag+' voter sees 3 times'); v.screenshot(path=f'/tmp/sl_{tag}_poll.png',full_page=True)
        v.click('#vgo'); v.wait_for_selector('#verr:not([hidden])'); ok(True,tag+' vote needs name, email, a time')
        v.check('[data-v="1"]'); v.check('[data-v="2"]'); v.fill('#vn','Ana'); v.fill('#ve','ana@x.io'); v.click('#vgo'); v.wait_for_selector('text=your vote is in'); ok(True,tag+' Ana voted')
        api(f'poll/{pid}/vote',{'name':'Rui','email':'rui@x.io','yes':[1]}); v.close()
        pg.goto(U+'/app/polls'); pg.wait_for_selector('.popt.best'); ok('2/2' in pg.text_content('.popt.best'),tag+' best time shows 2 of 2'); pg.screenshot(path=f'/tmp/sl_{tag}_polls.png',full_page=True)
        pg.click('.popt.best [data-pb]'); pg.wait_for_selector('.tag.ok'); ok('Booked' in pg.text_content('.tag.ok'),tag+' booked the winner')
        mt=api('bookings',t=T); bks=mt.get('bookings',[]); ok(any(b.get('eventTitle')=='Team planning' for b in bks),tag+' booking in Meetings with the poll title')
        ok(api(f'poll/{pid}/vote',{'name':'X','email':'x@x.io','yes':[0]}).get('_s')==410,tag+' voting closes after booking')
        # redirect after booking
        ev=api('events',t=T)['events'][0]; api('events/'+ev['id'],{**ev,'redirect':'https://example.com/thanks'},T,'PUT')
        ok(api('events',t=T)['events'][0].get('redirect')=='https://example.com/thanks',tag+' redirect saved')
        b=ctx.new_page(); b.route('https://example.com/**',lambda r:r.fulfill(status=200,content_type='text/html',body='<h1>thanks</h1>')); b.goto(U+f"/{name}/{ev['slug']}"); b.wait_for_selector('.cal button.av1',timeout=15000)
        if not b.locator('.times').count(): b.click('.cal button.av1 >> nth=0')
        b.wait_for_selector('[data-t]'); b.click('[data-t] >> nth=0'); b.click('#next')
        b.wait_for_selector('#bn'); b.fill('#bn','Maria'); b.fill('#be','maria@x.io'); b.click('#bgo'); b.wait_for_url('https://example.com/**',timeout=10000)
        ok('name=Maria' in b.url and 'email=maria' in b.url,tag+' booked → sent to the host page with name and email'); b.close()
        ok(not errs,tag+' no page errors '+str(errs[:3])); ctx.close()
    br.close()
