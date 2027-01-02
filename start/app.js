// Startsidan (Rasmus, 2026-12-31): alla spelperioder på en tidslinje i skala, i dag överst. Allt innehåll hämtas via /api/kampanj efter inloggning.
(() => {
  const app = document.getElementById('app'), AR = 72; // punkter per år
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) v !== false && v != null && e.setAttribute(k, v);
    e.append(...kids.flat(Infinity).filter((k) => k != null && k !== false)); return e;
  };
  const pil = () => { const t = document.createElement('template'); t.innerHTML = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>'; return t.content.firstChild; };
  const kal = () => h('a', { href: '/julkalender' }, 'Öppna julkalendern');
  const MSG = { utloggad: 'Du har loggats ut. Ladda om sidan och logga in igen.', stangt: 'Arkivet är under uppbyggnad och inte öppet för alla än.' };
  const artal = (s) => { const d = s ? new Date(s + 'T12:00:00') : new Date(), y = d.getFullYear(), a = new Date(y, 0, 1), b = new Date(y + 1, 0, 1); return y + (d - a) / (b - a); };

  function rita(D) {
    const nu = artal(null), alla = D.rader.map((r) => ({ ...r, tid: r.spelat.map(([a, b]) => [artal(a), b ? artal(b) : nu]) }));
    const forst = Math.min(...alla.map((r) => r.tid[0][0])), y = (t) => Math.round((nu - t) * AR);
    const huvud = alla.filter((r) => !r.under).map((r) => ({ ...r, las: r.pass > 0, topp: y(r.tid[r.tid.length - 1][1]), slut: y(r.tid[0][0]), med: alla.filter((m) => m.under === r.id) })).sort((a, b) => a.topp - b.topp);

    // Kampanjer med text ligger i skala, men flyttas ned om den förra rutan är i vägen. De andra är bara rader, som får flytta sig lite för att inte krocka.
    let golv = 0;
    for (let i = 0; i < huvud.length;) {
      if (huvud[i].las) { if (i && huvud[i - 1].las) huvud[i].topp = Math.max(golv + 4, huvud[i].topp); huvud[i].hojd = Math.max(84, huvud[i].slut - huvud[i].topp); golv = huvud[i].topp + huvud[i].hojd + 4; i++; continue; }
      const grupp = []; while (i < huvud.length && !huvud[i].las) grupp.push(huvud[i++]);
      for (const r of grupp) { r.hojd = r.rad ? 68 : 28; r.topp = Math.max(golv, r.topp); golv = r.topp + r.hojd; }
      let tak = i < huvud.length ? huvud[i].topp - 2 : Infinity;
      for (const r of [...grupp].reverse()) { r.topp = Math.min(r.topp, tak - r.hojd); tak = r.topp; }
    }
    const botten = Math.max(...huvud.map((r) => r.topp + r.hojd));

    const linjer = [];
    for (let ar = Math.floor(nu); ar >= Math.floor(forst); ar--) {
      const t = Math.max(0, y(ar + 1)); // årets överkant
      linjer.push(h('div', { class: 'ar', style: `top:${t}px` }, ar === Math.floor(nu) && y(ar) < 24 ? '' : ar));
    }
    const skena = (r, spar) => r.tid.map(([a, b]) => h('i', { class: 'sk' + (r.pass > 0 ? ' las' : '') + (spar ? ' sido' : ''), style: `top:${y(b)}px;height:${Math.max(6, y(a) - y(b))}px` }));
    const ruta = (r) => h('li', { class: 'kort' + (r.url ? ' bild' : '') + (r.pagar ? ' nu' : ''), style: `top:${r.topp}px;height:${r.hojd}px` },
      h('a', { class: 'in', href: '/' + (r.id === 'drakar' ? 'dimmornasdal' : r.id) }, r.pagar && h('span', { class: 'pg' }, 'Pågår'), h('b', {}, r.namn),
        h('span', { class: 'sm' }, [r.under_rad || r.system, r.sl && 'SL ' + r.sl].filter(Boolean).join(' · '), h('br'), r.pass + ' pass')),
      r.lank && h('a', { class: 'fot', href: r.lank.till }, h('span', {}, r.lank.text), pil()),
      r.med.map((m) => m.datum && h('div', { class: 'fot tyst' }, h('span', {}, 'Samtidigt: ' + m.namn, h('br'), m.datum))),
      r.url && h('img', { src: r.url, alt: '', style: 'object-position:' + (r.lage || 'center') }));
    const rad = (r) => h('li', { class: 'rad', style: `top:${r.topp}px;height:${r.hojd}px` }, h('div', {}, h('b', {}, r.namn), h('span', {}, r.datum)), r.rad && h('p', {}, r.rad));

    app.replaceChildren(
      h('header', { class: 'w' }, h('h1', {}, h('img', { class: 'logga', src: '/start/logo.svg', alt: 'DBG et. al', width: 140, height: 88 })), h('p', { class: 'lead' }, 'Allt vi har spelat, sedan ' + Math.floor(forst)), h('p', { class: 'hint' }, 'Kampanjerna med ljus ruta går att läsa.')),
      h('main', { class: 'w' }, h('div', { class: 'linje', style: `height:${botten}px` },
        h('div', { 'aria-hidden': 'true' }, linjer, alla.map((r) => skena(r, !!r.under))),
        h('ol', {}, huvud.map((r) => (r.las ? ruta(r) : rad(r))))),
      h('p', { class: 'foot' }, `Inloggad som ${D.jag?.namn || ''}. `, h('a', { href: '/auth/logout' }, 'Logga ut'))));
  }
  (async () => {
    const r = await fetch('/api/kampanj', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"start"}' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.rader) throw new Error(MSG[j.fel] || 'Något gick fel. Försök igen om en stund.');
    rita(j);
  })().catch((e) => app.replaceChildren(h('div', { class: 'wait' }, h('p', {}, e.message), h('p', {}, kal()))));
})();
