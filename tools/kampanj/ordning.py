#!/usr/bin/env python3
"""Ordningskontroll: replikerna i en remsa ska stå i samma ordning som i rådatan.
Bruk: ordning.py kampanjfil radata.md
Varje replik letas upp hos sin person nära passets datum. Går en replik inte att lägga efter den föregående i tid flaggas den.
En regirad som själv säger att tiden backar (till exempel "Tre dagar tidigare") syns också här och får bedömas för hand."""
import re, sys, unicodedata, datetime as dt
sys.path.insert(0, __file__.rsplit('/', 1)[0]); import kampanj as kp
def norm(s):
    s = unicodedata.normalize('NFC', s); s = re.sub(r'\[\?:[^\]]*\]', '', s)
    s = s.replace('“', '"').replace('”', '"').replace('’', "'").replace('…', '...').replace('\\', '')
    s = re.sub(r'[*_]', '', s); return re.sub(r'\s+', ' ', s).strip().lower()
M, cur = [], None
for l in open(sys.argv[2], encoding='utf-8', errors='replace').read().split('\n'):
    m = re.match(r'## (\d{4}-\d\d-\d\d \d\d:\d\d) — (\S+)', l) or re.match(r'\s*- \*\*(\S+)[^*]*\*\* \((\d{4}-\d\d-\d\d \d\d:\d\d)\): ?(.*)$', l)
    if m:
        if cur: M.append(cur)
        if l.startswith('## '): cur = [dt.datetime.strptime(m[1], '%Y-%m-%d %H:%M'), m[2], []]
        else: cur = [dt.datetime.strptime(m[2], '%Y-%m-%d %H:%M'), m[1], [m[3]]]
        continue
    if l.startswith('---') or l.startswith('**Kommentarer'):
        if cur: M.append(cur)
        cur = None; continue
    if cur and not l.startswith('<http'): cur[2].append(l)
if cur: M.append(cur)
M = [(t, n, norm(' '.join(x))) for t, n, x in M]
def kolla(var, datum, rader, dagar):
    d0 = dt.datetime.fromisoformat(datum); fel = []; prev = None; forra = None
    for r in rader:
        m = re.match(r'@r ([^:]+): (.+)$', r)
        if not m: continue
        k = norm(m[2]); k2 = k.rstrip('.,!?:')
        kand = sorted(t for t, n, x in M if n == m[1] and abs((t - d0).days) <= dagar and (k in x or (len(k2) > 2 and k2 in x)))
        if not kand: fel.append(f'{var}: hittar inte i tid: {m[1]}: {m[2][:50]}'); continue
        efter = [t for t in kand if prev is None or t >= prev]
        if efter: prev = efter[0]
        else:
            fel.append(f'{var}: {m[1]}: {m[2][:40]!r} ({kand[-1]:%d/%m %H:%M}) står efter {forra[:40]!r} ({prev:%d/%m %H:%M})'); prev = kand[-1]
        forra = m[1] + ': ' + m[2]
    return fel
K = kp.parse(sys.argv[1]); fel = []; n = 0
for p in K['pass']:
    S = kp.delar_av(p['stycken'])
    for k in ('infor', 'efter'):
        if S[k]: n += 1; fel += kolla(f"pass {p['nr']} {k}", p['datum'], S[k], 12)
for m in K['mellan']:
    if '\n' in m['text']: n += 1; fel += kolla('mellan ' + m['datum'], m['datum'], m['text'].split('\n'), 45)
print('\n'.join(fel)); print(f'{n} remsor, {len(fel)} ställen att se på')
