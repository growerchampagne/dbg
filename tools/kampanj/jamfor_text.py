#!/usr/bin/env python3
"""Jämför passens gällande text i databasen (resultatfil från kontrollfrågan i nyversion.py) med ver-text.json eller text.json, rad för rad.
  jamfor_text.py resultatfil ver-text.json"""
import json, sys, re
r = json.load(open(sys.argv[1])); r = r['result'] if isinstance(r, dict) else r[0]['text'] if isinstance(r, list) and 'text' in r[0] else r
i = r.index('[{"d"'); j = r.rindex('}]') + 2
s = r[i:j]
try: D = json.loads(s)[0]['d']
except Exception: D = json.loads(json.loads('"' + s + '"'))[0]['d']
T = json.load(open(sys.argv[2])); T = T.get('pass', T)
fel = 0
for k, v in T.items():
    if D.get(k) != v:
        fel += 1; print('SKILLNAD pass', k, len(v), len(D.get(k) or []))
        for a, b in zip(v, D.get(k) or []):
            if a != b: print('  fil:', repr(a[:90]), '\n  db: ', repr(b[:90])); break
print('jämförda', len(T), 'skillnader', fel)
