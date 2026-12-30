#!/usr/bin/env python3
"""Kampanjfil (markdown) -> kontroll och SQL för dbg-schemat.

  kampanj.py form  kampanj.md [bildmapp]      formkontroll
  kampanj.py sql1  kampanj.md > steg1.sql     kampanj, delar, pass, frågor (ger frågornas id)
  kampanj.py sql2  kampanj.md fragor.json > steg2.sql   allt annat. fragor.json: {"F1": 123, ...}
  kampanj.py text  kampanj.md fragor.json > text.json   det som ska stå i databasen, för jämförelse
"""
import re, sys, json, os, datetime

TYPER = ['rollfigur', 'plats', 'person', 'grupp', 'foremal', 'bordet']
# Passets rader (30 december 2026). En rad utan märke är passets rapport. Övriga:
#   @infor / @efter      remsan före och efter passet börjar här
#   @r Namn: replik      en replik ur tråden, ordagrant och utan citattecken
#   @regi text           en kort rad från berättaren i en remsa
#   @av Berättat av …    vem som berättar raderna som följer i rapporten
#   @frag ”…” · vem      ett löst citat från kvällen, när ingen rapport finns
#   @kvar text           en lös mening från berättaren, när ingen rapport finns
RADER = ('infor', 'efter', 'r', 'regi', 'av', 'frag', 'kvar')


def delar_av(rader):
    """Delar passets rader i inför, pass och efteråt, på samma sätt som sidan gör."""
    S = {'infor': [], 'pass': [], 'efter': []}; sec = 'pass'
    for t in rader:
        if t in ('@infor', '@efter'): sec = t[1:]; continue
        if sec == 'infor' and not re.match(r'@(r|regi) ', t): sec = 'pass'
        S[sec].append(t)
    return S


BAS = {'rollfigur': 0, 'plats': 1000, 'person': 3000, 'grupp': 3500, 'foremal': 3900, 'bordet': 4100}


