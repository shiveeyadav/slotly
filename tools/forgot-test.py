# Forgot password end to end, with a fake Resend. Run: python3 tools/forgot-test.py (starts its own servers)
import subprocess, time, json, re, http.server, threading, urllib.request, os, shutil
from playwright.sync_api import sync_playwright
MAILS=[]
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(s):
        MAILS.append(json.loads(s.rfile.read(int(s.headers['Content-Length'])))); s.send_response(200); s.send_header('Content-Type','application/json'); s.end_headers(); s.wfile.write(b'{"id":"x"}')
    def log_message(*a): pass
srv=http.server.HTTPServer(('127.0.0.1',3981),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
shutil.rmtree('/tmp/slf',ignore_errors=True)
app=subprocess.Popen(['node','server.js'],env={**os.environ,'PORT':'3980','DATA_DIR':'/tmp/slf','RESEND_API_KEY':'re_test','RESEND_API':'http://127.0.0.1:3981/emails','PUBLIC_URL':'http://localhost:3980'}); time.sleep(1)
U='http://localhost:3980'; out=[]; ok=lambda c,m: out.append(('PASS ' if c else 'FAIL ')+m)
def api(p,b): 
    r=urllib.request.Request(U+'/api/'+p,data=json.dumps(b).encode(),headers={'Content-Type':'application/json'})
    try: return json.load(urllib.request.urlopen(r))
    except urllib.error.HTTPError as e: return {'status':e.code,**json.load(e)}
try:
    ok(api('register',{'name':'nomail','password':'secret123'}).get('status')==400,'signup needs an e-mail')
    api('register',{'name':'asha','password':'oldpass1','email':'asha@x.io'})
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
        for vp,name in [({'width':1280,'height':800},'desk'),({'width':390,'height':844},'phone')]:
            pg=b.new_page(viewport=vp); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.route('**/*',lambda r: r.abort() if 'saintmichael-apps' in r.request.url or 'fonts.g' in r.request.url else r.continue_())
            MAILS.clear(); pg.goto(U+'/login'); pg.fill('#au','asha'); pg.fill('#ap','wrongpass'); pg.click('#af button[type=submit]'); pg.wait_for_timeout(400)
            ok('Forgot' in pg.text_content('#aerr'),name+' wrong password points to Forgot password')
            pg.click('text=Forgot password?'); pg.wait_for_selector('#fw'); pg.fill('#fw','ASHA@x.io'); pg.click('#ff button[type=submit]'); pg.wait_for_timeout(700)
            ok('on its way' in pg.text_content('#fm'),name+' asks for link'); ok(len(MAILS)==1 and MAILS[0]['to']==['asha@x.io'],name+' reset e-mail sent to the account e-mail')
            link=re.search(r'href="([^"]*/reset\?t=[^"]+)"',MAILS[0]['html']).group(1)
            pg.goto(U+'/forgot'); pg.fill('#fw','nobody'); pg.click('#ff button[type=submit]'); pg.wait_for_timeout(500); ok('on its way' in pg.text_content('#fm') and len(MAILS)==1,name+' unknown account: same answer, no e-mail')
            pg.goto(link); pg.wait_for_selector('#fp'); pg.fill('#fp','newpass'+name); pg.click('#ff button[type=submit]'); pg.wait_for_url('**/app'); ok(True,name+' reset logs you in')
            pg.goto(link); pg.wait_for_selector('#fp'); pg.fill('#fp','again123'); pg.click('#ff button[type=submit]'); pg.wait_for_timeout(500); ok('expired' in pg.text_content('#fm'),name+' link works only once')
            ok(api('login',{'name':'asha','password':'newpass'+name}).get('token'),name+' new password works'); ok(api('login',{'name':'asha','password':'oldpass1'}).get('status')==401,name+' old password no longer works')
            pg.screenshot(path=f'/tmp/slf_{name}.png'); ok(not errs,name+' no page errors '+str(errs[:2]))
        b.close()
finally:
    app.kill(); srv.shutdown()
print('\n'.join(out))
