import json,re,base64,html,os,sys,asyncio
from playwright.async_api import async_playwright
OUT=sys.argv[1]
src=open('jk_data.js').read()
import subprocess
D=json.loads(subprocess.run(['node','-e',"const D=eval(require('fs').readFileSync('jk_data.js','utf8').replace('const D =','(').replace(/\\];\\s*$/,'])'));console.log(JSON.stringify(D))"],capture_output=True,text=True).stdout)
m=base64.b64encode(open('map.jpg','rb').read()).decode()
SITE='https://dbget.al/'
tpl=open('/tmp/og.html').read() if False else None
def card(n,t):
    big=n==24
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>
@import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Spectral:ital,wght@0,600;0,700;1,400;1,600&display=swap');
body{{margin:0;width:1200px;height:630px;overflow:hidden;background:#f5eedd;font-family:Spectral,Georgia,serif}}
.map{{position:absolute;inset:0;background:url(data:image/jpeg;base64,{m}) center/cover}}
.fade{{position:absolute;inset:0;background:linear-gradient(90deg,rgba(245,238,221,.97) 0%,rgba(245,238,221,.93) 52%,rgba(245,238,221,.3) 76%,rgba(245,238,221,0) 100%)}}
.txt{{position:absolute;left:70px;top:0;bottom:0;width:640px;display:flex;flex-direction:column;justify-content:center}}
.k{{font-family:Cinzel,serif;color:#9a6c14;font-size:24px;letter-spacing:.06em}}
.nr{{font-family:Cinzel,serif;color:#8c2a22;font-size:30px;letter-spacing:.08em;margin-top:26px}}
h1{{font-family:Spectral,serif;font-style:italic;font-weight:600;font-size:{68 if len(t)<26 else 56}px;line-height:1.05;color:#2a2219;margin:8px 0 0}}
.door{{position:absolute;right:110px;top:150px;width:330px;height:330px;border:3px dashed rgba(59,47,34,.65);border-radius:12px;display:flex;align-items:center;justify-content:center}}
.door span{{font-family:Spectral,serif;font-weight:700;font-size:150px;line-height:1;color:{'#8c2a22' if big else '#3b2f22'};background:rgba(244,236,214,.93);border-radius:999px;padding:6px 44px 18px;box-shadow:0 0 0 2px rgba(90,70,48,.35)}}
</style></head><body><div class="map"></div><div class="fade"></div>
<div class="txt"><div class="k">Hjältarna från Sandhamn · julkalender 2026</div><div class="nr">Lucka {n}</div><h1>{html.escape(t)}</h1></div>
<div class="door"><span>{n}</span></div></body></html>'''
def page(n,t):
    tt=html.escape(f'Lucka {n} · {t}')
    return f'''<!doctype html><html lang="sv"><head><meta charset="utf-8">
<title>{tt} · Hjältarna från Sandhamn</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta property="og:type" content="website">
<meta property="og:title" content="{tt}">
<meta property="og:description" content="Hjältarna från Sandhamn · julkalender 2026">
<meta property="og:url" content="{SITE}lucka/{n}/">
<meta property="og:image" content="{SITE}lucka/{n}/og.jpg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0; url={SITE}julkalender#lucka-{n}">
<link rel="canonical" href="{SITE}lucka/{n}/">
<script>location.replace('{SITE}julkalender#lucka-{n}')</script>
</head><body style="font-family:Georgia,serif;background:#f5eedd;color:#3b2f22;padding:40px">
<p><a href="{SITE}julkalender#lucka-{n}">Öppna lucka {n} i julkalendern</a></p></body></html>'''
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg=await b.new_page(viewport={'width':1200,'height':630})
        for i,d in enumerate(D):
            n=i+1; dd=os.path.join(OUT,'lucka',str(n)); os.makedirs(dd,exist_ok=True)
            open(os.path.join(dd,'index.html'),'w').write(page(n,d['t']))
            open('/tmp/card.html','w').write(card(n,d['t']))
            await pg.goto('file:///tmp/card.html'); await pg.wait_for_timeout(700 if n==1 else 150)
            await pg.screenshot(path='/tmp/card.png')
            from PIL import Image; Image.open('/tmp/card.png').convert('RGB').save(os.path.join(dd,'og.jpg'),quality=85)
        await b.close()
asyncio.run(main())
print('ok')
