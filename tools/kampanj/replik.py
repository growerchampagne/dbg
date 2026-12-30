#!/usr/bin/env python3
"""Replikkontroll: varje replikrad (@r Namn: …) ska finnas ordagrant i ett inlägg eller en kommentar av just den personen i rådatan.
Bruk: replik.py kampanjfil radata.md"""
import re, sys, unicodedata
def norm(s):
    s = unicodedata.normalize('NFC', s); s = re.sub(r'\[\?:[^\]]*\]', '', s)
    s = s.replace('“', '"').replace('”', '"').replace('’', "'").replace('…', '...').replace('\\', '')
    s = re.sub(r'[*_]', '', s); return re.sub(r'\s+', ' ', s).strip().lower()
M, vem, buf = {}, None, []
def klar():
    if vem: M.setdefault(vem, []).append(norm(' '.join(buf)))
for l in open(sys.argv[2], encoding='utf-8', errors='replace').read().split('\n'):
    m = re.match(r'## \d{4}-\d\d-\d\d \d\d:\d\d — (\S+)', l) or re.match(r'\s*- \*\*(\S+)[^*]*\*\* \(\d{4}-\d\d-\d\d \d\d:\d\d\): ?(.*)$', l)
    if m:
        klar(); vem = m[1]; buf = [m[2]] if m.lastindex == 2 else []; continue
    if l.startswith('---') or l.startswith('**Kommentarer'): klar(); vem = None; buf = []; continue
    if vem and not l.startswith('<http'): buf.append(l)
klar()
n = bad = 0
for ln, l in enumerate(open(sys.argv[1], encoding='utf-8').read().split('\n'), 1):
    m = re.match(r'@r ([^:]+): (.+)$', l)
    if not m: continue
    n += 1; k = norm(m[2]); k2 = k.rstrip('.,!?:')
    if any(k in t or (len(k2) > 2 and k2 in t) for t in M.get(m[1], [])): continue
    andra = [v for v, ts in M.items() if any(k in t for t in ts)]
    bad += 1; print(f'{ln}: {m[1]}: {m[2][:70]}' + (f'   (finns hos {", ".join(andra)})' if andra else '   (finns inte)'))
print(f'{n} repliker, {bad} utan rätt avsändare')
