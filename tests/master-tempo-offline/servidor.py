"""Three loopback origins exercise the mobile HTML and nested postMessage without real sessions/data."""
import html
import json
import signal
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

WEB, FRAME, NESTED = (f'http://127.0.0.1:{p}' for p in (18111, 18112, 18113))
layout=Path(__file__).with_name('master-fechamento-piloto.html').read_text()
token='TOKEN-SOMENTE-FICTICIO-HML'
ok={'ok':True,'eventoId':'EVT-FICTICIO','produtorId':'PROD-FICTICIO','vendas':'CONFERIDAS',
    'detalhamento':'TOTAL_APROVADO','repasse':'EM_REVISAO','disponivelCentavos':None,
    'comercial':{'pedidos':3,'ingressos':4,'brutoCentavos':8100},
    'testes':{'pedidos':1,'ingressos':1,'brutoCentavos':2200}}
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*_): pass
    def send(self,body,code=200):
        data=body.encode()
        self.send_response(code)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        try:self.wfile.write(data)
        except (BrokenPipeError,ConnectionResetError):pass
    def do_GET(self):
        u=urlsplit(self.path); q=parse_qs(u.query)
        if self.server.server_port==18111 and u.path=='/':
            m=q.get('modo',['lento'])[0]
            if m not in ('lento','sem-retorno','sem-sessao'):return self.send('Não encontrado',404)
            cfg={'app':FRAME+'/'+m,'evento':ok['eventoId'],'produtor':ok['produtorId']}
            h=layout.replace('/*CT_MASTER_CONFIG*/null',json.dumps(cfg))
            # Replace only the origin guard for strictly loopback transport.
            start=h.index(' return origin===');end=h.index('\n}',start)
            h=h[:start]+f' return origin==={json.dumps(NESTED)};'+h[end:]
            script='<script>sessionStorage.'+('removeItem("CT_PORTAL_PRODUTOR_PROD_SESSION_V1")' if m=='sem-sessao' else
                'setItem("CT_PORTAL_PRODUTOR_PROD_SESSION_V1",'+json.dumps(json.dumps({'token':token}))+')')+';</script>'
            h=h.replace('<main>',script+'<main>',1)
            return self.send(h)
        if self.server.server_port==18113 and u.path=='/retorno':
            req=q.get('id',[''])[0]
            if not req.startswith('CTFIN-') or len(req)>100:return self.send('Não encontrado',404)
            payload={'ctMinhaCariocaPost':True,'id':req,'ok':True,'resultado':ok}
            return self.send('<script>window.top.postMessage('+json.dumps(payload)+','+json.dumps(WEB)+')</script>')
        self.send('',404)
    def do_POST(self):
        if self.server.server_port!=18112 or self.path not in ('/lento','/sem-retorno'):return self.send('',404)
        n=int(self.headers.get('Content-Length','0'))
        if not 0<n<4000:return self.send('Entrada inválida',400)
        d=parse_qs(self.rfile.read(n).decode())
        if d.get('metodo')!=['ctFechamentoVendasPortalLeituraPROD'] or json.loads(d['argsJson'][0])!=[token,ok['produtorId'],ok['eventoId']]:
            return self.send('Entrada inválida',400)
        req=d['ctMinhaCariocaRequestId'][0]
        if self.path=='/sem-retorno':return self.send('<p>Sem mensagem de retorno.</p>')
        start=time.monotonic()
        time.sleep(21)
        print(f'POST fictício respondeu em {time.monotonic()-start:.2f}s; iframe aninhado pronto.',flush=True)
        self.send('<iframe title="Transporte de teste" src="'+html.escape(NESTED+'/retorno?'+urlencode({'id':req}),quote=True)+'"></iframe>')
if __name__=='__main__':
    servers=[ThreadingHTTPServer(('127.0.0.1',p),Handler) for p in (18111,18112,18113)]
    for server in servers: threading.Thread(target=server.serve_forever,daemon=True).start()
    print('Fixture em loopback pronta.',flush=True)
    signal.pause()
