// Kampanjsidan: läsa en hel kampanj och lägga till med plusknappen. Allt innehåll hämtas via /api/kampanj efter inloggning.
(() => {
  // Sidan körs på två ställen: på dbget.al efter vanlig inloggning, och inne i Discord (som Activity), där Discord intygar vem man är.
  // Inne i Discord laddas den av julkalenderns startsida (index.html), i samma dokument, när knappen gäller en kampanj.
  const BASE = ((document.currentScript && document.currentScript.src) || '').replace(/[^/]*$/, '');
  const DC = /\.discordsays\.com$/.test(location.hostname), APP = '1584311845135720662';
  const kampanj = document.body.dataset.kampanj || (/^[a-z0-9-]{1,40}$/.exec(new URLSearchParams(location.search).get('k') || '') || [])[0], app = document.getElementById('app');
  if (!DC && !document.body.dataset.kampanj) { location.replace('/' + (kampanj || 'runelords') + location.hash); return; }
  let sdk = null, sess = null;
  const GUILD = '1584151089983524887';
  // Ordningen (Rasmus, 2026-12-25): de tre första är sorterade på delarna och har delraden under flikarna. Fliken personer heter NPCs.
  const TABS = [['pass', 'Pass'], ['platser', 'Platser'], ['personer', 'NPCs'], ['figurer', 'Rollpersoner'], ['logg', 'Logg']];
  const MED_DELAR = ['pass', 'platser', 'personer'];
  const TAB_OF = { rollfigur: 'figurer', plats: 'platser', foremal: 'platser', bordet: 'platser', person: 'personer', grupp: 'personer' };
  let D = null, tab = 'pass', filt = 'allt', busy = false, sheet = null, light = null, toast = '', toastT = 0, note = null, linkRe = null, linkTo = null;
  const open = new Set();

  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v !== false && v != null && e.setAttribute(k, v === true ? '' : v);
    e.append(...kids.flat(Infinity).filter((k) => k != null && k !== false)); return e;
  };
  const svg = (d, size = 20, w = 1.7) => { const t = document.createElement('template'); t.innerHTML = `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`; return t.content.firstChild; };
  const I = {
    cam: '<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/>',
    img: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M4 17l5-4 4 3 3-2 4 3"/>',
    lnk: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    up: '<path d="M12 19V6M6.5 11.5L12 6l5.5 5.5"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    q: '<path d="M9 9.2a3 3 0 1 1 4.6 2.5c-1 .7-1.6 1.2-1.6 2.6"/><circle cx="12" cy="17.6" r=".7"/>',
    log: '<path d="M8 7h11M8 12h11M8 17h11"/><circle cx="4.5" cy="7" r=".6"/><circle cx="4.5" cy="12" r=".6"/><circle cx="4.5" cy="17" r=".6"/>',
  };
  const MSG = { utloggad: 'Du har loggats ut. Ladda om sidan och logga in igen.', discord: 'Discord godkände inte inloggningen. Stäng och öppna igen.', medlem: 'Arkivet är bara för dem som är med på DBG-servern.', stangt: 'Arkivet är under uppbyggnad och inte öppet för alla än.', saknas: 'Det gick inte att hitta. Ladda om sidan och försök igen.', bild: 'Bilden gick inte att spara. Prova en annan.', tomt: 'Skriv något eller välj en bild först.', manga: 'Det blev många tillägg i dag. Försök igen i morgon.' };
  // Inne i Discord nås bilderna bara genom samma väg som resten, så länkarna skrivs om dit.
  async function svar(r) {
    const text = (await r.text()).replace(/https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/sign\/([^"?]+)\?token=([^"&]+)/g, (m, fil, token) => (DC ? `/api/dbg-ingang?bild=${fil}&token=${token}` : m));
    try { return JSON.parse(text); } catch { return {}; }
  }
  async function api(o) {
    const body = JSON.stringify({ kampanj, ...o }), post = (url, b) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: b });
    const r = DC ? await post('/api/dbg-ingang', JSON.stringify({ vad: 'kampanj', s: sess, body })) : await post('/api/kampanj', body);
    const j = await svar(r);
    if (!r.ok) throw new Error(MSG[j.fel] || 'Något gick fel. Försök igen om en stund.');
    return j;
  }
  const day = (s, o) => new Date(String(s).length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('sv-SE', o || { day: 'numeric', month: 'long', year: 'numeric' });
  const key = (typ, id) => typ + ':' + (id ?? '');
  const quiet = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- data ----
  function prep() {
    D.passAv = new Map(D.pass.map((p) => [p.id, p])); D.passNr = new Map(D.pass.filter((p) => p.nr).map((p) => [p.nr, p]));
    D.namnAv = new Map(D.namn.map((n) => [n.id, n])); D.delAv = new Map(D.delar.map((d) => [d.id, d])); D.fragaAv = new Map((D.fragor.lista || []).map((q) => [q.id, q]));
    // Ett pass utan nummer efter det sista numrerade är epilogen, också när det hör till den sista delen (Runelords).
    D.sistaNr = D.pass.reduce((m, p) => (p.nr && p.datum > m ? p.datum : m), ''); D.epilog = D.pass.some((p) => !p.nr && p.datum > D.sistaNr);
    // Det som ligger före första passet är prologen, det som ligger efter det sista hör till epilogen (Rasmus, 2026-12-25).
    const datum = D.pass.map((p) => p.datum).sort();
    D.forsta = datum[0] || '9999'; D.sista = datum[datum.length - 1] || '9999';
    D.prolog = D.mellan.some((m) => m.datum < D.forsta); D.epilog = D.epilog || D.mellan.some((m) => m.datum > D.sista);
    D.vid = new Map(); D.ovikt = new Set();
    for (const t of D.tillagt) { const k = key(t.hem.typ, t.hem.id); if (t.status === 'invavt' && t.url && /^rollformulär/i.test(t.text || '')) continue; // syns redan hos figuren
      if ((t.text || '').startsWith(OVIKT)) { D.ovikt.add(nkey(t.text.slice(OVIKT.length), k)); continue; } D.vid.set(k, [...(D.vid.get(k) || []), t]); }
    linkTo = new Map(); const words = [];
    for (const n of D.namn) {
      if (!['rollfigur', 'plats', 'person'].includes(n.typ) || /^[”"]/.test(n.namn)) continue;
      for (const w of [n.namn, ...(n.andra || [])]) if (w.length > 2 && !linkTo.has(w)) { linkTo.set(w, n.id); words.push(w); }
    }
    words.sort((a, b) => b.length - a.length);
    linkRe = words.length ? new RegExp('(?<![\\p{L}\\p{N}])(' + words.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(s?)(?![\\p{L}\\p{N}])', 'gu') : null;
  }
  // Namn i texten blir länkar till rätt flik. Varje namn länkas en gång per stycke.
  function rich(t, self) {
    if (!linkRe || !t) return [t];
    const out = [], seen = new Set(); let last = 0; linkRe.lastIndex = 0;
    for (let m; (m = linkRe.exec(t));) {
      const id = linkTo.get(m[1]);
      if (id === self || seen.has(id)) continue;
      seen.add(id); out.push(t.slice(last, m.index), h('button', { class: 'nm', type: 'button', onclick: () => go(TAB_OF[D.namnAv.get(id).typ], 'namn', id) }, m[0])); last = m.index + m[0].length;
    }
    out.push(t.slice(last)); return out;
  }
  // Osäkerhet: [?:förklaring] efter en fras blir ett litet upphöjt frågetecken. Tryck visar förklaringen.
  // En not som börjar med #12 hör ihop med fråga 12 i Discord-tråden.
  const OVIKT = '[inte viktigt] '; // sparas så i databasen; på sidan heter valet "Ser ok ut"
  const parseNote = (n) => { const m = /^#(\d+) /.exec(n); return m ? { id: Number(m[1]), text: n.slice(m[0].length) } : { text: n }; };
  // En fråga kan ligga som ett meddelande på kampanjens plats, eller vara ett eget inlägg i kampanjens forum (då har den en egen trad).
  const discord = (q) => `https://discord.com/channels/${GUILD}/${q.trad || D.fragor.trad}/${q.mid}`;
  const nkey = (n, mal) => (mal || '') + '|' + n;
  // Två sorter (Rasmus, 2026-12-24): ett litet frågetecken är en detalj som går att korrigera eller bekräfta på sidan.
  // Finns det en fråga om saken i forumet visas forumets pratbubblor i stället, eftersom trycket då leder till ett samtal.
  const BUBBLOR = '<path d="M4 5h11v8H9l-3 3v-3H4z"/><path d="M17 9h3v8h-2v3l-3-3h-5"/>';
  const iForum = (n) => { const o = parseNote(n), q = o.id && D.fragaAv.get(o.id); return !!(q && q.mid); };
  const qm = (n, mal) => h('button', { class: 'qm' + (iForum(n) ? ' prat' : ''), type: 'button', 'aria-label': (iForum(n) ? 'Fråga i forumet. ' : 'Osäkert. ') + parseNote(n).text, 'aria-expanded': note && note.k === nkey(n, mal) ? 'true' : 'false', onclick: (e) => { e.stopPropagation(); note = note && note.k === nkey(n, mal) ? null : { k: nkey(n, mal), n, mal }; draw(); } }, iForum(n) ? svg(BUBBLOR, 13, 2.2) : '?');
  // Raden som kommer upp. Man kan alltid lägga till något där. Ett litet frågetecken utan fråga i Discord kan också tas bort som oviktigt.
  function noteView() {
    const o = parseNote(note.n), q = o.id && D.fragaAv.get(o.id), mal = note.mal;
    return h('div', { class: 'note', role: 'status', onclick: (e) => { if (!e.target.closest('a, button')) { note = null; draw(); } } }, h('b', {}, q && q.mid ? [svg(BUBBLOR, 15, 2.2), ' '] : '? '), o.text,
      // Vid pratbubblor finns bara en väg: till frågans inlägg i forumet (Rasmus, 2026-12-25). Korrigera och Ser ok ut hör till de små frågetecknen.
      q && q.mid && D.fragor.trad && h('a', { class: 'tillforum', href: discord(q), target: '_blank', rel: 'noopener noreferrer' }, svg(BUBBLOR, 15, 2.2), h('span', {}, kampanj), ' · Gå till forumet ›'),
      mal && !(q && q.mid) && h('div', { class: 'val' },
        h('button', { type: 'button', onclick: () => { note = null; openSheetFor(mal); } }, 'Korrigera'),
        !q && h('button', { type: 'button', disabled: busy, onclick: () => dismiss(mal, o.text) }, 'Ser ok ut')));
  }
  async function dismiss(mal, text) {
    if (busy) return; const [typ, id] = mal.split(':'); busy = true; draw();
    try { D = await api({ action: 'lagg_till', mal: { typ, id: Number(id) }, text: OVIKT + text }); prep(); note = null; say('Frågetecknet är borta. Det går att ångra i loggen.'); } catch (e) { say(e.message); }
    busy = false; draw();
  }
  const marked = (t, self, mal, ren) => String(t || '').split(/\[\?:([^\]]*)\]/g).map((x, i) => (i % 2 ? (D.ovikt.has(nkey(parseNote(x).text, mal)) ? null : qm(x, mal)) : ren ? x.replace(/\\"/g, '"') : rich(x.replace(/\\"/g, '"'), self)));
  const linkify = (t) => t.split(/(https?:\/\/[^\s]+)/g).map((s, i) => (i % 2 ? h('a', { href: s, target: '_blank', rel: 'noopener noreferrer' }, s) : s));

  // ---- navigering ----
  function go(t, typ, id) {
    const byt = t !== tab, steg = byt || !!typ;
    // Platsen man lämnar sparas i historiken, så att bakåt går tillbaka dit och inte till sidans topp.
    if (steg) { try { history.replaceState({ y: scrollY }, ''); } catch { /* ok */ } }
    tab = t; draw();
    requestAnimationFrame(() => {
      const e = typ ? document.getElementById('m-' + typ + '-' + id) : null;
      if (!e) { scrollTo(0, 0); return; }
      e.scrollIntoView({ block: 'start', behavior: quiet() ? 'auto' : 'smooth' });
      e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit');
    });
    try { history[steg ? 'pushState' : 'replaceState'](null, '', '#' + t); } catch { /* ok */ }
  }
  const passChips = (nrs) => nrs && nrs.length ? h('div', { class: 'chips', role: 'group', 'aria-label': 'Pass' }, nrs.map((nr) => { const p = D.passNr.get(nr); return p && h('button', { class: 'chip', type: 'button', 'aria-label': 'Pass ' + nr, onclick: () => go('pass', 'pass', p.id) }, nr); })) : null;
  const pics = (list) => list && list.length ? h('div', { class: 'pics' }, list.filter((b) => b.url).map((b) => h('button', { class: 'pic', type: 'button', 'aria-label': 'Visa bilden' + (b.text ? ': ' + b.text : ''), onclick: () => { light = b; draw(); } }, h('img', { src: b.url, alt: b.text || '', loading: 'lazy' })))) : null;

  // Rollformulär: små bilder uppe till höger hos figuren, märkta med vilket pass de är från. Bildens text börjar med "Rollformulär · " (Rasmus, 2026-12-31).
  const FORM = 'Rollformulär · ', arForm = (b) => (b.text || '').startsWith(FORM);
  const formular = (n) => {
    const list = (n.bilder || []).filter((b) => b.url && arForm(b)); if (!list.length) return null;
    return h('div', { class: 'formular' + (list.length > 1 ? ' flera' : '') }, list.map((b) => h('button', { class: 'form', type: 'button', 'aria-label': `Visa rollformuläret för ${n.namn}, ${b.text.slice(FORM.length)}`, onclick: () => { light = { url: b.url, text: n.namn + ' · ' + b.text.slice(FORM.length), stor: true }; draw(); } },
      h('img', { src: b.url, alt: '', loading: 'lazy' }), h('span', {}, b.text.slice(FORM.length)))));
  };

  // ---- tillagt ----
  const hemText = (t) => t.hem.typ === 'pass' ? (() => { const p = D.passAv.get(t.hem.id); return p ? (p.nr ? `Pass ${p.nr} · ` : '') + p.titel : 'Ett pass'; })() : t.hem.typ === 'namn' ? (D.namnAv.get(t.hem.id)?.namn || 'Ett namn') : 'Inget särskilt';
  const addItem = (t, where) => h('li', {},
    t.text && (t.text.startsWith(OVIKT) ? h('p', {}, 'Sa att det här ser ok ut: ', h('i', {}, t.text.slice(OVIKT.length))) : h('p', {}, linkify(t.text))),
    t.url && h('img', { src: t.url, alt: t.text ? '' : 'Bild från ' + t.vem, loading: 'lazy' }),
    h('div', { class: 'by' }, t.vem, ' · ', day(t.nar, { day: 'numeric', month: 'long' }), t.status === 'invavt' && ' · infört i arkivet',
      where && [' · ', t.hem.typ === 'kampanj' ? hemText(t) : h('button', { class: 'hem', type: 'button', onclick: () => (t.hem.typ === 'pass' ? go('pass', 'pass', t.hem.id) : go(TAB_OF[D.namnAv.get(t.hem.id)?.typ] || 'platser', 'namn', t.hem.id)) }, hemText(t))],
      t.mitt && t.status === 'nytt' && h('button', { type: 'button', disabled: busy, onclick: () => remove(t.id) }, (t.text || '').startsWith(OVIKT) ? 'Ångra' : 'Ta bort')));
  function adds(typ, id) {
    const list = D.vid.get(key(typ, id)); if (!list) return null;
    const k = key(typ, id), on = open.has(k), who = [...new Set(list.map((t) => t.vem))].join(', ');
    return [h('button', { class: 'more', type: 'button', 'aria-expanded': String(on), onclick: () => { on ? open.delete(k) : open.add(k); draw(); } }, `${list.length} ${list.length === 1 ? 'tillagd' : 'tillagda'} · ${who} ${on ? '‹' : '›'}`),
      on && h('ul', { class: 'adds' }, list.map((t) => addItem(t)))];
  }
  async function remove(id) {
    if (busy) return; busy = true; draw();
    try { D = await api({ action: 'ta_bort', bidrag: id }); prep(); say('Borttaget.'); } catch (e) { say(e.message); }
    busy = false; draw();
  }
  function say(t) { toast = t; clearTimeout(toastT); toastT = setTimeout(() => { toast = ''; draw(); }, 3500); }

  // ---- flikarna ----
  function passCard(p) {
    // En lucka i kvällen visas som ett frågetecken vid passnumret, inte i texten.
    const q = p.not ? qm(p.not, 'pass:' + p.id) : null;
    // Prov (30 december 2026): rader som börjar med @ delar kvällen i tre: inför, passet och efteråt. Äldre texter har inga sådana rader och ritas som förut.
    const rows = p.text || [];
    if (rows.some((t) => /^@(infor|efter|r |regi |av |frag |kvar )/.test(t))) {
      const mal = 'pass:' + p.id, S = { infor: [], pass: [], efter: [] }; let sec = 'pass';
      for (const t of rows) {
        if (t === '@infor' || t === '@efter') { sec = t.slice(1); continue; }
        if (sec === 'infor' && !/^@(r|regi) /.test(t)) sec = 'pass';
        S[sec].push(t);
      }
      const remsa = (lab, list, cls) => {
        if (!list.length) return null; const out = []; let dl = null;
        for (const t of list) {
          const m = /^@r ([^:]+): ([\s\S]*)$/.exec(t);
          if (m) { if (!dl) { dl = h('dl', { class: 'manus' }); out.push(dl); } dl.append(h('dt', {}, m[1]), h('dd', { class: /^[^A-Za-zÅÄÖåäö0-9\s]{1,3}$/.test(m[2]) && 'sign' }, marked(m[2], null, mal, true))); }
          else { dl = null; out.push(h('p', { class: 'regi' }, marked(t.replace(/^@regi /, ''), null, mal, true))); }
        }
        return h('div', { class: 'snack' + (cls ? ' ' + cls : '') }, h('div', { class: 'lab' }, lab), out);
      };
      const kropp = S.pass.map((t) => (t.startsWith('@av ') ? h('div', { class: 'av' }, t.slice(4)) : t.startsWith('@frag ') ? h('p', { class: 'frag' }, marked(t.slice(6), null, mal)) : t.startsWith('@kvar ') ? h('p', { class: 'kvar' }, marked(t.slice(6), null, mal)) : h('p', { class: 'txt ber' }, marked(t, null, mal))));
      const tom = !S.pass.some((t) => !/^@(frag|kvar) /.test(t));
      return [remsa('Inför · ' + day(p.datum, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), S.infor),
        h('article', { class: 'card tre' + (tom ? ' thin tom' : ''), id: 'm-pass-' + p.id, 'data-mal': mal, 'data-label': (p.nr ? `Pass ${p.nr} · ` : '') + (tom ? day(p.datum) : p.titel) },
          h('div', { class: 'meta' }, p.nr ? [`Pass ${p.nr}`, p.nr && q, ' · '] : '', day(p.datum), !p.nr && q),
          !tom && h('h3', { class: 'ttl' }, p.titel),
          tom && h('p', { class: 'inget' }, S.pass.length ? 'Ingen skrev om kvällen. Det här finns kvar:' : D.kampanj.pagar ? 'Inget är inlagt än.' : 'Ingen skrev om kvällen.'),
          kropp, pics(p.bilder), adds('pass', p.id)),
        remsa('Efteråt', S.efter, 'efter')];
    }
    return h('article', { class: 'card', id: 'm-pass-' + p.id, 'data-mal': 'pass:' + p.id, 'data-label': (p.nr ? `Pass ${p.nr} · ` : '') + p.titel },
      h('div', { class: 'meta' }, p.nr ? [`Pass ${p.nr}`, p.nr && q, ' · '] : '', day(p.datum), !p.nr && q),
      h('h3', { class: 'ttl' }, p.titel),
      (p.text || []).map((t) => h('p', { class: 'txt' }, marked(t, null, 'pass:' + p.id))),
      (p.citat || []).map((c) => h('p', { class: 'q' }, c)),
      pics(p.bilder), adds('pass', p.id));
  }
  const sec = (rubrik, under) => [h('h2', { class: 'sec' }, rubrik), under && h('p', { class: 'sub' }, under)];
  const hopp = (id) => document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: quiet() ? 'auto' : 'smooth' });
  function tabPass() {
    // Ingen rubrik och ingen sammanfattning av kampanjen här: den berättar slutet. Texten ligger kvar i databasen (kampanj.info.text).
    const out = [], rubrik = (id, namn) => h('h2', { class: 'grp', id, 'data-del': id }, namn);
    // Passen och det som sades mellan dem, i tidsordning.
    const items = [...D.pass.map((p) => ({ d: p.datum, o: 0, p })), ...D.mellan.map((m) => ({ d: m.datum, o: 1, m }))].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.o - b.o));
    let del = null, epi = false;
    const epilog = () => { if (!epi) { epi = true; out.push(rubrik('del-epilog', 'Epilog')); } };
    if (D.prolog) out.push(rubrik('del-prolog', 'Prolog'));
    for (const it of items) {
      if (it.m) { if (it.d > D.sista) epilog(); out.push(between(it.m)); continue; }
      // Ett pass utan del mitt i kampanjen ligger kvar i den del det hamnar i.
      if (!it.p.nr && it.p.datum > D.sistaNr) epilog();
      else if (it.p.del != null && it.p.del !== del) {
        del = it.p.del; const d = D.delAv.get(del);
        if (d) out.push(h('h2', { class: 'grp', id: 'del-' + d.id, 'data-del': 'del-' + d.id }, d.namn === D.kampanj.namn ? `Del ${d.ordning}` : `Del ${d.ordning} · ${d.namn}`), h('p', { class: 'sub', style: 'margin-top:2px' }, [d.text, d.eget, d.fran && `pass ${d.fran}–${d.till}`].filter(Boolean).join(' · ')));
      }
      out.push(passCard(it.p));
    }
    return out;
  }
  // Ett stycke mellan passen. Har det rader med märken (30 december 2026) ritas det som en remsa, som inför och efteråt.
  const between = (m) => {
    const rows = String(m.text || '').split('\n');
    if (!rows.some((t) => /^@(r|regi) /.test(t))) return h('div', { class: 'mellan' }, h('div', { class: 'meta' }, day(m.datum)), h('p', {}, marked(m.text)), pics(m.bilder));
    const out = []; let dl = null;
    for (const t of rows) {
      const r = /^@r ([^:]+): ([\s\S]*)$/.exec(t);
      if (r) { if (!dl) { dl = h('dl', { class: 'manus' }); out.push(dl); } dl.append(h('dt', {}, r[1]), h('dd', { class: /^[^A-Za-zÅÄÖåäö0-9\s]{1,3}$/.test(r[2]) && 'sign' }, marked(r[2], null, undefined, true))); }
      else { dl = null; out.push(t.startsWith('@regi ') ? h('p', { class: 'regi' }, marked(t.slice(6), null, undefined, true)) : h('p', { class: 'cit' }, marked(t, null, undefined, true))); }
    }
    return h('div', { class: 'snack fri' }, h('div', { class: 'lab' }, (m.datum < D.forsta || m.datum > D.sista ? '' : 'Mellan passen · ') + day(m.datum, { day: 'numeric', month: 'long', year: 'numeric' })), out, pics(m.bilder));
  };
  function tabFigurer() {
    const k = D.kampanj;
    return [sec('Rollpersoner', 'Figurerna och de som spelade dem. Tryck på ett passnummer för att läsa kvällen.'),
      D.namn.filter((n) => n.typ === 'rollfigur').map((n) => h('article', { class: 'card figur', id: 'm-namn-' + n.id, 'data-mal': 'namn:' + n.id, 'data-label': n.namn }, formular(n),
        h('div', { class: 'meta' }, [n.spelare, n.vad].filter(Boolean).join(' · ')), h('h3', { class: 'ttl' }, n.namn), h('p', { class: 'txt' }, marked(n.text, n.id, 'namn:' + n.id)), pics((n.bilder || []).filter((b) => !arForm(b))), passChips(n.pass), adds('namn', n.id))),
      h('h2', { class: 'grp' }, 'Bakom skärmen'),
      h('article', { class: 'card' }, h('div', { class: 'meta' }, 'Spelledare'), h('h3', { class: 'ttl' }, k.sl + (k.sl_kallas ? `, ”${k.sl_kallas}”` : '')), k.sl_text && h('p', { class: 'txt' }, k.sl_text))];
  }
  const nameRow = (n) => h('div', { class: 'row', id: 'm-namn-' + n.id, 'data-mal': 'namn:' + n.id, 'data-label': n.namn }, h('b', {}, n.namn), h('p', { class: 'txt' }, marked(n.text, n.id, 'namn:' + n.id)), pics(n.bilder), passChips(n.pass), adds('namn', n.id));
  function byDel(list, rest) {
    const out = []; let cur;
    for (const n of list) {
      const first = n.pass && n.pass.length ? Math.min(...n.pass) : null, d = first ? D.delar.find((x) => x.fran <= first && first <= x.till) : null, id = d ? d.id : 0;
      if (id !== cur) { cur = id; out.push(h('h2', { class: 'grp', id: d ? 'del-' + d.id : null, 'data-del': d ? 'del-' + d.id : '' }, d ? d.namn === D.kampanj.namn ? `Del ${d.ordning}` : `Del ${d.ordning} · ${d.namn}` : rest)); }
      out.push(nameRow(n));
    }
    return out;
  }
  const antal = (typ) => D.namn.filter((n) => n.typ === typ).length;
  // En kampanj som just har börjat läggas in har inga platser eller NPCs än. Då visas en rad i stället för tomma rubriker.
  const tomFlik = (rubrik) => [sec(rubrik), h('p', { class: 'txt', style: 'margin-top:14px' }, 'Inget är inlagt än. Tryck på plus för att lägga till.')];
  const tabPlatser = () => !(antal('plats') + antal('foremal') + antal('bordet')) ? tomFlik('Platser') : [sec('Platser', antal('plats') + ' platser, i den ordning ni kom dit'), byDel(D.namn.filter((n) => n.typ === 'plats'), 'Utan känt pass'),
    h('h2', { class: 'grp', 'data-del': '' }, 'Föremål'), D.namn.filter((n) => n.typ === 'foremal').map(nameRow),
    h('h2', { class: 'grp', 'data-del': '' }, 'Vid bordet'), h('p', { class: 'sub', style: 'margin-top:2px' }, 'Det som hörde till kvällarna på riktigt.'), D.namn.filter((n) => n.typ === 'bordet').map(nameRow)];
  const tabPersoner = () => !(antal('person') + antal('grupp')) ? tomFlik('NPCs') : [sec('NPCs', antal('person') + ' vänner, bybor, gåtor och motståndare, i den ordning de dök upp'), byDel(D.namn.filter((n) => n.typ === 'person'), 'Utan känt pass'),
    antal('grupp') ? [h('h2', { class: 'grp', 'data-del': '' }, 'Grupper'), D.namn.filter((n) => n.typ === 'grupp').map(nameRow)] : null];
  // Loggen visar bara förändringar i arkivet (Rasmus, 2026-12-25): det någon har lagt till, och texter som har skrivits om.
  // Samtalet förs i forumet och syns inte här; överst finns en länk dit.
  const sammaDag = (a, b) => a.toLocaleDateString('sv-SE') === b.toLocaleDateString('sv-SE');
  function dagNamn(s) {
    const a = new Date(s), nu = new Date(), igar = new Date(nu); igar.setDate(nu.getDate() - 1);
    return (sammaDag(a, nu) ? 'I dag · ' : sammaDag(a, igar) ? 'I går · ' : '') + a.toLocaleDateString('sv-SE', a.getFullYear() === nu.getFullYear() ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
  }
  const klocka = (s) => new Date(s).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }).replace(':', '.');
  const tillHem = (t) => (t.hem.typ === 'pass' ? go('pass', 'pass', t.hem.id) : go(TAB_OF[D.namnAv.get(t.hem.id)?.typ] || 'platser', 'namn', t.hem.id));
  function loggRad(e) {
    if (e.a) {
      const ps = e.a.pass.map((id) => D.passAv.get(id)).filter(Boolean), k = 'andrat:' + e.nar, on = open.has(k);
      return h('li', {}, h('span', { class: 'li' }, svg('<path d="M4 20h4L19 9l-4-4L4 16v4z"/>', 16, 2)),
        h('div', { class: 'vad' }, ps.length === 1 ? ['Texten ändrad', h('button', { class: 'hem', type: 'button', onclick: () => go('pass', 'pass', ps[0].id) }, hemText({ hem: { typ: 'pass', id: ps[0].id } }) + ' ›')]
          : [`Texten ändrad i ${ps.length} pass`, h('button', { class: 'hem', type: 'button', 'aria-expanded': String(on), onclick: () => { on ? open.delete(k) : open.add(k); draw(); } }, on ? 'Dölj passen ‹' : 'Visa passen ›'),
            on && h('div', { class: 'chips', role: 'group', 'aria-label': 'Pass' }, ps.map((p) => h('button', { class: 'chip', type: 'button', 'aria-label': (p.nr ? 'Pass ' + p.nr + ' · ' : '') + p.titel, onclick: () => go('pass', 'pass', p.id) }, p.nr || p.titel)))]),
        h('time', { datetime: e.nar }, klocka(e.nar)));
    }
    const t = e.t, ok = (t.text || '').startsWith(OVIKT);
    return h('li', {}, h('span', { class: 'li' }, svg(ok ? '<path d="M5 12l5 5 9-10"/>' : I.plus, 16, 2)),
      h('div', { class: 'vad' }, h('b', {}, t.vem), ok ? [' sa att det här ser ok ut: ', h('i', {}, t.text.slice(OVIKT.length))] : ' lade till' + (t.url && !t.text ? ' en bild' : ''), t.status === 'invavt' && ' · infört i arkivet',
        !ok && t.text && h('p', {}, linkify(t.text)), t.url && h('img', { src: t.url, alt: t.text ? '' : 'Bild från ' + t.vem, loading: 'lazy' }),
        t.hem.typ === 'kampanj' ? h('span', { class: 'hem' }, 'Inget särskilt') : h('button', { class: 'hem', type: 'button', onclick: () => tillHem(t) }, hemText(t) + ' ›'),
        t.mitt && t.status === 'nytt' && h('button', { class: 'gor', type: 'button', disabled: busy, onclick: () => remove(t.id) }, ok ? 'Ångra' : 'Ta bort')),
      h('time', { datetime: e.nar }, klocka(e.nar)));
  }
  function tabLogg() {
    seen(true); const f = D.fragor;
    const alla = [...D.tillagt.map((t) => ({ nar: t.nar, typ: 'tillagt', t })), ...(D.andrat || []).map((a) => ({ nar: a.nar, typ: 'andrat', a }))].sort((x, y) => new Date(y.nar) - new Date(x.nar));
    const tva = alla.some((e) => e.t) && alla.some((e) => e.a), vis = alla.filter((e) => !tva || filt === 'allt' || e.typ === filt), out = [];
    let dag = null, ul = null;
    for (const e of vis) { const d = new Date(e.nar).toLocaleDateString('sv-SE'); if (d !== dag) { dag = d; ul = h('ul', { class: 'logg' }); out.push(h('h3', { class: 'dag' }, dagNamn(e.nar)), ul); } ul.append(loggRad(e)); }
    return [sec('Logg', 'Det som har ändrats i arkivet, senaste först'),
      f.trad && h('a', { class: 'forumk', href: `https://discord.com/channels/${GUILD}/${f.trad}`, target: '_blank', rel: 'noopener noreferrer' }, svg(BUBBLOR, 22, 2), h('span', {}, h('b', {}, kampanj + ' i Discord'), h('i', {}, 'Alla tillägg och diskussioner')), svg('<path d="M9 6l6 6-6 6"/>', 18, 2)),
      tva && h('div', { class: 'filt', role: 'group', 'aria-label': 'Visa' }, [['allt', 'Allt'], ['tillagt', 'Tillagt'], ['andrat', 'Ändrad text']].map(([id, namn]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(filt === id), onclick: () => { filt = id; draw(); } }, namn))),
      out.length ? out : h('p', { class: 'txt', style: 'margin-top:14px' }, 'Inget har ändrats än. Plusknappen finns alltid nere i hörnet: en kommentar, en bild eller en länk, vid det du läser eller utan något särskilt hem.')];
  }
  // Punkten på loggfliken: något har lagts till sedan man tittade där sist. Sparas bara i den här webbläsaren.
  function seen(mark) {
    const id = D.tillagt.reduce((m, t) => Math.max(m, t.id), 0), nar = ((D.andrat || [])[0] || {}).nar || '';
    try {
      const k = 'dbg-logg-' + kampanj; if (mark) localStorage.setItem(k, id + '|' + nar);
      const [i, n] = (localStorage.getItem(k) || '0|').split('|'); return Number(i) >= id && (!nar || (n && new Date(n) >= new Date(nar)));
    } catch { return true; }
  }

  // ---- plusknappen ----
  function openSheet() {
    // Det som syns på skärmen just nu, närmast mitten först.
    const mid = innerHeight / 2, c = [];
    if (tab !== 'logg') for (const e of document.querySelectorAll('[data-mal]')) {
      const r = e.getBoundingClientRect(); if (r.bottom < 70 || r.top > innerHeight - 40) continue;
      c.push({ mal: e.dataset.mal, label: e.dataset.label, dist: r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)), top: r.top });
    }
    const near = [...c].sort((a, b) => a.dist - b.dist).slice(0, 4), pick = near[0]?.mal || 'kampanj:';
    sheet = { opts: near.sort((a, b) => a.top - b.top), mal: pick, text: '', shot: null, note: '' };
    hem = { y: scrollY }; draw(); document.getElementById('nytt')?.focus({ preventScroll: true });
  }
  function openSheetFor(mal) {
    const [typ, id] = mal.split(':'), label = hemText({ hem: { typ, id: Number(id) } });
    sheet = { opts: [{ mal, label }], mal, text: '', shot: null, note: '' }; hem = { y: scrollY }; draw(); document.getElementById('nytt')?.focus({ preventScroll: true });
  }
  // Sidan ska stå där den stod när rutan öppnades. På iPhone flyttar tangentbordet sidan medan rutan är öppen.
  let hem = null;
  function closeSheet() {
    const y = hem && hem.y; hem = null; sheet = null; document.activeElement?.blur?.(); draw();
    tillbaka(y);
    document.querySelector('.fab')?.focus({ preventScroll: true });
  }
  function tillbaka(y) {
    if (y == null) return; let rort = false; const r = () => { rort = true; };
    addEventListener('touchstart', r, { once: true, passive: true }); addEventListener('wheel', r, { once: true, passive: true });
    scrollTo(0, y); requestAnimationFrame(() => scrollTo(0, y)); setTimeout(() => { if (!rort) scrollTo(0, y); }, 350);
  }
  async function pickFile(f) {
    if (!f || !sheet) return;
    try {
      const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas');
      c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
      sheet.shot = c.toDataURL('image/jpeg', 0.82); sheet.note = '';
    } catch { sheet.note = MSG.bild; }
    draw();
  }
  async function send() {
    if (busy || !sheet) return;
    if (!sheet.text.trim() && !sheet.shot) { sheet.note = MSG.tomt; draw(); return; }
    const [typ, id] = sheet.mal.split(':');
    busy = true; sheet.note = ''; draw();
    try {
      D = await api({ action: 'lagg_till', mal: { typ, id: id ? Number(id) : null }, text: sheet.text, bild: sheet.shot && sheet.shot.split(',')[1] }); prep();
      if (typ !== 'kampanj') open.add(key(typ, Number(id)));
      sheet = null; say(typ === 'kampanj' ? 'Tillagt. Det ligger i loggen.' : 'Tillagt.');
    } catch (e) { sheet.note = e.message; }
    busy = false; draw(); if (!sheet) { const y = hem && hem.y; hem = null; document.activeElement?.blur?.(); tillbaka(y); }
  }
  function sheetView() {
    const s = sheet, alla = [...s.opts, { mal: 'kampanj:', label: 'Inget särskilt' }], nu = alla.find((o) => o.mal === s.mal), opt = (mal, label) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: 'hem', checked: s.mal === mal, onchange: () => { s.mal = mal; } }), label);
    return [h('div', { class: 'scrim', onclick: closeSheet }),
      h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Lägg till' },
        h('div', { class: 'bar0' }, h('div', { class: 'meta' }, 'Lägg till'), h('button', { class: 'ic', type: 'button', 'aria-label': 'Stäng', onclick: closeSheet }, svg(I.x))),
        // Det förvalda stället visas på en rad, så att skrivfältet får plats ovanför tangentbordet. Hela listan kommer fram med Ändra.
        s.byt || !nu ? h('fieldset', {}, h('legend', { class: 'sub', style: 'margin:0 0 2px' }, 'Hör till'), alla.map((o) => opt(o.mal, o.label)))
          : h('div', { class: 'hem1' }, h('span', { class: 'sub' }, 'Hör till'), h('b', {}, nu.label), h('button', { type: 'button', onclick: () => { s.byt = true; draw(); } }, 'Ändra')),
        h('div', { class: 'box' },
          h('textarea', { id: 'nytt', rows: 3, maxlength: 4000, 'aria-label': 'Lägg till en kommentar, en bild eller en länk', placeholder: 'Lägg till en kommentar, en bild eller en länk', oninput: (e) => { s.text = e.target.value; } }),
          s.shot && h('div', { class: 'prev' }, h('img', { src: s.shot, alt: 'Vald bild' }), h('button', { type: 'button', 'aria-label': 'Ta bort bilden', onclick: () => { s.shot = null; draw(); } }, '×')),
          h('div', { class: 'bar' },
            h('input', { type: 'file', id: 'kamera', accept: 'image/*', capture: 'environment', onchange: (e) => pickFile(e.target.files[0]) }), h('label', { class: 'ic', for: 'kamera', 'aria-label': 'Ta en bild' }, svg(I.cam)),
            h('input', { type: 'file', id: 'fil', accept: 'image/*', onchange: (e) => pickFile(e.target.files[0]) }), h('label', { class: 'ic', for: 'fil', 'aria-label': 'Välj en bild' }, svg(I.img)),
            h('button', { class: 'ic', type: 'button', 'aria-label': 'Lägg in en länk', onclick: () => { const t = document.getElementById('nytt'); const add = (s.text && !/\s$/.test(s.text) ? ' ' : '') + 'https://'; s.text += add; t.value = s.text; t.focus(); t.setSelectionRange(s.text.length, s.text.length); } }, svg(I.lnk)),
            h('button', { class: 'ic send', type: 'button', 'aria-label': 'Lägg till', disabled: busy, onclick: send }, h('span', {}, svg(I.up, 20, 2))))),
        // Egen klass: 'note' är rutan vid frågetecknen, och den låg förut som en mörk tom ruta över skrivfältet.
        (s.note || busy) && h('p', { class: 'fel', role: 'status' }, s.note || 'Sparar …'),
        h('p', { class: 'sub', style: 'margin-top:0' }, 'Det sparas som du skrev det, med ditt namn. Texten i arkivet ändras inte.'))];
  }

  // ---- första gången ----
  // En kort ruta som visar plusknappen och hur man tar bort det man lagt till (Rasmus, 2026-12-24). Visas en gång per webbläsare
  // och går att ta fram igen från sidfoten.
  let intro = false; try { intro = !localStorage.getItem('dbg-intro'); } catch { /* utan lagring visas den inte */ }
  function closeIntro() { intro = false; try { localStorage.setItem('dbg-intro', '1'); } catch { /* ok */ } draw(); }
  function introView() {
    // Forumets namn med Discords symbol för en forumkanal (pratbubblor), som länk dit när kampanjen har ett forum.
    const bubblor = svg(BUBBLOR, 15, 2), namn = h('b', { class: 'kanal' }, bubblor, kampanj);
    const forum = D.fragor && D.fragor.trad ? h('a', { href: `https://discord.com/channels/${GUILD}/${D.fragor.trad}`, target: '_blank', rel: 'noopener noreferrer', class: 'kanal' }, namn) : namn;
    const rad = (ikon, rubrik, text) => h('div', { class: 'rad' }, h('span', { class: 'ik' }, svg(ikon, 20, 2)), h('div', {}, h('b', {}, rubrik), h('p', {}, text)));
    return [h('div', { class: 'scrim', onclick: closeIntro }),
      h('div', { class: 'intro', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'intro-h' },
        h('div', { class: 'meta' }, 'Arkivet'), h('h2', { id: 'intro-h' }, D.kampanj.namn),
        h('p', {}, 'Här är kampanjen som vi minns den: pass för pass, med platser, NPCs och rollpersoner.'),
        rad(I.plus, 'Lägg till', ['Tryck på plus när du vill lägga till något: en kommentar, en bild eller en länk. Det sparas med ditt namn', D.fragor && D.fragor.trad ? [' och blir ett inlägg under ', forum, ' i Discord.'] : '.']),
        rad(I.q, 'Frågetecken', ['Små frågetecken i texten visar detaljer Skrivaren är osäker kring. Tryck på det för att ', h('i', {}, 'Korrigera'), ' eller bekräfta att det ', h('i', {}, 'Ser ok ut'), '. Pratbubblor ', svg(BUBBLOR, 14, 2.2), ' betyder att det finns en fråga om saken i forumet.']),
        rad(I.x, 'Ta bort', 'Det du har lagt till syns på stället och i loggen. Tryck Ta bort där, så försvinner det helt, också ur Discord.'),
        h('button', { class: 'go', type: 'button', onclick: closeIntro }, 'Börja läsa'))];
  }

  // ---- rita ----
  function draw() {
    if (!D) return;
    const k = D.kampanj, y = scrollY, keep = sheet && document.getElementById('nytt'), sel = keep && document.activeElement === keep ? [keep.selectionStart, keep.selectionEnd] : null;
    const body = { pass: tabPass, figurer: tabFigurer, platser: tabPlatser, personer: tabPersoner, logg: tabLogg }[tab]();
    const dot = tab !== 'logg' && !seen(false);
    app.replaceChildren(...[
      h('header', { class: 'top w' }, h('small', {}, DC ? 'DBG et. al · arkivet' : h('a', { class: 'hemat', href: '/' }, '‹ ', h('img', { src: '/start/drake.svg', alt: '', width: 17, height: 22 }), ' DBG et. al')), h('h1', {}, k.namn), h('p', {}, [k.system, 'SL ' + k.sl, k.period, D.passNr.size + ' pass'].filter(Boolean).join(' · '))),
      h('nav', { class: 'tabs' }, h('div', { class: 'w tabrad', role: 'tablist', 'aria-label': 'Avdelningar' }, TABS.map(([id, name]) => h('button', { class: 'tab' + (id === 'logg' ? ' ic' : ''), type: 'button', role: 'tab', 'aria-selected': String(tab === id), 'aria-label': id === 'logg' ? 'Logg' + (dot ? ', nytt sedan sist' : '') : null, onclick: () => go(id) }, id === 'logg' ? [svg(I.log), dot && h('span', { class: 'dot' })] : name))), delrad()),
      h('main', { class: 'w' }, body, h('p', { class: 'foot' }, `Inloggad som ${D.jag?.namn || ''}. `, !DC && h('a', { href: '/auth/logout' }, 'Logga ut'), ' · ', h('button', { type: 'button', onclick: () => { intro = true; draw(); } }, 'Så fungerar arkivet'))),
      !sheet && !intro && h('button', { class: 'fab', type: 'button', 'aria-label': 'Lägg till något', onclick: openSheet }, svg(I.plus, 26, 2)),
      toast && h('div', { class: 'toast', role: 'status' }, toast),
      note && noteView(),
      sheet && sheetView(),
      intro && !sheet && introView(),
      light && h('button', { class: 'lb' + (light.stor ? ' stor' : ''), type: 'button', 'aria-label': 'Stäng bilden', onclick: () => { light = null; draw(); } }, h('img', { src: light.url, alt: light.text || '' }), light.text && h('span', {}, light.text))].flat(Infinity).filter((x) => x != null && x !== false && x !== ''));
    if (sheet) { const t = document.getElementById('nytt'); t.value = sheet.text; if (sel) { t.focus({ preventScroll: true }); t.setSelectionRange(...sel); } }
    scrollTo(0, y);
    const nav = document.querySelector('nav.tabs');
    document.documentElement.style.scrollPaddingTop = nav.offsetHeight + 8 + 'px';
    for (const b of nav.querySelectorAll('.parts button')) b.disabled = !document.getElementById(b.dataset.till);
    spy();
  }
  // Delarna som länkar direkt under flikraden (Rasmus, 2026-12-25). De följer med när man scrollar, och delen man är i är markerad.
  function delrad() {
    if (!MED_DELAR.includes(tab)) return null;
    const lank = (till, text, label) => h('button', { type: 'button', 'data-till': till, 'aria-label': label, onclick: () => hopp(till) }, h('span', {}, text));
    return h('div', { class: 'w parts', role: 'group', 'aria-label': 'Hoppa till del' }, tab === 'pass' && D.prolog && lank('del-prolog', 'Prolog'), D.delar.map((d) => lank('del-' + d.id, d.ordning, 'Del ' + d.ordning)), tab === 'pass' && D.epilog && lank('del-epilog', 'Epilog'));
  }
  function spy() {
    const nav = document.querySelector('nav.tabs'); if (!nav) return;
    const r = nav.getBoundingClientRect(); nav.classList.toggle('stuck', r.top <= 0 && scrollY > 4);
    let nu = null;
    for (const e of document.querySelectorAll('main [data-del]')) { if (nu === null) nu = e.dataset.del; if (e.getBoundingClientRect().top <= r.bottom + 16) nu = e.dataset.del; else break; }
    for (const b of nav.querySelectorAll('.parts button')) { const on = !!nu && b.dataset.till === nu; b.classList.toggle('here', on); on ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'); }
  }
  let spyT = 0; addEventListener('scroll', () => { if (spyT) return; spyT = requestAnimationFrame(() => { spyT = 0; spy(); }); }, { passive: true });
  try { history.scrollRestoration = 'manual'; } catch { /* ok */ }
  addEventListener('popstate', (e) => { const t = location.hash.slice(1) || 'pass'; if (D && TABS.some(([id]) => id === t)) { tab = t; note = null; draw(); tillbaka((e.state && e.state.y) || 0); spy(); } });
  // Ett tryck var som helst utanför noten stänger den. pointerdown, eftersom click inte når hit från vanlig text på iPhone.
  addEventListener('pointerdown', (e) => { if (note && !(e.target.closest && e.target.closest('.qm, .note'))) { note = null; draw(); } }, true);
  addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (intro) closeIntro(); else if (note) { note = null; draw(); } else if (light) { light = null; draw(); } else if (sheet) closeSheet(); });

  const first = location.hash.slice(1); if (TABS.some(([id]) => id === first)) tab = first;
  // Ett mål är en flik (logg), ett pass (pass-12) eller ett namn (namn-30): från länken, eller från knappen i Discord.
  function openTarget(t) {
    const m = /^(pass|namn)-(\d+)$/.exec(t || ''), id = m && Number(m[2]), n = m && m[1] === 'namn' && D.namnAv.get(id);
    if (m && m[1] === 'pass' && D.passAv.has(id)) go('pass', 'pass', id); else if (n) go(TAB_OF[n.typ] || 'platser', 'namn', id);
    else { if (TABS.some(([x]) => x === t)) tab = t; draw(); }
  }
  // Inne i Discord: handskakning, be Discord intyga vem det är, byt koden mot en session. Sedan lyssnar sidan efter nya knapptryck i kanalen.
  // Varje steg skrivs ut medan sidan väntar, så att det syns var det tar stopp om något hänger sig.
  const stage = (t) => app.replaceChildren(h('p', { class: 'wait' }, t));
  const within = (p, s, msg) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(msg)), s * 1000))]);
  async function enter() {
    stage('Öppnar arkivet … (1 av 3: väntar på Discord)');
    // Startsidan har oftast redan laddat Discords del och börjat handskaka (window.dbgSdkP). Annars görs det här.
    const klar = window.dbgSdkP || (async () => {
      await new Promise((ok, no) => { const s = document.createElement('script'); s.src = BASE + '../discord-sdk.js'; s.onload = ok; s.onerror = () => no(new Error('Discords del av sidan gick inte att ladda.')); document.head.appendChild(s); });
      const k = new window.DiscordSDK(APP); await k.ready(); return k;
    })();
    sdk = await within(klar, 20, 'Discord svarade inte (steg 1). Stäng och öppna igen.');
    stage('Öppnar arkivet … (2 av 3: Discord intygar vem du är. Godkänn om en ruta kommer upp)');
    let code;
    try { ({ code } = await within(sdk.commands.authorize({ client_id: APP, response_type: 'code', state: '', prompt: 'none', scope: ['identify', 'guilds.members.read'] }), 90, 'tid')); } catch (e) { throw new Error(e && e.message === 'tid' ? 'Discord svarade inte på frågan om vem du är (steg 2). Stäng och öppna igen.' : 'Discord godkände inte (steg 2): ' + ((e && (e.message || e.code)) || 'okänt fel') + '. Stäng och öppna igen.'); }
    stage('Öppnar arkivet … (3 av 3: hämtar kampanjen)');
    const r = await fetch('/api/dbg-ingang', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vad: 'ingang', code, body: JSON.stringify({ kampanj, action: 'kampanj' }) }) });
    // Ett anrop gör båda sakerna: byter koden mot en session och hämtar kampanjen.
    const j = await svar(r);
    if (!r.ok || !j.s || !j.data) throw new Error(MSG[j.fel] || 'Inloggningen via Discord gick inte igenom. Stäng och öppna igen.');
    sess = j.s;
    // Länkar ut ur sidan öppnas av Discord.
    addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href^="http"]'); if (!a) return; e.preventDefault(); sdk.commands.openExternalLink({ url: a.href }).catch(() => {}); }, true);
    return j.data;
  }
  let lastReq = window.dbgReq || null; // startsidan har redan frågat vilken knapp det var och lagt målet i adressen
  async function request() {
    const ch = sdk && sdk.channelId; if (!ch) return null;
    try {
      const j = await (await fetch('/api/dbg-activity?channel_id=' + encodeURIComponent(ch), { cache: 'no-store' })).json();
      if (!j.id || j.id === lastReq) return null; lastReq = j.id;
      const m = /^([a-z0-9]+)-(.+)$/.exec(j.target || ''); if (!m) return null;
      if (m[1] === kampanj) return m[2];
      // En knapp för något annat (en lucka i julkalendern, en annan kampanj) lämnas: fönstret kan inte byta sida utan att tappa kontakten med Discord.
    } catch { /* nästa försök */ }
    return null;
  }
  (async () => {
    D = DC ? await enter() : await api({ action: 'kampanj' }); prep(); document.title = D.kampanj.namn + ' · DBG';
    openTarget((DC && !lastReq && await request()) || first);
    if (!DC) return;
    const again = async () => { if (document.hidden || !D) return; const t = await request(); if (t) openTarget(t); };
    document.addEventListener('visibilitychange', again);
    const t0 = Date.now(), iv = setInterval(() => (Date.now() - t0 > 15 * 60e3 ? clearInterval(iv) : again()), 4000);
  })().catch((e) => app.replaceChildren(h('p', { class: 'wait' }, e.message)));
})();
