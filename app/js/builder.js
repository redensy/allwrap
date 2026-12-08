/* Paylaşım kartı oluşturucu: kullanıcı blokları seçer, oran (9:16 / 16:9) ve yerleşim şablonu seçer,
   canvas'ta tek görsel olarak çizilir. Görsel yükleme/indirme Share modülünden gelir. */
'use strict';
const Builder = (() => {
  const RATIOS = { story: [1080, 1920], wide: [1920, 1080] };
  // her bloğun yerleşimdeki "ağırlığı" (yaklaşık yükseklik payı)
  const BLOCKS = {
    hero: { w: 3 }, minutes: { w: 1.2 }, topTracks: { w: 3 }, topArtists: { w: 3 }, topAlbum: { w: 1.4 },
    persona: { w: 1.2 }, clock: { w: 2.4 }, streak: { w: 1.1 }, counts: { w: 1.1 }, months: { w: 2 },
  };
  const ORDER = Object.keys(BLOCKS);
  const LS = 'shareBuilder';
  const st = Object.assign({ ratio: 'story', tpl: 'hero', blocks: ['hero', 'minutes', 'topTracks', 'topArtists', 'persona'], n: 5 },
    JSON.parse(localStorage.getItem(LS) || '{}'));
  const save = () => localStorage.setItem(LS, JSON.stringify(st));

  const { loadImg, drawImg, fit } = Share;
  const white = a => `rgba(255,255,255,${a})`;

  function panel(x, r) {
    x.save(); x.fillStyle = 'rgba(255,255,255,.07)'; x.strokeStyle = 'rgba(255,255,255,.10)'; x.lineWidth = 2;
    x.beginPath(); x.roundRect(r.x, r.y, r.w, r.h, Math.min(36, r.h * .12)); x.fill(); x.stroke(); x.restore();
  }
  function lbl(x, text, X, Y, s, maxW = 9e3) {
    text = text.toLocaleUpperCase(LANG); x.fillStyle = white(.65);
    let f = s; x.font = `700 ${Math.round(f)}px Inter`;
    f = Math.max(f, 15); x.font = `700 ${Math.round(f)}px Inter`;
    while (f > Math.max(15, s * .62) && x.measureText(text).width > maxW) { f -= 1; x.font = `700 ${Math.round(f)}px Inter`; }
    x.fillText(fit(x, text, maxW), X, Y);
  }
  // metni kutuya sığacak en büyük puntoda yaz
  function bigText(x, text, X, Y, maxW, size, weight = 900, fam = 'Unbounded') {
    let s = size; x.font = `${weight} ${s}px ${fam}`;
    const min = Math.max(14, size * .45);  // çok küçülmesin: o noktadan sonra kısalt
    while (s > min && x.measureText(text).width > maxW) { s -= 2; x.font = `${weight} ${s}px ${fam}`; }
    x.fillText(fit(x, text, maxW), X, Y); return s;
  }

  // ——— bloklar: her biri (x, r, d) alır; r = dikdörtgen, d = önceden hesaplanmış veri ———
  const DRAW = {
    async hero(x, r, d) {
      const a = d.topA[0], tr = d.topT[0];
      const art = UI.artistImg(a?.id, 720), trk = UI.trackImg(tr?.id, 720);
      const useA = !!art.src, src = useA ? art.src : trk.src;
      const img = await loadImg(src);
      const pad = r.h * .08, s = Math.min(r.h - pad * 2 - r.h * .22, r.w * .8);
      drawImg(x, img, r.x + (r.w - s) / 2, r.y + pad, s, { circle: useA, round: 32, ytq: !useA && trk.ytq, name: a ? S.A[a.id][0] : '' });
      x.textAlign = 'center';
      const name = useA ? S.A[a.id][0] : S.T[tr.id][0];
      lbl(x, t(useA ? 'bTopArtist' : 'bTopTrack'), r.x + r.w / 2, r.y + pad + s + r.h * .08, Math.max(18, Math.min(r.h * .035, 30)), r.w * .92);
      x.fillStyle = '#fff'; bigText(x, name, r.x + r.w / 2, r.y + pad + s + r.h * .17, r.w * .9, Math.round(r.h * .08));
      x.textAlign = 'left';
    },
    async list(x, r, d, kind) {
      panel(x, r);
      const items = (kind === 'track' ? d.topT : d.topA).slice(0, st.n);
      const p = Math.min(r.w, r.h) * .07, head = Math.max(22, Math.min(34, r.h * .06));
      lbl(x, t(kind === 'track' ? 'topTracks' : 'topArtists'), r.x + p, r.y + p + head * .8, head, r.w - p * 2);
      const top = r.y + p + head * 1.8, rowH = (r.y + r.h - p - top) / Math.max(items.length, 1);
      const sz = Math.min(rowH * .8, 120);
      const imgs = await Promise.all(items.map(it => loadImg((kind === 'track' ? UI.trackImg(it.id, 120) : UI.artistImg(it.id, 120)).src)));
      items.forEach((it, i) => {
        const y = top + i * rowH + (rowH - sz) / 2;
        const name = kind === 'track' ? S.T[it.id][0] : S.A[it.id][0];
        drawImg(x, imgs[i], r.x + p, y, sz, { circle: kind === 'artist', round: sz * .16, ytq: kind === 'track' && UI.trackImg(it.id, 120).ytq, name });
        const fs = Math.round(Math.max(16, Math.min(sz * (sz > 70 ? .4 : .55), 42)));
        const tx = r.x + p + sz + fs * .7;
        x.fillStyle = '#fff'; x.font = `800 ${fs}px Unbounded`; x.fillText(String(i + 1), tx, y + sz / 2 + fs * .35);
        const nx = tx + fs * 1.5, maxW = r.x + r.w - p - nx;
        const sub = kind === 'track' ? S.T[it.id][1].map(a => S.A[a][0]).join(', ') : `${UI.num(it.plays)} ${t('plays')}`;
        x.font = `700 ${fs}px Inter`; x.fillText(fit(x, name, maxW), nx, y + sz / 2 + (sub && sz > 70 ? -fs * .1 : fs * .35));
        if (sub && sz > 70) { x.fillStyle = white(.6); x.font = `500 ${Math.round(fs * .72)}px Inter`; x.fillText(fit(x, sub, maxW), nx, y + sz / 2 + fs * .85); }
      });
    },
    topTracks(x, r, d) { return DRAW.list(x, r, d, 'track'); },
    topArtists(x, r, d) { return DRAW.list(x, r, d, 'artist'); },
    async topAlbum(x, r, d) {
      panel(x, r);
      const al = d.c.top('album', 'plays', 1)[0]; if (!al) return;
      const img = UI.albumImg(al.id, 360), p = Math.min(r.h * .14, r.w * .06), s = Math.min(r.h - p * 2, r.w * .36);
      drawImg(x, await loadImg(img.src), r.x + p, r.y + (r.h - s) / 2, s, { round: s * .1, ytq: img.ytq, name: S.AL[al.id][0] });
      const tx = r.x + p * 2 + s, maxW = r.x + r.w - p - tx, fs = Math.min(r.h * .13, maxW * .11, 30);
      lbl(x, t('bTopAlbum'), tx, r.y + r.h * .34, fs * .8, maxW);
      x.fillStyle = '#fff'; bigText(x, S.AL[al.id][0], tx, r.y + r.h * .58, maxW, Math.round(Math.min(r.h * .2, maxW * .16)), 800);
      x.fillStyle = white(.6); x.font = `500 ${Math.round(fs)}px Inter`; x.fillText(fit(x, S.A[S.AL[al.id][1]][0], maxW), tx, r.y + r.h * .76);
    },
    stat(x, r, label, value, sub) {
      panel(x, r);
      const p = Math.min(r.w, r.h) * .14, fs = Math.max(16, Math.min(r.h * .14, 30));
      lbl(x, label, r.x + p, r.y + p + fs, fs, r.w - p * 2);
      x.fillStyle = '#fff'; bigText(x, value, r.x + p, r.y + r.h * .66, r.w - p * 2, Math.round(Math.min(r.h * .32, r.w * .2)));
      if (sub) { x.fillStyle = white(.6); x.font = `500 ${Math.round(Math.max(15, fs * .95))}px Inter`; x.fillText(fit(x, sub, r.w - p * 2), r.x + p, r.y + r.h - p * .8); }
    },
    minutes(x, r, d) { DRAW.stat(x, r, t('minutesC'), UI.num(UI.mins(d.tot.sec)), `${UI.num(Math.round(d.tot.sec / 3600))} ${t('hours')}`); },
    persona(x, r, d) { DRAW.stat(x, r, t('persona'), t('p_' + d.p.top), `${t('bPeak')}: ${String(d.p.peak).padStart(2, '0')}:00`); },
    streak(x, r, d) { const s = d.c.records().streak; DRAW.stat(x, r, t('bStreak'), `${UI.num(s.len)} ${t('days')}`, s.len ? `${UI.dayDate(s.from)} – ${UI.dayDate(s.to)}` : ''); },
    counts(x, r, d) {
      panel(x, r);
      const cells = [[d.tot.plays, t('playsC')], [d.tot.tracks, t('uniqueTracks')], [d.tot.artists, t('uniqueArtists')]];
      const p = Math.min(r.w, r.h) * .12, cw = (r.w - p * 2) / 3;
      cells.forEach(([v, l], i) => {
        const X = r.x + p + i * cw;
        x.fillStyle = '#fff'; bigText(x, UI.num(v), X, r.y + r.h * .55, cw - 16, Math.round(Math.min(r.h * .26, cw * .3)));
        lbl(x, l, X, r.y + r.h * .8, Math.max(15, Math.min(r.h * .11, 24)), cw - 12);
      });
    },
    clock(x, r, d) {
      panel(x, r);
      const h = d.c.hours(), mx = Math.max(...h) || 1;
      const p = Math.min(r.w, r.h) * .08, fs = Math.max(18, Math.min(30, r.h * .06));
      lbl(x, t('clock'), r.x + p, r.y + p + fs, fs, r.w - p * 2);
      const cx = r.x + r.w / 2, cy = r.y + (r.h + fs * 2) / 2, R = Math.min(r.w - p * 2, r.h - p * 3 - fs * 2) / 2, r0 = R * .38;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2 - Math.PI / 2, a2 = a + Math.PI * 2 / 24 * .78, len = r0 + (R - r0) * (h[i] / mx);
        x.beginPath(); x.arc(cx, cy, len, a, a2); x.arc(cx, cy, r0, a2, a, true); x.closePath();
        x.fillStyle = i === d.p.peak ? UI.theme().b : `rgba(${UI.theme().rgb},${.35 + .65 * h[i] / mx})`; x.fill();
      }
      x.fillStyle = white(.55); x.font = `600 ${Math.round(Math.max(14, R * .12))}px Inter`; x.textAlign = 'center'; x.textBaseline = 'middle';
      [0, 6, 12, 18].forEach(k => { const a = k / 24 * Math.PI * 2 - Math.PI / 2; x.fillText(String(k).padStart(2, '0'), cx + Math.cos(a) * r0 * .7, cy + Math.sin(a) * r0 * .7); });
      x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    },
    months(x, r, d) {
      panel(x, r);
      const ms = d.c.monthly().slice(-12), mx = Math.max(...ms.map(m => m.sec)) || 1;
      const p = Math.min(r.w, r.h) * .09, fs = Math.max(18, Math.min(30, r.h * .08));
      lbl(x, t('monthly'), r.x + p, r.y + p + fs, fs, r.w - p * 2);
      const top = r.y + p + fs * 2.2, bot = r.y + r.h - p - fs * 1.3, bw = (r.w - p * 2) / Math.max(ms.length, 1);
      ms.forEach((m, i) => {
        const bh = Math.max(4, (bot - top) * m.sec / mx), X = r.x + p + i * bw;
        const g = x.createLinearGradient(0, bot - bh, 0, bot); g.addColorStop(0, UI.theme().b); g.addColorStop(1, UI.theme().a);
        x.fillStyle = g; x.beginPath(); x.roundRect(X + bw * .15, bot - bh, bw * .7, bh, Math.min(10, bw * .2)); x.fill();
        x.fillStyle = white(.55); x.font = `600 ${Math.round(Math.max(14, Math.min(fs * .8, bw * .4)))}px Inter`; x.textAlign = 'center';
        x.fillText(new Date(Date.UTC(m.y, m.m)).toLocaleDateString(LANG, { month: 'short', timeZone: 'UTC' }).slice(0, 3), X + bw / 2, bot + fs * 1.1);
        x.textAlign = 'left';
      });
    },
  };

  // ——— yerleşim: blokları sütunlara ağırlıklarına göre dağıt ———
  function layout(W, H, blocks) {
    const top = W > H ? 170 : 210, pad = 70, gap = 28, bottom = 110;
    const area = { x: pad, y: top, w: W - pad * 2, h: H - top - bottom };
    const out = []; let rest = [...blocks];
    const wide = W > H;
    if (st.tpl === 'hero' && rest.includes('hero') && rest.length > 1) {
      rest = rest.filter(b => b !== 'hero');
      if (wide) { const hw = area.w * .4; out.push(['hero', { x: area.x, y: area.y, w: hw, h: area.h }]); area.x += hw + gap; area.w -= hw + gap; }
      else { const hh = area.h * .36; out.push(['hero', { x: area.x, y: area.y, w: area.w, h: hh }]); area.y += hh + gap; area.h -= hh + gap; }
    }
    const ncol = st.tpl === 'stack' ? (wide ? 2 : rest.length > 4 ? 2 : 1) : st.tpl === 'grid' ? (wide ? (rest.length > 2 ? 3 : 2) : rest.length > 2 ? 2 : 1) : (wide ? 2 : rest.length > 3 ? 2 : 1);
    const cols = Array.from({ length: Math.min(ncol, rest.length) || 1 }, () => ({ w: 0, b: [] }));
    rest.forEach(b => { const c = cols.reduce((m, c) => c.w < m.w ? c : m); c.b.push(b); c.w += BLOCKS[b].w; });
    const cw = (area.w - gap * (cols.length - 1)) / cols.length;
    cols.forEach((c, i) => {
      // kart çok uzamasın (az kart seçilince ince uzun şeritler olmasın): üst sınır, sütun dikeyde ortalanır
      const avail = area.h - gap * (c.b.length - 1);
      const hs = c.b.map(b => Math.min(avail * BLOCKS[b].w / c.w, cw * .62 * BLOCKS[b].w));
      let y = area.y + Math.max(0, (area.h - hs.reduce((a, b) => a + b, 0) - gap * (c.b.length - 1)) / 2);
      c.b.forEach((b, k) => { out.push([b, { x: area.x + i * (cw + gap), y, w: cw, h: hs[k] }]); y += hs[k] + gap; });
    });
    return out;
  }

  async function draw() {
    const c = App.ctx(); if (c.empty) return null;
    const [W, H] = RATIOS[st.ratio];
    const d = { c, topA: c.top('artist', 'plays', 10), topT: c.top('track', 'plays', 10), tot: c.totals(), p: c.persona() };
    const heroSrc = UI.artistImg(d.topA[0]?.id, 720).src || UI.trackImg(d.topT[0]?.id, 720).src;
    const { c: cv, x } = await Share.base(heroSrc, W, H);
    x.fillStyle = white(.85); x.font = '700 40px Unbounded'; x.textAlign = 'right';
    x.fillText(UI.periodLabel(c.period), W - 80, 130); x.textAlign = 'left';
    const blocks = ORDER.filter(b => st.blocks.includes(b));
    for (const [b, r] of layout(W, H, blocks)) { x.save(); x.__blk = { b, r }; await DRAW[b](x, r, d); x.__blk = null; x.restore(); }
    x.fillStyle = white(.45); x.font = '500 26px Inter'; x.fillText('allwrap', 80, H - 50);
    return cv;
  }

  // ——— sayfa ———
  function view(c) {
    if (c.empty) return { html: `<div class="empty">${t('noData')}</div>` };
    const chk = b => `<label class="bl-chk"><input type="checkbox" value="${b}" ${st.blocks.includes(b) ? 'checked' : ''}><span>${t('blk_' + b)}</span></label>`;
    const seg = (name, opts) => `<div class="seg" data-k="${name}">${opts.map(o => `<button class="${st[name] === o ? 'on' : ''}" data-v="${o}">${t(name + '_' + o)}</button>`).join('')}</div>`;
    const html = `
      <div class="page-h"><div><h1>${t('share')}</h1><p>${t('bldSub')}</p></div></div>
      <div class="bld">
        <div class="card bld-ctl">
          <h3>${t('bldRatio')}</h3>${seg('ratio', ['story', 'wide'])}
          <h3>${t('bldLayout')}</h3>${seg('tpl', ['hero', 'stack', 'grid'])}
          <h3>${t('bldBlocks')}</h3><div class="bl-list">${ORDER.map(chk).join('')}</div>
          <h3>${t('bldN')}</h3>${seg('n', [3, 5, 8])}
          <button class="btn primary bld-dl" id="bldDl">${t('downloadCard')}</button>
        </div>
        <div class="bld-prev r-${st.ratio}"><div class="bld-wait" role="status" aria-label="…"></div><canvas id="bldCv"></canvas></div>
      </div>`;
    return { html, after() {
      const root = document.querySelector('.bld');
      let tok = 0, last = null;
      const redraw = async () => {
        const my = ++tok; root.classList.add('busy');
        const cv = await draw(); if (my !== tok || !cv) return;
        last = cv; const dst = document.getElementById('bldCv'); if (!dst) return;
        dst.width = cv.width; dst.height = cv.height; dst.getContext('2d').drawImage(cv, 0, 0);
        root.querySelector('.bld-prev').className = 'bld-prev r-' + st.ratio; root.classList.remove('busy');
      };
      root.querySelectorAll('.seg').forEach(s => s.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        const k = s.dataset.k; st[k] = k === 'n' ? +b.dataset.v : b.dataset.v; save();
        s.querySelectorAll('button').forEach(o => o.classList.toggle('on', o === b)); redraw();
      }));
      root.querySelector('.bl-list').addEventListener('change', () => {
        st.blocks = [...root.querySelectorAll('.bl-list input:checked')].map(i => i.value);
        if (!st.blocks.length) { st.blocks = ['minutes']; root.querySelector('.bl-list input[value=minutes]').checked = true; }
        save(); redraw();
      });
      root.querySelector('#bldDl').onclick = async () => { const cv = last || await draw(); if (cv) Share.deliver(cv, `allwrap-${App.ctx().period}-${st.ratio}.png`); };
      redraw();
    } };
  }
  return { view, draw, set: o => Object.assign(st, o), BLOCKS: ORDER };  // set: test aracı için
})();
