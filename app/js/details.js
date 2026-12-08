/* Sanatçı / şarkı / albüm detay sayfaları */
'use strict';
const Details = (() => {
  const { esc, num, mins, pct, row, tile, kpi, secH, cover, avatar, date, dayDate, monthName, periodLabel } = UI;

  function monthSeries(st, c) {
    if (!st.monthly.size) return [];
    // tüm dönemi kapsayan ay aralığı (boş aylar 0)
    const ks = [...st.monthly.keys()];
    let lo = Math.min(...ks), hi = Math.max(...ks);
    if (c.period !== 'all') {
      const [f, tt] = S.periodRange(c.period), a = new Date(f * 1000), b = new Date((tt - 1) * 1000);
      lo = a.getUTCFullYear() * 12 + a.getUTCMonth(); hi = b.getUTCFullYear() * 12 + b.getUTCMonth();
    }
    const out = [];
    for (let k = lo; k <= hi; k++) out.push({ label: `${monthName(k % 12)}${S.multiYear(c.period) ? ' ' + String(Math.floor(k / 12)).slice(2) : ''}`, value: st.monthly.get(k) || 0,
      tip: Charts.tipHtml(`${monthName(k % 12, true)} ${Math.floor(k / 12)}`, [`${num(st.monthly.get(k) || 0)} ${t('plays')}`]) });
    return out;
  }
  const back = `<button class="link" onclick="sessionStorage.navIn ? history.back() : (location.hash = '#/overview')" style="margin:14px 0 4px">← ${t('back')}</button>`;
  const statsBlock = (c, kind, id, st) => {
    const tot = c.totals();
    const rank = c.rankOf(kind, id);
    return `<div class="kpis">
      ${rank ? kpi(t('rank'), '#' + num(rank)) : ''}
      ${kpi(t('playsC'), num(st.plays))}
      ${kpi(t('minutesC'), num(mins(st.sec)))}
      ${kpi(t('shareLbl'), UI.P(pct(st.plays / Math.max(1, tot.plays), 1)))}
      ${st.first ? kpi(t('firstListen'), `<span style="font-size:19px">${date(st.first, { day: 'numeric', month: 'short', year: 'numeric' })}</span>`) : ''}
      ${st.last ? kpi(t('lastListen'), `<span style="font-size:19px">${date(st.last, { day: 'numeric', month: 'short', year: 'numeric' })}</span>`) : ''}
      ${st.peakDay ? kpi(t('peakDay'), `<span style="font-size:19px">${num(st.peakDay.count)}×</span>`, null) : ''}
    </div>${st.peakDay ? `<p class="note">${t('peakDay')}: ${dayDate(st.peakDay.d)} · ${t('peakMonth')}: ${monthName(st.peakMonth.k % 12, true)} ${Math.floor(st.peakMonth.k / 12)}</p>` : ''}`;
  };
  const charts = (st, c, idM, idC) => () => {
    Charts.bars(document.getElementById(idM), monthSeries(st, c), { height: 200, fmt: v => `${num(v)} ${t('plays')}` });
    Charts.clock(document.getElementById(idC), st.hours, { size: 200 });
  };

  // ------------------------------------------------------------ sanatçı
  function artist(c, id) {
    const a = S.A[id];
    if (!a) return { html: '<div class="empty">?</div>' };
    const st = S.entityStats(c, 'artist', id);
    const albums = new Map();
    st.tracks.forEach(x => { const al = S.T[x.id][2]; if (al >= 0) albums.set(al, (albums.get(al) || 0) + x.plays); });
    const img = UI.artistImg(id, 800).src || UI.trackImg(st.tracks[0]?.id, 800).src;
    const firstT = S.firstTrackOfArtist[id];
    const html = `${back}
      <section class="hero" style="--hero-img:url('${esc(img)}')">
        ${avatar(id, 600)}
        <div><span class="eyebrow">${t('artistS')} · ${periodLabel(c.period)}</span>
          <h1>${esc(a[0])}</h1>
          <div class="hero-sub"><span>${num(st.plays)} ${t('plays')}</span><span>${num(st.sec / 3600, 1)} ${t('hours')}</span>
          <span>${t('ownTracks', { n: num(st.primary), f: num(st.plays - st.primary) })}</span></div>
          <div class="hero-actions">
            ${st.tracks[0] && S.T[st.tracks[0].id][4] ? `<button class="btn" onclick="UI.play(${st.tracks[0].id})"><svg viewBox="0 0 24 24"><path class="fill" d="M7 4v16l13-8z"/></svg>${t('play')}</button>` : ''}
            <button class="btn glass" onclick="Builder.open('artist', ${id})">${t('share')}</button>
            ${a[2] ? `<a class="btn glass" href="https://music.youtube.com/channel/${a[2]}" target="_blank" rel="noopener">YouTube Music ↗</a>` : ''}
            ${(/^https?:/.test(location.protocol) && !window.ALLWRAP_WEB) && window.Fixes ? `<button class="btn glass" onclick="Fixes.open(S.A[${id}][0])"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>${Fixes.tx('fix')}</button>` : ''}
          </div></div>
      </section>
      ${st.plays ? statsBlock(c, 'artist', id, st) : `<div class="empty">${t('noData')}</div>`}
      ${firstT >= 0 ? `<section class="sec">${secH(t('firstTrack'))}${UI.fact({ media: cover('track', firstT, 160), k: date(S.firstA[id]), val: esc(S.T[firstT][0]), href: `#/track/${firstT}` })}</section>` : ''}
      <section class="sec grid g2">
        <div class="card"><h3>${t('appearsOn')} <span class="dim">${num(st.tracks.length)}</span></h3><div class="rows">${st.tracks.slice(0, 25).map((x, i) =>
          row({ kind: 'track', id: x.id, rank: i + 1, value: num(x.plays), bar: x.plays / st.tracks[0].plays, compact: true })).join('')}</div></div>
        <div style="display:grid;gap:16px;align-content:start">
          <div class="card"><h3>${t('monthly')}${UI.info('monthly')}</h3><div id="dM" class="chart"></div></div>
          <div class="card"><h3>${t('clock')}${UI.info('clock')}</h3><div id="dC"></div></div>
        </div>
      </section>
      ${albums.size ? `<section class="sec">${secH(t('albums'))}<div class="shelf">${[...albums.entries()].sort((x, y) => y[1] - x[1]).map(([al, p]) =>
        tile({ kind: 'album', id: al, sub: `${S.AL[al][3] || ''} · ${num(p)} ${t('plays')}` })).join('')}</div></section>` : ''}`;
    return { html, ambient: img, after: st.plays ? charts(st, c, 'dM', 'dC') : null };
  }

  // ------------------------------------------------------------ şarkı
  function track(c, id) {
    const tr = S.T[id];
    if (!tr) return { html: '<div class="empty">?</div>' };
    const st = S.entityStats(c, 'track', id);
    const img = UI.trackImg(id, 800).src;
    const meta = [tr[2] >= 0 ? `<a href="#/album/${tr[2]}">${esc(S.AL[tr[2]][0])}</a>` : '', tr[6] || '', tr[3] ? UI.dur(tr[3]) : ''].filter(Boolean).join(' · ');
    const html = `${back}
      <section class="hero" style="--hero-img:url('${esc(img)}')">
        ${cover('track', id, 600)}
        <div><span class="eyebrow">${t('trackS')} · ${periodLabel(c.period)}</span>
          <h1>${esc(tr[0])}</h1>
          <div class="hero-sub"><span>${UI.artistLinks(tr[1], 6)}</span><span class="muted">${meta}</span></div>
          <div class="hero-actions">
            ${tr[4] ? `<button class="btn" onclick="UI.play(${id})"><svg viewBox="0 0 24 24"><path class="fill" d="M7 4v16l13-8z"/></svg>${t('play')}</button>` : ''}
            <button class="btn glass" onclick="Builder.open('track', ${id})">${t('share')}</button>
            ${tr[4] ? `<a class="btn glass" href="https://music.youtube.com/watch?v=${tr[4]}" target="_blank" rel="noopener">YouTube Music ↗</a>` : ''}
          </div></div>
      </section>
      ${st.plays ? statsBlock(c, 'track', id, st) : `<div class="empty">${t('noData')}</div>`}
      <section class="sec grid g2">
        <div class="card"><h3>${t('monthly')}${UI.info('monthly')}</h3><div id="dM" class="chart"></div></div>
        <div class="card"><h3>${t('clock')}${UI.info('clock')}</h3><div id="dC"></div></div>
      </section>
      <section class="sec">${secH(t('artists'))}<div class="shelf">${tr[1].map(a => tile({ kind: 'artist', id: a, sub: '' })).join('')}</div></section>`;
    return { html, ambient: img, after: st.plays ? charts(st, c, 'dM', 'dC') : null };
  }

  // ------------------------------------------------------------ albüm
  function album(c, id) {
    const al = S.AL[id];
    if (!al) return { html: '<div class="empty">?</div>' };
    const st = S.entityStats(c, 'album', id);
    const img = UI.albumImg(id, 800).src;
    const html = `${back}
      <section class="hero" style="--hero-img:url('${esc(img)}')">
        ${cover('album', id, 600)}
        <div><span class="eyebrow">${t('album')} · ${periodLabel(c.period)}</span>
          <h1>${esc(al[0])}</h1>
          <div class="hero-sub"><span>${UI.artistLinks([al[1]])}</span>${al[3] ? `<span>${al[3]}</span>` : ''}<span>${num(st.plays)} ${t('plays')}</span></div>
          <div class="hero-actions"><button class="btn glass" onclick="Builder.open('album', ${id})">${t('share')}</button></div></div>
      </section>
      ${st.plays ? statsBlock(c, 'album', id, st) : `<div class="empty">${t('noData')}</div>`}
      <section class="sec grid g2">
        <div class="card"><h3>${t('tracks')}</h3><div class="rows">${st.tracks.map((x, i) => row({ kind: 'track', id: x.id, rank: i + 1, value: num(x.plays), bar: x.plays / st.tracks[0].plays, compact: true })).join('')}</div></div>
        <div style="display:grid;gap:16px;align-content:start">
          <div class="card"><h3>${t('monthly')}${UI.info('monthly')}</h3><div id="dM" class="chart"></div></div>
          <div class="card"><h3>${t('clock')}${UI.info('clock')}</h3><div id="dC"></div></div>
        </div>
      </section>`;
    return { html, ambient: img, after: st.plays ? charts(st, c, 'dM', 'dC') : null };
  }

  return { artist, track, album };
})();
