/* Paylaşılabilir kartlar (1080×1920, Instagram hikaye boyutu) — canvas ile çizilir */
'use strict';
const Share = (() => {
  const W = 1080, H = 1920;
  const loadOnce = src => new Promise(res => {
    const i = new Image(); i.crossOrigin = 'anonymous';
    i.onload = () => res(i); i.onerror = () => res(null); i.src = src;
  });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // Google aynı anda çok görsel istenince bir kısmını reddediyor (429). Bu yüzden:
  // en fazla 3 görsel aynı anda; hata olursa bekleyip tekrar; en son uygulamanın zaten yüklediği küçük boy.
  let active = 0; const queue = [];
  const slot = () => new Promise(r => { if (active < 3) { active++; r(); } else queue.push(r); });
  const release = () => { const n = queue.shift(); if (n) n(); else active--; };
  // yüklenen görseller bellekte tutulur (kart oluşturucu her değişiklikte aynı görselleri ister)
  const imgCache = new Map();
  function loadImg(src) {
    if (!src) return Promise.resolve(null);
    if (!imgCache.has(src)) { const pr = loadImgRaw(src); imgCache.set(src, pr); pr.then(i => { if (!i) imgCache.delete(src); }); if (imgCache.size > 300) imgCache.delete(imgCache.keys().next().value); }
    return imgCache.get(src);
  }
  async function loadImgRaw(src) {
    const g = /googleusercontent|ggpht/.test(src);
    const tries = [src];
    if (g) {
      tries.push(src + (src.includes('?') ? '&' : '?') + 'r=1');
      tries.push(src.replace(/=w\d+-h\d+/, '=w360-h360').replace(/=s\d+/, '=s360'));
    }
    await slot();
    try {
      for (let k = 0; k < tries.length; k++) {
        if (k) await sleep(800 * k + Math.random() * 600);
        const img = await loadOnce(tries[k]);
        if (img) return img;
      }
      return null;
    } finally { release(); }
  }
  // anma: Beta Berk Bayındır'ın fotoğrafının köşesine fötr şapka rozeti (uygulamadakiyle aynı)
  const TRIB = ['beta berk bayındır'];
  const isTrib = n => TRIB.includes((n || '').toLocaleLowerCase('tr').trim());
  const HAT_BRIM = new Path2D('M1 15.2a15 3.6 0 1 0 30 0a15 3.6 0 1 0 -30 0'), HAT_CROWN = new Path2D('M8.2 15.2C8 8.5 9.6 4.2 12.2 3.6c1.5-.3 2.4.9 3.8.9s2.3-1.2 3.8-.9c2.6.6 4.2 4.9 4 11.6z'),
    HAT_BAND = new Path2D('M8.3 11.3h15.4l.1 2.6H8.2z');
  function hatBadge(x, cx, cy, r) {
    x.save();
    x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = r * .4; x.shadowOffsetY = r * .1;
    const g = x.createRadialGradient(cx - r * .3, cy - r * .4, r * .1, cx, cy, r); g.addColorStop(0, '#fff'); g.addColorStop(1, '#e8e2d6');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    x.shadowColor = 'transparent';
    x.translate(cx, cy); x.rotate(-12 * Math.PI / 180); const k = r * 1.44 / 32; x.scale(k, k); x.translate(-16, -10);
    x.fillStyle = '#1d1d22'; x.fill(HAT_BRIM); x.fill(HAT_CROWN); x.fillStyle = '#b08d57'; x.fill(HAT_BAND);
    x.restore();
  }
  function drawImg(x, img, dx, dy, s, { ytq = false, round = 24, circle = false, name = '' } = {}) {
    x.save();
    x.beginPath();
    if (circle) x.arc(dx + s / 2, dy + s / 2, s / 2, 0, Math.PI * 2); else x.roundRect(dx, dy, s, s, round);
    x.clip();
    if (img) {
      let sz = Math.min(img.width, img.height);
      if (ytq) sz /= 1.3333;
      x.drawImage(img, (img.width - sz) / 2, (img.height - sz) / 2, sz, sz, dx, dy, s, s);
    } else {
      // görsel yüklenemedi: baş harfli renkli yer tutucu
      const g = x.createLinearGradient(dx, dy, dx + s, dy + s);
      g.addColorStop(0, UI.hashColor(name || '?')); g.addColorStop(1, '#1b1b24');
      x.fillStyle = g; x.fillRect(dx, dy, s, s);
      x.fillStyle = 'rgba(255,255,255,.9)'; x.font = `800 ${Math.round(s * .3)}px Unbounded`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(UI.initials(name), dx + s / 2, dy + s / 2 + s * .02); x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    }
    x.restore();
    if (circle && isTrib(name)) hatBadge(x, dx + s * .86, dy + s * .16, s < 200 ? s * .21 : s * .15);
  }
  function fit(x, text, maxW) {
    if (x.measureText(text).width <= maxW) return text;
    let s = text;
    while (s.length > 1 && x.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s + '…';
  }
  // arka plan (bulanık kapak + gradyan) pahalı: aynı görsel/boyut/tema için bir kez çizilip kopyalanır
  const bgCache = new Map();
  async function base(bgSrc, W = 1080, H = 1920) {
    const key = [bgSrc, W, H, UI.themeName()].join('|');
    if (!bgCache.has(key)) { bgCache.clear(); bgCache.set(key, baseRaw(bgSrc, W, H)); }
    const src = await bgCache.get(key);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.drawImage(src, 0, 0);
    return { c, x };
  }
  async function baseRaw(bgSrc, W, H) {
    await document.fonts.load('900 80px Unbounded').catch(() => {});
    await document.fonts.load('700 40px Inter').catch(() => {});
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    const bg = await loadImg(bgSrc);
    const col = bg ? UI.boost(await UI.dominant(bgSrc) || UI.theme().rgb) : UI.theme().rgb;
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, `rgb(${col.map(v => Math.round(v * .85)).join(',')})`);
    g.addColorStop(.55, `rgb(${col.map(v => Math.round(v * .3)).join(',')})`);
    g.addColorStop(1, '#0b0b10');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    if (bg) { x.save(); x.globalAlpha = .35; x.filter = 'blur(60px) saturate(1.5)'; drawImg(x, bg, -200, -200, Math.max(W, H) * 1.25, { round: 0 }); x.restore(); }
    const v = x.createLinearGradient(0, H * .35, 0, H); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.65)');
    x.fillStyle = v; x.fillRect(0, 0, W, H);
    // logo
    UI.drawLogo(x, 80, 130, 54);
    return c;
  }
  function label(x, text, px, py) { x.fillStyle = 'rgba(255,255,255,.7)'; x.font = '700 30px Inter'; x.fillText(text.toLocaleUpperCase(LANG), px, py); }

  async function deliver(canvas, name) {
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer:coarse)').matches) {
      try { await navigator.share({ files: [file] }); return; } catch { /* iptal → indir */ }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    UI.toast(t('saved'));
  }

  async function summary() {
    const c = App.ctx();
    if (c.empty) return;
    const topA = c.top('artist', 'plays', 5), topT = c.top('track', 'plays', 5), tot = c.totals(), p = c.persona();
    const heroSrc = UI.artistImg(topA[0]?.id, 800).src || UI.trackImg(topT[0]?.id, 800).src;
    const { c: cv, x } = await base(heroSrc);
    x.fillStyle = 'rgba(255,255,255,.8)'; x.font = '700 40px Unbounded'; x.textAlign = 'right';
    x.fillText(UI.periodLabel(c.period), W - 80, 130); x.textAlign = 'left';
    const hero = await loadImg(heroSrc);
    drawImg(x, hero, (W - 560) / 2, 220, 560, { name: UI.artistImg(topA[0]?.id).src ? S.A[topA[0].id][0] : '', circle: !!UI.artistImg(topA[0]?.id).src, round: 32, ytq: UI.trackImg(topT[0]?.id, 800).ytq && !UI.artistImg(topA[0]?.id).src });
    // listeler
    const colW = (W - 160 - 40) / 2;
    let y = 900;
    label(x, t('topArtists'), 80, y); label(x, t('topTracks'), 80 + colW + 40, y);
    const covers = await Promise.all(topT.map(it => loadImg(UI.trackImg(it.id, 180).src)));
    const avs = await Promise.all(topA.map(it => loadImg(UI.artistImg(it.id, 180).src)));
    for (let i = 0; i < 5; i++) {
      const yy = y + 50 + i * 110;
      if (topA[i]) {
        drawImg(x, avs[i], 80, yy, 84, { circle: true, name: S.A[topA[i].id][0] });
        x.fillStyle = '#fff'; x.font = '800 30px Unbounded'; x.fillText(String(i + 1), 184, yy + 54);
        x.font = '700 36px Inter'; x.fillText(fit(x, S.A[topA[i].id][0], colW - 160), 228, yy + 54);
      }
      if (topT[i]) {
        const cx = 80 + colW + 40;
        drawImg(x, covers[i], cx, yy, 84, { round: 12, ytq: UI.trackImg(topT[i].id, 180).ytq });
        x.fillStyle = '#fff'; x.font = '800 30px Unbounded'; x.fillText(String(i + 1), cx + 104, yy + 54);
        x.font = '700 36px Inter'; x.fillText(fit(x, S.T[topT[i].id][0], colW - 150), cx + 148, yy + 54);
      }
    }
    y = 1580;
    label(x, t('minutesC'), 80, y); label(x, t('persona'), 80 + colW + 40, y);
    x.fillStyle = '#fff'; x.font = '900 92px Unbounded'; x.fillText(UI.num(UI.mins(tot.sec)), 80, y + 105);
    x.font = '800 46px Unbounded'; x.fillText(fit(x, t('p_' + p.top), colW), 80 + colW + 40, y + 90);
    x.fillStyle = 'rgba(255,255,255,.55)'; x.font = '500 28px Inter';
    x.fillText(`${UI.num(tot.plays)} ${t('plays')} · ${UI.num(tot.tracks)} ${t('uniqueTracks').toLocaleLowerCase(LANG)} · ${UI.num(tot.artists)} ${t('uniqueArtists').toLocaleLowerCase(LANG)}`, 80, H - 80);
    deliver(cv, `allwrap-${c.period}.png`);
  }

  async function entity(kind, id) {
    const c = App.ctx();
    const st = S.entityStats(c, kind, id);
    const img = kind === 'artist' ? UI.artistImg(id, 900) : kind === 'album' ? UI.albumImg(id, 900) : UI.trackImg(id, 900);
    const { c: cv, x } = await base(img.src);
    const pic = await loadImg(img.src);
    drawImg(x, pic, 140, 260, 800, { circle: kind === 'artist', round: 36, ytq: img.ytq, name: kind === 'artist' ? S.A[id][0] : '' });
    const name = kind === 'artist' ? S.A[id][0] : kind === 'album' ? S.AL[id][0] : S.T[id][0];
    const sub = kind === 'track' ? S.T[id][1].map(a => S.A[a][0]).join(', ') : kind === 'album' ? S.A[S.AL[id][1]][0] : '';
    x.textAlign = 'center';
    label(x, `${t(kind === 'artist' ? 'artistS' : kind === 'album' ? 'album' : 'trackS')} · ${UI.periodLabel(c.period)}`, W / 2, 1170);
    x.fillStyle = '#fff'; x.font = '900 78px Unbounded'; x.fillText(fit(x, name, W - 140), W / 2, 1270);
    if (sub) { x.fillStyle = 'rgba(255,255,255,.8)'; x.font = '600 40px Inter'; x.fillText(fit(x, sub, W - 160), W / 2, 1335); }
    const rank = c.rankOf(kind, id);
    const stats = [[UI.num(st.plays), t('playsC')], [UI.num(UI.mins(st.sec)), t('minutesC')], [rank ? '#' + rank : '—', t('rank')]];
    stats.forEach(([v, l], i) => {
      const cx = 180 + i * 360;
      x.fillStyle = '#fff'; x.font = '900 72px Unbounded'; x.fillText(v, cx, 1530);
      x.fillStyle = 'rgba(255,255,255,.65)'; x.font = '700 28px Inter'; x.fillText(l.toLocaleUpperCase(LANG), cx, 1580);
    });
    if (st.first) { x.fillStyle = 'rgba(255,255,255,.55)'; x.font = '500 30px Inter'; x.fillText(`${t('firstListen')}: ${UI.date(st.first)}`, W / 2, 1720); }
    deliver(cv, `allwrap-${kind}-${id}.png`);
  }
  return { summary, entity, loadImg, drawImg, fit, deliver, base };
})();
