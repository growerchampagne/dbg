#!/usr/bin/env python3
"""Jämför databasens innehåll (resultatfil från kontrollfrågan) med steg2-bitarna, tecken för tecken."""
import json,sys,glob,re
r=json.load(open(sys.argv[1]))['result']
i=r.index('[{"d"'); j=r.rindex('}]')+2
D=json.loads(r[i:j])[0]['d']
V={'pass':{}, 'mellan':{}, 'namn':{}, 'fn':[]}
for f in sorted(glob.glob('steg2-*.sql')):
    s=open(f).read(); a=s.index('$kj$')+4; b=s.index('$kj$',a); d=json.loads(s[a:b])
    for p in d['pass']: V['pass'][p['n']]=p
    for m in d['mellan']: V['mellan'][m['d']]=m
    for n in d['namn']: V['namn'][n['n']]=n
    V['fn']+=d['fn']
fel=0; ok=0
def diff(vad,a,b):
    global fel
    if a!=b:
        fel+=1; k=next((x for x in range(min(len(str(a)),len(str(b)))) if str(a)[x]!=str(b)[x]),0)
        print('SKILLNAD',vad,'| fil:',repr(str(a)[max(0,k-40):k+40]),'| db:',repr(str(b)[max(0,k-40):k+40]))
for p in D['pass'] or []:
    v=V['pass'][p['n']]; diff(f"pass {p['n']} url",v['u'],p['u']); diff(f"pass {p['n']} lucka",v['l'],p['l'])
    diff(f"pass {p['n']} antal",len(v['s']),len(p['s'] or []))
    for x,(a,b) in enumerate(zip(v['s'],p['s'] or [])): diff(f"pass {p['n']} stycke {x+1}",a,b)
    ok+=1
for m in D['mellan'] or []:
    diff('mellan '+m['d'],V['mellan'][m['d']]['t'],m['t']); ok+=1
for n in D['namn'] or []:
    v=V['namn'][n['n']]
    for k in 'oyvsat': diff(f"namn {n['n']} {k}",v[k],n[k])
    diff(f"namn {n['n']} pass",v['p'],n['p'] or []); ok+=1
print('i db: pass',len(D['pass'] or []),'mellan',len(D['mellan'] or []),'namn',len(D['namn'] or []),'fn',D['fn'],'| i fil: pass',len(V['pass']),'mellan',len(V['mellan']),'namn',len(V['namn']),'fn',V['fn'])
print('jämförda',ok,'skillnader',fel)
