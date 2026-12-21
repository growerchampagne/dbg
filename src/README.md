# Julkalendern · källfiler

- `jk_data.js` – alla 24 luckor (titel, kapitel, datum, inledningscitat, stycken). Samma data ligger inbäddad i `../index.html`.
- `jk_data.json` – samma luckor som JSON, för boten i Discord (genereras ur `jk_data.js`).
- `map.jpg` – Rasmus egen karta, bakgrund för kalendern och delningsbilderna.
- `build_share.py` – bygger `../lucka/N/index.html` och `../lucka/N/og.jpg` (länk och delningsbild per lucka). Kör från `src/`: `python3 build_share.py ..` (kräver Playwright + Chrome, Node).

`../tools/parse.py` och `../tools/build.py` bygger arkivet (posts.json, text per år, arkivsidan) från Facebookhämtningarna. Själva arkivet med gruppens samtal ligger privat på Rasmus Mac, inte här.
