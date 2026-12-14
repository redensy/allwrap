/* Ortak arayüz yardımcıları: biçimlendirme, kapaklar, satırlar, tooltip, oynatıcı, renk çıkarma */
'use strict';
const UI = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LAZY = /eager/.test(location.search) ? '' : ' loading="lazy"';
  const locale = () => (LANG === 'tr' ? 'tr-TR' : 'en-US');
  const num = (v, d = 0) => (v ?? 0).toLocaleString(locale(), { maximumFractionDigits: d, minimumFractionDigits: d });
  const compact = v => v >= 10000 ? new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(v) : num(v);
  const mins = sec => Math.round(sec / 60);
  const hrs = sec => sec / 3600;
  const pct = (v, d = 0) => num(v * 100, d);
  const P = v => LANG === 'tr' ? '%' + v : v + '%';  // yüzde işareti: TR önde, EN sonda
  // Tek ikon seti: yan panel, satırlar, ipuçları, hikaye — şarkı/sanatçı/albüm her yerde aynı sembol
  // ——— renk teması: CSS değişkenlerinden okunur (canvas/SVG çizimleri için) ———
  const THEMES = ['sunset', 'ocean', 'forest', 'violet', 'amber', 'mono'];
  let thc = null;
  function theme() {
    if (thc) return thc;
    const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim();
    return thc = { a: v('--accent') || '#ff4f7b', b: v('--accent-2') || '#ffb547', c: v('--a3') || '#7c5cff',
      rgb: (v('--a1') || '255, 79, 123').split(',').map(Number), rgb2: (v('--a2') || '255, 181, 71').split(',').map(Number) };
  }
  const themeName = () => document.documentElement.dataset.theme || 'sunset';
  function setTheme(k) {
    if (k === 'sunset') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = k;
    localStorage.setItem('theme', k); thc = null;
    document.dispatchEvent(new CustomEvent('allwrap:theme'));
  }
  // deneysel tam temalar (stil): renkten bağımsız, html[data-style]
  const STYLES = ['default', 'sharp', 'neon', 'retro', 'bubble', 'editorial', 'chrome', 'aero', 'xp', 'minimal'];
  // kullanıcının kendi arka plan görseli (yalnız bu tarayıcıda, localStorage; en fazla 1920 px'e küçültülür)
  function setBg(dataUrl) {
    const h = document.documentElement;
    if (dataUrl) { localStorage.setItem('bgImg', dataUrl); h.style.setProperty('--user-bg', `url("${dataUrl}")`); h.dataset.bg = '1'; }
    else { localStorage.removeItem('bgImg'); h.style.removeProperty('--user-bg'); delete h.dataset.bg; }
  }
  function bgFromFile(file) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1920 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
        try { setBg(c.toDataURL('image/jpeg', .85)); res(); } catch (e) { rej(e); }
      };
      img.onerror = rej; img.src = URL.createObjectURL(file);
    });
  }
  const styleName = () => document.documentElement.dataset.style || 'default';
  function setStyle(k) {
    if (k === 'default') delete document.documentElement.dataset.style; else document.documentElement.dataset.style = k;
    localStorage.setItem('style', k); document.dispatchEvent(new CustomEvent('allwrap:theme'));
  }
  const ICONS = {
    overview: '<path d="M3 12 12 3l9 9"/><path d="M5 10v10h14V10"/>',
    tracks: '<circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><path d="M9 18V5l12-2v13"/>',
    artists: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    albums: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
    habits: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
    discover: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    timeline: '<path d="M3 6h18M3 12h12M3 18h7"/>',
    youtube: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/>',
    lists: '<path d="M4 6h11M4 12h11M4 18h7"/><path d="M18 14v6l4-3z"/>',
    share: '<rect x="6" y="3" width="12" height="18" rx="3"/><path d="M9 15h6M9 11h6"/><circle cx="12" cy="7" r=".6"/>',
    more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  };
  ICONS.history = '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 8v4l3 2"/>';
  ICONS.calendar = '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>';
  // (i) açıklama butonu: i18n'de i_<key> varsa gösterilir; metin bizim i18n'imizden gelir (+ isteğe bağlı ek HTML)
  const info = (key, extra = '') => {
    const s = I18N[LANG]['i_' + key] ?? I18N.tr['i_' + key];
    if (!s && !extra) return '';
    const body = `<p>${esc(s || '')}</p>${extra}`;
    return `<span class="info-btn" role="button" tabindex="0" aria-label="${esc(t('aInfo'))}" aria-haspopup="dialog" data-tip="${esc(body)}">i</span>`;
  };
  // allwrap logosu: küçük kalın "a" + üstüne iki yay ("ll"), yanında "wrap." — wrap'ın x-yüksekliği yaylarla aynı
  let logoN = 0;
  const logoMark = (cls = 'brand-mark') => { const id = 'lg' + (logoN++);
    return `<svg class="${cls}" viewBox="0 0 72 56" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="64" y2="56"><stop offset="0" style="stop-color:var(--accent)"/><stop offset="1" style="stop-color:var(--accent-2)"/></linearGradient></defs><g fill="none" stroke-linecap="round"><g stroke="currentColor" stroke-width="8"><circle cx="17" cy="39.5" r="9.5"/><path d="M26.5 32v17.5"/></g><g stroke="url(#${id})" stroke-width="7"><path d="M18 17.5c16 0 26 11 26 34.5"/><path d="M18 4c25 0 40 17 40 48"/></g></g></svg>`; };
  const logoHtml = () => `<span class="logo-inline">${logoMark('lm')}wrap<b>.</b><span class="sr-only">allwrap</span></span>`;
  // canvas'a çiz (paylaşım görseli / video): X = sol kenar, Y = yazı tabanı, fs = "wrap" punto. Toplam genişliği döndürür.
  const MARK_A = new Path2D('M26.5 32v17.5'), MARK_O = new Path2D(), MARK_L1 = new Path2D('M18 17.5c16 0 26 11 26 34.5'), MARK_L2 = new Path2D('M18 4c25 0 40 17 40 48');
  MARK_O.arc(17, 39.5, 9.5, 0, Math.PI * 2);
  function drawLogo(x, X, Y, fs) {
    const h = fs * .648, k = h / 56;
    x.save(); x.translate(X, Y - h); x.scale(k, k); x.lineCap = 'round';
    x.strokeStyle = '#fff'; x.lineWidth = 8; x.stroke(MARK_O); x.stroke(MARK_A);
    const g = x.createLinearGradient(0, 0, 64, 56); g.addColorStop(0, theme().a); g.addColorStop(1, theme().b);
    x.strokeStyle = g; x.lineWidth = 7; x.stroke(MARK_L1); x.stroke(MARK_L2);
    x.restore();
    x.save(); x.font = `800 ${fs}px Unbounded`; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    if ('letterSpacing' in x) x.letterSpacing = `${-.04 * fs}px`;
    const tx = X + fs * .893; x.fillStyle = '#fff'; x.fillText('wrap', tx, Y);
    const w = x.measureText('wrap').width; x.fillStyle = theme().a; x.fillText('.', tx + w, Y);
    const total = tx + w + x.measureText('.').width - X; x.restore();
    return total;
  }
  const KIND_ICON = { artist: 'artists', track: 'tracks', album: 'albums' };
  const ico = kind => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[KIND_ICON[kind] || kind]}</svg>`;
  // favoriler: başta ortak yıldız, altında her biri kendi satırında (sanatçı / şarkı)
  // Favori satırları: her satırın kendi etiketi var (Favori sanatçı / Favori şarkı) — şarkının sanatçısıyla karışmasın
  // Favori satırları: küçük görsel (sanatçı fotoğrafı ya da simge) solda, renkli etiket üstte, ad altta tam genişlikte
  // (en fazla 2 satır; tam ad üzerine gelince). Fotoğraf yüklenmezse baş harfli yedek görünür.
  const favLines = lines => `<div class="favs"><div class="fav-l">${lines.filter(l => l && l.text != null).map(l => {
    const po = l.kind === 'artist' && l.id != null ? artistImg(l.id, 360) : {}, pic = po.src;  // ana sayfa rafıyla aynı boy → önbellekten gelir
    const vis = pic ? `<span class="fav-av">${ph(l.text)}<img src="${esc(pic)}" alt=""${LAZY} decoding="async" crossorigin="anonymous"${po.ytq ? ' class="ytq"' : ''} onerror="UI.imgErr(this)"></span>` : ico(l.kind);
    return `<div class="fl fl-${l.kind}" title="${esc(l.text)}">${vis}<em>${esc(t(l.kind === 'artist' ? 'favArtistL' : 'favTrackL'))}</em><span>${esc(l.text)}</span></div>`;
  }).join('')}</div></div>`;
  const dur = sec => {
    sec = Math.round(sec);
    if (sec < 3600) return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    return `${h} ${t('hourShort')} ${m} ${t('minShort')}`;
  };
  const date = (ts, opts = { day: 'numeric', month: 'long', year: 'numeric' }) =>
    new Date(ts * 1000).toLocaleDateString(locale(), { ...opts, timeZone: 'UTC' });
  const dayDate = d => date(d * 86400);
  const monthName = (m, long) => t(long ? 'monthsLong' : 'months').split(',')[m];
  const periodLabel = p => {
    if (p === 'all') return t('allTime');
    if (S.isRange(p)) {
      const [f, tt] = S.periodRange(p), o = { day: 'numeric', month: 'short', year: 'numeric' };
      return `${date(f, o)} – ${date(tt - 86400, o)}`;
    }
    return p;
  };

  // --------------------------------------------------- görseller
  const COLORS = ['#ff4f7b', '#7c5cff', '#ffb547', '#00b3a4', '#338ced', '#e76624', '#db2777', '#10b981'];
  const hashColor = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) | 0; return COLORS[Math.abs(h) % COLORS.length]; };
  const initials = s => String(s || '?').replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '♪';

  // Görseller allwrap sunucusu üzerinden (/img): her görsel bir kez indirilip diskte saklanır, Google'a sırayla
  // gidilir (aynı anda çok istek → 429). Tek dosyalık HTML'de (sunucu yok) doğrudan adres kullanılır.
  const PROXY = (/^https?:/.test(location.protocol) && !window.ALLWRAP_WEB);
  const px = u => PROXY && u && /^https:\/\//.test(u) ? `img?u=${encodeURIComponent(u)}` : u;
  const unpx = u => { const m = /^img\?u=([^&]+)/.exec(u || ''); return m ? decodeURIComponent(m[1]) : u; };
  // istenen boyu 3 sabit boya yuvarla: aynı görsel farklı boylarda tekrar tekrar indirilmesin
  const bucket = size => size <= 130 ? 120 : size <= 400 ? 360 : 720;
  const wrap = o => (o.src = px(o.src), o);
  // Kapak URL'si: googleusercontent → istenen boy; yoksa YouTube küçük resmi (kırpılarak)
  const trackImg = (id, size = 300) => wrap(trackRaw(id, bucket(size)));
  function trackRaw(id, size) {
    const tr = S.T[id];
    if (!tr) return { src: '' };
    const img = tr[5], vid = tr[4];
    if (img && /googleusercontent|ggpht/.test(img)) return { src: `${img}=w${size}-h${size}-l90-rj` };
    if (img) return { src: img };
    if (vid) {
      if (size <= 180) return { src: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg` };
      return { src: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`, ytq: true };
    }
    return { src: '' };
  }
  function albumImg(id, size = 300) {
    const al = S.AL[id];
    if (!al) return { src: '' };
    size = bucket(size);
    if (al[2] && /googleusercontent|ggpht/.test(al[2])) return wrap({ src: `${al[2]}=w${size}-h${size}-l90-rj` });
    if (al[2]) return wrap({ src: al[2] });
    const tid = S.T.findIndex(t => t[2] === id);
    return tid >= 0 ? trackImg(tid, size) : { src: '' };
  }
  function artistImg(id, size = 300) {
    const a = S.A[id];
    if (a && a[1]) return wrap({ src: `${a[1]}=s${bucket(size)}-c-k-c0x00ffffff-no-rj` });
    // fotoğrafı yok: en çok dinlenen şarkısının kapağı (veri a[3]'te o şarkının sırasını verir)
    if (a && a[3] >= 0) return trackImg(a[3], size);
    return { src: '' };
  }
  function imgTag(o, alt) {
    if (!o.src) return '';
    return `<img src="${esc(o.src)}" alt=""${LAZY} decoding="async" crossorigin="anonymous"${o.ytq ? ' class="ytq"' : ''} onerror="UI.imgErr(this)">`;
  }
  function imgErr(el) {
    // hq720/maxres yoksa düşük çözünürlüğe in, o da yoksa yer tutucu
    const src = el.getAttribute('src');
    if (/hqdefault/.test(src)) { el.src = src.replace('hqdefault', 'mqdefault'); el.classList.remove('ytq'); return; }
    // sunucu getiremediyse (ya da /img yok: dışa aktarılmış sayfa) bir kez doğrudan adresi dene
    if (/^img\?u=/.test(src)) { el.src = unpx(src); return; }
    // Google çok sayıda görsel birden istenince geçici 429 verebiliyor: bir kez, biraz bekleyip tekrar dene
    // (en fazla 3 kez, giderek uzayan aralıklarla: ~2, ~5, ~10 sn)
    const n = +(el.dataset.retry || 0);
    if (/googleusercontent|ggpht/.test(src) && n < 3) {
      el.dataset.retry = n + 1;
      const base = src.replace(/[?&]r=\d+$/, '');
      setTimeout(() => { el.src = base + (base.includes('?') ? '&' : '?') + 'r=' + (n + 1); }, [1500, 4000, 9000][n] + Math.random() * 2500);
      return;
    }
    el.remove();
  }
  const ph = (name) => `<div class="ph" style="background:linear-gradient(135deg, ${hashColor(name)}, #1b1b24)">${esc(initials(name))}</div>`;
  function cover(kind, id, size = 300, extra = '') {
    const name = kind === 'track' ? S.T[id]?.[0] : S.AL[id]?.[0];
    const o = kind === 'track' ? trackImg(id, size) : albumImg(id, size);
    return `<div class="cover" ${extra}>${ph(name)}${imgTag(o, name)}</div>`;
  }
  function avatar(id, size = 300, extra = '') {
    const name = S.A[id]?.[0];
    return `<div class="avatar" data-aid="${id}" ${extra}>${ph(name)}${imgTag(artistImg(id, size), name)}</div>`;
  }
  // iç içe <a> geçersiz olduğu için span + global tıklama yakalayıcı (app.js) kullanılır
  const artistLinks = (ids, max = 3) => ids.slice(0, max).map(a => `<span class="alink" role="link" tabindex="0" data-href="#/artist/${a}">${esc(S.A[a][0])}</span>`).join(', ');
  const href = (kind, id) => `#/${kind}/${id}`;

  // --------------------------------------------------- bileşenler
  function row({ kind, id, rank, value, sub, bar, compact: cmp, move }) {
    const isA = kind === 'artist';
    const title = kind === 'track' ? S.T[id][0] : kind === 'album' ? S.AL[id][0] : S.A[id][0];
    const subt = sub ?? (kind === 'track' ? artistLinks(S.T[id][1]) : kind === 'album' ? esc(S.A[S.AL[id][1]][0]) : '');
    const mv = move == null ? '' : move === 'new' ? `<span class="move new">${t('newThisYear')}</span>`
      : move > 0 ? `<span class="move up">▲${move > 99 ? '99+' : move}</span>` : move < 0 ? `<span class="move down">▼${-move > 99 ? '99+' : -move}</span>` : '';
    return `<a class="row${cmp ? ' compact' : ''}" href="${href(kind, id)}">
      <span class="rk">${rank ?? ''}</span>
      ${isA ? avatar(id, 120) : cover(kind, id, 120)}
      <div class="main"><div class="t"><span class="tt">${esc(title)}</span>${mv}</div><div class="s">${subt}</div>
      ${bar != null ? `<div class="bar"><i style="width:${(bar * 100).toFixed(1)}%"></i></div>` : ''}</div>
      <div class="v">${value ?? ''}</div></a>`;
  }
  function tile({ kind, id, rank, sub }) {
    const isA = kind === 'artist';
    const title = kind === 'track' ? S.T[id][0] : kind === 'album' ? S.AL[id][0] : S.A[id][0];
    const play = kind === 'track' && S.T[id][4] ? `<button class="play-fab" onclick="event.preventDefault();event.stopPropagation();UI.play(${id})" aria-label="${t('play')}"><svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg></button>` : '';
    return `<a class="tile${isA ? ' artist' : ''}" href="${href(kind, id)}">
      <div class="tile-wrap">${rank ? `<span class="rank-badge">${rank}</span>` : ''}${isA ? avatar(id, 360) : cover(kind, id, 360)}${play}</div>
      <div class="t">${esc(title)}</div><div class="s">${sub ?? ''}</div></a>`;
  }
  function podium(kind, items, subFn) {
    return `<div class="podium">${items.slice(0, 3).map((x, i) => {
      const o = kind === 'artist' ? artistImg(x.id, 600) : kind === 'album' ? albumImg(x.id, 600) : trackImg(x.id, 600);
      const name = kind === 'track' ? S.T[x.id][0] : kind === 'album' ? S.AL[x.id][0] : S.A[x.id][0];
      return `<a class="pod${i === 0 ? ' first' : ''}" href="${href(kind, x.id)}">
        <div class="bgimg${o.ytq ? ' ytq' : ''}" style="background-image:url('${esc(o.src)}'), linear-gradient(135deg, ${hashColor(name)}, #111)"></div>
        <span class="n">${i + 1}</span><div class="info"><div class="t">${esc(name)}</div><div class="s">${subFn(x)}</div></div></a>`;
    }).join('')}</div>`;
  }
  function fact({ icon, media, k, val, ctx, href: h }) {
    return `<${h ? `a href="${h}"` : 'div'} class="card fact${h ? ' click' : ''}">
      ${media || `<div class="ic">${icon}</div>`}
      <div class="body"><div class="k">${k}</div><div class="val">${val}</div><div class="ctx">${ctx || ''}</div></div></${h ? 'a' : 'div'}>`;
  }
  /** Karşılaştırma etiketi: tarih aralığında "önceki N güne göre", yılda "önceki yıla göre" */
  function vsPrevN(period) {
    if (!S.isRange(period)) return 0;
    const [f, tt] = S.periodRange(period);
    return Math.round((tt - f) / 86400);
  }
  function vsPrev() { const n = vsPrevN(App.state.period); return n ? t('vsPrevR', { n: num(n) }) : t('vsPrev'); }
  function kpi(label, value, delta, cls = '') {
    let d = '';
    if (delta != null && isFinite(delta)) {
      const up = delta >= 0;
      d = `<span class="d ${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${UI.P(num(Math.abs(delta) * 100))}<span class="vs"> · ${UI.vsPrev()}</span></span>`;
    }
    return `<div class="card kpi ${cls}"><span class="l">${label}</span><span class="v">${value}</span>${d}</div>`;
  }
  const secH = (title, sub, right = '') => `<div class="sec-h"><div><h2>${title}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${right}</div>`;

  // --------------------------------------------------- tooltip
  const tip = $('#tip');
  function showTip(html, x, y) {
    tip.innerHTML = html; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    let left = x + 14, top = y + 14;
    if (left + r.width > innerWidth - 8) left = x - r.width - 14;
    if (top + r.height > innerHeight - 8) top = y - r.height - 14;
    tip.style.left = Math.max(8, left) + 'px'; tip.style.top = Math.max(8, top) + 'px';
  }
  const hideTip = () => { tip.hidden = true; };

  // --------------------------------------------------- renk çıkarma
  const colorCache = new Map();
  function dominant(src) {
    if (!src) return Promise.resolve(null);
    if (colorCache.has(src)) return colorCache.get(src);
    const p = new Promise(res => {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = c.height = 24;
          const x = c.getContext('2d', { willReadFrequently: true });
          x.drawImage(img, img.width * .15, img.height * .15, img.width * .7, img.height * .7, 0, 0, 24, 24);
          const d = x.getImageData(0, 0, 24, 24).data;
          let best = null, bs = -1, avg = [0, 0, 0];
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i], g = d[i + 1], b = d[i + 2];
            avg[0] += r; avg[1] += g; avg[2] += b;
            const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
            const sat = mx ? (mx - mn) / mx : 0, val = mx / 255;
            const score = sat * 1.3 + val * .6 - (val > .95 && sat < .1 ? 1 : 0) - (val < .15 ? 1 : 0);
            if (score > bs) { bs = score; best = [r, g, b]; }
          }
          res(best && bs > .5 ? best : avg.map(v => Math.round(v / (d.length / 4))));
        } catch { res(null); }
      };
      img.onerror = () => res(null);
      img.src = src;
    });
    colorCache.set(src, p);
    return p;
  }
  // sayfanın arka plan rengi + bulanık kapak
  let ambTurn = 0;
  function ambient(src) {
    const layers = document.querySelectorAll('.amb-img');
    const next = layers[ambTurn % 2], prev = layers[(ambTurn + 1) % 2];
    ambTurn++;
    if (!src) { layers.forEach(l => l.classList.remove('on')); return; }
    next.style.backgroundImage = `url("${src}")`;
    next.classList.add('on'); prev.classList.remove('on');
    dominant(src).then(c => { if (c) document.documentElement.style.setProperty('--dyn', boost(c).join(',')); });
  }
  function boost([r, g, b]) {
    // koyu tema için rengi canlandır
    const mx = Math.max(r, g, b) || 1, k = Math.max(1, 200 / mx);
    return [r, g, b].map(v => Math.min(255, Math.round(v * k)));
  }

  // --------------------------------------------------- oynatıcı
  function play(id) {
    const tr = S.T[id];
    if (!tr || !/^[\w-]{11}$/.test(tr[4] || '')) return;
    $('#playerFrame').innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${tr[4]}?autoplay=1&rel=0&modestbranding=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
    $('#playerTitle').textContent = tr[0];
    $('#playerArtist').textContent = tr[1].map(a => S.A[a][0]).join(', ');
    $('#player').hidden = false;
  }
  function stopPlayer() { $('#playerFrame').innerHTML = ''; $('#player').hidden = true; }

  let toastT;
  function toast(msg) {
    const el = $('#toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 2600);
  }

  return { setBg, bgFromFile, P, THEMES, theme, themeName, setTheme, STYLES, styleName, setStyle, px, ICONS, ico, info, logoMark, logoHtml, drawLogo, favLines, $, esc, num, compact, mins, hrs, pct, dur, date, dayDate, monthName, periodLabel, trackImg, albumImg, artistImg,
    imgTag, imgErr, cover, avatar, artistLinks, row, tile, podium, fact, kpi, vsPrev, vsPrevN, secH, showTip, hideTip, dominant, ambient,
    play, stopPlayer, toast, hashColor, initials, boost, ph };
})();