def parse(path):
    K = {'meta': {}, 'delar': [], 'pass': [], 'mellan': [], 'namn': [], 'fragor': []}
    lines = open(path, encoding='utf-8').read().split('\n')
    mode, cur, deln = 'huvud', None, None
    for ln, l in enumerate(lines, 1):
        if l.startswith('# '):
            K['meta']['namn'] = l[2:].strip(); continue
        if l.startswith('## '):
            t = l[3:].strip()
            if t == 'Namn': mode, cur = 'namn', None
            elif t == 'Frågor': mode, cur = 'fragor', None
            else:
                m = re.match(r'Del (\d+) · (.+)$', t)
                if not m: raise SystemExit(f'{ln}: okänd rubrik {t}')
                deln = {'ordning': int(m[1]), 'namn': m[2], 'text': None, 'eget': None}
                K['delar'].append(deln); mode, cur = 'del', deln
            continue
        if l.startswith('### '):
            t = l[4:].strip()
            if mode in ('del', 'pass', 'mellan') or t.startswith('Pass '):
                m = re.match(r'Pass (\d+) · (\d{4}-\d\d-\d\d) · (.+)$', t)
                if not m: raise SystemExit(f'{ln}: fel passrubrik {t}')
                cur = {'nr': int(m[1]), 'datum': m[2], 'titel': m[3], 'del': deln['ordning'], 'sakerhet': 'sakert', 'url': None, 'bilder': [], 'lucka': None, 'stycken': [], 'rad': ln}
                K['pass'].append(cur); mode = 'pass'
            elif mode in ('namn',):
                typ, namn = [x.strip() for x in t.split(' · ', 1)]
                cur = {'typ': typ, 'namn': namn, 'spelare': None, 'vad': None, 'andra': [], 'pass': [], 'bilder': [], 'stycken': [], 'rad': ln}
                K['namn'].append(cur)
            elif mode == 'fragor':
                fid, titel = [x.strip() for x in t.split(' · ', 1)]
                cur = {'f': fid, 'titel': titel, 'till': None, 'pass': None, 'namn': None, 'tagg': None, 'stycken': [], 'rad': ln}
                K['fragor'].append(cur)
            continue
        if l.startswith('> **'):
            m = re.match(r'> \*\*(\d{4}-\d\d-\d\d) · mellan passen\.\*\* ?(.*)$', l)
            if not m: raise SystemExit(f'{ln}: fel mellanstycke')
            cur = {'datum': m[1], 'text': m[2], 'url': None, 'bilder': [], 'rad': ln, 'rader': []}
            K['mellan'].append(cur); mode = 'mellan' if mode in ('huvud', 'del', 'pass', 'mellan') else mode
            cur['_m'] = True
            continue
        if l.startswith('@'):
            k, _, v = l[1:].partition(' '); v = v.strip()
            if mode == 'pass' and k in RADER:
                cur['stycken'].append(l.strip()); continue
            if cur is not None and cur.get('_m') and k in ('r', 'regi'):
                cur['rader'].append(l.strip()); continue
            if cur is None:
                K['meta'][k] = v
            elif k == 'bild':
                fil, _, txt = v.partition(' | '); cur['bilder'].append({'fil': fil.strip(), 'text': txt.strip()})
            elif k == 'pass' and 'typ' in cur:
                cur['pass'] = [int(x) for x in re.split(r'[,\s]+', v) if x]
            elif k == 'pass':
                cur['pass'] = int(v)
            elif k == 'andra':
                cur['andra'] = [x.strip() for x in v.split(',')]
            else:
                cur[k] = v
            continue
        if l.startswith('*Lucka: ') and l.endswith('*'):
            cur['lucka'] = l[8:-1]; continue
        if l.strip() and cur is not None and 'stycken' in cur:
            cur['stycken'].append(l.strip())
        elif l.strip() and cur is not None and cur.get('_m'):
            cur['rader'].append(l.strip())
        elif l.strip():
            raise SystemExit(f'{ln}: lös text')
    # Ett mellanstycke som remsa (30 december 2026): raderna under rubrikraden (@r, @regi och hela citatstycken) sparas som en text med en rad per rad.
    for m in K['mellan']:
        if m['rader']: m['text'] = '\n'.join(([m['text']] if m['text'] else []) + m['rader'])
        if not m['text']: raise SystemExit(f"{m['rad']}: tomt mellanstycke")
    return K


