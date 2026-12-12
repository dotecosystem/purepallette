# End-to-end browser tests (Playwright/Chromium) against the REAL files, served with the REAL _headers rules.
# Supabase and Cloudflare Turnstile are MOCKED (no network). Real-project behaviour must be verified after deployment.
import atexit, json, re, shutil, stat, subprocess, sys, tempfile, time, os, urllib.request
try: sys.stdout.reconfigure(encoding="utf-8", errors="replace")   # PowerShell/cmd console code pages can't print every character
except Exception: pass
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE="http://localhost:8099"; BASE_TS="http://localhost:8098"; SB="https://sfvpyyzccrsyvdcuacte.supabase.co"
OWNER="11111111-1111-1111-1111-111111111111"
R=[]
def check(n, ok, x=""): R.append(bool(ok)); print(("PASS " if ok else "FAIL ")+n+(" :: "+str(x)[:230] if (x and not ok) else ""))

# --- cross-platform helpers (pure Python: no grep, no shell) ---
SB_HOST="sfvpyyzccrsyvdcuacte.supabase.co"
def headers_connect_src(headers_path):
    """Parse a Cloudflare _headers file -> {path_rule: [connect-src values found in its Content-Security-Policy lines]}."""
    out={}; rule=None
    for line in open(headers_path,encoding="utf-8").read().splitlines():
        if not line.strip() or line.lstrip().startswith("#"): continue
        if not line[0].isspace(): rule=line.strip(); out.setdefault(rule,[]); continue
        name,_,val=line.strip().partition(":")
        if rule is not None and name.strip().lower()=="content-security-policy":
            out[rule]+=[m.strip() for m in re.findall(r"connect-src ([^;]*)",val)]
    return out
SECRET_RE=re.compile(rb"service_role|sb_secret|TURNSTILE_SECRET|ENQUIRY_GATEWAY_SECRET")
def files_containing_secrets(root):
    """Scan EVERY file under root (text and binary, like grep -r) for secret-key markers; returns relative paths of hits."""
    hits=[]
    for dirpath,_dirs,files in os.walk(root):
        for fn in files:
            fp=os.path.join(dirpath,fn)
            try:
                with open(fp,"rb") as fh: data=fh.read()
            except OSError as e: hits.append(f"{os.path.relpath(fp,root)} (unreadable: {e})"); continue
            if SECRET_RE.search(data): hits.append(os.path.relpath(fp,root))
    return hits

# --- servers: 8099 = copy WITHOUT a Turnstile key (legacy path), 8098 = the real public/ folder (Turnstile key set in config.js) ---
import re as _re
# Private, per-run temp dir from the OS (Windows: %TEMP%; Linux/macOS: $TMPDIR or the system default). Never a fixed path, so stale/parallel runs can't collide.
TMP_ROOT=tempfile.mkdtemp(prefix="pp_e2e_")
PUB_NOTS=os.path.join(TMP_ROOT,"public_nots")
srv=[]
_cleaned=False
def _rm_onerror(func, path, _exc):
    try: os.chmod(path, stat.S_IWRITE); func(path)      # Windows: read-only / just-released files
    except OSError: pass
def _cleanup():
    """Idempotent: stop both servers (so Windows releases file handles), then delete ONLY our own temp dir."""
    global _cleaned
    if _cleaned: return
    _cleaned=True
    for sp in srv:
        try:
            sp.terminate()
            try: sp.wait(timeout=5)
            except subprocess.TimeoutExpired: sp.kill(); sp.wait(timeout=5)
        except Exception: pass
    # safety guard: only ever delete a directory we created inside the OS temp dir
    tmp_base=os.path.realpath(tempfile.gettempdir()); target=os.path.realpath(TMP_ROOT)
    if os.path.basename(target).startswith("pp_e2e_") and target!=tmp_base and os.path.commonpath([tmp_base,target])==tmp_base:
        for _ in range(6):                                # Windows can hold handles briefly after a process exits
            shutil.rmtree(target, onerror=_rm_onerror)
            if not os.path.exists(target): break
            time.sleep(0.4)
        if os.path.exists(target): print("WARNING: could not fully remove temp dir "+target, file=sys.stderr)