/* Yatay kart rafları (.shelf, .months): sağ/sol ok düğmeleri. Tekerlek/sürükleme serbest kayar;
   hizalama sadece oklarda: bir sonraki (ya da önceki) sayfanın ilk kartı rafın başına oturur. */
(() => {
  const SEL = '.shelf, .months, .periods';
  const svg = d => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  function sync(el, w) {
    const max = el.scrollWidth - el.clientWidth;
    w.classList.toggle('hs-none', max <= 2);
    w.querySelector('.hs-prev').disabled = el.scrollLeft <= 2;
    w.querySelector('.hs-next').disabled = el.scrollLeft >= max - 2;
  }
  function go(el, dir) {
    const kids = [...el.children], base = el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft || 0);
    const pos = k => k.getBoundingClientRect().left - base + el.scrollLeft;  // kartın raf içindeki konumu
    const s = el.scrollLeft, w = el.clientWidth;
    let target;
    if (dir > 0) {
      const k = kids.find(k => pos(k) + k.offsetWidth > s + w + 1);  // yarım görünen ilk kart
      target = k ? pos(k) : el.scrollWidth;
    } else {
      const k = kids.find(k => pos(k) >= s - w - 1);  // bir sayfa gerideki ilk kart
      target = k && pos(k) < s - 1 ? pos(k) : 0;
    }
    el.scrollTo({ left: target, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function enhance(el) {
    if (el.parentElement?.classList.contains('hs-wrap')) return;
    const w = document.createElement('div');
    w.className = 'hs-wrap';
    el.replaceWith(w);
    w.innerHTML = `<button type="button" class="hs-btn hs-prev" aria-label="‹">${svg('M15 6l-6 6 6 6')}</button><button type="button" class="hs-btn hs-next" aria-label="›">${svg('M9 6l6 6-6 6')}</button>`;
    w.insertBefore(el, w.firstChild);
    w.querySelector('.hs-prev').onclick = () => go(el, -1);
    w.querySelector('.hs-next').onclick = () => go(el, 1);
    let raf = 0;
    const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; sync(el, w); }); };
    el.addEventListener('scroll', later, { passive: true });
    new ResizeObserver(later).observe(el);
    sync(el, w);
  }
  const scan = root => root.querySelectorAll?.(SEL).forEach(enhance);
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches(SEL)) enhance(n); else scan(n); } })
    .observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => scan(document));
})();

