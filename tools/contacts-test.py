# Guests, "add times to email" (?at= preselect), Contacts page, no-show. Server: DATA_DIR=/tmp/slc PORT=3973 node server.js
from playwright.sync_api import sync_playwright
import random,json,urllib.request,time
U='http://localhost:3973'; ok=lambda c,m: print(('PASS ' if c else 'FAIL ')+m)
def api(p,b=None,t='',method=None):
    r=urllib.request.Request(U+'/api/'+p,data=json.dumps(b).encode() if b is not None else None,method=method,headers={'Content-Type':'application/json','Authorization':'Bearer '+t})
    try: return json.loads(urllib.request.urlopen(r).read())
    except urllib.error.HTTPError as e: return {'_s':e.code,**json.loads(e.read())}
with sync_playwright() as p:
    br=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for tag,vp in [('desk',{'width':1300,'height':880}),('phone',{'width':390,'height':844})]:
        ctx=br.new_context(viewport=vp,timezone_id='Europe/London'); ctx.grant_permissions(['clipboard-read','clipboard-write'],origin=U)
        pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
        name='host'+str(random.randint(1000,9999)); T=api('register',{'name':name,'password':'secret123','email':name+'@x.io','tz':'Europe/London'})['token']
        ev=api('events',t=T)['events'][0]
        # guests: API checks
        now=int(time.time()*1000); sl=api(f"p/{name}/{ev['slug']}/slots?from={now}&to={now+14*864e5:.0f}")['slots']
        ok(api(f"p/{name}/{ev['slug']}/book",{'name':'A','email':'a@x.io','start':sl[0],'guests':'bad-email'}).get('_s')==400,tag+' bad guest email refused')
        ok(api(f"p/{name}/{ev['slug']}/book",{'name':'A','email':'a@x.io','start':sl[0],'guests':','.join(f'g{i}@x.io' for i in range(11))}).get('_s')==400,tag+' more than 10 guests refused')
        # "add times to email" in the app
        pg.goto(U+'/'); pg.evaluate(f"localStorage.setItem('sl_tok','{T}')"); pg.goto(U+'/app/events'); pg.wait_for_selector('[data-more]'); pg.click('[data-more] >> nth=0')
        pg.click('#mshare'); pg.wait_for_selector('[data-st]'); pg.click('[data-st] >> nth=0'); pg.click('[data-st] >> nth=2'); pg.wait_for_selector('#stprev')
        ok(pg.locator('#stprev a[href*="?at="]').count()==2,tag+' preview has 2 clickable times'); pg.screenshot(path=f'/tmp/sl_{tag}_share.png'); pg.click('#stcopy'); pg.wait_for_selector('#toast.on')
        clip=pg.evaluate('navigator.clipboard.readText()'); ok('?at=' in clip and 'See all times' in clip,tag+' times copied for an email')
        href=pg.locator('#stprev a[href*="?at="]').first.get_attribute('href'); at=int(href.split('at=')[1])
        # invitee clicks a time in the e-mail -> page opens on it, adds guests, books
        b=ctx.new_page(); b.on('pageerror',lambda e:errs.append(str(e))); b.goto(href); b.wait_for_selector('#next',timeout=15000)
        ok(b.locator('.slot.chosen').count()==1,tag+' booking page opens on the time from the email'); b.click('#next')
        b.wait_for_selector('#bn'); b.fill('#bn','Maria Silva'); b.fill('#be','maria@x.io'); b.click('#addg'); b.fill('#bg','joao@x.io, ana@x.io'); b.screenshot(path=f'/tmp/sl_{tag}_guests.png'); b.click('#bgo'); b.wait_for_selector('.done')
        bk=[x for x in api('bookings',t=T)['bookings'] if x['invitee']['email']=='maria@x.io'][0]
        ok(bk['start']==at and bk['invitee'].get('guests')==['joao@x.io','ana@x.io'],tag+' booked at that time with 2 guests'); b.close()
        ics=urllib.request.urlopen(U+f"/ics/{bk['id']}.ics?t=x").read().decode() if False else ''
        # second booking from the same person + a past-like one for no-show
        api(f"p/{name}/{ev['slug']}/book",{'name':'Maria Silva','email':'maria@x.io','start':sl[-1]})
        api(f"p/{name}/{ev['slug']}/book",{'name':'Rui','email':'rui@x.io','start':sl[5]})
        ok(api(f"bookings/{bk['id']}/noshow",{},T).get('noShow') is True,tag+' no-show can be marked')
        pg.goto(U+'/app/contacts'); pg.wait_for_selector('.crow[data-c]'); rows=pg.locator('.crow[data-c]')
        ok(rows.count()==2,tag+' 2 contacts'); ok('2' in pg.locator('.crow[data-c="maria@x.io"]').text_content() and 'no-show' in pg.locator('.crow[data-c="maria@x.io"]').text_content(),tag+' Maria: 2 meetings, 1 no-show')
        pg.fill('#csearch','rui'); ok(pg.locator('.crow[data-c]').count()==1,tag+' search works'); pg.fill('#csearch','')
        pg.screenshot(path=f'/tmp/sl_{tag}_contacts.png',full_page=True)
        pg.click('.crow[data-c="maria@x.io"]'); pg.wait_for_selector('#cbook'); ok(pg.locator('.clist .cm').count()==2,tag+' her 2 meetings listed'); pg.click('#cbook')
        clip=pg.evaluate('navigator.clipboard.readText()'); ok('name=Maria' in clip and 'email=maria' in clip,tag+' booking link for her copied'); pg.screenshot(path=f'/tmp/sl_{tag}_contact.png')
        # meeting details show guests
        pg.goto(U+'/app'); pg.wait_for_selector('.meet'); ok('joao@x.io' in pg.content(),tag+' guests shown in meeting details')
        # host can turn guests off
        e2=api('events',t=T)['events'][0]; api('events/'+e2['id'],{**e2,'guests':False},T,'PUT')
        ok(api(f"p/{name}/{ev['slug']}/book",{'name':'Z','email':'z@x.io','start':sl[8],'guests':'q@x.io'}).get('_s')==400,tag+' guests off: refused')
        ok(not errs,tag+' no page errors '+str(errs[:3])); ctx.close()
    br.close()