def form(K, bilddir=None):
    fel = []
    nr = [p['nr'] for p in K['pass']]
    if nr != list(range(1, len(nr) + 1)): fel.append('passnummer inte 1..n i ordning')
    d = [p['datum'] for p in K['pass']]
    if d != sorted(d): fel.append('passdatum inte i ordning')
    fids = {f['f'] for f in K['fragor']}
    anv = set()
    def noter(t, var):
        if t.count('[?:') != len(re.findall(r'\[\?:[^\[\]]+\]', t)): fel.append(f'{var}: trasig not')
        for m in re.finditer(r'#(F\d+)', t):
            anv.add(m[1])
            if m[1] not in fids: fel.append(f'{var}: {m[1]} finns inte')
        if t.startswith('@r '): return
        if t.count('”') % 2: fel.append(f'{var}: udda antal citattecken')
        if re.search(r'[“"]', re.sub(r'”[^”]*”', '', t)): fel.append(f'{var}: raka eller fel citattecken utanför citat')
        if '—' in t or ' – ' in re.sub(r'”[^”]*”', '', t): fel.append(f'{var}: tankstreck')
    for p in K['pass']:
        v = f"pass {p['nr']}"
        datetime.date.fromisoformat(p['datum'])
        if p['sakerhet'] not in ('sakert', 'troligt', 'mojligt'): fel.append(v + ': säkerhet')
        if not p['url']: fel.append(v + ': saknar @url')
        if not p['stycken']: fel.append(v + ': saknar text')
        R = p['stycken']; S = delar_av(R)
        if any(t.startswith('@') for t in R):
            if R.count('@infor') > 1 or R.count('@efter') > 1: fel.append(v + ': två remsor av samma sort')
            if '@infor' in R and R[0] != '@infor': fel.append(v + ': @infor ska stå först')
            for k in ('infor', 'efter'):
                if '@' + k in R and not S[k]: fel.append(v + f': tom remsa @{k}')
                for t in S[k]:
                    if not re.match(r'@(r|regi) ', t): fel.append(v + f': i @{k} får bara @r och @regi stå: {t[:40]}')
            for i, t in enumerate(R):
                if t.startswith('@r ') and not re.match(r'@r [A-ZÅÄÖ][a-zåäöé]+: \S', t): fel.append(v + f': fel replikrad: {t[:40]}')
                if t.startswith('@regi ') and '”' in re.sub(r'\[\?:[^\[\]]+\]', '', t): fel.append(v + ': citat i regirad, ska vara @r')
                if t.startswith('@av ') and (i + 1 >= len(R) or R[i + 1].startswith('@')): fel.append(v + ': @av utan text efter')
                if t.startswith('@frag ') and not re.match(r'@frag ”[^”]+” · \S', re.sub(r'\[\?:[^\[\]]+\]', '', t)): fel.append(v + f': fel fragmentrad: {t[:40]}')
            for t in S['pass']:
                if t.startswith(('@r ', '@regi ')): fel.append(v + f': replik eller regi utanför remsa: {t[:40]}')
            rapport = [t for t in S['pass'] if not t.startswith(('@frag ', '@kvar '))]
            lost = [t for t in S['pass'] if t.startswith(('@frag ', '@kvar '))]
            if rapport and lost: fel.append(v + ': både rapport och lösa rader (@frag, @kvar)')
            if p['lucka'] and rapport: fel.append(v + ': lucka men ändå en rapport')
            if not rapport and not lost and not p['lucka']: fel.append(v + ': ingen rapport och ingen lucka')
        if p['lucka']:
            noter(p['lucka'], v)
            if not re.match(r'#F\d+ ', p['lucka']): fel.append(v + ': lucka utan fråga')
        for s in p['stycken']: noter(s, v)
        if len(p['titel']) > 45: fel.append(v + ': lång titel')
    for m in K['mellan']:
        v = 'mellan ' + m['datum']
        for t in m['text'].split('\n'):
            noter(t, v)
            if t.startswith('@r ') and not re.match(r'@r [A-ZÅÄÖ][a-zåäöé]+: \S', t): fel.append(v + f': fel replikrad: {t[:40]}')
            if t.startswith('@regi ') and '”' in re.sub(r'\[\?:[^\[\]]+\]', '', t): fel.append(v + ': citat i regirad, ska vara @r')
            if t.startswith('@') and not t.startswith(('@r ', '@regi ')): fel.append(v + f': okänt märke: {t[:20]}')
    if len({m['datum'] for m in K['mellan']}) != len(K['mellan']): fel.append('två mellanstycken samma dag')
    namn = set()
    for n in K['namn']:
        v = 'namn ' + n['namn']
        if n['typ'] not in TYPER: fel.append(v + ': typ')
        if n['namn'] in namn: fel.append(v + ': dubblett')
        namn.add(n['namn'])
        if n['spelare'] and not re.fullmatch(r'[a-z]+', n['spelare']): fel.append(v + ': spelare')
        for x in n['pass']:
            if x not in nr: fel.append(v + f': pass {x} finns inte')
        if len(n['stycken']) != 1: fel.append(v + ': ska ha ett stycke')
        for s in n['stycken']: noter(s, v)
    for f in K['fragor']:
        v = 'fråga ' + f['f']
        if f['till'] and not re.fullmatch(r'[a-z]+', f['till']): fel.append(v + ': till')
        if f['pass'] and f['pass'] not in nr: fel.append(v + ': pass')
        if f['namn'] and f['namn'] not in namn: fel.append(v + ': namn')
        if len(f['stycken']) != 1: fel.append(v + ': ska ha ett stycke')
        if re.search(r'[Vv]ad minns ni', f['stycken'][0] if f['stycken'] else ''): fel.append(v + ': "Vad minns ni"')
        if f['f'] not in anv and not f['tagg']: fel.append(v + ': används inte och saknar tagg')
    filer = [b['fil'] for x in K['pass'] + K['mellan'] + K['namn'] for b in x['bilder']]
    if bilddir:
        for f in set(filer):
            if not os.path.exists(os.path.join(bilddir, os.path.basename(f))): fel.append('bild saknas: ' + f)
    for k in ('id', 'system', 'spelledare', 'fran', 'till', 'period', 'spelare', 'text'):
        if k not in K['meta']: fel.append('huvud saknar @' + k)
    return fel


