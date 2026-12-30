#!/usr/bin/env python3
"""Ny version av passens text för en kampanj som redan är inläst. Den gamla versionen blir ersatt och ligger kvar.

  nyversion.py kampanj.md fragor.json gammal.json underlag 18-40 [fler pass ...]  -> ver-1.sql ...  och ver-text.json

gammal.json: {"18": [rad, rad, ...]} med det som gäller i databasen nu (kampanj.py text ... | plocka "pass").
En rad som redan finns i den gamla versionen skrivs inte ut igen, utan pekar på den gamla raden:
{"p": 3} = rad 3 som den är, {"q": 3} = rad 3 utan det som står före första citattecknet.
Kör bitarna i ordning i SQL-verktyget, och sedan kontrollfrågan sist i sista biten. Jämför med jamfor_text.py."""
import sys, json, re
sys.path.insert(0, __file__.rsplit('/', 1)[0])
import kampanj as kp
K = kp.parse(sys.argv[1]); kid = K['meta']['id']; F = json.load(open(sys.argv[2])); G = json.load(open(sys.argv[3])); underlag = sys.argv[4]
vilka = set()
for a in sys.argv[5:]:
    x, _, y = a.partition('-'); vilka |= set(range(int(x), int(y or x) + 1))
KT = K['meta'].get('kalltyp', 'facebook')
skala = lambda t: re.sub(r'^[^”]*', '', t)
P, T, nya, pek = [], {}, 0, 0
for p in K['pass']:
    if p['nr'] not in vilka: continue
    rader = [kp.byt(s, F) for s in p['stycken']]; gam = G.get(str(p['nr']), [])
    if rader == gam: continue
    ut = []
    for r in rader:
        if r in gam and len(r) > 60: ut.append({'p': gam.index(r) + 1}); pek += 1
        elif len(r) > 60 and r.startswith('”') and r in [skala(g) for g in gam]: ut.append({'q': [skala(g) for g in gam].index(r) + 1}); pek += 1
        else: ut.append(r); nya += 1
    P.append({'n': p['nr'], 's': ut}); T[str(p['nr'])] = rader
json.dump(T, open('ver-text.json', 'w'), ensure_ascii=False)
bitar, cur, size = [], [], 0
for x in P:
    l = len(json.dumps(x, ensure_ascii=False))
    if cur and size + l > 24000: bitar.append(cur); cur, size = [], 0
    cur.append(x); size += l
if cur: bitar.append(cur)
J = lambda o: '$kj$' + json.dumps(o, ensure_ascii=False, separators=(',', ':')) + '$kj$::jsonb'
for i, d in enumerate(bitar, 1):
    open(f'ver-{i}.sql', 'w').write(f"""begin;
create temp table _k on commit drop as select x.n, x.s, p.id pid, g.id gid, (select max(nr) from dbg.version where pass_id=p.id)+1 ny, (select id from dbg.kalla c where c.pass_id=p.id and c.typ='{KT}' order by id limit 1) kid
  from jsonb_to_recordset({J(d)}) x(n int, s jsonb) join dbg.pass p on p.kampanj_id='{kid}' and p.nummer=x.n join dbg.version g on g.pass_id=p.id and g.status='gallande';
update dbg.version v set status='ersatt' from _k where v.id=_k.gid;
insert into dbg.version(pass_id,nr,status,skriven_av,underlag) select pid,ny,'gallande','claude','{underlag}' from _k order by n;
insert into dbg.innehall(version_id,ordning,typ,text,grund,kalla_id)
  select v.id, e.o, 'text', case when jsonb_typeof(e.r)='string' then e.r#>>'{{}}' when e.r ? 'q' then regexp_replace(o.text,'^[^”]*','') else o.text end, 'kalla', _k.kid
  from _k join dbg.version v on v.pass_id=_k.pid and v.nr=_k.ny cross join lateral jsonb_array_elements(_k.s) with ordinality e(r,o)
  left join dbg.innehall o on o.version_id=_k.gid and o.ordning=coalesce((e.r->>'p')::int,(e.r->>'q')::int) order by _k.n, e.o;
select count(*) pass, (select count(*) from dbg.innehall i join dbg.version v on v.id=i.version_id join _k on _k.pid=v.pass_id and v.nr=_k.ny where i.text is null) tomma from _k;
commit;""")
print(len(P), 'pass,', nya, 'nya rader,', pek, 'pekare,', len(bitar), 'bitar:', [sum(len(json.dumps(x, ensure_ascii=False)) for x in b) for b in bitar])
print(f"Kontrollfråga:\nselect json_object_agg(p.nummer, (select json_agg(i.text order by i.ordning) from dbg.innehall i join dbg.version v on v.id=i.version_id where v.pass_id=p.id and v.status='gallande')) d from dbg.pass p where p.kampanj_id='{kid}' and p.nummer is not null;")
