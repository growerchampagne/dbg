#!/usr/bin/env python3
"""Citatkontroll: varje ”…” och varje replikrad (@r Namn: …) i kampanjfilen ska finnas ordagrant i underlaget.
Bruk: citat.py kampanjfil kalla1 [kalla2 ...]"""
import re,sys,unicodedata
def norm(s):
    s=unicodedata.normalize('NFC',s)
    s=re.sub(r'\[\?:[^\]]*\]','',s)
    s=s.replace('“','"').replace('”','"').replace('’',"'").replace('…','...').replace('\\','')
    s=re.sub(r'[*_]','',s)
    return re.sub(r'\s+',' ',s).strip().lower()
txt=open(sys.argv[1],encoding='utf-8').read()
src=' '.join(norm(open(f,encoding='utf-8',errors='replace').read()) for f in sys.argv[2:])
bad=0;n=0
for ln,line in enumerate(txt.split('\n'),1):
    line=re.sub(r'\[\?:[^\]]*\]','',line)
    m=re.match(r'@r [^:]+: (.+)$',line)
    for q in ([m[1]] if m else re.findall(r'”([^”]+)”',line)):
        n+=1
        k=norm(q)
        if k in src: continue
        k2=k.rstrip('.,!?:')
        if len(k2)>2 and k2 in src: continue
        bad+=1; print(f'{ln}: {q}')
print(f'{n} citat, {bad} okända')
