"""Build crawler-readable previews only for previously admitted rows with a verified public cover."""
from pathlib import Path
from html import escape
from datetime import datetime,timezone
import json,hashlib,sys,re
ROOT=Path(__file__).resolve().parents[1]
ORIGIN='https://cariocaticket.com.br'
manifest=json.loads((ROOT/'assets/event-cover-public.json').read_text())
index=json.loads(Path(sys.argv[1]).read_text())
assert index['schema']=='CT_PUBLISHED_SHARE_INDEX_V1'
remaining=[]
for row in index.get('direct',[]):
 event=row['eventId']
 if event not in manifest:
  remaining.append(row);continue
 assert re.fullmatch(r'EVT-[A-Za-z0-9_-]{2,215}',event)
 assert datetime.fromisoformat(row['endsAt'])>datetime.now(timezone.utc)
 detail=ORIGIN+'/evento/?evento='+event
 assert detail==row['detailUrl']
 model=manifest[event]
 image=ORIGIN+model['mobile']
 assert re.fullmatch(r'/assets/ct-cover-[a-f0-9]{64}\.jpg',model['mobile'])
 f=ROOT/model['mobile'].lstrip('/')
 assert hashlib.sha256(f.read_bytes()).hexdigest() in model['mobile']
 url='/compartilhar/'+event+'/'
 assert isinstance(model.get('title'),str) and 0<len(model['title'])<=120
 title=escape(model['title'])
 d=ROOT/url.strip('/')
 d.mkdir(parents=True,exist_ok=True)
 (d/'index.html').write_text(f'''<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · Carioca Ticket</title>
<link rel="canonical" href="{ORIGIN+url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Carioca Ticket">
<meta property="og:title" content="{title}"><meta property="og:url" content="{ORIGIN+url}">
<meta property="og:description" content="Confira o evento e os ingressos na Carioca Ticket.">
<meta property="og:image" content="{image}"><meta property="og:image:secure_url" content="{image}">
<meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="640"><meta property="og:image:height" content="800"><meta property="og:image:alt" content="Capa oficial de {title}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="{image}">
<style>body{{margin:0;background:#15181d;color:#fff;font:16px system-ui}}main{{width:min(90vw,384px);margin:20px auto;text-align:center}}img{{width:100%;height:auto;display:block;aspect-ratio:4/5;object-fit:contain;border-radius:12px}}a{{display:block;margin:12px 0;background:#ffd464;color:#111;border-radius:8px;padding:12px;font-weight:700;text-decoration:none}}h1{{font-size:1.3rem}}</style></head>
<body><main><h1>{title}</h1><img width="640" height="800" src="{model['mobile']}" alt="Capa oficial de {title}" fetchpriority="high"><a href="{detail}">Ver evento e ingressos</a></main></body></html>
''',encoding='utf-8')
 index['entries'].append(dict(row,sharePath=url))
index['direct']=remaining
index['revision']=hashlib.sha256(json.dumps(index['entries'],ensure_ascii=True,separators=(',',':')).encode()).hexdigest()
(ROOT/'assets/social-event-pages.json').write_text(json.dumps(index,indent=2)+'\n')