/* Kart ızgaraları (.facts, .kpis, .buckets, .g-auto, .wait-grid): sığan sütun sayısını CSS belirler, ama son satırda
   tek kart kalmasın diye kart sayısına göre dengelenir (ör. 6 kart, 5 sütun sığıyor → 3+3). Genişlik değişince yeniden. */
(() => {
  const SEL = '.facts, .kpis, .buckets, .g-auto, .wait-grid';
  function balance(el) {
    // hücre sayısı (span 2 olan kart iki hücre)
    const n = [...el.children].reduce((a, k) => { const cs = getComputedStyle(k); return cs.display === 'none' ? a : a + (+(/span (\d+)/.exec(cs.gridColumnStart) || [0, 1])[1]); }, 0);
    el.style.gridTemplateColumns = '';
    const last = [...el.children].filter(k => getComputedStyle(k).display !== 'none').pop();
    if (el._wide) { el._wide.style.gridColumn = ''; el._wide = null; }
    if (!n) return;
    const max = getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length;  // CSS'e göre sığan
    if (max <= 1) return;
    let best = max, score = -1;
    if (n <= max) best = n;
    else for (let c = max; c >= Math.max(2, Math.ceil(max / 2)); c--) {
      const fill = (n % c || c) / c;  // son satırın doluluğu
      if (fill > score + 1e-9) { score = fill; best = c; }
    }
    if (best !== max) el.style.gridTemplateColumns = `repeat(${best}, minmax(0, 1fr))`;
    // 2 sütunda tek kart artarsa (ör. telefonda): son kart satırı boydan boya kaplasın
    if (best === 2 && n % 2 && last) { last.style.gridColumn = '1 / -1'; el._wide = last; }
  }
  const ro = new ResizeObserver(es => es.forEach(e => {
    const w = Math.round(e.contentRect.width);
    // bir sonraki karede uygula: aynı ölçüm turunda düzen değiştirmek "ResizeObserver loop" uyarısı verir
    if (e.target._bw !== w) { e.target._bw = w; requestAnimationFrame(() => balance(e.target)); }
  }));
  const watch = el => { if (el._bal) return; el._bal = 1; ro.observe(el); new MutationObserver(() => balance(el)).observe(el, { childList: true }); };
  new MutationObserver(ms => { for (const m of ms) for (const nd of m.addedNodes) if (nd.nodeType === 1) { if (nd.matches(SEL)) watch(nd); nd.querySelectorAll?.(SEL).forEach(watch); } })
    .observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => document.querySelectorAll(SEL).forEach(watch));
})();

