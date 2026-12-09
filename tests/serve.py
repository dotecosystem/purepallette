import http.server, socketserver, re, os, sys
ROOT=sys.argv[1]; PORT=int(sys.argv[2])
# Parse Cloudflare _headers: path pattern line, then indented "Name: value" lines.
rules=[]; cur=None
for line in open(os.path.join(ROOT,'_headers'),encoding='utf-8'):
    if not line.strip() or line.lstrip().startswith('#'): continue
    if line[0] in ' \t':
        k,v=line.strip().split(':',1); cur[1].append((k.strip(),v.strip()))
    else:
        pat=line.strip(); rx=re.compile('^'+re.escape(pat).replace(r'\*','.*')+'$'); cur=(rx,[]); rules.append(cur)
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def end_headers(s):
        path=s.path.split('?')[0]; merged={}
        for rx,hs in rules:
            if rx.match(path):
                for k,v in hs: merged[k]=(merged[k]+', '+v) if k in merged else v   # Cloudflare joins duplicates with a comma
        for k,v in merged.items():
            if k!='Strict-Transport-Security': s.send_header(k,v)
        super().end_headers()
    def log_message(s,*a): pass
socketserver.TCPServer.allow_reuse_address=True
socketserver.ThreadingTCPServer(('127.0.0.1',PORT),H).serve_forever()
