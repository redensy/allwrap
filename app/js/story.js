/* Wrapped hikaye modu: tam ekran, 9:16, otomatik ilerleyen slaytlar */
'use strict';
const Story = (() => {
  const { esc, num, mins, cover, avatar, date, dayDate, monthName, periodLabel } = UI;
  const $ = UI.$;
  const DUR = 7500;
  let slides = [], cur = 0, timer = null, start = 0, elapsed = 0, paused = false, muted = localStorage.getItem('storyMuted') === '1',
    vol = Math.max(0, Math.min(100, +(localStorage.getItem('storyVol') ?? 60)));
  let musicVid = null;

  const bgImg = src => src ? `<div class="sbg" style="background-image:url('${esc(src)}')"></div>` : '';
  const blobs = (a, b) => `<div class="blob" style="width:60%;height:40%;left:-10%;top:5%;background:${a}"></div><div class="blob" style="width:70%;height:45%;right:-20%;bottom:0;background:${b};animation-delay:-4s"></div>`;
  const ICON = {
    pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>', play: '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z" fill="currentColor" stroke="none"/></svg>',
    on: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
    off: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6"/></svg>',
  };

  // dokunulabilir adlar (Instagram tarzı): dokununca hikâye durur, yanında "…ya git →" düğmesi çıkar
  const LT = id => `<span class="s-link" data-go="#/track/${id}" data-k="track">${esc(S.T[id][0])}</span>`;
  const LA = id => `<span class="s-link" data-go="#/artist/${id}" data-k="artist">${esc(S.A[id][0])}</span>`;
  const LC = (href, html) => `<span class="s-link" data-go="${href}" data-k="card">${html}</span>`;

  // Dinleyici profili için rastgele bilgi: verinden kurulan cümleler (2 kat ağırlıklı) + gün dilimine göre elle yazılmış
  // cümleler. Her açılışta farklı. (Yapay zeka yok; bkz. liste maddesi 6b ertelendi.)
  function personaFact(c, p) {
    const PI = { morning: 0, afternoon: 1, evening: 2, night: 3 }[p.top];
    const sp = c.timeSplits(), part = t('part_' + p.top), out = [];
    const cap = x => x.charAt(0).toLocaleUpperCase(LANG) + x.slice(1);
    const q = x => esc(x);
    const pt = sp.parts[PI];
    if (pt.topT[0]) out.push(t('pfd_partTop', { part, track: q(S.T[pt.topT[0].id][0]), n: num(pt.topT[0].plays) }));
    if (pt.topA[0]) out.push(t('pfd_partArtist', { part, artist: q(S.A[pt.topA[0].id][0]) }));
    out.push(t('pfd_share', { part, p: num(Math.round(p.buckets[p.top] * 100)) }));
    if (pt.sec > 600) out.push(t('pfd_minutes', { part, m: num(mins(pt.sec)) }));
    const hp = sp.hours[p.peak];
    if (hp && hp.topT[0]) out.push(t('pfd_peakTrack', { h: String(p.peak).padStart(2, '0'), track: q(S.T[hp.topT[0].id][0]) }));
    // en geç (gece 0–5 arası en ileri saat) ve en erken (5–8 arası en erken) dinleme
    let late = -1, lateI = -1, early = 1e9, earlyI = -1;
    for (const i of c.idx) {
      if (S.skip[i]) continue;
      const d = S.dateOf(S.evTs[i]), m = d.getUTCHours() * 60 + d.getUTCMinutes();
      if (m < 300 && m > late) { late = m; lateI = i; }
      if (m >= 300 && m < 480 && m < early) { early = m; earlyI = i; }
    }
    const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    if (p.top === 'night' && lateI >= 0) out.push(t('pfd_latest', { track: q(S.T[S.evT[lateI]][0]), time: hm(late) }));
    if (p.top === 'morning' && earlyI >= 0) out.push(t('pfd_earliest', { track: q(S.T[S.evT[earlyI]][0]), time: hm(early) }));
    const pool = [...out, ...out, ...(t('pf_' + p.top) || []).map(q)];
    return pool.length ? cap(pool[Math.floor(Math.random() * pool.length)]) : '';
  }

  function build(c) {
    const tot = c.totals(), pv = c.prev(), r = c.records(), p = c.persona(), d = c.discoveries();
    const topA = c.top('artist', 'sec', 5), topT = c.top('track', 'sec', 5);
    const P = periodLabel(c.period), isAll = c.period === 'all', isRange = S.isRange(c.period);
    // özel aralık: iç kod (2026-01-01_2026-12-08) yerine iki satır okunur tarih
    const rng = isRange ? (() => { const [f, to] = S.periodRange(c.period), o = { day: 'numeric', month: 'short', year: 'numeric' };
      return [UI.date(f, o), UI.date(to - 86400, o)]; })() : null;
    const out = [];
    const minutes = mins(tot.sec);
    const yFrom = new Date(S.minTs * 1000).getUTCFullYear(), yTo = new Date(S.maxTs * 1000).getUTCFullYear();

    out.push({ cls: 'grad1', html: `${blobs('#ffb547', '#338ced')}
      <div class="kick anim d1">${isAll ? t('allTime') : isRange ? t('customRange') : ''}</div>
      <div class="huge anim d2 pop" style="margin:10px 0 24px;${isAll ? 'font-size:clamp(40px,8cqh,90px)' : isRange ? 'font-size:clamp(30px,5.6cqh,60px);line-height:1.1' : ''}">${isAll ? `${yFrom}<br>${yTo}` : isRange ? `${esc(rng[0])}<br>– ${esc(rng[1])}` : esc(c.period)}</div>
      <div class="big anim d3" style="font-size:clamp(34px,8cqh,72px)">${t('storyIntro')}</div>
      <div class="lead anim d4" style="margin-top:14px">${t(isAll ? 'storyIntro2All' : isRange ? 'storyIntro2Range' : 'storyIntro2')}</div>` });

    let cmp = '';
    if (pv) { const ch = tot.sec / Math.max(1, pv.totals().sec) - 1; const n = UI.vsPrevN(c.period); cmp = t((ch >= 0 ? 'vsPrevUp' : 'vsPrevDown') + (n ? 'R' : ''), { p: num(Math.abs(ch) * 100), n: num(n) }); }
    out.push({ cls: 'grad2', html: `${blobs('#7c5cff', '#00b3a4')}
      <div class="kick anim d1">${isAll ? t('storyMinutesAll') : t('storyMinutes')}</div>
      <div class="huge anim d2" style="margin:18px 0 6px;--len:${num(minutes).length}"><span class="countup" data-to="${minutes}">0</span></div>
      <div class="big anim d2" style="font-size:clamp(28px,6cqh,56px)">${t('minutes')}</div>
      <div class="lead anim d3" style="margin-top:22px">${t('storyDaysEq', { d: num(tot.sec / 86400, 1) })}</div>
      ${cmp ? `<div class="lead anim d4" style="margin-top:8px;opacity:.8">${cmp}</div>` : ''}
      <div class="lead anim d5" style="margin-top:22px;opacity:.75">${num(tot.plays)} ${t('plays')} · ${num(tot.tracks)} ${t('uniqueTracks').toLowerCase()} · ${num(tot.artists)} ${t('uniqueArtists').toLowerCase()}</div>` });

    if (r.first) out.push({ bg: UI.trackImg(r.first.id, 600).src, html: `
      <div class="kick anim d1">${t('storyFirst')}</div>
      ${cover('track', r.first.id, 600).replace('class="cover"', 'class="cover s-cover anim d2"')}
      <div class="big anim d3" style="font-size:clamp(28px,6cqh,52px)">${LT(r.first.id)}</div>
      <div class="lead anim d4">${LA(S.T[r.first.id][1][0])} · ${date(r.first.ts, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</div>` });

    const emoji = { morning: '🌅', afternoon: '☀️', evening: '🌆', night: '🌙' }[p.top];
    out.push({ cls: 'grad5', html: `${blobs('#ff4f7b', '#7c5cff')}
      <div class="kick anim d1">${t('persona')}</div>
      <div class="anim d2 pop" style="font-size:clamp(70px,14cqh,130px);margin:14px 0">${emoji}</div>
      <div class="big anim d2" style="font-size:clamp(34px,7cqh,64px)">${LC('#/habits', t('p_' + p.top))}</div>
      <div class="lead anim d3" style="margin-top:12px">${t('pd_' + p.top)}</div>
      <div class="clock24 anim d4" data-clock="1"></div>
      <div class="lead anim d5" style="text-align:center">${t('peakHour', { h: String(p.peak).padStart(2, '0') + ':00' })}</div>
      ${(f => f ? `<div class="s-fact anim d5">💡 ${f}</div>` : '')(personaFact(c, p))}` });

    if (d.artists.length && !isAll) {
      const na = d.artists[0];
      out.push({ cls: 'grad4', html: `${blobs('#10b981', '#ffb547')}
        <div class="kick anim d1">${t('storyDisc')}</div>
        <div class="huge anim d2" style="margin:14px 0;--len:${num(d.artists.length).length}"><span class="countup" data-to="${d.artists.length}">0</span></div>
        <div class="lead anim d2">${t('storyDiscD', { n: num(d.artists.length) })}</div>
        ${avatar(na.id, 500, '').replace('class="avatar"', 'class="avatar anim d3" style="width:44%;align-self:center;margin:26px 0 14px;box-shadow:0 20px 60px rgba(0,0,0,.5)"')}
        <div class="lead anim d4" style="text-align:center">${t('storyDiscTop', { a: `<b>${LA(na.id)}</b>` })}</div>` });
    }

    if (topA[0]) {
      const a = topA[0];
      out.push({ bg: UI.artistImg(a.id, 600).src || UI.trackImg(topT[0]?.id, 600).src, html: `
        <div class="kick anim d1">${t('storyTopArtist')}</div>
        ${avatar(a.id, 700).replace('class="avatar"', 'class="avatar s-avatar anim d2 pop"')}
        <div class="big anim d3" style="text-align:center">${LA(a.id)}</div>
        <div class="lead anim d4" style="text-align:center;margin-top:10px">${t('storyTopArtistD', { n: num(a.plays), h: num(a.sec / 3600, 1) })}</div>` });
      out.push({ cls: 'grad3', html: `${blobs('#ff4f7b', '#ffb547')}
        <div class="big anim d1" style="font-size:clamp(30px,6cqh,56px)">${t('storyTop5A')}</div>
        <div class="s-list">${topA.map((x, i) => `<div class="s-item anim d${Math.min(5, i + 1)}"><span class="n">${i + 1}</span>${avatar(x.id, 200)}
          <div style="min-width:0"><div class="t">${LA(x.id)}</div><div class="s">${num(mins(x.sec))} ${t('minutes')}</div></div></div>`).join('')}</div>` });
    }

    if (topT[0]) {
      const x = topT[0];
      out.push({ bg: UI.trackImg(x.id, 600).src, music: true, html: `
        <div class="kick anim d1">${t('storyTopSong')}</div>
        ${cover('track', x.id, 700).replace('class="cover"', 'class="cover s-cover anim d2 pop"')}
        <div class="big anim d3" style="font-size:clamp(30px,6.5cqh,60px)">${LT(x.id)}</div>
        <div class="lead anim d4">${S.T[x.id][1].map(LA).join(', ')}</div>
        <div class="lead anim d5" style="margin-top:10px;opacity:.8">${t('storyTopSongD', { n: num(x.plays) })}</div>` });
      out.push({ cls: 'grad2', html: `${blobs('#338ced', '#db2777')}
        <div class="big anim d1" style="font-size:clamp(30px,6cqh,56px)">${t('storyTop5T')}</div>
        <div class="s-list">${topT.map((y, i) => `<div class="s-item anim d${Math.min(5, i + 1)}"><span class="n">${i + 1}</span>${cover('track', y.id, 200)}
          <div style="min-width:0"><div class="t">${LT(y.id)}</div><div class="s">${LA(S.T[y.id][1][0])} · ${num(y.plays)}</div></div></div>`).join('')}</div>` });
    }

    if (r.obs && r.obs.id !== topT[0]?.id) out.push({ bg: UI.trackImg(r.obs.id, 600).src, html: `
      <div class="kick anim d1">${t('storyObs')}</div>
      ${cover('track', r.obs.id, 600).replace('class="cover"', 'class="cover s-cover anim d2 pop"')}
      <div class="big anim d3" style="font-size:clamp(28px,6cqh,52px)">${LT(r.obs.id)}</div>
      <div class="lead anim d4">${t('obsessionV', { n: r.obs.count })} · ${date(r.obs.from, { day: 'numeric', month: 'long' })}</div>` });

    if (r.bigDay) out.push({ cls: 'grad6', html: `${blobs('#ff4f7b', '#338ced')}
      <div class="kick anim d1">${t('storyBigDay')}</div>
      <div class="big anim d2" style="margin:16px 0;font-size:clamp(34px,7cqh,64px)">${dayDate(r.bigDay.d)}</div>
      <div class="lead anim d3">${t('storyBigDayD', { m: num(mins(r.bigDay.sec)) })}</div>
      ${r.streak.len > 2 ? `<div style="margin-top:50px" class="anim d4"><div class="kick">${t('storyStreak')}</div>
        <div class="huge" style="margin:10px 0"><span class="countup" data-to="${r.streak.len}">0</span></div>
        <div class="lead">${t('storyStreakD', { n: r.streak.len })}</div></div>` : ''}` });

    // tüm zamanlar: yıl yıl bir numaralar + en sadık sanatçı
    if (isAll && S.years.length > 1) {
      const rows = S.years.map(y => {
        const yc = S.ctx(String(y), c.mask);
        if (yc.empty) return null;
        const ta = yc.top('artist', 'sec', 1)[0], tt = yc.top('track', 'sec', 1)[0];
        return ta && tt ? { y, ta: ta.id, tt: tt.id, min: mins(yc.totals().sec) } : null;
      }).filter(Boolean).slice(0, 6);
      out.push({ cls: 'grad4', html: `${blobs('#10b981', '#338ced')}
        <div class="big anim d1" style="font-size:clamp(28px,5.5cqh,52px)">${t('yearsRecap')}</div>
        <div class="lead anim d1" style="opacity:.8">${t('yearsRecapD')}</div>
        <div class="s-list">${rows.map((r, i) => `<div class="s-item anim d${Math.min(5, i + 1)}" style="grid-template-columns:70px 56px minmax(0,1fr)">
          <span class="n" style="font-size:20px">${r.y}</span>${cover('track', r.tt, 200)}
          <div style="min-width:0">${UI.favLines([{ kind: 'track', text: S.T[r.tt][0] }, { kind: 'artist', id: r.ta, text: S.A[r.ta][0] }])}<div class="s" style="margin-top:2px">${num(r.min)} ${t('minShort')}</div></div></div>`).join('')}</div>` });
      const loyal = S.loyal(c.mask);
      if (loyal.length) out.push({ bg: UI.artistImg(loyal[0], 600).src, html: `
        <div class="kick anim d1">${t('loyalArtist')}</div>
        ${avatar(loyal[0], 700).replace('class="avatar"', 'class="avatar s-avatar anim d2 pop"')}
        <div class="big anim d3" style="text-align:center">${LA(loyal[0])}</div>
        <div class="lead anim d4" style="text-align:center;margin-top:10px">${t('loyalArtistD', { n: S.years.filter(y => !S.ctx(String(y), c.mask).empty).length })}</div>` });
    }

    const ms = c.monthly().filter(m => m.plays && m.topTrack >= 0).slice(-12);
    if (ms.length >= 3 && !isAll) out.push({ cls: 'grad1', html: `${blobs('#7c5cff', '#ffb547')}
      <div class="big anim d1" style="font-size:clamp(26px,5cqh,46px);margin-bottom:16px">${t('storyMonths')}</div>
      <div class="anim d2" style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px 8px">${ms.map(m => `<div style="min-width:0">
        ${cover('track', m.topTrack, 240)}<div style="font:700 11px var(--display);margin-top:5px;text-transform:uppercase;letter-spacing:.06em;opacity:.8">${monthName(m.m)}${isAll ? ' ' + String(m.y).slice(2) : ''}</div>
        <div style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${LT(m.topTrack)}</div></div>`).join('')}</div>` });

    out.push({ bg: UI.artistImg(topA[0]?.id, 600).src, summary: true, html: `
      <div class="kick anim d1" style="text-align:center">${UI.logoHtml()} ${esc(P)}</div>
      ${topA[0] ? avatar(topA[0].id, 500).replace('class="avatar"', 'class="avatar anim d1" style="width:38%;align-self:center;margin:16px 0 4px;box-shadow:0 20px 60px rgba(0,0,0,.5)"') : ''}
      <div class="s-summary anim d2">
        <div><h5>${t('topArtists')}</h5><ol>${topA.map((x, i) => `<li>${i + 1}. ${LA(x.id)}</li>`).join('')}</ol></div>
        <div><h5>${t('topTracks')}</h5><ol>${topT.map((x, i) => `<li>${i + 1}. ${LT(x.id)}</li>`).join('')}</ol></div>
        <div><h5>${t('minutesC')}</h5><div class="sv">${num(minutes)}</div></div>
        <div><h5>${t('persona')}</h5><div class="sv" style="font-size:20px">${LC('#/habits', t('p_' + p.top))}</div></div>
      </div>
      <div class="s-actions anim d3"><button class="btn" onclick="Share.summary()">${t('downloadCard')}</button>
        <button class="btn glass" onclick="Story.close();Video.record()">🎬 ${t('downloadVideo')}</button>
        <button class="btn glass" onclick="Story.go(0)" aria-label="${t('aReplay')}" title="${t('aReplay')}">↺</button></div>` });
    return out;
  }

  function render() {
    $('#storySlides').innerHTML = slides.map((s, i) => `<div class="slide ${s.cls || ''}" data-i="${i}">${bgImg(s.bg)}${s.html}</div>`).join('');
    $('#storyBars').innerHTML = slides.map(() => '<i><b></b></i>').join('');
  }

  function countUp(el) {
    const to = +el.dataset.to, t0 = performance.now(), D = 1600;
    const step = now => {
      const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 4);
      el.textContent = num(Math.round(to * e));
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // büyük başlık slayta sığmıyorsa (uzun ad) sığana kadar küçült; boşluklu adlar satır atlayabilir
  function fitText(e) {
    if (e.dataset.fs0 == null) e.dataset.fs0 = e.style.fontSize;  // satır içi clamp(...) varsa koru
    e.style.fontSize = e.dataset.fs0;
    let fs = parseFloat(getComputedStyle(e).fontSize), n = 0;
    while (e.scrollWidth > e.clientWidth + 1 && fs > 18 && n++ < 40) { fs *= .92; e.style.fontSize = fs + 'px'; }
  }
  function go(i) {
    hidePop(true);
    if (i < 0) i = 0;
    if (i >= slides.length) { close(); return; }
    cur = i; elapsed = 0; start = performance.now();
    document.querySelectorAll('#storySlides .slide').forEach((el, k) => el.classList.toggle('on', k === i));
    document.querySelectorAll('#storyBars i').forEach((el, k) => { el.classList.toggle('done', k < i); el.querySelector('b').style.width = k < i ? '100%' : '0'; });
    const el = document.querySelector(`#storySlides .slide[data-i="${i}"]`);
    el.querySelectorAll('.big, .huge:not(:has(.countup))').forEach(fitText);
    el.querySelectorAll('.countup').forEach(countUp);
    const ck = el.querySelector('[data-clock]');
    if (ck && !ck.firstChild) Charts.clock(ck, App.ctx().hours(), { size: 260, color: '#fff', labels: true });
  }
  function tick(now) {
    if (!timer) return;
    if (!paused) {
      elapsed += now - start;
      const bar = document.querySelectorAll('#storyBars i b')[cur];
      if (bar) bar.style.width = Math.min(100, (elapsed / DUR) * 100) + '%';
      if (elapsed >= DUR && !slides[cur].summary) go(cur + 1);
    }
    start = now;
    timer = requestAnimationFrame(tick);
  }

  // Müzik: gizli YouTube oynatıcısı (enablejsapi + postMessage; YouTube betiği yüklenmez).
  // Hikâye açılmadan önce duraklatılmış olarak hazırlanır (prepare) → açılınca hemen çalar.
  // Ses kapatılınca oynatıcı kaldırılmaz, sadece susturulur → açınca kaldığı yerden devam eder.
  const topVid = c => {
    const top = !c || c.empty ? null : c.top('track', 'sec', 1)[0];
    return top && /^[\w-]{11}$/.test(S.T[top.id][4] || '') ? S.T[top.id][4] : null;
  };
  let pstate = -1, started = false, fallback = 0;
  const cmd = (func, args = []) => {
    const f = $('#storyAudio iframe');
    if (f && f.contentWindow) f.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  };
  addEventListener('message', e => {
    const f = $('#storyAudio iframe');
    if (!f || e.source !== f.contentWindow) return;
    try {
      const d = JSON.parse(e.data);
      if (!d.info || d.info.playerState == null) return;
      pstate = d.info.playerState;
      // ön yükleme: sessizce kısa süre çalıp (tampon dolsun) başa sarıp duraklat
      if (!started && pstate === 1) { cmd('pauseVideo'); cmd('seekTo', [30, true]); }
      else if (started && (pstate === 1 || pstate === 3)) applyVol();
    } catch { /* başka mesaj */ }
  });
  function mount(vid, autoplay) {
    pstate = -1;
    $('#storyAudio').innerHTML = `<iframe data-vid="${vid}" src="https://www.youtube-nocookie.com/embed/${vid}?autoplay=${autoplay ? 1 : 0}&start=30&controls=0&loop=1&playlist=${vid}&enablejsapi=1&origin=${encodeURIComponent(location.origin)}" allow="autoplay"></iframe>`;
    const f = $('#storyAudio iframe');
    // durum bildirimlerini aç (playerState), çalar hazır olunca ses seviyesini gönder
    f.addEventListener('load', () => [100, 600, 1500, 3000].forEach(ms => setTimeout(() => {
      if (f.contentWindow) f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 'story' }), '*');
      if (started) applyVol();
      else if (ms === 600) { cmd('mute'); cmd('playVideo'); }  // ön yükleme (sessiz)
    }, ms)));
  }
  // hikâye kapalıyken: o anki dönemin şarkısını duraklatılmış hazırla
  function prepare() {
    if (!$('#story').hidden || muted || vol === 0) return;
    const vid = topVid(App.ctx());
    if (!vid) return;
    const fr = $('#storyAudio iframe');
    if (!fr || fr.dataset.vid !== vid) { started = false; mount(vid, false); }
  }
  function setMusic() {
    const off = muted || vol === 0;
    $('#storyMute').innerHTML = off ? ICON.off : ICON.on;
    $('#storyMute').title = off ? t('musicOff') : t('musicOn');
    $('#storyVol').value = muted ? 0 : vol;
    $('#storyVol').style.setProperty('--v', (muted ? 0 : vol) + '%');
    if (!musicVid) { $('#storyAudio').innerHTML = ''; return; }
    const fr = $('#storyAudio iframe');
    if (off) { if (fr) cmd('mute'); return; }  // susturuldu: çalmaya devam eder, açınca kaldığı yerden
    if (fr && fr.dataset.vid === musicVid) {
      if (!started) {  // hazırlanmış oynatıcı: başlat
        started = true;
        cmd('seekTo', [30, true]); cmd('playVideo');
        // tarayıcı postMessage ile başlatmaya izin vermezse eski yönteme dön (autoplay=1 ile yeniden yükle)
        clearTimeout(fallback);
        fallback = setTimeout(() => { if (!$('#story').hidden && started && !(muted || vol === 0) && pstate !== 1 && pstate !== 3) mount(musicVid, true); }, 1200);
      }
      return applyVol();
    }
    started = true; mount(musicVid, true);
  }
  function sendVol() { cmd('setVolume', [vol]); }
  // o anki tercihi oynatıcıya uygula (hazır olmadan gönderilen komutlar kaybolabildiği için tekrar tekrar çağrılır)
  function applyVol() {
    const off = muted || vol === 0;
    if (off) cmd('mute'); else { cmd('unMute'); sendVol(); }
  }
  function setPaused(v) { paused = v; $('#storyPause').innerHTML = paused ? ICON.play : ICON.pause; }

  // ---- dokunulabilir adlar: hap düğme
  let pop = null, popPaused = false, resume = null;
  function hidePop(quiet) {
    if (!pop) return false;
    pop.remove(); pop = null;
    if (!quiet) setPaused(popPaused);
    return true;
  }
  function showPop(ln) {
    hidePop(true);
    popPaused = paused; setPaused(true);
    const stage = $('#storyStage'), sr = stage.getBoundingClientRect(), r = ln.getBoundingClientRect();
    const k = ln.dataset.k;
    pop = document.createElement('button');
    pop.type = 'button'; pop.className = 's-go';
    pop.innerHTML = `${t(k === 'track' ? 'goTrack' : k === 'artist' ? 'goArtist' : 'goCard')} <span aria-hidden="true">→</span>`;
    stage.appendChild(pop);
    const w = pop.offsetWidth, h = pop.offsetHeight;
    let x = r.left - sr.left + r.width / 2 - w / 2, y = r.bottom - sr.top + 8;
    if (y + h > sr.height - 12) y = r.top - sr.top - h - 8;  // altta yer yoksa üstte
    pop.style.left = Math.max(10, Math.min(x, sr.width - w - 10)) + 'px';
    pop.style.top = y + 'px';
    pop.onclick = e => {
      e.stopPropagation();
      resume = { cur, period: App.state.period, t: Date.now() };  // dönünce aynı slayttan devam
      const href = ln.dataset.go;
      hidePop(true); close();
      location.hash = href;
    };
  }

  function open() {
    const c = App.ctx();
    if (c.empty) return;
    UI.stopPlayer();
    slides = build(c);
    musicVid = topVid(c);
    $('#storyYear').textContent = periodLabel(c.period); $('#storyYear').classList.toggle('rng', S.isRange(c.period));
    render();
    $('#story').hidden = false;
    document.body.style.overflow = 'hidden';
    setPaused(false); setMusic();
    const back = resume && resume.period === c.period && Date.now() - resume.t < 30 * 60000 ? resume.cur : 0;
    resume = null;
    go(back);
    cancelAnimationFrame(timer); timer = requestAnimationFrame(tick);
  }
  function close() {
    hidePop(true);
    $('#story').hidden = true; $('#storyAudio').innerHTML = ''; started = false; clearTimeout(fallback);
    document.body.style.overflow = '';
    cancelAnimationFrame(timer); timer = null;
  }

  function init() {
    // müziği önceden hazırla: açılıştan biraz sonra ve hikâye düğmesine yaklaşınca (dönem değişmiş olabilir)
    setTimeout(() => (window.requestIdleCallback || setTimeout)(prepare), 2500);
    const TRIG = '#storyBtn, .tb-story, [onclick*="Story.open"]';
    ['pointerover', 'touchstart', 'focusin'].forEach(ev => document.addEventListener(ev, e => { if (e.target.closest?.(TRIG)) prepare(); }, { passive: true }));
    $("#storyLogo").insertAdjacentHTML("afterbegin", UI.logoMark("lm"));  // hikaye üstündeki logo
    $('#storyClose').onclick = close;
    $('#storyPrev').onclick = () => go(cur - 1);
    $('#storyNext').onclick = () => go(cur + 1);
    $('#storyPause').onclick = () => setPaused(!paused);
    $('#storyMute').onclick = () => {
      if (!muted && vol === 0) { vol = 60; localStorage.setItem('storyVol', vol); } else muted = !muted;
      localStorage.setItem('storyMuted', muted ? '1' : '0'); setMusic();
    };
    $('#storyVol').addEventListener('input', e => {
      vol = +e.target.value; localStorage.setItem('storyVol', vol);
      if (muted && vol > 0) { muted = false; localStorage.setItem('storyMuted', '0'); }
      setMusic();
    });
    // dokunmatik/tıklama: ileri/geri kararını sahne verir; düğme, bağlantı, kaydırıcı ise karışmaz
    const INTERACTIVE = 'button, a, input, label, select, textarea, .s-actions, .story-top, [onclick]';
    let held = false;
    // basılı tutunca duraklat (bırakınca devam; bu bırakma ileri/geri sayılmaz)
    let hold;
    $('#storyStage').addEventListener('pointerdown', e => {
      held = false;
      if (e.target.closest(INTERACTIVE) || e.target.closest('.s-link')) return;
      hold = setTimeout(() => { held = true; setPaused(true); }, 220);
    });
    $('#storyStage').addEventListener('pointerup', () => { clearTimeout(hold); if (held && paused) setPaused(false); });
    // hikâye kutusunun dışına (karartılmış alan) dokununca da düğme kapansın
    $('#story').addEventListener('click', e => { if (pop && !e.target.closest('#storyStage')) hidePop(); });
    $('#storyStage').addEventListener('click', e => {
      if (held) { held = false; return; }
      // ad: düğmeyi göster (gitme); düğme açıkken başka yere dokunmak sadece kapatır (ileri/geri yok)
      const ln = e.target.closest('.s-link');
      if (ln) { if (pop && pop._for === ln) hidePop(); else { showPop(ln); pop._for = ln; } return; }
      if (pop && !e.target.closest('.s-go')) { hidePop(); return; }
      if (e.target.closest(INTERACTIVE) || e.target.closest('.story-nav')?.matches(':focus-visible')) return;
      const r = $('#storyStage').getBoundingClientRect();
      if (e.clientY - r.top < 70) return;  // üst çubuk bölgesi
      go(cur + (e.clientX - r.left < r.width * .35 ? -1 : 1));
    });
    document.addEventListener('keydown', e => {
      if ($('#story').hidden) return;
      if (e.key === 'ArrowRight') go(cur + 1);
      else if (e.key === 'ArrowLeft') go(cur - 1);
      else if (e.key === 'Escape') close();
      else if (e.key === ' ') { e.preventDefault(); setPaused(!paused); }
    });
    // kaydırma (mobil)
    let sx = null;
    $('#storyStage').addEventListener('touchstart', e => { sx = e.target.closest(INTERACTIVE) ? null : e.touches[0].clientX; }, { passive: true });
    $('#storyStage').addEventListener('touchend', e => {
      if (sx == null) return;
      const dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 60) { held = true; go(cur + (dx < 0 ? 1 : -1)); }  // go() düğmeyi de kapatır  // kaydırma sonrası gelen tıklama sayılmasın
    });
  }

  return { open, close, go, init, prepare };
})();
