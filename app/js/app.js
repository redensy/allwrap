/* Uygulama kabuğu: yönlendirme, filtre durumu, gezinme, arama, PWA */
'use strict';
const App = (() => {
  const $ = UI.$;
  const ICONS = UI.ICONS;
  // Sunucu arka planda yeni veri yazınca (data-ver.json değişir) sayfayı YENİLEMEDEN güncelle: data.js'i arka planda
  // indir, istatistik motorunu (S) yeniden kur, açık sayfayı yerinde yeniden çiz (kaydırma/sayfa/filtre korunur).
  // Hikâye ya da bir pencere açıksa kapanınca uygulanır. (Tek dosyalık HTML'de sunucu yok: çalışmaz.)
  const busy = () => !$('#story').hidden || !$('#rangePop').hidden || !$('#infoPop').hidden || !$('#moreSheet').hidden
    || !$('#fixSheet')?.hidden || !$('#setupSheet')?.hidden
    || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  let refreshing = null, waitT = 0;
  function refreshData() {
    if (refreshing) return refreshing;
    if (busy()) {  // meşgul: birkaç saniyede bir bak, boşalınca uygula
      clearTimeout(waitT); waitT = setTimeout(refreshData, 2500);
      return Promise.resolve(false);
    }
    return refreshing = (async () => {
      try {
        const r = await fetch('data.js', { cache: 'no-cache' });
        if (!r.ok) return false;
        const code = await r.text();
        const hadYT = hasYT, hadS = !!(S && S.n);
        (0, eval)(code);  // window.YTS'i yeniden tanımlar
        const nS = makeS();
        if (!nS || !nS.n) return false;
        const nYT = (nS.D.yt?.ev?.length || 0) > 0 || (nS.D.search || []).length > 0;
        if (window.WebApi) return setData(window.YTS);  // web: işleme bu sayfada sürüyor, yenileme yok
        if (!hadS || nYT !== hadYT || busy()) {  // menü değişiyor / ilk veri / tam o an meşgul: tam yenile
          sessionStorage.scrollY = scrollY; location.reload(); return true;
        }
        S = nS;
        const y = scrollY;
        document.dispatchEvent(new Event('allwrap:data'));  // modüller önbelleklerini atsın
        chrome(); render(); liveSync?.();
        requestAnimationFrame(() => scrollTo(0, y));
        return true;
      } catch (e) { console.error(e); return false; } finally { refreshing = null; }
    })();
  }
  function watchData() {
    if (!/^https?:/.test(location.protocol)) return;
    const check = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch('data-ver.json', { cache: 'no-store' });
        if (!r.ok) return;
        const { v } = await r.json();
        if (v && v !== S.D.meta.generated) refreshData();
      } catch { /* sunucu kapalı: sessizce geç */ }
    };
    setInterval(check, 2 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    // (tam yenileme gerektiyse) kaldığın yere dön
    if (sessionStorage.scrollY) { const y = +sessionStorage.scrollY; delete sessionStorage.scrollY; setTimeout(() => scrollTo(0, y), 300); }
  }

  // "Bi dinle" önerisi: en çok dinlediğin şarkılardan biri tohum → YouTube Music radyosu (sunucu /api/suggest) →
  // geçmişinde HİÇ olmayan ilk şarkı. "Geç" denenler hatırlanır. (Tek dosyalık HTML'de sunucu yok: gösterilmez.)
  function suggest() {
    if (!/^https?:/.test(location.protocol) || !S || !S.n) return;
    const box = $('#sugCard');
    const norm = x => (x || '').toLocaleLowerCase('tr').replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
    let known = null;
    const isKnown = tr => {
      if (!known) {
        known = new Set();
        S.T.forEach(x => { if (x[4]) known.add(x[4]); known.add(norm(x[0]) + '|' + norm(S.A[x[1][0]]?.[0])); });
      }
      return known.has(tr.vid) || known.has(norm(tr.title) + '|' + norm(tr.artists[0]));
    };
    const SKIP = 'sugSkip', skipped = new Set(JSON.parse(localStorage.getItem(SKIP) || '[]'));
    const remember = v => { skipped.add(v); localStorage.setItem(SKIP, JSON.stringify([...skipped].slice(-300))); };
    // tohumlar: tüm zamanların ilk 25 şarkısından (YouTube kimliği olanlar), karışık sırada
    const seeds = S.ctx('all', 7).top('track', 'plays', 25).map(x => x.id).filter(id => /^[\w-]{11}$/.test(S.T[id][4] || ''))
      .sort(() => Math.random() - .5);
    const allSeeds = [...seeds];
    let queue = [], seed = -1, busy = false;
    function loading() {
      if (box.hidden) return;
      const msgs = t('sugLoading');
      const m = Array.isArray(msgs) ? msgs[Math.floor(Math.random() * msgs.length)] : msgs;
      box.querySelector('.sug-b')?.classList.add('busy');
      const tx = box.querySelector('.sug-tx'); if (tx) tx.innerHTML = `<b>${UI.esc(m)}</b><small>&nbsp;</small>`;
      const cv = box.querySelector('.sug-cv'); if (cv) cv.innerHTML = '<span class="sug-spin" aria-hidden="true"></span>';
      box.querySelector('.sug-why')?.replaceChildren();
      box.querySelectorAll('.sug-act .btn').forEach(b => b.classList.add('locked'));
    }
    async function next() {
      if (busy) return; busy = true; loading();
      try {
        while (!queue.length && seeds.length) {
          seed = seeds.shift();
          const r = await fetch('api/suggest?v=' + S.T[seed][4]).catch(() => null);
          if (!r || !r.ok) { if (r && r.status === 503) { box.hidden = true; return; } continue; }
          queue = ((await r.json()).tracks || []).filter(x => x.artists.length && !isKnown(x) && !skipped.has(x.vid));
        }
        const x = queue.shift();
        if (!x) { box.hidden = true; return; }
        show(x);
      } finally { busy = false; }
    }
    let shown = null;
    document.addEventListener('allwrap:lang', () => { if (shown && !box.hidden) show(shown); });
    function show(x) {
      shown = x;
      const img = UI.px(/googleusercontent/.test(x.img) ? x.img + '=w120-h120-l90-rj' : x.img);
      box.innerHTML = `<div class="sug-h"><span>✨ ${t('sugT')}</span><button class="mini-t" type="button" aria-label="${t('collapse')}" title="${t('collapse')}"><svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg></button></div>
        <div class="sug-b"><span class="sug-cv">${img ? `<img src="${UI.esc(img)}" alt="" onerror="UI.imgErr(this)">` : ''}</span>
          <span class="sug-tx"><b title="${UI.esc(x.title)}">${UI.esc(x.title)}</b><small>${UI.esc(x.artists.join(', '))}</small></span></div>
        <div class="sug-why">${t('sugWhy', { t: UI.esc(S.T[seed][0]) })}</div>
        <div class="sug-act"><a class="btn sm" href="https://music.youtube.com/watch?v=${x.vid}" target="_blank" rel="noopener">${t('sugOpen')}</a>
          <button class="btn sm glass" type="button" id="sugSkip">${t('sugSkip')}</button></div>`;
      box.hidden = false;
      // geç: aynı gerekçeden (aynı tohum şarkı) bir daha önerme, sıradaki tohuma geç; tohumlar bitince başa sar
      box.querySelector('#sugSkip').onclick = () => { remember(x.vid); queue = []; if (!seeds.length) seeds.push(...allSeeds.filter(s => s !== seed)); next(); };
      box.querySelector('a').onclick = () => remember(x.vid);  // açtıysan bir daha önerme
    }
    document.addEventListener('allwrap:data', () => { known = null; });
    setTimeout(next, 1500);
  }

  // ListenBrainz'te şu an çalan şarkı (run.sh sunucusunun /now adresinden; tek dosyalık HTML'de yok)
  function nowPlaying() {
    const test = new URLSearchParams(location.search).has('np');  // test: sahte "şu an çalan"
    if (!test && !/^https?:/.test(location.protocol)) return;
    const els = [$('#npSide')];
    const norm = x => (x || '').toLocaleLowerCase('tr').replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
    let byVid, byKey, last = '';
    document.addEventListener('allwrap:data', () => { byVid = byKey = null; last = ''; });  // yeni veri: eşleştirmeyi yeniden kur
    const find = n => {
      if (!byVid) {
        byVid = new Map(); byKey = new Map();
        S.T.forEach((tr, i) => { if (tr[4]) byVid.set(tr[4], i); for (const a of tr[1]) byKey.set(norm(S.A[a][0]) + '|' + norm(tr[0]), i); });
      }
      if (n.vid && byVid.has(n.vid)) return byVid.get(n.vid);
      for (const a of n.artist.split(/,|&| ve | feat\.? | ft\.? | x /i)) { const k = norm(a) + '|' + norm(n.track); if (byKey.has(k)) return byKey.get(k); }
      return -1;
    };
    let lastN = null;
    document.addEventListener('allwrap:lang', () => { if (lastN) { last = ''; render(lastN); } });  // dil değişti: yazıları yenile
    const render = n => {
      lastN = n;
      const key = n.track ? n.artist + '|' + n.track : '';
      if (key === last) return; last = key;
      if (!key) { els.forEach(e => e.hidden = true); return; }
      const id = find(n);
      const img = id >= 0 ? UI.trackImg(id, 120).src : n.vid ? UI.px(`https://i.ytimg.com/vi/${n.vid}/mqdefault.jpg`) : '';
      const href = id >= 0 ? `#/track/${id}` : n.vid ? `https://music.youtube.com/watch?v=${n.vid}` : '';
      const html = `<span class="np-cover">${img ? `<img src="${UI.esc(img)}" alt="" referrerpolicy="no-referrer" onerror="UI.imgErr(this)">` : ''}<span class="np-eq" aria-hidden="true"><i></i><i></i><i></i></span></span>
        <span class="np-txt"><span class="np-k">${t('nowPlaying')}</span><span class="np-t">${UI.esc(n.track)}</span><span class="np-a">${UI.esc(n.artist)}</span></span>`;
      els.forEach(e => {
        e.innerHTML = html; e.hidden = false;
        if (href) { e.href = href; if (id < 0) { e.target = '_blank'; e.rel = 'noopener'; } else e.removeAttribute('target'); } else e.removeAttribute('href');
        e.title = `${n.artist} — ${n.track}`;
      });
    };
    // 8 sn'de bir sor (sunucu LB'yi 5 sn önbellekliyor); hata olursa 3 sn sonra yeniden dene.
    // Gizli sekmede sorma (LB hız sınırı); sekmeye dönünce hemen sor.
    let timer = 0, busy = false;
    const poll = async () => {
      clearTimeout(timer);
      if (document.hidden || busy) return;
      busy = true;
      let ok = false;
      try { const r = await fetch('now', { cache: 'no-store' }); if (r.ok) { render(await r.json()); ok = true; } } catch { /* sunucu yok */ }
      busy = false;
      timer = setTimeout(poll, ok ? 8000 : 3000);
    };
    if (test) return render({ artist: 'Kayra', track: 'Kafamda Cehennem', vid: '' });
    poll();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  }

  // yan paneldeki "Canlı" kartı: şu anki seri + bugünün özeti (veriden; ListenBrainz güncellemeleriyle tazelenir)
  // ListenBrainz bağlı değilse canlı kartta kırmızı nokta + "Bağla" (Setup her durum yoklamasında bildirir)
  let lbOff = false, liveSync = null;
  function lbState(on) {
    if (lbOff === !on) return;
    lbOff = !on;
    liveSync?.();
  }
  // "Bi dinle" kartı: masaüstünde kenar çubuğunda, mobilde canlı panelinin en üstünde
  function placeSug(inSheet) {
    const sug = $('#sugCard'); if (!sug) return;
    if (inSheet) $('#liveSheetBox').prepend(sug);
    else if (sug.parentElement !== $('#liveCard').parentElement) $('#liveCard').before(sug);
  }
  function liveCard() {
    const box = $('#liveCard'), rows = $('#liveRows');
    if (!S.n) return;
    const nowL = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 1000), today = S.dayOf(nowL);
    const st = S.ctx('all', 7).streaks().list, last = st[st.length - 1];
    let n = 0, sec = 0; const tc = new Map();
    for (let i = S.n - 1; i >= 0; i--) {
      const d = S.dayOf(S.evTs[i]); if (d < today) break;
      if (d !== today || S.skip[i]) continue;
      n++; sec += S.evSec[i]; tc.set(S.evT[i], (tc.get(S.evT[i]) || 0) + 1);
    }
    const out = [];
    if (last && last[1] >= today - 1) {
      const len = last[1] - last[0] + 1, risk = last[1] < today;
      out.push(`<div class="live-row${risk ? ' risk' : ''}"><span class="li">🔥</span><span class="lt"><b>${t('liveStreak', { n: UI.num(len) })}</b>
        <small>${risk ? t('liveRisk') : len === 1 ? t('liveNew') : t('liveSince', { d: UI.date(last[0] * 86400, { day: 'numeric', month: 'short' }) })}</small></span></div>`);
    }
    if (n) {
      const top = [...tc].sort((a, b) => b[1] - a[1])[0];
      out.push(`<div class="live-row"><span class="li">🎧</span><span class="lt"><b>${t('liveToday', { n: UI.num(n), m: UI.num(Math.round(sec / 60)) })}</b>
        ${top && top[1] > 1 ? `<small><a href="#/track/${top[0]}">${UI.esc(S.T[top[0]][0])}</a> · ${top[1]}×</small>` : ''}</span></div>`);
    } else if (out.length) out.push(`<div class="live-row"><span class="li">🎧</span><span class="lt"><small>${t('liveNone')}</small></span></div>`);
    rows.innerHTML = out.join('');
    const fab = $('#liveFab'), sheet = $('#liveSheet'), sbox = $('#liveSheetBox');
    const streakN = last && last[1] >= today - 1 ? last[1] - last[0] + 1 : 0;
    const sync = liveSync = () => {
      const np = $('#npSide');
      box.classList.toggle('lb-off', lbOff);
      box.hidden = !out.length && np.hidden && !lbOff;
      fab.hidden = box.hidden;
      // buton: çalıyorsa kapak + ekolayzır, yoksa 🔥 seri
      fab.innerHTML = !np.hidden ? `<span class="lf-cover">${np.querySelector('.np-cover')?.innerHTML || ''}</span>`
        : `<span class="lf-fire">🔥</span><span class="lf-n">${UI.num(streakN)}</span>`;
      fab.classList.toggle('playing', !np.hidden);
      fab.setAttribute('aria-label', t(lbOff ? 'liveOffT' : 'liveT'));
      sbox.classList.toggle('lb-off', lbOff); if (!sheet.hidden) { sbox.innerHTML = box.innerHTML; placeSug(true); }
    };
    sync();
    if (!liveCard.once) {  // dinleyiciler bir kez kurulur (liveCard dil/veri değişince yeniden çağrılabilir)
      liveCard.once = true;
      new MutationObserver(() => liveSync?.()).observe($('#npSide'), { attributes: true, childList: true, subtree: true });
      document.addEventListener('allwrap:lang', liveCard);
      document.addEventListener('allwrap:data', liveCard);
    }
    const openSheet = open => { sheet.hidden = !open; fab.setAttribute('aria-expanded', String(open)); if (open) { sbox.innerHTML = box.innerHTML; placeSug(true); sbox.querySelector('a')?.focus(); } else placeSug(false); };
    fab.onclick = () => openSheet(sheet.hidden);
    sheet.onclick = e => { if (e.target === sheet || e.target.closest('a')) openSheet(false); };
    if (!liveCard.esc) { liveCard.esc = true; document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#liveSheet').hidden) { $('#liveSheet').hidden = true; $('#liveFab').setAttribute('aria-expanded', 'false'); placeSug(false); } }); }
  }

  function toggleMore(open) {
    const sh = document.getElementById('moreSheet');
    sh.hidden = !open;
    document.getElementById('moreBtn2')?.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) sh.querySelector('a')?.focus();
  }
  // dışa aktarılmış (gizlilik filtreli) raporda YouTube verisi yoksa o sayfayı gizle
  // web sürümünde veri sayfa açıldıktan sonra gelir: init/setData yeniden hesaplar
  let hasYT, ROUTES;
  const calcRoutes = () => {
    hasYT = !!(S && ((S.D.yt?.ev?.length || 0) > 0 || (S.D.search || []).length > 0));
    ROUTES = ['overview', 'tracks', 'artists', 'albums', 'habits', 'discover', 'timeline', 'history', 'youtube', 'lists', 'share'].filter(r => r !== 'youtube' || hasYT);
  };
  calcRoutes();
  // mobil alt çubuk: en sık kullanılan 3 sayfa + "Daha fazla" paneli (gizli kaydırma yerine)
  const MOBILE = ['overview', 'tracks', 'artists'];
  const more = () => ROUTES.filter(r => !MOBILE.includes(r));
  const saved = JSON.parse(localStorage.getItem('state') || '{}');
  const qp = new URLSearchParams(location.search).get('period');  // ?period=2025 / ?period=all
  if (qp) saved.period = qp;
  const state = {
    period: S && saved.period && (saved.period === 'all' || S.years.includes(+saved.period) || S.isRange(saved.period)) ? saved.period : String(S?.years[0] ?? 'all'),
    // kayıtlı kaynak filtresi artık olmayan bir kaynağı seçiyorsa (ör. Spotify verisi kaldırıldı) hepsine dön
    mask: (S && (saved.mask & S.srcAvail.reduce((m, s) => m | (1 << s), 0))) || 7, sort: 'plays', route: 'overview', param: null,
  };

  const ctx = () => S.ctx(state.period, state.mask);
  const icon = k => `<svg viewBox="0 0 24 24">${ICONS[k]}</svg>`;

  function chrome() {
    document.documentElement.lang = LANG;
    document.querySelectorAll('[data-i]').forEach(el => el.textContent = t(el.dataset.i));
    document.querySelectorAll('[data-il]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.il)); el.title = t(el.dataset.il); });
    $('#nav').innerHTML = ROUTES.map((r, i) => `${r === 'youtube' || (r === 'lists' && !hasYT) ? '<div class="nav-sep"></div>' : ''}<a class="nav-a" data-r="${r}" href="#/${r}">${icon(r)}<span>${t(r)}</span></a>`).join('');
    $('#tabbar').innerHTML = `<a class="tb-story" href="javascript:Story.open()"><svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>${t('story')}</a>` +
      MOBILE.map(r => `<a data-r="${r}" href="#/${r}">${icon(r)}<span>${t(r)}</span></a>`).join('') +
      `<button class="tb-more" id="moreBtn2" aria-haspopup="dialog" aria-expanded="false">${icon('more')}<span>${t('more')}</span></button>`;
    $('#moreGrid').innerHTML = more().map(r => `<a data-r="${r}" href="#/${r}">${icon(r)}<span>${t(r)}</span></a>`).join('');
    $('#moreBtn2').onclick = () => toggleMore(true);
    $('#periods').innerHTML = [['all', t('allTime')], ...S.years.map(y => [String(y), y])]
      .map(([v, l]) => `<button class="chip" data-p="${v}" role="tab">${l}</button>`).join('') +
      `<button class="chip range-chip" id="rangeChip" aria-haspopup="dialog">${UI.ico('calendar')}<span></span></button>`;
    const srcNames = [t('ytm'), t('yt'), t('sp')], cols = Charts.SRC_COLORS();
    const srcBtns = S.srcAvail.length > 1 ? [`<button data-m="7"><span class="lbl">${t('all')}</span><span class="dot" style="background:conic-gradient(${cols.join(',')})"></span></button>`,
      ...S.srcAvail.map(s => `<button data-m="${1 << s}"><span class="dot" style="background:${cols[s]}"></span><span class="lbl">${srcNames[s]}</span></button>`)] : [];
    $('#sources').innerHTML = srcBtns.join('');
    $('#sources').hidden = !srcBtns.length;
    $('#langBtn').textContent = LANG === 'tr' ? 'EN' : 'TR';
    $('#paletteInput').placeholder = t('searchPh');
    syncChrome();
  }
  function syncChrome() {
    document.querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b.dataset.p === state.period));
    const rc = document.getElementById('rangeChip');
    if (rc) { rc.classList.toggle('on', S.isRange(state.period)); rc.querySelector('span').textContent = S.isRange(state.period) ? UI.periodLabel(state.period) : t('customRange'); }
    document.querySelectorAll('#sources button').forEach(b => b.classList.toggle('on', +b.dataset.m === state.mask));
    document.querySelectorAll('[data-r]').forEach(a => a.classList.toggle('on', a.dataset.r === state.route));
    document.getElementById('moreBtn2')?.classList.toggle('on', more().includes(state.route));
    const on = document.querySelector('.chip.on'); on && on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // özel tarih aralığı: başlangıç–bitiş (gün/ay/yıl)
  function openRange(anchor) {
    const pop = $('#rangePop');
    const iso = ts => new Date(ts * 1000).toISOString().slice(0, 10);
    const [f, tt] = S.isRange(state.period) ? S.periodRange(state.period) : state.period === 'all' ? [S.minTs, S.maxTs + 1] : S.periodRange(state.period);
    const lo = iso(S.minTs), hi = iso(S.maxTs);
    pop.innerHTML = `<div class="rp-box" role="dialog" aria-label="${t('customRange')}">
      <label>${t('rangeFrom')}<input type="date" id="rpFrom" min="${lo}" max="${hi}" value="${iso(Math.max(f, S.minTs))}"></label>
      <label>${t('rangeTo')}<input type="date" id="rpTo" min="${lo}" max="${hi}" value="${iso(Math.min(tt - 86400, S.maxTs))}"></label>
      <div class="rp-act"><button class="btn glass" id="rpCancel">${t('cancel')}</button><button class="btn" id="rpApply">${t('apply')}</button></div></div>`;
    const r = anchor.getBoundingClientRect();
    pop.style.top = (r.bottom + 8) + 'px'; pop.style.left = Math.max(8, Math.min(r.left, innerWidth - 300)) + 'px';
    pop.hidden = false;
    $('#rpFrom').focus();
    $('#rpCancel').onclick = () => { pop.hidden = true; };
    $('#rpApply').onclick = () => {
      let a = $('#rpFrom').value, b = $('#rpTo').value;
      if (!a || !b) return;
      if (a > b) [a, b] = [b, a];
      pop.hidden = true;
      set({ period: `${a}_${b}` });
    };
  }

  // tema değişince JS ile çizilen grafikler yeni renklerle yeniden çizilsin
  document.addEventListener('allwrap:theme', () => { if (S && state.route !== 'setup') render(); });

  function parseHash() {
    const [r, p] = location.hash.replace(/^#\/?/, '').split('/');
    state.route = ROUTES.includes(r) || ['artist', 'track', 'album'].includes(r) ? r : 'overview';
    state.param = p != null ? +p : null;
  }

  let renderToken = 0;
  function render() {
    const tok = ++renderToken;
    UI.hideTip();
    syncChrome();
    const c = ctx();
    let v;
    try {
      if (state.route === 'artist') v = Details.artist(c, state.param);
      else if (state.route === 'track') v = Details.track(c, state.param);
      else if (state.route === 'album') v = Details.album(c, state.param);
      else if (state.route === 'share') v = Builder.view(c);
      else v = Views[state.route](c, state);
    } catch (e) { console.error(e); v = { html: `<div class="empty">⚠️ ${UI.esc(e.message)}</div>` }; }
    const el = $('#view');
    el.innerHTML = v.html;
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    if (v.ambient !== undefined) UI.ambient(v.ambient);
    else if (!c.empty) UI.ambient(UI.trackImg(c.top('track', 'plays', 1)[0]?.id, 400).src);
    requestAnimationFrame(() => {
      if (tok !== renderToken) return;
      try { v.after && v.after(); } catch (e) { console.error(e); }
    });
    localStorage.setItem('state', JSON.stringify({ period: state.period, mask: state.mask }));
    document.title = `${['artist', 'track', 'album'].includes(state.route) ? '' : t(state.route) + ' · '}allwrap ${UI.periodLabel(state.period)}`;
  }

  function set(patch) {
    const routeChange = patch.route && patch.route !== state.route;
    Object.assign(state, patch);
    if (routeChange) { location.hash = '#/' + patch.route; return; }
    render();
  }

  // ------------------------------------------------------------ arama paleti
  let palSel = 0, palRes = [];
  function openPalette() {
    $('#palette').hidden = false; $('#paletteInput').value = ''; $('#paletteRes').innerHTML = ''; $('#paletteInput').focus();
  }
  function closePalette() { $('#palette').hidden = true; }
  function renderPalette() {
    palRes = S.search($('#paletteInput').value, 30);
    if (!palRes.length) { $('#paletteRes').innerHTML = $('#paletteInput').value ? `<div class="empty">${t('noResults')}</div>` : ''; return; }
    palSel = Math.min(palSel, palRes.length - 1);
    $('#paletteRes').innerHTML = palRes.map((r, i) => {
      const media = r.kind === 'artist' ? UI.avatar(r.id, 100) : UI.cover(r.kind, r.id, 100);
      const title = r.kind === 'artist' ? S.A[r.id][0] : r.kind === 'track' ? S.T[r.id][0] : S.AL[r.id][0];
      const sub = r.kind === 'artist' ? t('artistS') : r.kind === 'track' ? `${t('trackS')} · ${S.A[S.T[r.id][1][0]][0]}` : `${t('album')} · ${S.A[S.AL[r.id][1]][0]}`;
      return `<a class="row${i === palSel ? ' sel' : ''}" href="#/${r.kind}/${r.id}">${media}<div class="main"><div class="t">${UI.esc(title)}</div><div class="s">${UI.esc(sub)}</div></div><div class="v">${UI.num(r.w)}</div></a>`;
    }).join('');
  }

  let inited = false;
  function init() {
    calcRoutes();
    if (!S || !S.n) {
      // henüz veri yok: kurulum ekranı (sunucu yoksa kısa açıklama). Web sürümünde de aynı ekran (js/webapi.js sunucu rolünde)
      if (/^https?:/.test(location.protocol)) return Setup.init();
      $('#view').innerHTML = `<div class="empty" style="padding-top:20vh"><h1>🎧</h1><p>Veri bulunamadı.<br>run.sh / run.bat ile başlat.</p></div>`;
      return;
    }
    if (inited) return; inited = true;
    document.body.classList.remove('setup-full', 'waiting');
    sessionStorage.removeItem('navIn');  // ilk sayfa (paylaşılan/yenilenen detay linki) → Geri ana sayfaya gider
    chrome();
    $('#periods').onclick = e => {
      const b = e.target.closest('.chip'); if (!b) return;
      if (b.id === 'rangeChip') return openRange(b);
      set({ period: b.dataset.p });
    };
    $('#sources').onclick = e => { const b = e.target.closest('button'); if (b) set({ mask: +b.dataset.m }); };
    $('#langBtn').onclick = () => { LANG = LANG === 'tr' ? 'en' : 'tr'; localStorage.setItem('lang', LANG); chrome(); render(); document.dispatchEvent(new Event('allwrap:lang')); };
    $('#storyBtn').onclick = () => Story.open();
    $('#playerClose').onclick = UI.stopPlayer;
    $('#searchBtn').onclick = openPalette;
    $('#palette').onclick = e => { if (e.target.id === 'palette' || e.target.closest('a')) closePalette(); };
    $('#paletteInput').oninput = () => { palSel = 0; renderPalette(); };
    $('#paletteInput').onkeydown = e => {
      if (e.key === 'ArrowDown') { palSel = Math.min(palSel + 1, palRes.length - 1); renderPalette(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { palSel = Math.max(palSel - 1, 0); renderPalette(); e.preventDefault(); }
      else if (e.key === 'Enter' && palRes[palSel]) { location.hash = `#/${palRes[palSel].kind}/${palRes[palSel].id}`; closePalette(); }
      else if (e.key === 'Escape') closePalette();
    };
    document.addEventListener('keydown', e => {
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName))) { e.preventDefault(); openPalette(); }
    });
    // "…" ile kesilen metinler: üzerine gelince tamamı ipucu olarak, dokununca yerinde açılır
    const CLAMP = '.t,.s,.ctx,.val,.mn,b,h1,h3,.k,.lbl';
    const truncated = el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
    document.addEventListener('pointerover', e => {
      const el = e.target.closest && e.target.closest(CLAMP);
      if (el && !el.title && truncated(el)) el.title = el.textContent.trim();
    });
    document.addEventListener('click', e => {
      const el = e.target.closest && e.target.closest(CLAMP);
      if (!el || e.target.closest('a,button,.alink')) return;
      if (el.classList.contains('unclamp')) el.classList.remove('unclamp');
      else if (truncated(el)) el.classList.add('unclamp');
    });
    // iç içe bağlantı yerine kullanılan span'lar
    document.addEventListener('click', e => {
      const l = e.target.closest('.alink');
      if (l) { e.preventDefault(); e.stopPropagation(); location.hash = l.dataset.href; }
    }, true);
    document.addEventListener('keydown', e => {  // klavyeyle sanatçı bağlantısı
      const l = e.target.closest && e.target.closest('.alink');
      if (l && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); location.hash = l.dataset.href; }
    }, true);
    // (i) açıklama kutusu: tıklayınca/Enter'la açılır, aynı butona, dışarıya ya da Escape'e basınca kapanır
    let infoFor = null;
    const closeInfo = () => { $('#infoPop').hidden = true; infoFor = null; };
    const openInfo = btn => {
      const pop = $('#infoPop');
      if (infoFor === btn) return closeInfo();
      pop.innerHTML = btn.dataset.tip; pop.hidden = false; infoFor = btn;
      const r = btn.getBoundingClientRect(), w = Math.min(340, innerWidth - 24);
      pop.style.width = w + 'px';
      pop.style.left = Math.max(12, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 12)) + 'px';
      const h = pop.offsetHeight, below = r.bottom + 10 + h < innerHeight;
      const top = below ? r.bottom + 10 : r.top - 10 - h >= 12 ? r.top - 10 - h : innerHeight - h - 12;  // hiçbir yöne sığmazsa ekranın altına yasla
      pop.style.top = Math.max(12, top) + 'px';
    };
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('.info-btn');
      if (b) { e.preventDefault(); e.stopPropagation(); openInfo(b); }
    }, true);
    document.addEventListener('keydown', e => {
      const b = e.target.closest && e.target.closest('.info-btn');
      if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); openInfo(b); }
      else if (e.key === 'Escape' && infoFor) closeInfo();
    }, true);
    document.addEventListener('pointerdown', e => { if (infoFor && !e.target.closest('#infoPop, .info-btn')) closeInfo(); });
    window.addEventListener('scroll', () => infoFor && closeInfo(), { passive: true });
    window.addEventListener('hashchange', () => infoFor && closeInfo());
    document.addEventListener('pointerdown', e => {  // tarih aralığı penceresi: dışına tıklayınca kapan
      const pop = $('#rangePop'); if (!pop.hidden && !e.target.closest('#rangePop, #rangeChip')) pop.hidden = true;
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#rangePop').hidden = true; });
    $('#moreSheet').onclick = e => { if (e.target.id === 'moreSheet' || e.target.closest('a')) toggleMore(false); };
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#moreSheet').hidden) toggleMore(false); });
    window.addEventListener('hashchange', () => { sessionStorage.navIn = 1; parseHash(); render(); window.scrollTo({ top: 0, behavior: 'instant' }); });
    Story.init();
    watchData();
    nowPlaying();
    suggest();
    // arkada açıkken animasyonları durdur (CPU/GPU'yu boşuna yormasın)
    const idle = () => document.body.classList.toggle('idle', document.hidden || !document.hasFocus());
    addEventListener('blur', idle); addEventListener('focus', idle); document.addEventListener('visibilitychange', idle); idle();
    liveCard();
    Setup.init();
    parseHash();
    render();
    const sp = new URLSearchParams(location.search);
    if (sp.has('vframe')) setTimeout(() => Video.still(+sp.get('vframe')), 0);
    if (sp.has('hold')) { const h = new Image(); h.src = sp.get('hold'); h.style.display = 'none'; document.body.appendChild(h); } // test: load olayını geciktir
    if (sp.has('more')) toggleMore(true);
    if (sp.has('live')) setTimeout(() => $('#liveFab').click(), 200);  // test: telefon canlı kartı açık  // test: mobil "Daha fazla" paneli açık
    if (sp.has('info')) setTimeout(() => { const b = [...document.querySelectorAll('.info-btn')].find(x => x.dataset.tip.includes(sp.get('info')) || x.closest('h3, .k, .l')?.textContent.includes(sp.get('info'))); if (b) b.click(); }, 300);  // test: açıklama kutusu açık
    if (sp.has('story')) { Story.open(); if (sp.get('story')) Story.go(+sp.get('story')); }
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      // yeni sürüm yayınlanınca açık sayfa bir kez kendini yenilesin (eski dosyalarla kalmasın). İlk kurulumda yenileme yok;
      // web sürümünde işleme sürüyorsa bitince.
      const hadCtl = !!navigator.serviceWorker.controller;
      let reloading = false;
      const swReload = () => {
        if (!hadCtl || reloading) return;
        if (window.WebApi && WebApi.busy()) return setTimeout(swReload, 5000);
        reloading = true; sessionStorage.scrollY = scrollY; location.reload();
      };
      navigator.serviceWorker.addEventListener('controllerchange', swReload);
      navigator.serviceWorker.register('sw.js').then(reg => {
        document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
      }).catch(() => {});
    }
  }

  /** Web sürümü: tarayıcıda işlenen yeni veriyi sayfayı yenilemeden uygula (ilk veriyse uygulamayı başlat) */
  function setData(obj) {
    window.YTS = obj;
    const nS = makeS();
    if (!nS || !nS.n) return false;
    const hadYT = hasYT;
    S = nS;
    if (!inited) { init(); return true; }
    calcRoutes();
    const y = scrollY;
    document.dispatchEvent(new Event('allwrap:data'));
    if (hadYT !== hasYT) $('#nav').innerHTML = '';
    chrome(); render(); liveSync?.();
    requestAnimationFrame(() => scrollTo(0, y));
    return true;
  }

  return { init, set, ctx, state, render, lbState, refreshData, setData };
})();
window.addEventListener('error', e => { if (/ResizeObserver loop/.test(e.message || '')) return; UI.toast('⚠️ ' + (e.message || 'Hata')); });  // RO uyarısı zararsız
// web sürümü: veri bu tarayıcıda (IndexedDB) — uygulama açılmadan önce yüklenir (js/webapi.js)
(window.WebApi ? WebApi.boot() : Promise.resolve()).then(() => App.init());

// kenar çubuğu kartlarını (Bi dinle, Canlı) küçült/aç — tercih hatırlanır, varsayılan açık
(() => {
  const KEY = 'miniCards', get = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const apply = () => { const m = get(); ['sugCard', 'liveCard'].forEach(id => document.getElementById(id)?.classList.toggle('min', !!m[id])); };
  document.addEventListener('click', e => {
    const b = e.target.closest('.mini-t'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const card = b.closest('#sugCard, #liveCard'); if (!card) return;
    const m = get(); m[card.id] = !m[card.id]; localStorage.setItem(KEY, JSON.stringify(m)); apply();
  });
  apply();
})();

// mobil: kaydırırken yüzen canlı düğmesi saydamlaşır (altındaki içeriği örtmesin), durunca geri gelir
(() => {
  let tm = 0;
  addEventListener('scroll', () => {
    const f = document.getElementById('liveFab'); if (!f || f.hidden) return;
    f.classList.add('scrolling'); clearTimeout(tm); tm = setTimeout(() => f.classList.remove('scrolling'), 700);
  }, { passive: true });
})();
