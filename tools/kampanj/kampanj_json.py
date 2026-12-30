#!/usr/bin/env python3
"""Inläsning som JSON + fast SQL, i bitar som ryms i ett execute_sql-anrop.
  kampanj_json.py steg1 kampanj.md            -> steg1.sql
  kampanj_json.py steg2 kampanj.md fragor.json [underlag] -> steg2-1.sql ...
Källans typ tas ur @kalltyp i huvudet (facebook om raden saknas, blogg för bloggen)."""
import sys, json
sys.path.insert(0, __file__.rsplit('/', 1)[0])
import kampanj as kp
K = kp.parse(sys.argv[2]); kid = K['meta']['id']
J = lambda o: '$kj$' + json.dumps(o, ensure_ascii=False, separators=(',', ':')) + '$kj$::jsonb'
assert '$kj$' not in open(sys.argv[2]).read()
if sys.argv[1] == 'steg1':
    M = K['meta']
    d = {'info': {k: M[k] for k in ('bok', 'text', 'period', 'passnot', 'sl_text', 'spelare', 'sl_kallas') if k in M},
         'del': [{'o': x['ordning'], 'n': x['namn'], 't': x['text'], 'e': x['eget'], 'f': min(p['nr'] for p in K['pass'] if p['del'] == x['ordning']), 'u': max(p['nr'] for p in K['pass'] if p['del'] == x['ordning'])} for x in K['delar']],
         'pass': [{'n': p['nr'], 'd': p['del'], 't': p['titel'], 's': p['datum'], 'k': p['sakerhet']} for p in K['pass']],
         'fraga': [{'f': f['f'], 'p': f['pass'], 'till': f['till'], 't': f['titel'], 'b': f"❓ **{f['titel']}**\n{f['stycken'][0]}"} for f in K['fragor']]}
    print(f"""begin;
create temp table _k on commit drop as select {J(d)} j;
update dbg.kampanj set system='{M['system']}', spelledare='{M['spelledare']}', fran='{M['fran']}', till='{M['till']}', info=(select j->'info' from _k) where id='{kid}';
insert into dbg.del(kampanj_id,ordning,namn,text,eget,fran,till) select '{kid}',x.o,x.n,x.t,x.e,x.f,x.u from _k, jsonb_to_recordset(j->'del') x(o int,n text,t text,e text,f int,u int) order by x.o;
insert into dbg.pass(kampanj_id,del_id,nummer,titel,spelat,rad,sakerhet) select '{kid}',(select id from dbg.del where kampanj_id='{kid}' and ordning=x.d),x.n,x.t,x.s,x.t,x.k from _k, jsonb_to_recordset(j->'pass') x(n int,d int,t text,s date,k text) order by x.n;
insert into dbg.fraga(kampanj_id,pass_id,till,fraga,bakgrund,status) select '{kid}',(select id from dbg.pass where kampanj_id='{kid}' and nummer=x.p),x.till,x.t,x.b,'oppen' from _k, jsonb_to_recordset(j->'fraga') x(f text,p int,till text,t text,b text);
commit;
select json_object_agg(x.f, q.id) from (select {J([[f['f'], f['titel']] for f in K['fragor']])} j) k, jsonb_array_elements(k.j) e, lateral (select e->>0 f, e->>1 t) x join dbg.fraga q on q.kampanj_id='{kid}' and q.fraga=x.t;""")
else:
    KT = K['meta'].get('kalltyp', 'facebook'); assert KT in ('facebook', 'blogg')
    F = json.load(open(sys.argv[3])); underlag = sys.argv[4] if len(sys.argv) > 4 else '2026-12-24'
    b = lambda t: kp.byt(t, F)
    P = [{'n': p['nr'], 'u': p['url'], 'l': b(p['lucka']) if p['lucka'] else None, 's': [b(s) for s in p['stycken']], 'b': [[x['fil'], x['text']] for x in p['bilder']]} for p in K['pass']]
    Mm = [{'d': m['datum'], 't': b(m['text']), 'b': [[x['fil'], x['text']] for x in m['bilder']]} for m in K['mellan']]
    N = [{'o': o, 'y': n['typ'], 'n': n['namn'], 'v': n['vad'], 's': n['spelare'], 'a': n['andra'], 't': b(n['stycken'][0]), 'p': sorted(set(n['pass'])), 'b': [[x['fil'], x['text']] for x in n['bilder']]} for o, n in kp.ordnade_namn(K)]
    FN = [[F[f['f']], f['namn']] for f in K['fragor'] if f['namn']]
    bitar, cur, size = [], {'pass': [], 'mellan': [], 'namn': [], 'fn': []}, 0
    def lagg(k, x):
        global cur, size
        l = len(json.dumps(x, ensure_ascii=False))
        if size + l > 27000: bitar.append(cur); cur = {'pass': [], 'mellan': [], 'namn': [], 'fn': []}; size = 0
        cur[k].append(x); size += l
    for x in P: lagg('pass', x)
    for x in Mm: lagg('mellan', x)
    for x in N: lagg('namn', x)
    cur['fn'] = FN; bitar.append(cur)
    pid = f"(select id from dbg.pass where kampanj_id='{kid}' and nummer=x.n)"
    for i, d in enumerate(bitar, 1):
        open(f'steg2-{i}.sql', 'w').write(f"""begin;
create temp table _k on commit drop as select {J(d)} j;
insert into dbg.kalla(kampanj_id,pass_id,typ,url,synlig) select '{kid}',{pid},'{KT}',x.u,'privat' from _k, jsonb_to_recordset(j->'pass') x(n int,u text) order by x.n;
update dbg.pass p set kallnot=x.l from _k, jsonb_to_recordset(j->'pass') x(n int,l text) where p.kampanj_id='{kid}' and p.nummer=x.n and x.l is not null;
insert into dbg.version(pass_id,nr,status,skriven_av,underlag) select {pid},1,'gallande','claude','{underlag}' from _k, jsonb_to_recordset(j->'pass') x(n int) order by x.n;
insert into dbg.innehall(version_id,ordning,typ,text,grund,kalla_id) select v.id,s.o,'text',s.t,'kalla',c.id from _k, jsonb_to_recordset(j->'pass') x(n int,s jsonb), jsonb_array_elements_text(x.s) with ordinality s(t,o), dbg.pass p, dbg.version v, dbg.kalla c where p.kampanj_id='{kid}' and p.nummer=x.n and v.pass_id=p.id and v.nr=1 and c.pass_id=p.id and c.typ='{KT}' order by x.n,s.o;
insert into dbg.kalla(kampanj_id,pass_id,typ,fil,innehall,synlig) select '{kid}',{pid},'bild',e->>0,e->>1,'ganget' from _k, jsonb_to_recordset(j->'pass') x(n int,b jsonb), jsonb_array_elements(x.b) e order by x.n;
insert into dbg.ogonblick(kampanj_id,datum,text,ordning) select '{kid}',x.d,x.t,0 from _k, jsonb_to_recordset(j->'mellan') x(d date,t text) order by x.d;
insert into dbg.kalla(kampanj_id,typ,fil,innehall,synlig,ogonblick_id) select '{kid}','bild',e->>0,e->>1,'ganget',(select id from dbg.ogonblick where kampanj_id='{kid}' and pass_id is null and datum=x.d) from _k, jsonb_to_recordset(j->'mellan') x(d date,b jsonb), jsonb_array_elements(x.b) e order by x.d;
insert into dbg.namn(kampanj_id,typ,namn,rad,spelare,andra_namn,vad,text,ordning) select '{kid}',x.y,x.n,x.v,x.s,array(select jsonb_array_elements_text(x.a)),x.v,x.t,x.o from _k, jsonb_to_recordset(j->'namn') x(o int,y text,n text,v text,s text,a jsonb,t text) order by x.o;
insert into dbg.koppling(namn_id,pass_id) select m.id,p.id from _k, jsonb_to_recordset(j->'namn') x(n text,p jsonb), jsonb_array_elements_text(x.p) nr, dbg.namn m, dbg.pass p where m.kampanj_id='{kid}' and m.namn=x.n and p.kampanj_id='{kid}' and p.nummer=nr::int order by x.n, p.nummer;
insert into dbg.kalla(kampanj_id,typ,fil,innehall,synlig,namn_id) select '{kid}','bild',e->>0,e->>1,'ganget',(select id from dbg.namn where kampanj_id='{kid}' and namn=x.n) from _k, jsonb_to_recordset(j->'namn') x(n text,b jsonb), jsonb_array_elements(x.b) e;
update dbg.fraga f set namn_id=(select id from dbg.namn where kampanj_id='{kid}' and namn=e->>1) from _k, jsonb_array_elements(j->'fn') e where f.id=(e->>0)::bigint;
commit;
select 'klart' k;""")
    print(len(bitar), 'bitar')