/* Yan yana liste kartları (.grid.g2 içinde .rows olan kartlar): uzunlukları çok farklıysa (10 satır ↔ 1 satır)
   aynı başlık altındaki ardışık liste kartlarını uzunluğa göre eşleştir; tek kalan en uzun kart tam genişlikte,
   satırları iki sütunda. Uzunluklar zaten yakınsa hiçbir şeye dokunma. */
(() => {
  const isList = el => el.classList?.contains('card') && el.querySelector(':scope > .rows, :scope .rows');
  const listGrid = g => g.matches('.grid.g2') && g.children.length && [...g.children].every(isList);
  function pack(view) {
    if (matchMedia('(max-width: 900px)').matches) return;  // tek sütunda gerek yok
    const grids = [...view.querySelectorAll('.grid.g2')].filter(listGrid);
    const done = new Set();
    for (const g of grids) {
      if (done.has(g) || g.dataset.packed) continue;
      // ardışık kardeş liste ızgaraları tek havuz
      const run = [g];
      for (let n = g.nextElementSibling; n && listGrid(n); n = n.nextElementSibling) run.push(n);
      run.forEach(x => { done.add(x); x.dataset.packed = 1; });
      const cards = run.flatMap(x => [...x.children]);
      if (cards.length < 2) continue;
      run.forEach(x => x.style.alignItems = 'start');
      const h = new Map(cards.map(c => [c, c.offsetHeight]));
      run.forEach(x => x.style.alignItems = '');
      // şu anki eşleşmeler yeterince dengeli mi?
      let ok = true;
      for (const x of run) for (let i = 0; i + 1 < x.children.length; i += 2) {
        const a = h.get(x.children[i]), b = h.get(x.children[i + 1]);
        if (Math.min(a, b) / Math.max(a, b) < .6) ok = false;
      }
      if (run.some(x => x.children.length % 2)) ok = false;
      if (ok) continue;
      const pos = new Map(cards.map((c, i) => [c, i]));
      const sorted = [...cards].sort((a, b) => h.get(a) - h.get(b));
      const wide = sorted.length % 2 ? sorted.pop() : null;  // tek kalan: en uzun → tam genişlik
      const pairs = [];
      for (let i = 0; i < sorted.length; i += 2) pairs.push([sorted[i], sorted[i + 1]].sort((a, b) => pos.get(a) - pos.get(b)));
      pairs.sort((p, q) => Math.min(pos.get(p[0]), pos.get(p[1])) - Math.min(pos.get(q[0]), pos.get(q[1])));
      const order = pairs.flat();
      if (wide) { wide.classList.add('wide-list'); const rs = wide.querySelector('.rows'); if (rs) rs.style.gridTemplateRows = `repeat(${Math.ceil(rs.children.length / 2)}, auto)`; order.splice(pos.get(wide) >= cards.length / 2 ? order.length : 0, 0, wide); }
      order.forEach(c => g.appendChild(c));
      run.slice(1).forEach(x => { if (!x.children.length) x.remove(); });
    }
  }
  document.addEventListener('DOMContentLoaded', () => {
    const view = document.getElementById('view');
    if (!view) return;
    new MutationObserver(() => requestAnimationFrame(() => pack(view))).observe(view, { childList: true });
    requestAnimationFrame(() => pack(view));  // ilk çizim bu dinleyiciden önce olmuş olabilir
  });
})();

