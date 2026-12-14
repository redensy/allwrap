/* Wrapped'ı video olarak dışa aktarma: sahneler canvas'a animasyonlu çizilir, MediaRecorder ile kaydedilir.
   Çıktı 1080×1920 (hikaye formatı). Chrome/Edge MP4, Firefox WebM üretir. YouTube sesi tarayıcı
   güvenliği gereği kayda alınamaz — video sessizdir, müzik paylaşırken (Instagram vb.) eklenebilir. */
'use strict';
const Video = (() => {
  const W = 1080, H = 1920, FPS = 30;
  const { loadImg, drawImg, fit } = Share;
  const ease = k => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);
  const back = k => { k = Math.min(1, Math.max(0, k)); const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  const PALS = [['#ff4f7b', '#7c3aed', '#1e1b4b'], ['#0ea5e9', '#1e3a8a', '#0b1026'], ['#f59e0b', '#dc2626', '#3b0a0a'],
    ['#10b981', '#065f46', '#04140f'], ['#a855f7', '#db2777', '#2a0a1e']];

  function pickMime() {
    const list = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    return list.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
  }

  // bulanık arka planı bir kez hazırla (her karede blur pahalı)
  function blurred(img) {
    const c = document.createElement('canvas'); c.width = W / 4; c.height = H / 4;
    const x = c.getContext('2d');
    if (img) { x.filter = 'blur(18px) saturate(1.6) brightness(.75)'; const s = Math.max(c.width, c.height) * 1.3; x.drawImage(img, (c.width - s) / 2, (c.height - s) / 2, s, s); }
    return c;
  }

  // Arka plan: sabit katman (gradyan + bulanık kapak + karartma) her sahne için BİR kez hazırlanır; her karede
  // sadece o katman + hazır ışık lekesi görselleri çizilir. Eskiden her kare 13-21 ms sürüyordu → video takılıyordu.
  const layerCache = new Map();
  function staticLayer(pal, img) {
    const key = pal.join() + '|' + (img ? (img._id || (img._id = Math.random())) : '');
    let c = layerCache.get(key);
    if (c) return c;
    c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, W * .6, H);
    g.addColorStop(0, pal[0]); g.addColorStop(.55, pal[1]); g.addColorStop(1, pal[2]);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    if (img) { x.globalAlpha = .85; x.drawImage(img, 0, 0, W, H); x.globalAlpha = 1; }
    const v = x.createLinearGradient(0, 0, 0, H); v.addColorStop(0, 'rgba(0,0,0,.1)'); v.addColorStop(1, 'rgba(0,0,0,.6)');
    x.fillStyle = v; x.fillRect(0, 0, W, H);
    layerCache.set(key, c);
    return c;
  }
  // yumuşak ışık lekesi: küçük canvas'a bir kez çizilir, büyütülerek kullanılır (büyütme zaten yumuşak)
  const blob = (() => {
    const mk = col => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
      const r = x.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, col); r.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = r; x.fillRect(0, 0, 128, 128); return c; };
    return [mk('rgba(51,140,237,1)'), mk('rgba(255,181,71,1)')];
  })();
  function bg(x, t, pal, img) {
    x.drawImage(staticLayer(pal, img), 0, 0);
    x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = img ? .13 : .3;
    for (let k = 0; k < 2; k++) {
      const cx = W * (k ? .85 : .1) + Math.sin(t * .7 + k * 2) * 120, cy = H * (k ? .78 : .22) + Math.cos(t * .5 + k) * 160;
      x.drawImage(blob[k], cx - 520, cy - 520, 1040, 1040);
    }
    x.restore();
  }

  function text(x, s, px, py, { font, color = '#fff', align = 'left', alpha = 1, maxW = W - 160, dy = 0 }) {
    x.save(); x.globalAlpha = Math.max(0, alpha); x.font = font; x.fillStyle = color; x.textAlign = align;
    // sığmıyorsa önce yazıyı %55'e kadar küçült, yine sığmazsa "…" ile kısalt
    const w = x.measureText(String(s)).width;
    if (w > maxW) {
      const m = font.match(/(\d+)px/);
      if (m) { const size = Math.max(+m[1] * .55, +m[1] * maxW / w * .96); x.font = font.replace(/\d+px/, Math.floor(size) + 'px'); }
    }
    x.fillText(fit(x, String(s), maxW), px, py + dy); x.restore();
  }
  // uygulamadaki sanatçı ikonu (yan paneldekiyle aynı çizim), canvas için
  const PERSON = [new Path2D('M16 8a4 4 0 1 1-8 0a4 4 0 1 1 8 0'), new Path2D('M4 21c0-4 4-6 8-6s8 2 8 6')];
  function personIcon(x, px, py, size, color) {
    x.save(); x.translate(px, py); x.scale(size / 24, size / 24);
    x.strokeStyle = color; x.lineWidth = 2.2; x.lineCap = 'round'; x.lineJoin = 'round';
    PERSON.forEach(p => x.stroke(p)); x.restore();
  }
  // metni satırlara böl (uzun isimler için)
  function wrapText(x, s, px, py, lh, maxW, opts) {
    x.save(); x.font = opts.font;
    const words = String(s).split(/\s+/); const lines = []; let line = '';
    for (const w of words) { const tl = line ? line + ' ' + w : w; if (x.measureText(tl).width > maxW && line) { lines.push(line); line = w; } else line = tl; }
    lines.push(line); x.restore();
    lines.slice(0, 3).forEach((l, i) => text(x, l, px, py + i * lh, opts));
    return Math.min(lines.length, 3);
  }
  const header = (x, label) => {
    UI.drawLogo(x, 80, 130, 50);
    x.fillStyle = 'rgba(255,255,255,.75)'; x.textAlign = 'right'; x.font = '700 36px Unbounded'; x.fillText(label, W - 80, 130); x.textAlign = 'left';
  };

  async function buildScenes(c) {
    const tot = c.totals(), p = c.persona(), r = c.records();
    const topA = c.top('artist', 'sec', 5), topT = c.top('track', 'sec', 5);
    const isAll = c.period === 'all';
    const L = s => s.toLocaleUpperCase(LANG);
    const [aImgs, tImgs] = await Promise.all([
      Promise.all(topA.map(a => loadImg(UI.artistImg(a.id, 700).src))),
      Promise.all(topT.map(tt => loadImg(UI.trackImg(tt.id, 700).src))),
    ]);
    const tYtq = topT.map(tt => UI.trackImg(tt.id, 700).ytq);
    const aBlur = blurred(aImgs[0]), tBlur = blurred(tImgs[0]);
    const minutes = UI.mins(tot.sec);
    const scenes = [];

    scenes.push({ d: 3.2, pal: PALS[0], draw(x, t) {
      const isRange = S.isRange(c.period);
      const yr = isAll ? `${new Date(S.minTs * 1000).getUTCFullYear()}–${new Date(S.maxTs * 1000).getUTCFullYear()}` : c.period;
      text(x, isAll ? t_('allTime') : isRange ? t_('customRange') : '', W / 2, 640, { font: '700 48px Unbounded', align: 'center', alpha: ease(t * 2) });
      x.save(); const k = back(t * 1.4); x.translate(W / 2, 960); x.scale(k, k);
      if (isRange) {  // özel aralık: iki satır okunur tarih (iç kod değil)
        const [f, to] = S.periodRange(c.period), o = { day: 'numeric', month: 'short', year: 'numeric' };
        text(x, UI.date(f, o), 0, -50, { font: '900 96px Unbounded', align: 'center', maxW: W - 100 });
        text(x, '– ' + UI.date(to - 86400, o), 0, 80, { font: '900 96px Unbounded', align: 'center', maxW: W - 100 });
      } else text(x, yr, 0, 0, { font: `900 ${isAll ? 150 : 260}px Unbounded`, align: 'center', maxW: W - 100 });
      x.restore();
      text(x, t_(isAll ? 'storyIntro2All' : S.isRange(c.period) ? 'storyIntro2Range' : 'storyIntro2'), W / 2, 1200, { font: '600 44px Inter', align: 'center', alpha: ease(t * 2 - 1), dy: (1 - ease(t * 2 - 1)) * 40 });
    } });

    scenes.push({ d: 4, pal: PALS[1], draw(x, t) {
      wrapText(x, isAll ? t_('storyMinutesAll') : t_('storyMinutes'), 80, 640, 66, W - 160, { font: '700 54px Unbounded', alpha: ease(t * 3) });
      const v = Math.round(minutes * ease(t / .55));
      text(x, UI.num(v), 80, 960, { font: `900 ${Math.min(240, 1500 / Math.max(4, UI.num(minutes).length))}px Unbounded`, alpha: ease(t * 4) });
      text(x, t_('minutes'), 80, 1070, { font: '900 96px Unbounded', alpha: ease(t * 3 - .5) });
      text(x, t_('storyDaysEq', { d: UI.num(tot.sec / 86400, 1) }), 80, 1200, { font: '600 44px Inter', alpha: ease(t * 2 - 1) });
      text(x, `${UI.num(tot.plays)} ${t_('plays')} · ${UI.num(tot.artists)} ${t_('uniqueArtists').toLocaleLowerCase(LANG)}`, 80, 1270, { font: '500 38px Inter', color: 'rgba(255,255,255,.75)', alpha: ease(t * 2 - 1.2) });
    } });

    if (topA[0]) scenes.push({ d: 4, pal: PALS[4], img: aBlur, draw(x, t) {
      text(x, t_('storyTopArtist'), W / 2, 420, { font: '700 54px Unbounded', align: 'center', alpha: ease(t * 3) });
      x.save(); const k = back(t * 1.6) * .85 + .15 * ease(t); x.translate(W / 2, 900); x.scale(k, k);
      drawImg(x, aImgs[0], -340, -340, 680, { circle: true, name: S.A[topA[0].id][0] }); x.restore();
      const lines = wrapText(x, S.A[topA[0].id][0], W / 2, 1420, 120, W - 140, { font: '900 112px Unbounded', align: 'center', alpha: ease(t * 2 - .7), dy: (1 - ease(t * 2 - .7)) * 50 });
      text(x, t_('storyTopArtistD', { n: UI.num(topA[0].plays), h: UI.num(topA[0].sec / 3600, 1) }), W / 2, 1420 + lines * 120 + 10, { font: '600 42px Inter', align: 'center', alpha: ease(t * 2 - 1.2) });
    } });

    const listScene = (title, items, imgs, round, pal, sub) => ({ d: 4.2, pal, draw(x, t) {
      wrapText(x, title, 80, 420, 72, W - 160, { font: '800 62px Unbounded', alpha: ease(t * 3) });
      items.forEach((it, i) => {
        const k = ease(t * 2.2 - .3 - i * .18), y = 640 + i * 240, dx = (1 - k) * 120;
        x.save(); x.globalAlpha = k;
        text(x, String(i + 1), 80 + dx, y + 130, { font: '900 90px Unbounded' });
        drawImg(x, imgs[i], 210 + dx, y, 190, round === 'circle' ? { circle: true, name: it.name } : { round: 18, ytq: tYtq[i], name: it.name });
        text(x, it.name, 440 + dx, y + 92, { font: '800 50px Inter', maxW: W - 520 });
        text(x, it.sub, 440 + dx, y + 150, { font: '500 36px Inter', color: 'rgba(255,255,255,.7)', maxW: W - 520 });
        x.restore();
      });
    } });
    if (topA.length > 1) scenes.push(listScene(t_('storyTop5A'), topA.map(a => ({ name: S.A[a.id][0], sub: `${UI.num(UI.mins(a.sec))} ${t_('minutes')}` })), aImgs, 'circle', PALS[2]));

    // gölgeli kapak bir kez hazırlanır (shadowBlur her karede çok pahalı)
    const topCover = document.createElement('canvas'); topCover.width = topCover.height = 1120;
    if (topT[0]) { const cx = topCover.getContext('2d'); cx.translate(560, 560); cx.shadowColor = 'rgba(0,0,0,.5)'; cx.shadowBlur = 80;
      drawImg(cx, tImgs[0], -400, -400, 800, { round: 28, ytq: tYtq[0], name: S.T[topT[0].id][0] }); }
    if (topT[0]) scenes.push({ d: 4, pal: PALS[0], img: tBlur, draw(x, t) {
      text(x, t_('storyTopSong'), 80, 360, { font: '700 54px Unbounded', alpha: ease(t * 3) });
      x.save(); const k = .7 + .3 * back(t * 1.5); x.translate(W / 2, 860); x.scale(k, k); x.rotate((1 - ease(t * 1.5)) * -.08);
      x.drawImage(topCover, -560, -560); x.restore();
      const lines = wrapText(x, S.T[topT[0].id][0], 80, 1440, 110, W - 160, { font: '900 100px Unbounded', alpha: ease(t * 2 - .7) });
      const yy = 1440 + lines * 110;
      text(x, S.T[topT[0].id][1].map(a => S.A[a][0]).join(', '), 80, yy, { font: '600 44px Inter', alpha: ease(t * 2 - 1) });
      text(x, t_('storyTopSongD', { n: UI.num(topT[0].plays) }), 80, yy + 70, { font: '500 40px Inter', color: 'rgba(255,255,255,.8)', alpha: ease(t * 2 - 1.3) });
    } });
    if (topT.length > 1) scenes.push(listScene(t_('storyTop5T'), topT.map(tt => ({ name: S.T[tt.id][0], sub: `${S.A[S.T[tt.id][1][0]][0]} · ${UI.num(tt.plays)}` })), tImgs, 'square', PALS[1]));

    // yeni keşifler: X yeni sanatçı, en çok da Y ile kaynaştın (hikayedeki slaytın video sürümü; tüm zamanlarda yok)
    const disc = isAll ? null : c.discoveries();
    if (disc && disc.artists.length) {
      const na = disc.artists[0], nImg = await loadImg(UI.artistImg(na.id, 700).src), nName = S.A[na.id][0];
      scenes.push({ d: 4.2, pal: PALS[3], draw(x, t) {
        text(x, t_('storyDisc'), 80, 420, { font: '700 54px Unbounded', alpha: ease(t * 3) });
        text(x, UI.num(Math.round(disc.artists.length * ease(t * 1.4))), 80, 640, { font: '900 200px Unbounded', alpha: ease(t * 3 - .2) });
        text(x, t_('storyDiscD', { n: UI.num(disc.artists.length) }), 80, 730, { font: '600 46px Inter', alpha: ease(t * 2 - .5) });
        const k = .75 + .25 * back(t * 1.4 - .5);
        x.save(); x.globalAlpha = ease(t * 2 - .7); x.translate(W / 2, 1150); x.scale(k, k);
        drawImg(x, nImg, -260, -260, 520, { circle: true, name: nName }); x.restore();
        const s = t_('storyDiscTop', { a: nName });
        wrapText(x, s, W / 2, 1550, 64, W - 160, { font: '700 52px Inter', align: 'center', alpha: ease(t * 2 - 1.1) });
      } });
    }

    const emoji = { morning: '🌅', afternoon: '☀️', evening: '🌆', night: '🌙' }[p.top];
    const hours = c.hours(), hmax = Math.max(...hours, 1);
    scenes.push({ d: 4, pal: PALS[4], draw(x, t) {
      text(x, t_('persona'), 80, 420, { font: '700 54px Unbounded', alpha: ease(t * 3) });
      text(x, emoji, 80, 600, { font: '140px sans-serif', alpha: ease(t * 3 - .3) });
      text(x, t_('p_' + p.top), 80, 760, { font: '900 92px Unbounded', alpha: ease(t * 2 - .5) });
      text(x, t_('pd_' + p.top), 80, 840, { font: '600 42px Inter', alpha: ease(t * 2 - .8) });
      // 24 saat çubukları
      const bw = (W - 160) / 24;
      for (let h = 0; h < 24; h++) {
        const k = ease(t * 2 - .6 - h * .03), bh = 520 * hours[h] / hmax * k;
        x.fillStyle = h === p.peak ? UI.theme().b : 'rgba(255,255,255,.85)';
        x.beginPath(); x.roundRect(80 + h * bw + 3, 1560 - bh, bw - 6, Math.max(bh, 2), 6); x.fill();
        if (h % 6 === 0) text(x, String(h).padStart(2, '0'), 80 + h * bw + bw / 2, 1620, { font: '600 30px Inter', align: 'center', color: 'rgba(255,255,255,.7)' });
      }
      text(x, t_('peakHour', { h: String(p.peak).padStart(2, '0') + ':00' }), 80, 1720, { font: '600 40px Inter', alpha: ease(t * 2 - 1.2) });
    } });

    if (isAll && S.years.length > 1) {
      const rows = [...S.years].reverse().map(y => {
        const yc = S.ctx(String(y), c.mask); if (yc.empty) return null;
        const a = yc.top('artist', 'sec', 1)[0]; return { y, min: UI.mins(yc.totals().sec), a: a ? S.A[a.id][0] : '—' };
      }).filter(Boolean).slice(-7);
      const max = Math.max(...rows.map(r => r.min), 1);
      scenes.push({ d: 4.5, pal: PALS[3], draw(x, t) {
        text(x, t_('yearsCompare'), 80, 420, { font: '800 62px Unbounded', alpha: ease(t * 3) });
        rows.forEach((r, i) => {
          const k = ease(t * 2 - .3 - i * .15), y = 600 + i * 170;
          x.save(); x.globalAlpha = k;
          text(x, String(r.y), 80, y + 50, { font: '900 54px Unbounded' });
          x.fillStyle = 'rgba(255,255,255,.9)'; x.beginPath(); x.roundRect(300, y + 10, Math.max(8, (W - 380) * r.min / max * k), 46, 12); x.fill();
          personIcon(x, 300, y + 80, 34, 'rgba(255,255,255,.8)');
          text(x, `${r.a} · ${UI.num(r.min)} ${t_('minShort')}`, 346, y + 110, { font: '600 34px Inter', color: 'rgba(255,255,255,.8)', maxW: W - 426 });
          x.restore();
        });
      } });
    }

    scenes.push({ d: 5, pal: PALS[2], img: aBlur, draw(x, t) {
      const k = ease(t * 2);
      x.save(); x.globalAlpha = k;
      drawImg(x, aImgs[0] || tImgs[0], (W - 440) / 2, 230, 440, { circle: !!aImgs[0] || !tImgs[0], name: topA[0] ? S.A[topA[0].id][0] : '' });
      const colW = (W - 200) / 2;
      text(x, L(t_('topArtists')), 80, 790, { font: '700 30px Inter', color: 'rgba(255,255,255,.7)' });
      text(x, L(t_('topTracks')), 120 + colW, 790, { font: '700 30px Inter', color: 'rgba(255,255,255,.7)' });
      for (let i = 0; i < 5; i++) {
        const kk = ease(t * 2.5 - .4 - i * .1);
        if (topA[i]) text(x, `${i + 1}. ${S.A[topA[i].id][0]}`, 80, 870 + i * 72, { font: '700 42px Inter', maxW: colW, alpha: kk });
        if (topT[i]) text(x, `${i + 1}. ${S.T[topT[i].id][0]}`, 120 + colW, 870 + i * 72, { font: '700 42px Inter', maxW: colW, alpha: kk });
      }
      text(x, L(t_('minutesC')), 80, 1330, { font: '700 30px Inter', color: 'rgba(255,255,255,.7)' });
      text(x, L(t_('persona')), 120 + colW, 1330, { font: '700 30px Inter', color: 'rgba(255,255,255,.7)' });
      text(x, UI.num(minutes), 80, 1430, { font: '900 88px Unbounded', maxW: colW });
      text(x, t_('p_' + p.top), 120 + colW, 1420, { font: '800 48px Unbounded', maxW: colW });
      text(x, t_('storyEnd'), W / 2, 1700, { font: '800 52px Unbounded', align: 'center', alpha: ease(t * 2 - 1.5) });
      x.restore();
    } });
    return scenes;
  }
  const t_ = (k, v) => t(k, v);

  // ilerleme katmanı
  function overlay() {
    let el = document.getElementById('videoOverlay');
    if (!el) {
      el = document.createElement('div'); el.id = 'videoOverlay'; el.className = 'video-overlay';
      el.innerHTML = `<div class="vo-box"><div class="vo-prev"></div><b class="vo-t"></b><div class="vo-bar"><i></i></div><p class="vo-n"></p><button class="btn glass vo-cancel"></button></div>`;
      document.body.appendChild(el);
    }
    el.querySelector('.vo-t').textContent = t('videoRendering');
    el.querySelector('.vo-n').textContent = t('videoKeepOpen');
    el.querySelector('.vo-cancel').textContent = t('cancel');
    el.hidden = false;
    return el;
  }

  let busy = false;
  async function record() {
    if (busy) return;
    const c = App.ctx();
    if (c.empty) return;
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { UI.toast(t('videoUnsupported')); return; }
    busy = true;
    const ov = overlay();
    let cancelled = false;
    ov.querySelector('.vo-cancel').onclick = () => { cancelled = true; };
    try {
      await document.fonts.load('900 80px Unbounded').catch(() => {});
      await document.fonts.load('700 40px Inter').catch(() => {});
      const scenes = await buildScenes(c);
      const total = scenes.reduce((a, s) => a + s.d, 0);
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const x = cv.getContext('2d');
      const prev = ov.querySelector('.vo-prev'); prev.innerHTML = ''; prev.appendChild(cv);
      const mime = pickMime();
      const stream = cv.captureStream(FPS);
      const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 10_000_000 });
      const chunks = [];
      rec.ondataavailable = e => e.data.size && chunks.push(e.data);
      const done = new Promise(res => rec.onstop = res);
      const draw = time => {
        let acc = 0;
        for (let i = 0; i < scenes.length; i++) {
          const s = scenes[i];
          if (time < acc + s.d || i === scenes.length - 1) {
            const lt = Math.min(time - acc, s.d);
            bg(x, time, s.pal, s.img);
            header(x, UI.periodLabel(c.period));
            x.save();
            // sahne geçişi: hızlı fade
            const fin = Math.min(1, lt / .35), fout = Math.min(1, (s.d - lt) / .3);
            x.globalAlpha = i === scenes.length - 1 ? fin : Math.min(fin, fout);
            s.draw(x, lt);
            x.restore();
            // ilerleme çubukları
            scenes.forEach((_, k) => {
              const bw = (W - 80 - (scenes.length - 1) * 8) / scenes.length;
              x.fillStyle = 'rgba(255,255,255,.3)'; x.fillRect(40 + k * (bw + 8), 40, bw, 6);
              x.fillStyle = '#fff'; x.fillRect(40 + k * (bw + 8), 40, bw * (k < i ? 1 : k > i ? 0 : lt / s.d), 6);
            });
            return;
          }
          acc += s.d;
        }
      };
      draw(0);
      rec.start(250);
      const t0 = performance.now();
      await new Promise(res => {
        const step = () => {
          const el = (performance.now() - t0) / 1000;
          if (cancelled || el >= total + .3) return res();
          draw(Math.min(el, total));
          ov.querySelector('.vo-bar i').style.width = Math.min(100, el / total * 100) + '%';
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      rec.stop(); await done;
      stream.getTracks().forEach(tr => tr.stop());
      if (!cancelled) {
        let type = (mime || 'video/webm').split(';')[0];
        let blob = new Blob(chunks, { type });
        // Firefox sadece WebM kaydedebiliyor: uygulama run.sh ile açıldıysa yerel sunucu ffmpeg ile MP4'e çevirir
        if (!type.includes('mp4') && location.protocol.startsWith('http')) {
          ov.querySelector('.vo-t').textContent = t('videoConverting');
          try {
            const r = await fetch('convert', { method: 'POST', body: blob, headers: { 'Content-Type': type } });
            if (r.ok) { blob = await r.blob(); type = 'video/mp4'; }
          } catch { /* sunucu yok / ffmpeg yok: WebM olarak kalır */ }
        }
        const ext = type.includes('mp4') ? 'mp4' : 'webm';
        const file = new File([blob], `allwrap-${c.period}.${ext}`, { type });
        if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer:coarse)').matches) {
          try { await navigator.share({ files: [file] }); } catch { /* iptal */ }
        } else {
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        }
        UI.toast(ext === 'mp4' ? t('videoSaved') : t('videoSavedWebm'));
      }
    } catch (e) {
      console.error(e); UI.toast('⚠️ ' + e.message);
    } finally {
      busy = false; ov.hidden = true;
    }
  }
  // test/önizleme: ?vframe=<saniye> ile tek kare göster
  async function still(sec) {
    const c = App.ctx();
    await document.fonts.load('900 80px Unbounded').catch(() => {});
    const scenes = await buildScenes(c);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    let acc = 0, i = 0;
    while (i < scenes.length - 1 && sec >= acc + scenes[i].d) acc += scenes[i++].d;
    const s = scenes[i]; bg(x, sec, s.pal, s.img); header(x, UI.periodLabel(c.period)); s.draw(x, Math.min(sec - acc, s.d));
    cv.style.cssText = 'position:fixed;inset:0;margin:auto;height:100vh;z-index:200;background:#000';
    document.body.appendChild(cv);
  }
  return { record, still };
})();