def q(s):
    return 'null' if s is None else "'" + str(s).replace("'", "''") + "'"


def sql1(K):
    M = K['meta']; kid = M['id']; o = ['begin;']
    info = {k: M[k] for k in ('bok', 'text', 'period', 'passnot', 'sl_text', 'spelare', 'sl_kallas') if k in M}
    o.append(f"update dbg.kampanj set system={q(M['system'])}, spelledare={q(M['spelledare'])}, fran={q(M['fran'])}, till={q(M['till'])}, info={q(json.dumps(info, ensure_ascii=False))}::jsonb where id={q(kid)};")
    for d in K['delar']:
        ps = [p['nr'] for p in K['pass'] if p['del'] == d['ordning']]
        o.append(f"insert into dbg.del(kampanj_id,ordning,namn,text,eget,fran,till) values({q(kid)},{d['ordning']},{q(d['namn'])},{q(d['text'])},{q(d['eget'])},{min(ps)},{max(ps)});")
    for p in K['pass']:
        o.append(f"insert into dbg.pass(kampanj_id,del_id,nummer,titel,spelat,rad,sakerhet) values({q(kid)},(select id from dbg.del where kampanj_id={q(kid)} and ordning={p['del']}),{p['nr']},{q(p['titel'])},{q(p['datum'])},{q(p['titel'])},{q(p['sakerhet'])});")
    for f in K['fragor']:
        pid = f"(select id from dbg.pass where kampanj_id={q(kid)} and nummer={f['pass']})" if f['pass'] else 'null'
        bak = f"❓ **{f['titel']}**\n{f['stycken'][0]}"
        o.append(f"insert into dbg.fraga(kampanj_id,pass_id,till,fraga,bakgrund,status) values({q(kid)},{pid},{q(f['till'])},{q(f['titel'])},{q(bak)},'oppen');")
    o.append('commit;')
    o.append(f"select id, fraga from dbg.fraga where kampanj_id={q(kid)} order by id;")
    return '\n'.join(o)


def byt(t, F):
    return re.sub(r'#(F\d+) ', lambda m: f"#{F[m[1]]} ", t)


def ordnade_namn(K):
    ut = []
    for typ in TYPER:
        l = [n for n in K['namn'] if n['typ'] == typ]
        if typ != 'rollfigur': l.sort(key=lambda n: min(n['pass']) if n['pass'] else 999)
        for i, n in enumerate(l, 1): ut.append((BAS[typ] + i, n))
    return ut


