# DATA_DIR=/tmp/sld PORT=3988 node server.js   then: python3 tools/ui-test.py
from playwright.sync_api import sync_playwright
import time, json, urllib.request
U='http://localhost:3988'; ok=lambda c,m: print(('PASS ' if c else 'FAIL ')+m)
with sync_playwright() as p:
    br=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,vp in [('desk',{'width':1400,'height':900}),('phone',{'width':390,'height':844})]:
        ctx=br.new_context(viewport=vp,timezone_id='Asia/Kolkata'); pg=ctx.new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e))); pg.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=''))
        pg.goto(U+'/'); pg.wait_for_selector('.lhero'); pg.screenshot(path=f'/tmp/sl_{name}_home.png')
        host='host'+name+str(int(time.time())%10000)
        pg.goto(U+'/signup'); pg.fill('#ad','Asha Rao'); pg.fill('#au',host); pg.fill('#ap','secret123'); pg.click('#af button[type=submit]'); pg.wait_for_selector('.evc')
        ok(pg.locator('.evc').count()==1,name+' signup makes a 30 min event'); pg.screenshot(path=f'/tmp/sl_{name}_events.png')
        # availability: make every day 9-17 so there are slots today/tomorrow
        pg.goto(U+'/app/availability'); pg.wait_for_selector('[data-day]')
        for d in ['sat','sun']:
            if not pg.is_checked(f'[data-day={d}]'): pg.check(f'[data-day={d}]'); pg.wait_for_timeout(100)
        pg.click('#schsave'); pg.wait_for_timeout(500); pg.screenshot(path=f'/tmp/sl_{name}_avail.png')
        # edit event: add a question, 15 min buffer
        pg.goto(U+'/app/events'); pg.click('.evc a.btn'); pg.wait_for_selector('#et'); pg.click('#eqadd'); pg.fill('[data-ql="0"]','Company'); pg.check('[data-qr="0"]'); pg.select_option('#eba','15'); pg.click('#esave'); pg.wait_for_selector('.evc')
        ok('Edit' in pg.text_content('.evc'),name+' event saved')
        # invitee books (another browser in New York)
        ictx=br.new_context(viewport=vp,timezone_id='America/New_York'); ip=ictx.new_page(); ip.on('pageerror',lambda e:errs.append(str(e))); ip.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=''))
        ip.goto(U+'/'+host); ip.wait_for_selector('.evlist a'); ip.click('.evlist a'); ip.wait_for_selector('.cal')
        ip.wait_for_selector('.cal button.av1',timeout=15000); 
        if not ip.locator('.times').count(): ip.click('.cal button.av1 >> nth=0')
        ip.wait_for_selector('[data-t]'); tzv=ip.input_value('#tz'); ok(tzv=='America/New_York',name+' invitee sees own time zone')
        ip.screenshot(path=f'/tmp/sl_{name}_book.png')
        ip.click('[data-t] >> nth=0'); ip.click('#next'); ip.fill('#bn','Ben Carter'); ip.fill('#be','ben@example.com'); ip.fill('[id^=q_]','Acme'); ip.click('#bgo'); ip.wait_for_selector('.done')
        ok('You are scheduled' in ip.text_content('.done'),name+' booking confirmed'); ip.screenshot(path=f'/tmp/sl_{name}_done.png')
        manage=ip.get_attribute('.done a[href*="/booking/"]','href'); ics=ip.get_attribute('a[href^="/ics/"]','href')
        body=urllib.request.urlopen(U+ics).read().decode(); ok('BEGIN:VEVENT' in body and 'Ben Carter' in body,name+' .ics invite works')
        # host sees it
        pg.goto(U+'/app'); pg.wait_for_selector('.meet'); ok('Ben Carter' in pg.text_content('.meet'),name+' host sees the meeting')
        # reschedule as invitee
        ip.goto(manage); ip.wait_for_selector('a.btn.go'); ip.click('a.btn.go'); ip.wait_for_selector('.banner'); ip.wait_for_selector('.cal button.av1')
        if not ip.locator('[data-t]').count(): ip.click('.cal button.av1 >> nth=0')
        ip.wait_for_selector('[data-t]'); ip.click('[data-t] >> nth=-1'); ip.click('#next'); ip.fill('[id^=q_]','Acme'); ip.click('#bgo'); ip.wait_for_selector('.done'); ok('rescheduled' in ip.text_content('.done'),name+' reschedule')
        m2=ip.get_attribute('.done a[href*="/booking/"]','href'); ip.goto(m2); ip.click('#cx'); ip.click('#cok'); ip.wait_for_timeout(800); ok('cancelled' in ip.text_content('.card'),name+' invitee cancels')
        pg.goto(U+'/app'); pg.click('.tabs button >> nth=2'); ok(pg.locator('.meet').count()==2,name+' host sees 2 cancelled (moved + cancelled)')
        pg.goto(U+'/app/integrations'); pg.wait_for_selector('#emb1'); ok('embed.js' in pg.input_value('#emb1'),name+' embed code')
        fe=pg.input_value('input[readonly]'); ok(urllib.request.urlopen(fe).read().startswith(b'BEGIN:VCALENDAR'),name+' calendar feed')
        # free plan: more event types allowed (Calendly free allows only 1)
        pg.goto(U+'/app/events/new'); pg.fill('#et','Demo '+name); pg.click('#esave'); pg.wait_for_timeout(700); ok('Upgrade' not in (pg.text_content('#mcard') or '') if pg.locator('#mcard').count() else True,name+' free plan: second event type allowed')
        pg.goto(U+'/app/integrations'); pg.wait_for_selector('#gcon'); ok(pg.is_disabled('#gcon') and 'not switched on' in pg.text_content('body'),name+' Google button explains when not set up')
        ok(not errs,name+' no errors '+str(errs[:3]))
    br.close()
