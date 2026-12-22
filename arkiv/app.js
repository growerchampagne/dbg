(() => {
  const { kampanj, nr } = document.body.dataset, app = document.getElementById('app');
  let D = null, busy = false, shot = null, text = '', src = false, note = '', timer = 0;
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v !== false && v != null && e.setAttribute(k, v === true ? '' : v);
    e.append(...kids.flat().filter((k) => k != null && k !== false)); return e;
  };
  const MSG = { utloggad: 'Du har loggats ut. Ladda om sidan och logga in igen.', stangt: 'Arkivet är under uppbyggnad och inte öppet för alla än.', saknas: 'Det här passet finns inte i arkivet än.', bild: 'Bilden gick inte att spara. Prova en annan.', tomt: 'Skriv något eller välj en bild först.' };
  async function api(o) {
    const r = await fetch('/api/arkiv', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kampanj, nr: Number(nr), ...o }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(MSG[j.fel] || 'Något gick fel. Försök igen om en stund.');
    return j;
  }
  async function act(o) {
    if (busy) return false;
    busy = true; note = ''; draw(); let ok = true;
    try { D = await api(o); } catch (e) { note = e.message; ok = false; }
    busy = false; if (ok && o.action === 'bidra') { text = ''; shot = null; } draw(); poll(); return ok;
  }
  function poll() {
    clearTimeout(timer);
    if (D?.vaver) timer = setTimeout(async () => { try { D = await api({ action: 'pass' }); draw(); } catch { /* försök igen */ } poll(); }, 2500);
  }
  const names = () => D.namn.flatMap((n) => [n.namn, ...n.andra_namn].map((s) => [s, n.namn])).sort((a, b) => b[0].length - a[0].length);
  function rich(t) {
    const list = names(); if (!list.length) return [t];
    const re = new RegExp('(?<!\\p{L})(' + list.map(([s]) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?!\\p{L})', 'u'), out = []; const seen = new Set();
    for (let m; (m = re.exec(t));) {
      out.push(t.slice(0, m.index)); const full = list.find(([s]) => s === m[1])[1];
      out.push(seen.has(full) ? m[1] : h('button', { class: 'nm', type: 'button', onclick: () => jump(full) }, m[1])); seen.add(full); t = t.slice(m.index + m[1].length);
    }
    return [...out, t];
  }
  function jump(n) {
    const e = document.getElementById('n-' + D.namn.findIndex((x) => x.namn === n)); if (!e) return;
    document.querySelectorAll('.hit').forEach((x) => x.classList.remove('hit')); e.classList.add('hit'); e.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  const source = (d) => [d.grund === 'kalla' && 'ur recapen', d.vilka.length && 'minne av ' + d.vilka.join(' och '), d.grund === 'slutsats' && 'slutsats'].filter(Boolean).join(', ');
  const part = (d, draft) => {
    const s = (src || (draft && d.ny)) && h('span', { class: 'src' }, source(d));
    if (d.typ === 'bild') return h('figure', { class: draft && d.ny ? 'ny' : '' }, h('img', { src: d.media, alt: d.text || 'Bild till passet' }), h('figcaption', {}, d.text || '', s));
    return h('p', { class: draft ? (d.ny ? 'ny' : 'old') : '' }, ...(draft ? [d.text] : rich(d.text)), s);
  };
  const day = (s, o) => new Date(s).toLocaleDateString('sv-SE', o || { day: 'numeric', month: 'long', year: 'numeric' });
  const STATUS = { nytt: '', foreslaget: 'med i förslaget', invavt: 'invävt i texten', last: 'sparat, inte invävt' };
  async function pick(f) {
    if (!f) return;
    try {
      const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas');
      c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
      shot = c.toDataURL('image/jpeg', 0.82); note = '';
    } catch { note = MSG.bild; }
    draw();
  }
  function draw() {
    if (!D) { app.replaceChildren(h('p', { class: 'wait' }, note || 'Hämtar passet …')); return; }
    document.title = `Pass ${D.nr}: ${D.titel}`;
    const focus = document.activeElement?.id === 'mem' && [document.activeElement.selectionStart, document.activeElement.selectionEnd];
    const u = D.utkast;
    app.replaceChildren(
      h('header', {}, h('div', { class: 'w' }, h('p', {}, [D.kampanj, D.del].filter(Boolean).join(' · ')), h('h1', {}, D.titel), h('p', {}, `Pass ${D.nr}` + (D.spelat ? `, spelat ${D.osakert ? 'omkring ' : ''}${day(D.spelat)}` : '')))),
      h('main', { class: 'w' },
        h('section', { class: 'txt' }, D.delar.map((d) => part(d)), h('div', { class: 'row' }, h('button', { class: 'b', type: 'button', 'aria-pressed': String(src), onclick: () => { src = !src; draw(); } }, src ? 'Dölj källor' : 'Visa källor'), D.video && h('a', { class: 'b', href: D.video, target: '_blank', rel: 'noopener' }, 'Recapen på Facebook'))),
        u && h('section', { class: 'draft' }, h('h2', {}, 'Förslag på ny text'), h('p', { class: 'meta' }, 'Det som ändrats är markerat.'), (u.namnbyten || []).map((n) => h('p', { class: 'ny' }, 'Namnet ändras i kampanjens namnlista: ', h('b', {}, `${n.fran} blir ${n.till}`))), u.delar.map((d) => part(d, true)),
          h('div', { class: 'row' }, h('button', { class: 'b go', type: 'button', disabled: busy || D.vaver, onclick: () => act({ action: 'godkann', version: u.id }) }, 'Det stämmer'), h('button', { class: 'b', type: 'button', disabled: busy || D.vaver, onclick: async () => { if (await act({ action: 'avboj', version: u.id })) { note = 'Förslaget är borttaget. Skriv vad som blev fel, så görs ett nytt.'; draw(); document.getElementById('mem').focus(); } } }, 'Inte riktigt'))),
        h('section', {}, h('h2', {}, 'Vad minns du?'),
          D.bidrag.length > 0 && h('ul', { class: 'mem' }, D.bidrag.map((b) => h('li', {}, b.text && h('p', {}, b.text), b.bild && h('img', { src: b.bild, alt: b.text || `Bild från ${b.vem}` }),
            h('div', { class: 'meta' }, [b.vem, day(b.nar, { day: 'numeric', month: 'long' }), STATUS[b.status]].filter(Boolean).join(' · '), b.mitt && b.status !== 'invavt' && h('button', { type: 'button', disabled: busy, onclick: () => act({ action: 'ta_bort', bidrag: b.id }) }, 'Ta bort')), b.svar && h('p', { class: 'svar' }, 'Skrivaren: ' + b.svar)))),
          D.fragor.map((f) => h('p', {}, h('b', {}, `Fråga${f.till ? ' till ' + f.till : ''}: `), f.fraga)),
          h('label', { for: 'mem', class: 'meta' }, 'Skriv fritt. Ett minne, en rättelse eller ett citat.'),
          h('textarea', { id: 'mem', maxlength: 4000, oninput: (e) => { text = e.target.value; } }),
          shot && h('figure', { style: 'margin-top:10px' }, h('img', { src: shot, alt: 'Vald bild', style: 'max-height:220px' })),
          h('div', { class: 'row' }, h('button', { class: 'b go', type: 'button', disabled: busy, onclick: () => (text.trim() || shot ? act({ action: 'bidra', text, bild: shot && shot.split(',')[1] }) : (note = MSG.tomt, draw())) }, busy ? 'Sparar …' : 'Lägg till'),
            h('input', { type: 'file', id: 'pic', accept: 'image/*', onchange: (e) => pick(e.target.files[0]) }), h('label', { class: 'b', for: 'pic' }, shot ? 'Byt bild' : 'Välj bild'), shot && h('button', { class: 'b', type: 'button', onclick: () => { shot = null; draw(); } }, 'Ta bort bilden')),
          h('p', { class: 'note', role: 'status' }, note || (D.vaver ? 'Sparat. Skrivaren väver in det i texten, det tar några sekunder.' : D.fel ? 'Minnet är sparat, men det gick inte att väva in just nu.' : '')),
          D.fel && !D.vaver && h('button', { class: 'b', type: 'button', disabled: busy, onclick: () => act({ action: 'forsok_igen' }) }, 'Försök igen')),
        h('section', {}, h('h2', {}, 'Med i passet'), h('dl', { class: 'names' }, D.namn.map((n, i) => h('div', { id: 'n-' + i }, h('dt', {}, n.namn), n.rad && h('dd', {}, n.rad))))),
        h('p', { class: 'meta' }, `Inloggad som ${D.jag}. `, h('a', { href: '/auth/logout', style: 'color:var(--hot)' }, 'Logga ut'))));
    const m = document.getElementById('mem'); m.value = text; if (focus) { m.focus({ preventScroll: true }); m.setSelectionRange(...focus); }
  }
  api({ action: 'pass' }).then((j) => { D = j; draw(); poll(); }, (e) => { note = e.message; draw(); });
})();