/* Anma: Beta Berk Bayındır'ın adının yanına küçük bir fötr şapka (kullanıcı isteği, hatırasını yaşatmak için).
   Yalnız metnin tamamı sanatçı adıysa ya da virgüllü sanatçı listesinde geçiyorsa eklenir (video başlıkları/aramalar hariç). */
(() => {
  const NAMES = ['beta berk bayındır'];
  const low = s => s.toLocaleLowerCase('tr').trim();
  const HAT = `<svg viewBox="0 0 32 20" aria-hidden="true"><ellipse class="brim" cx="16" cy="15.2" rx="15" ry="3.6"/><path class="crown" d="M8.2 15.2C8 8.5 9.6 4.2 12.2 3.6c1.5-.3 2.4.9 3.8.9s2.3-1.2 3.8-.9c2.6.6 4.2 4.9 4 11.6z"/><path class="band" d="M8.3 11.3h15.4l.1 2.6H8.2z"/></svg>`;
  const SKIP = 'script, style, textarea, input, select, option, canvas, title, [contenteditable], .tribute';
  function hit(txt) {
    const t = low(txt); if (!t) return false;
    if (NAMES.includes(t)) return true;
    return /[,&]/.test(t) && t.split(/\s*(?:,|&)\s*/).some(p => NAMES.includes(p));
  }
  function scan(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const found = []; let n;
    while ((n = w.nextNode())) {
      const p = n.parentElement;
      if (!p || p.closest(SKIP) || !hit(n.textContent)) continue;
      if (n.nextSibling?.classList?.contains('tribute')) continue;
      found.push(n);
    }
    // fotoğraf köşesi: o sanatçının avatarlarına şapka rozeti (tıklayınca not)
    if (typeof S !== 'undefined' && S) root.querySelectorAll('.avatar[data-aid]:not(.has-tribute)').forEach(av => {
      if (!NAMES.includes(low(S.A[+av.dataset.aid]?.[0] || ''))) return;
      av.classList.add('has-tribute');
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tribute-badge'; b.innerHTML = HAT;
      b.setAttribute('aria-label', LANG === 'tr' ? "Beta Berk Bayındır'ın anısına" : 'In memory of Beta Berk Bayındır');
      av.append(b);
    });
    for (const n of found) {
      const s = document.createElement('span');
      s.className = 'tribute'; s.title = LANG === 'tr' ? "Beta Berk Bayındır'ın anısına" : 'In memory of Beta Berk Bayındır';
      s.innerHTML = HAT; n.after(s);
    }
  }
  let raf = 0;
  const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; scan(document.body); }); };
  // rozete tıklayınca: sayfa değişmesin, küçük bir not çıksın
  document.addEventListener('click', e => {
    const b = e.target.closest('.tribute-badge, .tribute'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    document.querySelector('.tribute-note')?.remove();
    const n = document.createElement('div'); n.className = 'tribute-note'; n.setAttribute('role', 'status');
    n.innerHTML = `${HAT}<span>${LANG === 'tr' ? 'Huzur içinde yat, 3B.' : 'Rest in peace, 3B.'}</span>`;
    document.body.append(n);
    const r = b.getBoundingClientRect(), w = n.offsetWidth;
    n.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    n.style.top = Math.max(8, r.top - n.offsetHeight - 10) + 'px';
    setTimeout(() => n.classList.add('out'), 2600); setTimeout(() => n.remove(), 3200);
  }, true);
  new MutationObserver(ms => { if (ms.some(m => m.addedNodes.length || m.type === 'characterData')) later(); })
    .observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  document.addEventListener('DOMContentLoaded', later);
})();