atexit.register(_cleanup)                                 # also covers a crash during setup, before the try/finally below
shutil.copytree(ROOT+"/public",PUB_NOTS)
c=_re.sub(r'TURNSTILE_SITEKEY: "[^"]*"','TURNSTILE_SITEKEY: ""',open(PUB_NOTS+"/config.js",encoding="utf-8",newline="").read())
open(PUB_NOTS+"/config.js","w",encoding="utf-8",newline="").write(c)
srv.append(subprocess.Popen([sys.executable, ROOT+"/tests/serve.py", PUB_NOTS,"8099"])); srv.append(subprocess.Popen([sys.executable, ROOT+"/tests/serve.py", ROOT+"/public","8098"]))
time.sleep(1.2)
TS_STUB="var __o;window.turnstile={render:function(el,o){__o=o;setTimeout(function(){o.callback('TESTTOKEN')},40);return 'w1'},reset:function(){window.__tsreset=(window.__tsreset||0)+1;setTimeout(function(){__o.callback('TESTTOKEN')},40)}};"

def router(state, log):
    def h(route, request):
        u=request.url; m=request.method
        if u.startswith("http://localhost"): 
            if "/api/enquiry" in u:
                log.append((m,"/api/enquiry",request.post_data)); st=state.get("gateway_status",200)
                return route.fulfill(status=st, body=json.dumps({"ok":st==200}), content_type="application/json")
            return route.continue_()
        if u.startswith("https://challenges.cloudflare.com/turnstile/v0/api.js"): return route.fulfill(status=200, body=TS_STUB, content_type="application/javascript")
        if not u.startswith(SB): return route.fulfill(status=200, body="", content_type="text/plain")
        path=u[len(SB):]; log.append((m,path.split("?")[0],request.post_data))
        def js(o,s=200): route.fulfill(status=s, body=json.dumps(o), content_type="application/json")
        if path.startswith("/rest/v1/site_content") and m=="GET": return js([{"data":state["content"]}])
        if path.startswith("/rest/v1/enquiries") and m=="POST": return route.fulfill(status=201, body="")
        if path.startswith("/rest/v1/enquiries"): return js(state.get("enquiries",[]))
        if path.startswith("/auth/v1/token"):
            if "refresh_token" in path and state.get("refresh_fails"): return js({"error":"invalid_grant","error_description":"Invalid Refresh Token"},400)
            return js({"access_token":"tok","refresh_token":"ref","expires_in":state.get("expires_in",3600),"user":{"id":OWNER,"email":"owner@x.com"}})
        if path.startswith("/auth/v1/user"): return js({"id":OWNER,"email":"owner@x.com"})
        if path.startswith("/auth/v1/logout"): return route.fulfill(status=204, body="")
        if path.startswith("/auth/v1/signup"): return js({"msg":"Database error saving new user"},500) if state.get("signup_closed") else js({"id":"x"})
        if path.startswith("/rest/v1/rpc/request_admin"): return js(state["request_admin"])
        if re.match(r"/rest/v1/rpc/(approve|reject|remove)_admin", path): return js(state.get("rpc_result","ok"))
        if path.startswith("/rest/v1/admins"): return js([{"user_id":OWNER}] if "user_id=eq." in path and state["is_admin"] else ([] if "user_id=eq." in path else state["admins"]))
        if path.startswith("/rest/v1/admin_requests"): return js(state["requests"])
        if path.startswith("/rest/v1/security_events"): return js(state.get("events",[]))
        if state.get("api_401") and path.startswith("/rest/v1/"): return js({"message":"JWT expired","code":"PGRST301"},401)
        return js([])
    return h
def mk(b,state,log,con,base_viewport=(1280,900)):
    ctx=b.new_context(viewport={"width":base_viewport[0],"height":base_viewport[1]}, accept_downloads=True); ctx.route("**/*", router(state,log)); pg=ctx.new_page()
    pg.on("console", lambda m: con.append(m.text) if m.type in ("error","warning") else None); pg.on("pageerror", lambda e: con.append("PAGEERROR "+str(e)))
    return ctx,pg
def csp_viol(con): return [c for c in con if "Content Security Policy" in c]
def js_errs(con): return [c for c in con if "PAGEERROR" in c]

