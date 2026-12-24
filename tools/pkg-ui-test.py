# Packages + Zoom card in the browser. Needs: DATA_DIR=/tmp/slui PORT=3986 ZOOM_CLIENT_ID=zid ZOOM_CLIENT_SECRET=x node server.js
from playwright.sync_api import sync_playwright
import json,urllib.request
U='http://localhost:3986'; ok=lambda c,m: print(('PASS ' if c else 'FAIL ')+m)
r=urllib.request.urlopen(urllib.request.Request(U+'/api/register',data=json.dumps({'name':'pkui','password':'secret1','email':'p@x.com'}).encode(),headers={'Content-Type':'application/json'})); tok=json.load(r)['token']
with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1200,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.route('**/*', lambda r: r.abort() if ('fonts.g' in r.request.url or 'shipvolta' in r.request.url) else r.continue_())
  pg.goto(U); pg.evaluate(f"localStorage.setItem('sl_tok','{tok}')"); pg.goto(U+'/app/packages'); pg.wait_for_selector('#pnew')
  pg.click('#pnew'); pg.fill('#pt','3 intro calls'); pg.fill('#ps','3'); pg.fill('#pdesc','Three short calls'); pg.click('#psave'); pg.wait_for_selector('.card.pkg'); ok('3 × 30 Minute Meeting' in pg.inner_text('#view, body'),'package created in the UI')
  pg.screenshot(path='/tmp/p_list.png')
  pg.click('[data-pe]'); pg.fill('#ps','4'); pg.click('#psave'); pg.wait_for_timeout(700); ok('4 × 30 Minute' in pg.inner_text('body'),'package edited')
  url=pg.evaluate("fetch('/api/packages',{headers:{Authorization:'Bearer '+localStorage.getItem('sl_tok')}}).then(r=>r.json()).then(j=>j.packages[0].url)")
  b2=p.chromium.launch(executable_path='/usr/bin/google-chrome'); q=b2.new_page(viewport={'width':400,'height':850}); q.on('pageerror',lambda e:errs.append(str(e)))
  q.route('**/*', lambda r: r.abort() if ('fonts.g' in r.request.url or 'shipvolta' in r.request.url) else r.continue_())
  q.goto(url); q.wait_for_selector('#pf'); q.screenshot(path='/tmp/p_pub.png'); q.fill('#pn','Mia'); q.fill('#pe','mia@x.com'); q.click('#pgo'); q.wait_for_selector('text=You\'re all set'); ok('4 of 4 sessions left' in q.inner_text('body'),'buyer gets the package')
  q.click('text=Book a session'); q.wait_for_selector('.info'); ok('4 of 4 sessions left' in q.inner_text('.info'),'booking page shows the package')
  q.wait_for_timeout(800)
  if not q.locator('.times').count(): q.click('.cal button.av1 >> nth=0')
  q.click('[data-t] >> nth=0'); q.click('#next')
  q.wait_for_selector('#bf'); ok(q.input_value('#bn')=='Mia','name filled from the package'); ok('Book with my package' in q.inner_text('#bgo'),'button says book with package')
  q.click('#bgo'); q.wait_for_selector('.done'); ok(True,'session booked from the package'); q.goto(url.replace('/pkg/','/pkg/')); 
  pg.goto(U+'/app/integrations'); pg.wait_for_selector('[data-vcon=zoom]'); ok(True,'Zoom connect card shown when Zoom is set up'); ok(pg.query_selector('[data-vcon=teams]') is None,'Teams card hidden when not set up')
  print('errs',errs)