def sql2(K, F, underlag):
    kid = K['meta']['id']; o = ['begin;']
    pid = lambda nr: f"(select id from dbg.pass where kampanj_id={q(kid)} and nummer={nr})"
    for p in K['pass']:
        o.append(f"insert into dbg.kalla(kampanj_id,pass_id,typ,url,synlig) values({q(kid)},{pid(p['nr'])},'facebook',{q(p['url'])},'privat');")
        if p['lucka']: o.append(f"update dbg.pass set kallnot={q(byt(p['lucka'], F))} where id={pid(p['nr'])};")
        o.append(f"insert into dbg.version(pass_id,nr,status,skriven_av,underlag) values({pid(p['nr'])},1,'gallande','claude',{q(underlag)});")
        vid = f"(select id from dbg.version where pass_id={pid(p['nr'])} and nr=1)"
        kal = f"(select id from dbg.kalla where pass_id={pid(p['nr'])} and typ='facebook')"
        for i, s in enumerate(p['stycken'], 1):
            o.append(f"insert into dbg.innehall(version_id,ordning,typ,text,grund,kalla_id) values({vid},{i},'text',{q(byt(s, F))},'kalla',{kal});")
        for b in p['bilder']:
            o.append(f"insert into dbg.kalla(kampanj_id,pass_id,typ,fil,innehall,synlig) values({q(kid)},{pid(p['nr'])},'bild',{q(b['fil'])},{q(b['text'])},'ganget');")
    for m in K['mellan']:
        o.append(f"insert into dbg.ogonblick(kampanj_id,datum,text,ordning) values({q(kid)},{q(m['datum'])},{q(byt(m['text'], F))},0);")
        oid = f"(select id from dbg.ogonblick where kampanj_id={q(kid)} and pass_id is null and datum={q(m['datum'])})"
        for b in m['bilder']:
            o.append(f"insert into dbg.kalla(kampanj_id,typ,fil,innehall,synlig,ogonblick_id) values({q(kid)},'bild',{q(b['fil'])},{q(b['text'])},'ganget',{oid});")
    for ordn, n in ordnade_namn(K):
        andra = 'array[' + ','.join(q(a) for a in n['andra']) + ']::text[]'
        t = byt(n['stycken'][0], F)
        o.append(f"insert into dbg.namn(kampanj_id,typ,namn,rad,spelare,andra_namn,vad,text,ordning) values({q(kid)},{q(n['typ'])},{q(n['namn'])},{q(n['vad'])},{q(n['spelare'])},{andra},{q(n['vad'])},{q(t)},{ordn});")
        nid = f"(select id from dbg.namn where kampanj_id={q(kid)} and namn={q(n['namn'])})"
        for x in sorted(set(n['pass'])):
            o.append(f"insert into dbg.koppling(namn_id,pass_id) values({nid},{pid(x)});")
        for b in n['bilder']:
            o.append(f"insert into dbg.kalla(kampanj_id,typ,fil,innehall,synlig,namn_id) values({q(kid)},'bild',{q(b['fil'])},{q(b['text'])},'ganget',{nid});")
    for f in K['fragor']:
        if f['namn']:
            o.append(f"update dbg.fraga set namn_id=(select id from dbg.namn where kampanj_id={q(kid)} and namn={q(f['namn'])}) where id={F[f['f']]};")
    o.append('commit;')
    return '\n'.join(o)


def text(K, F):
    return {'pass': {str(p['nr']): [byt(s, F) for s in p['stycken']] for p in K['pass']},
            'not': {str(p['nr']): byt(p['lucka'], F) for p in K['pass'] if p['lucka']},
            'mellan': {m['datum']: byt(m['text'], F) for m in K['mellan']},
            'namn': {n['namn']: byt(n['stycken'][0], F) for n in K['namn']}}


if __name__ == '__main__':
    cmd, fil = sys.argv[1], sys.argv[2]
    K = parse(fil)
    if cmd == 'form':
        fel = form(K, sys.argv[3] if len(sys.argv) > 3 else None)
        print('\n'.join(fel))
        print(f"{len(K['delar'])} delar, {len(K['pass'])} pass, {len(K['mellan'])} mellan, {len(K['namn'])} namn, {len(K['fragor'])} frågor, {len(fel)} fel")
        sys.exit(1 if fel else 0)
    if cmd == 'sql1': print(sql1(K))
    if cmd == 'sql2': print(sql2(K, json.load(open(sys.argv[3])), sys.argv[4] if len(sys.argv) > 4 else '2026-12-24'))
    if cmd == 'text': print(json.dumps(text(K, json.load(open(sys.argv[3]))), ensure_ascii=False))