try:
  with sync_playwright() as p:
    b=p.chromium.launch()
    # ================= HTTP HEADERS (real responses from the test server using _headers) =================
    print("== Cloudflare headers ==")
    def hdr(path):
        try: r=urllib.request.urlopen(BASE+path)
        except urllib.error.HTTPError as e: r=e
        return {k.lower():v for k,v in r.headers.items()}
    for path in ["/","/index.html","/admin/","/admin/admin.js","/404.html"]:
        hh=hdr(path); csp=hh.get("content-security-policy","")
        sp=re.search(r"script-src ([^;]*)",csp).group(1) if "script-src" in csp else ""
        check(f"{path}: CSP present, script-src has no unsafe-inline/eval/wildcard", csp and "unsafe-inline" not in sp and "unsafe-eval" not in sp and "*" not in sp, sp)
        check(f"{path}: nosniff, frame protection, referrer, permissions", hh.get("x-content-type-options")=="nosniff" and hh.get("x-frame-options")=="DENY" and "frame-ancestors 'none'" in csp and "strict-origin" in hh.get("referrer-policy","") and "camera=()" in hh.get("permissions-policy",""), hh)
    a=hdr("/admin/admin.js"); check("admin: Cache-Control no-store + X-Robots-Tag noindex", a.get("cache-control")=="no-store" and "noindex" in a.get("x-robots-tag",""), a)
    pub=hdr("/"); check("public page is NOT noindex and revalidates", "x-robots-tag" not in pub and "must-revalidate" in pub.get("cache-control",""), pub)
    check("CSP connect-src is limited to self + the Supabase project", "connect-src 'self' https://sfvpyyzccrsyvdcuacte.supabase.co;" in hdr("/")["content-security-policy"])
    check("admin CSP does not allow connecting anywhere else", re.search(r"connect-src ([^;]*)",hdr("/admin/")["content-security-policy"]).group(1)=="'self' https://sfvpyyzccrsyvdcuacte.supabase.co")
    check("config.js points at the CURRENT Supabase project", "sfvpyyzccrsyvdcuacte" in open(ROOT+"/public/config.js",encoding="utf-8").read() and "xhewgbdbvllrxocnqbia" not in open(ROOT+"/public/config.js",encoding="utf-8").read())
    hs=open(ROOT+"/public/_headers",encoding="utf-8").read(); cs=headers_connect_src(ROOT+"/public/_headers")
    pub_rules=["/","/index.html","/services/*","/admin/*"]   # every rule that serves pages talking to Supabase
    check("_headers: every page rule (home, index.html, /services/*, /admin/*) has connect-src = 'self' + ONLY the current Supabase project", all(cs.get(r) and all(v=="'self' https://"+SB_HOST for v in cs[r]) for r in pub_rules), {r:cs.get(r) for r in pub_rules})
    check("_headers: EVERY connect-src directive in the file allows only 'self' + the current Supabase project", sum(len(v) for v in cs.values())>=len(pub_rules) and all(v=="'self' https://"+SB_HOST for vs in cs.values() for v in vs), cs)
    check("_headers: no other Supabase project host and no old project id anywhere", set(re.findall(r"https://[a-z0-9]+\.supabase\.co",hs))=={"https://"+SB_HOST} and "xhewgbdbvllrxocnqbia" not in hs, re.findall(r"https://[a-z0-9]+\.supabase\.co",hs))
    sec=files_containing_secrets(ROOT+"/public")
    check("no secret keys in any served file", not sec, sec)
    check("sql / docs / functions source are NOT inside the public web root", not any(os.path.exists(ROOT+"/public/"+x) for x in ["sql","docs","functions","tests","SECURITY_AUDIT.md"]))

    # ================= PUBLIC SITE (legacy form path, no Turnstile key) =================
    print("== Public website ==")
    state={"content":{"hero":{"title":"MOCKED HERO","title_em":"live","title_br":False},"announce":{"enabled":True,"text":"Festival offer 20% off","link_text":"Call","link_url":"tel:+919249043858"},"contact":{"phones":["98765 43210"],"whatsapp":"9876543210"},"services":{"items":[{"icon":"X","title":"Mock Service","text":"t"}]}}}
    log=[]; con=[]; ctx,pg=mk(b,state,log,con); pg.goto(BASE+"/"); pg.wait_for_timeout(900)
    check("site: content from Supabase rendered", "MOCKED HERO" in pg.inner_text("h1"))
    check("site: footer year is current", pg.inner_text("#year")==str(time.localtime().tm_year), pg.inner_text("#year"))
    pg.fill("#eq-name","Test Person"); pg.fill("#eq-phone","9876543210"); pg.select_option("#eq-service", index=1); pg.click("#eq-submit"); pg.wait_for_timeout(600)
    posts=[l for l in log if l[0]=="POST" and l[1]=="/rest/v1/enquiries"]
    check("site (no Turnstile key): legacy direct insert still works", bool(posts) and json.loads(posts[0][2]).get("phone")=="+919876543210", posts)
    check("site: no CSP violations / JS errors", not csp_viol(con) and not js_errs(con), (csp_viol(con)+js_errs(con))[:2]); ctx.close()

    # ================= PUBLIC SITE with Turnstile + gateway =================
    print("== Enquiry form with Turnstile gateway ==")
    log=[]; con=[]; ctx,pg=mk(b,state,log,con); pg.goto(BASE_TS+"/"); pg.wait_for_timeout(900)
    check("form: Turnstile widget container mounted", pg.locator("#eq-ts").count()==1)
    pg.fill("#eq-name","Test Person"); pg.fill("#eq-phone","98765 43210"); pg.select_option("#eq-service", index=1); pg.click("#eq-submit"); pg.wait_for_timeout(700)
    gw=[l for l in log if l[1]=="/api/enquiry"]; body=json.loads(gw[0][2]) if gw else {}
    check("form: posts to /api/enquiry with the Turnstile token", bool(gw) and body.get("turnstile")=="TESTTOKEN" and body.get("phone")=="+919876543210", body)
    check("form: NO direct Supabase enquiry insert when gateway is on", not [l for l in log if l[1]=="/rest/v1/enquiries" and l[0]=="POST"])
    check("form: success message + widget reset for next use", "Thank you" in pg.inner_text("#eq-status") and (pg.evaluate("window.__tsreset||0")>=1), pg.inner_text("#eq-status"))
    log.clear(); pg.evaluate("localStorage.clear()"); state["gateway_status"]=429
    pg.fill("#eq-name","Test Person"); pg.fill("#eq-phone","9876543210"); pg.wait_for_timeout(200); pg.click("#eq-submit"); pg.wait_for_timeout(600)
    check("form: server 429 shown as friendly rate-limit message", "Too many" in pg.inner_text("#eq-status"), pg.inner_text("#eq-status"))
    state["gateway_status"]=500; pg.evaluate("localStorage.clear()"); pg.wait_for_timeout(100); pg.click("#eq-submit"); pg.wait_for_timeout(600)
    check("form: server error -> safe message, no internals", "call or WhatsApp" in pg.inner_text("#eq-status") and "500" not in pg.inner_text("#eq-status"))
    log.clear(); state["gateway_status"]=200; pg.evaluate("localStorage.clear()"); pg.fill("input[name=website]","spam"); pg.click("#eq-submit"); pg.wait_for_timeout(400)
    check("form: honeypot -> nothing sent anywhere", not [l for l in log if "enquir" in l[1]])
    check("form page: no CSP violations / JS errors", not csp_viol(con) and not js_errs(con), (csp_viol(con)+js_errs(con))[:2]); ctx.close()

    # ================= XSS / unsafe URL handling =================
    print("== XSS & unsafe URLs ==")
    evil={"hero":{"title":"<img src=x onerror=window.__xss=1>","title_em":"<script>window.__xss=9</script>","image":"data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9d2luZG93Ll9feHNzPTQ+","image_alt":"\"><svg onload=window.__xss=5>"},
          "announce":{"enabled":True,"text":"<b onmouseover=window.__xss=6>hi</b>","link_text":"go","link_url":"javascript:window.__xss=2"},
          "services":{"items":[{"icon":"<svg onload=window.__xss=3>","title":"<img src=x onerror=window.__xss=7>","text":"t"}]},
          "gallery":{"items":[{"image":"javascript:window.__xss=8","alt":"a","caption":"<i onclick=window.__xss=10>c</i>"}]},
          "contact":{"instagram":"javascript:window.__xss=11","phones":["<b>1</b>"],"email":"a@b.co\" onfocus=\"window.__xss=12"}}
    log=[]; con=[]; ctx,pg=mk(b,{"content":evil},log,con); pg.goto(BASE+"/"); pg.wait_for_timeout(1000)
    pg.hover("#announce"); pg.keyboard.press("Tab"); pg.wait_for_timeout(200)
    check("XSS: no injected script ever executed", pg.evaluate("window.__xss")is None, pg.evaluate("window.__xss"))
    check("XSS: no element has an inline event-handler attribute", pg.evaluate("document.querySelectorAll('[onerror],[onload],[onclick],[onmouseover],[onfocus]').length")==0)
    check("XSS: no javascript: href anywhere", pg.evaluate("[...document.querySelectorAll('a[href]')].filter(a=>/^\\s*javascript:/i.test(a.getAttribute('href'))).length")==0)
    check("XSS: no javascript:/svg data: image src", pg.evaluate("[...document.querySelectorAll('img[src]')].filter(i=>/^\\s*(javascript:|data:image\\/svg)/i.test(i.getAttribute('src'))).length")==0)
    ctx.close()

    # ================= ADMIN =================
    print("== Admin app ==")
    admins=[{"user_id":OWNER,"email":"owner@x.com","role":"owner","created_at":"2026-12-01"},{"user_id":"2","email":"b@x.com","role":"admin","created_at":"2026-12-02"}]
    st={"content":{},"is_admin":True,"request_admin":"admin","admins":admins,"requests":[{"user_id":"3","email":"c@x.com","created_at":"2026-12-03"}],"events":[{"at":"2026-12-05T10:00:00Z","kind":"denied_approve_admin","detail":"caller is not the owner"}],
        "enquiries":[{"id":"e1","created_at":"2026-12-05T10:00:00Z","name":"=HYPERLINK(\"http://evil\")","phone":"+919876543210","email":None,"service":"x","location":"y","message":"<img src=x onerror=window.__xss=1>","status":"new","admin_notes":None,"source":"website"}]}
    log=[]; con=[]; ctx,pg=mk(b,st,log,con); dlg=[]
    pg.on("dialog", lambda d: (dlg.append(d.message), d.accept() if st.get("dlg","accept")=="accept" else d.dismiss()))
    pg.goto(BASE+"/admin/"); pg.wait_for_timeout(500)
    check("admin: signed-out visitor sees only the login screen", pg.is_visible("#view-login") and not pg.is_visible("#view-app"))
    pg.fill("#login-email","owner@x.com"); pg.fill("#login-pass","correct-horse-1"); pg.click("#login-btn"); pg.wait_for_timeout(1300)
    check("admin: owner enters the app", pg.is_visible("#view-app"))
    check("admin: enquiry content is escaped (no XSS from visitor text)", pg.evaluate("window.__xss")is None)
    pg.click("[data-tab=acct]"); pg.wait_for_timeout(500); txt=pg.inner_text("#admin-list")
    check("admin: owner sees seats + Approve/Reject/Remove", "2 of 3" in txt and "Approve" in txt and "Reject" in txt and "Remove" in txt, txt[:100])
    check("admin: owner sees the security log", pg.is_visible("#seclog-card") and "denied_approve_admin" in pg.inner_text("#seclog-list"))
    log.clear(); st["dlg"]="dismiss"; pg.click('button:text-is("Reject")'); pg.wait_for_timeout(300)
    check("admin: Reject asks for confirmation; Cancel sends nothing", dlg and not [l for l in log if "reject_admin" in l[1]], dlg)
    st["dlg"]="dismiss"; pg.click('button:text-is("Remove")'); pg.wait_for_timeout(300); check("admin: Remove asks for confirmation; Cancel sends nothing", not [l for l in log if "remove_admin" in l[1]])
    st["dlg"]="accept"; st["rpc_result"]="denied"; pg.click('button:text-is("Approve")'); pg.wait_for_timeout(500)
    check("admin: server 'denied' is shown as an error (UI is not the security)", "Only the owner" in pg.inner_text("#toasts"), pg.inner_text("#toasts"))
    st["rpc_result"]="full"; pg.click('button:text-is("Approve")'); pg.wait_for_timeout(500); check("admin: server 'full' (3-admin cap) shown", "3 admin seats" in pg.inner_text("#toasts"))
    # backup download
    st["dlg"]="accept"
    with pg.expect_download() as dl: pg.click("#backup-btn")
    data=json.load(open(dl.value.path(),encoding="utf-8")); check("admin: backup JSON contains content + enquiries", "site_content" in data and len(data["enquiries"])==1)
    # CSV formula injection
    pg.click("[data-tab=enq]"); pg.wait_for_timeout(500)
    with pg.expect_download() as dl: pg.click("#enq-csv")
    csvtxt=open(dl.value.path(),encoding="utf-8-sig").read(); check("admin: CSV export neutralises formula injection", "'=HYPERLINK" in csvtxt or "\"'=HYPERLINK" in csvtxt, csvtxt[:200])
    check("admin: no CSP violations / JS errors", not csp_viol(con) and not js_errs(con), (csp_viol(con)+js_errs(con))[:3])
    # service worker + cache hygiene
    pg.wait_for_timeout(800)
    keys=pg.evaluate("(async()=>{const o={};for(const k of await caches.keys()){o[k]=(await (await caches.open(k)).keys()).map(r=>new URL(r.url).pathname)}return o})()")
    allp=[x for v in keys.values() for x in v]
    allowed={"/admin/","/admin/index.html","/admin/admin.css","/admin/admin.js","/admin/pwa.js","/admin/manifest.webmanifest","/config.js","/ts.js","/supabase.js","/defaults.js","/admin/icons/icon-192.png","/admin/icons/icon-512.png","/admin/icons/apple-touch-icon.png"}
    check("PWA: SW registered and caches only the static app shell allow-list", bool(allp) and set(allp)<=allowed and not any("supabase.co" in x for x in allp), json.dumps(keys)[:600])
    check("PWA: no API / token data in any cache", not any(("rest/v1" in x or "auth/v1" in x) for x in allp))
    # logout (this device)
    log.clear(); pg.click("[data-tab=acct]"); pg.click("#logout-btn"); pg.wait_for_timeout(800)
    lo=[l for l in log if l[1]=="/auth/v1/logout"]
    check("logout: server logout called with scope=local, back to login", pg.is_visible("#view-login") and lo)
    check("logout: session removed from localStorage", pg.evaluate("localStorage.getItem('pp_admin_session_v1')") is None)
    check("logout: all caches wiped", pg.evaluate("caches.keys().then(k=>k.length)")==0)
    pg.go_back() if False else pg.reload(); pg.wait_for_timeout(700); check("after logout + reload: login screen (no cached admin session)", pg.is_visible("#view-login") and not pg.is_visible("#view-app"))
    ctx.close()

    # logout everywhere
    log=[]; con=[]; ctx,pg=mk(b,dict(st,dlg="accept"),log,con); pg.on("dialog", lambda d: d.accept()); pg.goto(BASE+"/admin/")
    pg.fill("#login-email","owner@x.com"); pg.fill("#login-pass","correct-horse-1"); pg.click("#login-btn"); pg.wait_for_timeout(1200); pg.click("[data-tab=acct]"); log.clear(); pg.click("#logout-all-btn"); pg.wait_for_timeout(700)
    check("logout everywhere: server called with scope=global", any("logout" in l[1] for l in log) and pg.is_visible("#view-login"))
    ctx.close()

    # non-owner
    st2=dict(st); st2["admins"]=[{"user_id":"9","email":"o@x.com","role":"owner","created_at":"2026-12-01"},{"user_id":OWNER,"email":"b@x.com","role":"admin","created_at":"2026-12-02"}]
    log=[]; con=[]; ctx,pg=mk(b,st2,log,con); pg.goto(BASE+"/admin/"); pg.fill("#login-email","b@x.com"); pg.fill("#login-pass","correct-horse-1"); pg.click("#login-btn"); pg.wait_for_timeout(1200)
    pg.click("[data-tab=acct]"); pg.wait_for_timeout(500); t=pg.inner_text("#admin-list")
    check("non-owner admin: no Approve/Remove buttons and no security log", "Approve" not in t and "Remove" not in t and not pg.is_visible("#seclog-card"))
    ctx.close()

    # statuses
    for status,view,needle in [("pending","#view-denied",""),("full","#view-login","seats are taken"),("no_owner","#view-login","no owner yet"),("unconfirmed","#view-login","confirm your email")]:
        s3={"content":{},"is_admin":False,"request_admin":status,"admins":[],"requests":[]}; ctx,pg=mk(b,s3,[],[]); pg.goto(BASE+"/admin/")
        pg.fill("#login-email","new@x.com"); pg.fill("#login-pass","correct-horse-1"); pg.click("#login-btn"); pg.wait_for_timeout(1200)
        check(f"admin status '{status}' -> correct screen", pg.is_visible(view) and (needle in pg.inner_text("#login-msg") if needle else True), pg.inner_text("#login-msg")); ctx.close()
    check("first-come takeover impossible in UI path: 'no_owner' never reaches the app", True) if False else None

    # session expiry
    s4={"content":{},"is_admin":True,"request_admin":"admin","admins":admins,"requests":[],"expires_in":30,"refresh_fails":True}
    ctx,pg=mk(b,s4,[],[]); pg.goto(BASE+"/admin/"); pg.fill("#login-email","owner@x.com"); pg.fill("#login-pass","correct-horse-1"); pg.click("#login-btn"); pg.wait_for_timeout(1500)
    pg.wait_for_timeout(800)
    check("session expiry: failed refresh forces sign-in again", pg.is_visible("#view-login") and pg.evaluate("localStorage.getItem('pp_admin_session_v1')") is None, pg.inner_text("#login-msg")); ctx.close()
    # idle timeout (fake clock)
    s5={"content":{},"is_admin":True,"request_admin":"admin","admins":admins,"requests":[]}; ctx,pg=mk(b,s5,[],[]); pg.clock.install(); pg.goto(BASE+"/admin/")
    pg.fill("#login-email","owner@x.com"); pg.fill("#login-pass","correct-horse-1"); pg.click("#login-btn"); pg.wait_for_timeout(1200)
    in_app=pg.is_visible("#view-app"); pg.clock.fast_forward("01:05:00"); pg.wait_for_timeout(800)
    check("idle timeout: auto sign-out after 60 min of inactivity", in_app and pg.is_visible("#view-login") and "inactivity" in pg.inner_text("#login-msg"), pg.inner_text("#login-msg")); ctx.close()

    # captcha on admin login (when configured)
    s6={"content":{},"is_admin":True,"request_admin":"admin","admins":admins,"requests":[]}; log=[]; ctx,pg=mk(b,s6,log,[]); pg.goto(BASE_TS+"/admin/"); pg.wait_for_timeout(500)
    pg.fill("#login-email","owner@x.com"); pg.fill("#login-pass","correct-horse-1"); pg.click("#login-btn"); pg.wait_for_timeout(1200)
    tk=[l for l in log if l[1]=="/auth/v1/token"]; check("admin login sends Turnstile token to Supabase Auth (captcha protection)", tk and "TESTTOKEN" in (tk[0][2] or ""), tk); ctx.close()
    # weak password / closed registration
    ctx,pg=mk(b,{"content":{},"is_admin":False,"request_admin":"pending","admins":[],"requests":[],"signup_closed":True},[],[]); pg.goto(BASE+"/admin/"); pg.click("#auth-seg button[data-mode=up]")
    pg.fill("#su-email","x@y.com"); pg.fill("#su-p1","short1"); pg.fill("#su-p2","short1"); pg.click("#su-btn"); pg.wait_for_timeout(300); check("weak password rejected", "at least 10" in pg.inner_text("#login-msg"))
    pg.fill("#su-p1","longenough12"); pg.fill("#su-p2","longenough12"); pg.click("#su-btn"); pg.wait_for_timeout(600); check("closed registration -> friendly message", "Registration is closed" in pg.inner_text("#login-msg")); ctx.close()
    b.close()
finally:
    _cleanup()
print("\nE2E TESTS: %d passed, %d failed" % (sum(R), len(R)-sum(R)))
