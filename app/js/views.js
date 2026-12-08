/* Ana sayfalar. Her görünüm {html, after} döndürür; after() DOM'a eklendikten sonra grafikleri bağlar. */
'use strict';
const Views = (() => {
  const { esc, num, mins, pct, row, tile, podium, fact, kpi, secH, cover, avatar, date, dayDate, monthName, periodLabel } = UI;
  const playsSub = x => `${num(x.plays)} ${t('plays')} · ${num(mins(x.sec))} ${t('minShort')}`;
  const val = x => `${num(x.plays)}<small>${num(mins(x.sec))} ${t('minShort')}</small>`;
  const delta = (a, b) => (b ? a / b - 1 : null);
  const empty = () => ({ html: `<div class="empty">${t('noData')}</div>` });
  const monthLabel = m => `${monthName(m.m)} ${String(m.y).slice(2)}`;

  function monthlyChart(c, id) {
    const ms = c.monthly();
    return () => Charts.area(document.getElementById(id), ms.map(m => ({
      label: S.multiYear(c.period) ? monthLabel(m) : monthName(m.m), value: mins(m.sec),
      tip: Charts.tipHtml(`${monthName(m.m, true)} ${m.y}`, [`${num(mins(m.sec))} ${t('minutes')} · ${num(m.plays)} ${t('plays')}`,
        m.topTrack >= 0 ? `${UI.ico('track')} ${esc(S.T[m.topTrack][0])}` : '', m.topArtist >= 0 ? `${UI.ico('artist')} ${esc(S.A[m.topArtist][0])}` : '']),
    })), { fmt: v => `${num(v)} ${t('minutes')}` });
  }

  function highlights(c) {
    const r = c.records();
    const out = [];
    if (r.obs) out.push(fact({ media: cover('track', r.obs.id, 160), k: t('obsession') + UI.info('obsession'), val: esc(S.T[r.obs.id][0]),
      ctx: `${t('obsessionV', { n: r.obs.count })} · ${date(r.obs.from, { day: 'numeric', month: 'short' })}`, href: `#/track/${r.obs.id}` }));
    if (r.dayTrack) out.push(fact({ media: cover('track', r.dayTrack.id, 160), k: t('dayTrack') + UI.info('dayTrack'), val: t('dayTrackV', { n: r.dayTrack.count }),
      ctx: `${esc(S.T[r.dayTrack.id][0])} · ${dayDate(r.dayTrack.d)}`, href: `#/track/${r.dayTrack.id}` }));
    if (r.bigDay) out.push(fact({ icon: '🔥', k: t('bigDay') + UI.info('bigDay'), val: `${num(mins(r.bigDay.sec))} ${t('minutes')}`, ctx: `${dayDate(r.bigDay.d)} · ${num(r.bigDay.plays)} ${t('plays')}` }));
    if (r.streak.len) out.push(fact({ icon: '📅', k: t('streak') + UI.info('streak'), val: t('streakV', { n: r.streak.len }), ctx: `${dayDate(r.streak.from)} – ${dayDate(r.streak.to)}` }));
    if (r.loop && r.loop.count > 2) out.push(fact({ media: cover('track', r.loop.id, 160), k: t('loop') + UI.info('loop'), val: t('loopV', { n: r.loop.count }),
      ctx: `${esc(S.T[r.loop.id][0])} · ${date(r.loop.ts, { day: 'numeric', month: 'short', year: 'numeric' })}`, href: `#/track/${r.loop.id}` }));
    if (r.longest) out.push(fact({ icon: '🎧', k: t('session') + UI.info('session'), val: UI.dur(r.longest.sec), ctx: `${date(r.longest.from)} · ${num(r.longest.plays)} ${t('plays')}` }));
    if (r.first) out.push(fact({ media: cover('track', r.first.id, 160), k: t('firstSong'), val: esc(S.T[r.first.id][0]),
      ctx: date(r.first.ts, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }), href: `#/track/${r.first.id}` }));
    return `<div class="facts">${out.join('')}</div>`;
  }

  function personaCard(c, clockId) {
    const p = c.persona();
    const emoji = { morning: '🌅', afternoon: '☀️', evening: '🌆', night: '🌙' }[p.top];
    return `<div class="card persona-card"><h3>${t('persona')}${UI.info('persona', `<p class="ip-h">${t('personaAll')}</p><ul class="ip-list">${['morning', 'afternoon', 'evening', 'night'].map(k => `<li class="${k === p.top ? 'on' : ''}"><b>${t('p_' + k)}${k === p.top ? ` <em>${t('personaYou')}</em>` : ''}</b><span>${t('pd_' + k)}</span><small>${({ morning: '05–12', afternoon: '12–17', evening: '17–22', night: '22–05' })[k]}</small></li>`).join('')}</ul>`)}</h3>
      <div class="pc-body"><div class="pc-text">
      <div class="persona"><div class="emoji">${emoji}</div><div><h4>${t('p_' + p.top)}</h4><div class="muted">${t('pd_' + p.top)}</div>
      <div class="dim" style="margin-top:6px">${t('peakHour', { h: String(p.peak).padStart(2, '0') + ':00' })}</div></div></div>
      <div class="legend p-parts">${['morning', 'afternoon', 'evening', 'night'].map(k => `<span class="${k === p.top ? 'on' : ''}">${t(k)} <b>${UI.P(pct(p.buckets[k]))}</b></span>`).join('')}</div></div>
      <div id="${clockId}" class="pc-clock"></div></div></div>`;
  }

  // ================================================================= Genel bakış
  function overview(c) {
    if (c.empty) return empty();
    const tot = c.totals(), pv = c.prev(), ptot = pv && pv.totals();
    const topT = c.top('track', 'plays', 15), topA = c.top('artist', 'plays', 12);
    const hero = topT[0];
    if (!hero) return empty();  // dönemde sadece kaldırılmış videolar var
    const disc = c.discoveries();
    const heroImg = UI.trackImg(hero.id, 800);
    const html = `
      <section class="hero" style="--hero-img:url('${esc(heroImg.src)}')">
        ${cover('track', hero.id, 600)}
        <div><span class="eyebrow">${t('heroTop')} · ${periodLabel(c.period)}</span>
          <h1>${esc(S.T[hero.id][0])}</h1>
          <div class="hero-sub"><span>${UI.artistLinks(S.T[hero.id][1])}</span><span>${t('heroSub', { n: num(hero.plays), m: num(mins(hero.sec)) })}</span></div>
          <div class="hero-actions">
            ${S.T[hero.id][4] ? `<button class="btn" onclick="UI.play(${hero.id})"><svg viewBox="0 0 24 24"><path class="fill" d="M7 4v16l13-8z"/></svg>${t('play')}</button>` : ''}
            <button class="btn glass" onclick="Story.open()">${t('playWrapped')}</button>
            <button class="btn glass" onclick="Share.summary()">${t('share')}</button>
            <button class="btn glass" onclick="Video.record()">🎬 ${t('downloadVideo')}</button>
          </div></div>
      </section>
      <div class="kpis">
        ${kpi(t('minutesC') + UI.info('minutesC'), num(mins(tot.sec)), ptot && delta(tot.sec, ptot.sec), 'big')}
        ${kpi(t('playsC'), num(tot.plays), ptot && delta(tot.plays, ptot.plays))}
        ${kpi(t('uniqueTracks'), num(tot.tracks), ptot && delta(tot.tracks, ptot.tracks))}
        ${kpi(t('uniqueArtists'), num(tot.artists), ptot && delta(tot.artists, ptot.artists))}
        ${kpi(t('newArtists'), num(disc.artists.length))}
        ${kpi(t('activeDays') + UI.info('activeDays'), `${num(tot.days)}<small class="dim" style="font-size:15px"> / ${num(tot.spanDays)}</small>`)}
        ${kpi(t('avgDay') + UI.info('avgDay'), `${num(mins(tot.sec) / Math.max(1, tot.spanDays))} ${t('minShort')}`)}
        ${kpi(t('skipRate') + UI.info('skipRate'), UI.P(pct(tot.skipRate)))}
      </div>
      <section class="sec">${secH(t('topArtists'), '', `<a class="link" href="#/artists">${t('seeAll')}</a>`)}
        <div class="shelf">${topA.map((x, i) => tile({ kind: 'artist', id: x.id, rank: i + 1, sub: playsSub(x) })).join('')}</div></section>
      <section class="sec">${secH(t('topTracks'), '', `<a class="link" href="#/tracks">${t('seeAll')}</a>`)}
        <div class="shelf">${topT.map((x, i) => tile({ kind: 'track', id: x.id, rank: i + 1, sub: `${esc(S.A[S.T[x.id][1][0]][0])} · ${num(x.plays)}` })).join('')}</div></section>
      <section class="sec grid g2">
        <div class="card"><h3>${t('monthly')}${UI.info('monthly')} <span class="dim">${t('minutes')}</span></h3><div id="ovMonthly" class="chart"></div></div>
        ${personaCard(c, 'ovClock')}
      </section>
      <section class="sec">${secH(t('highlights'))}${highlights(c)}</section>
      <p class="note">${t('estNote')}${S.D.meta.api ? '' : ' ' + t('noApi')}</p>`;
    return {
      html, ambient: heroImg.src,
      after() { monthlyChart(c, 'ovMonthly')(); Charts.clock(document.getElementById('ovClock'), c.hours(), { size: 240 }); },
    };
  }

  // ================================================================= Liste sayfaları
  function listPage(kind) {
    return (c, st) => {
      if (c.empty) return empty();
      const by = st.sort || 'plays';
      const all = c.top(kind, by, 0);
      const pv = c.prev();
      const prank = pv ? new Map(pv.top(kind, 'plays', 0).map((x, i) => [x.id, i + 1])) : null;
      const max = all[0] ? (by === 'sec' ? all[0].sec : all[0].plays) : 1;
      const subFn = x => kind === 'track' ? `${esc(S.A[S.T[x.id][1][0]][0])} · ${num(x.plays)} ${t('plays')}` : playsSub(x);
      const title = { track: t('tracks'), artist: t('artists'), album: t('albums') }[kind];
      const tot = c.totals();
      const count = kind === 'track' ? tot.tracks : kind === 'artist' ? tot.artists : tot.albums;
      const html = `
        <div class="page-h"><div><h1>${title}</h1><p>${num(count)} · ${periodLabel(c.period)}</p></div>
          <div class="seg" id="sortSeg"><button data-s="plays" class="${by === 'plays' ? 'on' : ''}">${t('byPlays')}</button><button data-s="sec" class="${by === 'sec' ? 'on' : ''}">${t('byTime')}</button></div></div>
        ${podium(kind, all, subFn)}
        <section class="sec">
          <div class="toolbar"><input class="input" id="listFilter" type="search" placeholder="${t('filter')}"></div>
          <div class="card" style="padding:8px"><div class="rows" id="listRows"></div></div>
          <button class="btn glass more-btn" id="moreBtn">${t('showMore')}</button>
        </section>`;
      return {
        html, ambient: (kind === 'artist' ? UI.artistImg : kind === 'album' ? UI.albumImg : UI.trackImg)(all[0]?.id, 400).src,
        after() {
          let shown = 100, list = all;
          const rowsEl = document.getElementById('listRows'), more = document.getElementById('moreBtn');
          const render = () => {
            rowsEl.innerHTML = list.slice(0, shown).map(x => {
              const rank = all.indexOf(x) + 1;
              const pr = prank ? prank.get(x.id) : undefined;
              const move = prank ? (pr ? pr - rank : 'new') : null;
              return row({ kind, id: x.id, rank, value: val(x), bar: (by === 'sec' ? x.sec : x.plays) / max, move: rank <= 100 ? move : null });
            }).join('');
            more.hidden = shown >= list.length;
          };
          render();
          more.onclick = () => { shown += 200; render(); };
          const f = document.getElementById('listFilter');
          f.oninput = () => {
            const q = f.value.toLocaleLowerCase('tr');
            list = !q ? all : all.filter(x => {
              const s = kind === 'track' ? S.T[x.id][0] + ' ' + S.T[x.id][1].map(a => S.A[a][0]).join(' ') : kind === 'album' ? S.AL[x.id][0] + ' ' + S.A[S.AL[x.id][1]][0] : S.A[x.id][0];
              return s.toLocaleLowerCase('tr').includes(q);
            });
            shown = 100; render();
          };
          document.querySelectorAll('#sortSeg button').forEach(b => b.onclick = () => App.set({ sort: b.dataset.s }));
        },
      };
    };
  }

  // ================================================================= Alışkanlıklar
  // dinleme serileri: tek şerit + en uzun 3 seri
  function streaksCard(c) {
    const S2 = c.streaks(); if (!S2.list.length) return '';
    const span = S2.to - S2.from + 1, len = x => x[1] - x[0] + 1, P = d => ((d - S2.from) / span * 100).toFixed(3) + '%';
    const W = d => (Math.max(len(d) / span * 100, .35)).toFixed(3) + '%';
    const top = [...S2.list].sort((a, b) => len(b) - len(a));
    const fmt = d => date(d * 86400, { day: 'numeric', month: 'short', ...(S.multiYear(c.period) || c.period === 'all' ? { year: 'numeric' } : {}) });
    // eksen: tek yılda aylar, çok yılda yıllar
    const ticks = []; const d0 = new Date(S2.from * 864e5), d1 = new Date(S2.to * 864e5);
    const yearly = span > 400;
    for (let y = d0.getUTCFullYear(), m = yearly ? 0 : d0.getUTCMonth(); ; ) {
      const d = Date.UTC(y, m, 1) / 864e5;
      if (d > S2.to) break;
      if (d >= S2.from) ticks.push(`<span style="left:${P(d)}">${yearly ? y : monthName(m)}</span>`);
      if (yearly) y++; else { m++; if (m > 11) { m = 0; y++; } }
    }
    // üst etiketler: en uzun 3 seri, birbirine çok yakınsa atla
    const lab = [];
    for (const x of top.slice(0, 3)) { const mid = (x[0] + x[1] + 1) / 2; if (lab.every(o => Math.abs(o - mid) / span > .09)) lab.push(mid); else continue; }
    const labels = top.slice(0, 3).filter(x => lab.includes((x[0] + x[1] + 1) / 2)).map(x => `<span style="left:${P((x[0] + x[1] + 1) / 2)}">${t('daysN', { n: num(len(x)) })}</span>`).join('');
    return `<div class="card streaks"><h3>${t('streaksT')}${UI.info('streaksT')}</h3>
      <div class="st-kpis"><div><b>${t('daysN', { n: num(len(top[0])) })}</b><span>${t('stLongest')}</span></div><div><b>${num(S2.list.length)}</b><span>${t('stCount')}</span></div><div><b>${num(S2.days)}<small>/${num(span)}</small></b><span>${t('stDays')}</span></div></div>
      <div class="st-labels">${labels}</div>
      <div class="st-track">${S2.list.map(x => `<i class="${len(x) >= 30 ? 'big' : ''}" style="left:${P(x[0])};width:${W(x)}" title="${fmt(x[0])} – ${fmt(x[1])} · ${t('daysN', { n: num(len(x)) })}"></i>`).join('')}</div>
      <div class="st-ticks">${ticks.join('')}</div>
      <div class="st-h">${t('stTop')}</div>
      ${top.slice(0, 3).map((x, i) => `<div class="st-row"><span class="n">${i + 1}</span><div class="st-mini"><i style="left:${P(x[0])};width:${W(x)}"></i></div><span class="d">${fmt(x[0])} – ${fmt(x[1])}</span><span class="v">${t('daysN', { n: num(len(x)) })}</span></div>`).join('')}
    </div>`;
  }

  function habits(c) {
    if (c.empty) return empty();
    const tot = c.totals(), r = c.records(), split = c.srcSplit();
    const wd = c.weekdays(), wdTot = wd.reduce((a, b) => a + b, 0) || 1;
    const weekendShare = (wd[5] + wd[6]) / wdTot;
    const srcLabels = [t('ytm'), t('yt'), t('sp')];
    const showSrc = split.sec.filter(Boolean).length > 1;
    const html = `
      <div class="page-h"><div><h1>${t('habits')}</h1><p>${periodLabel(c.period)}</p></div></div>
      <div class="card"><h3>${t('calendar')}${UI.info('calendar')}</h3><div id="hCal"></div></div>
      ${streaksCard(c)}
      <section class="sec grid g2">
        <div class="card"><h3>${t('heatmap')}${UI.info('heatmap')}</h3><div id="hHeat"></div></div>
        ${personaCard(c, 'hClock')}
      </section>
      <section class="sec grid g2">
        <div class="card"><h3>${t('weekend')}${UI.info('weekend')}</h3><div id="hWd" class="chart"></div>
          <div class="note">${t('weekend')}: ${UI.P(pct(weekendShare))} / ${UI.P(pct(1 - weekendShare))}</div></div>
        <div class="card"><h3>${t('sources')}${UI.info('sources')}</h3>${Charts.splitBar(split.sec, srcLabels)}
          ${showSrc ? `<div id="hSrc" class="chart" style="margin-top:14px"></div>` : ''}</div>
      </section>
      <section class="sec facts">
        ${fact({ icon: '🎯', k: t('concentration') + UI.info('concentration'), val: UI.P(pct(c.concentration())), ctx: t('concentrationD', { p: pct(c.concentration()) }) })}
        ${fact({ icon: '🔁', k: t('repeat') + UI.info('repeat'), val: UI.P(pct(c.repeatShare())), ctx: t('repeatD', { p: pct(c.repeatShare()) }) })}
        ${fact({ icon: '⏭️', k: t('skipRate') + UI.info('skipRate'), val: UI.P(pct(tot.skipRate)), ctx: `${num(tot.skips)} ${t('plays')}` })}
        ${fact({ icon: '⏱️', k: t('avgSession') + UI.info('avgSession'), val: UI.dur(r.avgSession), ctx: t('sessionsN', { n: num(r.sessions) }) })}
        ${r.longest ? fact({ icon: '🎧', k: t('session') + UI.info('session'), val: UI.dur(r.longest.sec), ctx: date(r.longest.from) }) : ''}
        ${fact({ icon: '📅', k: t('streak') + UI.info('streak'), val: t('streakV', { n: r.streak.len }), ctx: r.streak.len ? `${dayDate(r.streak.from)} – ${dayDate(r.streak.to)}` : '' })}
      </section>
      ${timeSplitsHtml(c)}
      ${loyaltyHtml(c)}
      <p class="note">${t('estNote')}</p>`;
    return {
      html,
      after() {
        Charts.calendar(document.getElementById('hCal'), c.daily(), c.from, c.to);
        Charts.heatmap(document.getElementById('hHeat'), c.hourWeek());
        Charts.clock(document.getElementById('hClock'), c.hours(), { size: 240 });
        const days = t('weekdays').split(',');
        Charts.bars(document.getElementById('hWd'), wd.map((v, i) => ({ label: days[i], value: mins(v) })), { fmt: v => `${num(v)} ${t('minutes')}`, height: 180 });
        if (showSrc) {
          Charts.bars(document.getElementById('hSrc'), c.monthly().map(m => ({
            label: S.multiYear(c.period) ? monthLabel(m) : monthName(m.m), value: m.src.map(mins),
            tip: Charts.tipHtml(`${monthName(m.m, true)} ${m.y}`, m.src.map((v, i) => v ? `${srcLabels[i]}: ${num(mins(v))} ${t('minShort')}` : '').filter(Boolean)),
          })), { height: 180 });
        }
      },
    };
  }


  // ---- yeni istatistik blokları
  const listCard = (title, dim, rows) => rows ? `<div class="card"><h3>${title}${dim ? ` <span class="dim">${dim}</span>` : ''}</h3><div class="rows">${rows}</div></div>` : '';
  function bucket(label, b, small) {
    const tt = b.topT[0], ta = b.topA[0];
    if (!tt) return `<div class="bucket${small ? ' sm' : ''} off"><div class="cover"></div><div class="bb"><div class="k">${label}</div><div class="s">—</div></div></div>`;
    return `<a class="bucket${small ? ' sm' : ''}" href="#/track/${tt.id}">${cover('track', tt.id, small ? 96 : 160)}
      <div class="bb"><div class="k">${label}</div><div class="t">${esc(S.T[tt.id][0])}</div>
      <div class="s">${esc(S.T[tt.id][1].slice(0, 2).map(a => S.A[a][0]).join(', '))}</div>
      ${small || !ta ? '' : UI.favLines([{ kind: 'artist', id: ta.id, text: S.A[ta.id][0] }])}</div></a>`;
  }
  function timeSplitsHtml(c) {
    const sp = c.timeSplits();
    const seasons = t('seasons').split(','), parts = t('dayparts').split(',');
    const wkCol = (b, label) => `<div><div class="eyebrow" style="margin-bottom:6px">${label} · ${num(mins(b.sec))} ${t('minShort')}</div>
      <div class="rows">${b.topT.slice(0, 5).map((x, i) => row({ kind: 'track', id: x.id, rank: i + 1, value: num(x.plays), compact: true })).join('') || '—'}</div></div>`;
    return `<section class="sec">${secH(t('timeCompare'))}
      <div class="card"><h3>${t('weekVsWeekend')}${UI.info('weekVsWeekend')}</h3><div class="grid g2" style="margin:0">${wkCol(sp.week[0], t('weekdaysL'))}${wkCol(sp.week[1], t('weekendL'))}</div></div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><h3>${t('seasonsT')}${UI.info('seasonsT')}</h3><div class="buckets">${sp.seasons.map((b, i) => bucket(seasons[i], b)).join('')}</div></div>
        <div class="card"><h3>${t('daypartsT')}${UI.info('daypartsT')}</h3><div class="buckets">${sp.parts.map((b, i) => bucket(parts[i], b)).join('')}</div></div>
      </div>
      <div class="card" style="margin-top:16px"><h3>${t('hourTops')}${UI.info('hourTops')} <span class="dim">${t('hourTopsD')}</span></h3>
        <div class="buckets hours24">${sp.hours.map((b, h) => b.plays ? bucket(String(h).padStart(2, '0') + ':00', b, true) : '').join('')}</div></div>
    </section>`;
  }
  function loyaltyHtml(c) {
    const sk = c.skipStats(), mar = c.marathons();
    const pctOf = x => `${UI.P(pct(x.rate))}<small>${num(x.skipped)}/${num(x.started)}</small>`;
    return `<section class="sec">${secH(t('skipLoyal'))}
      <div class="grid g2" style="margin:0">
        ${listCard(t('mostSkippedT') + UI.info('mostSkippedT'), t('mostSkippedD'), sk.tracks.map((x, i) => row({ kind: 'track', id: x.id, rank: i + 1, value: pctOf(x), compact: true })).join(''))}
        ${listCard(t('mostSkippedA') + UI.info('mostSkippedA'), '', sk.artists.map((x, i) => row({ kind: 'artist', id: x.id, rank: i + 1, value: pctOf(x), compact: true })).join(''))}
        ${listCard(t('neverSkipped') + UI.info('neverSkipped'), t('neverSkippedD'), sk.never.map((x, i) => row({ kind: 'track', id: x.id, rank: i + 1, value: num(x.plays), compact: true })).join(''))}
        ${listCard(t('marathons') + UI.info('marathons'), t('marathonsD'), mar.map((x, i) => row({ kind: 'artist', id: x.id, rank: i + 1, compact: true,
          sub: `${date(x.ts, { day: 'numeric', month: 'short', year: 'numeric' })} · ${UI.dur(x.sec)}`, value: t('songsN', { n: num(x.count) }) })).join(''))}
      </div></section>`;
  }
  function lifespanHtml(c) {
    const L = c.lifespan(), ar = c.albumRuns(), sh = S.D.search ? c.searchHits() : null;
    const dd = ts => date(ts, { day: 'numeric', month: 'short', year: 'numeric' });
    return `<section class="sec">${secH(t('lifespan'))}
      <div class="facts" style="margin-bottom:16px">
        ${fact({ icon: '⏳', k: t('medianLife') + UI.info('medianLife'), val: t('daysN', { n: num(L.median) }), ctx: t('medianLifeD', { n: num(L.n) }) })}
        ${fact({ icon: '💿', k: t('albumListener') + UI.info('albumListener'), val: UI.P(pct(ar.share)), ctx: t('albumListenerD', { n: num(ar.sessions) }) })}
        ${sh && sh.total ? fact({ icon: '🔎', k: t('searchHit'), val: UI.P(pct(sh.hits / sh.total)), ctx: t('searchHitD', { n: num(sh.hits), m: num(sh.total) }) }) : ''}
      </div>
      <div class="grid g2" style="margin:0">
        ${listCard(t('evergreen') + UI.info('evergreen'), t('evergreenD'), L.evergreen.map((x, i) => row({ kind: 'track', id: x.id, rank: i + 1, compact: true,
          sub: `${esc(S.A[S.T[x.id][1][0]][0])} · ${dd(x.first)} → ${dd(x.last)}`, value: `${t('daysN', { n: num(x.span) })}<small>${num(x.plays)} ${t('plays')}</small>` })).join(''))}
        ${listCard(t('flings') + UI.info('flings'), t('flingsD'), L.flings.map((x, i) => row({ kind: 'track', id: x.id, rank: i + 1, compact: true,
          sub: `${esc(S.A[S.T[x.id][1][0]][0])} · ${t("weekOf", { d: dayDate(x.peakDay) })}`, value: `${t("timesN", { n: num(x.peak) })}<small>/${num(x.plays)}</small>` })).join(''))}
        ${listCard(t('burnouts') + UI.info('burnouts'), t('burnoutsD'), L.burn.map((x, i) => row({ kind: 'track', id: x.id, rank: i + 1, compact: true,
          sub: `${esc(S.A[S.T[x.id][1][0]][0])} · ${t('burnV', { d: num(x.d80) })}`, value: num(x.plays) })).join(''))}
        ${listCard(t('albumRunsT') + UI.info('albumRunsT'), t('albumRunsD'), ar.top.map((x, i) => row({ kind: 'album', id: x.id, rank: i + 1, compact: true, value: t('timesN', { n: num(x.count) }) })).join(''))}
        ${sh ? listCard(t('searchFound') + UI.info('searchFound'), t('searchFoundD'), sh.top.map((x, i) => row({ kind: 'track', id: x.id, rank: i + 1, compact: true, value: t('timesN', { n: num(x.count) }) })).join('')) : ''}
      </div>
      <div class="card" style="margin-top:16px"><h3>${t('discRate')}${UI.info('discRate')} <span class="dim">${t('discRateD')}</span></h3><div id="dRate" class="chart"></div></div>
    </section>`;
  }
  // ================================================================= Keşif
  function discover(c, st) {
    if (c.empty) return empty();
    const d = c.discoveries(), ry = c.releaseYears();
    const movers = c.movers('artist');
    const risers = movers ? movers.filter(x => x.prev && x.prev - x.rank > 0 && x.rank <= 60).sort((a, b) => (b.prev - b.rank) - (a.prev - a.rank)).slice(0, 10) : [];
    const forg = S.forgotten(), forgT = S.forgottenTracks(), loyal = S.loyal(st.mask);
    const html = `
      <div class="page-h"><div><h1>${t('discover')}</h1><p>${periodLabel(c.period)}</p></div></div>
      <div class="kpis" style="margin-top:0">
        ${kpi(t('newArtists'), num(d.artists.length), null, 'big')}
        ${kpi(t('discTracks'), num(d.tracks.length))}
        ${kpi(t('release') + UI.info('release'), ry.known ? Math.round(ry.avg) : '—')}
      </div>
      <section class="sec grid g2">
        <div class="card"><h3>${t('discNew')}${UI.info('discNew')}</h3><div class="rows">${d.artists.slice(0, 10).map((x, i) => row({ kind: 'artist', id: x.id, rank: i + 1,
          sub: `${t('firstHeard')}: ${date(x.first, { day: 'numeric', month: 'short', year: 'numeric' })} · ${esc(S.T[S.firstTrackOfArtist[x.id]][0])}`, value: val(x), compact: true })).join('') || `<div class="empty">—</div>`}</div></div>
        <div class="card"><h3>${t('discByMonth')}${UI.info('discByMonth')}</h3><div id="dMonth" class="chart"></div></div>
      </section>
      <section class="sec">${secH(t('discTracks'))}
        <div class="shelf">${d.tracks.slice(0, 15).map((x, i) => tile({ kind: 'track', id: x.id, rank: i + 1, sub: `${esc(S.A[S.T[x.id][1][0]][0])} · ${num(x.plays)}` })).join('')}</div></section>
      ${ry.known ? `<section class="sec card"><h3>${t('release')}${UI.info('release')} <span class="dim">${t('releaseAvg', { y: Math.round(ry.avg) })}</span></h3><div id="dRel" class="chart"></div></section>` : ''}
      <section class="sec grid g2">
        ${risers.length ? `<div class="card"><h3>${t('risers')}${UI.info('risers')} <span class="dim">${t('risersD')}</span></h3><div class="rows">${risers.map(x => row({ kind: 'artist', id: x.id, rank: x.rank, move: x.prev - x.rank, value: val(x), compact: true })).join('')}</div></div>` : ''}
        ${loyal.length ? `<div class="card"><h3>${t('loyal')}${UI.info('loyal')} <span class="dim">${t('loyalD')}</span></h3><div class="rows">${loyal.slice(0, 10).map(id => row({ kind: 'artist', id, compact: true })).join('')}</div></div>` : ''}
      </section>
      <section class="sec grid g2">
        ${forg.length ? `<div class="card"><h3>${t('forgotten')}${UI.info('forgotten')} <span class="dim">${t('forgottenD')}</span></h3><div class="rows">${forg.map(x => row({ kind: 'artist', id: x.id, compact: true,
          sub: `${t('lastListen')}: ${date(x.last, { month: 'short', year: 'numeric' })}`, value: val(x) })).join('')}</div></div>` : ''}
        ${forgT.length ? `<div class="card"><h3>${t('forgottenTracks')}${UI.info('forgottenTracks')}</h3><div class="rows">${forgT.map(x => row({ kind: 'track', id: x.id, compact: true,
          sub: `${esc(S.A[S.T[x.id][1][0]][0])} · ${date(x.last, { month: 'short', year: 'numeric' })}`, value: val(x) })).join('')}</div></div>` : ''}
      </section>
      ${lifespanHtml(c)}`;
    return {
      html,
      after() {
        const ms = c.monthly();
        const dr = c.discoveryRate();
        Charts.bars(document.getElementById('dRate'), ms.map(m => { const x = dr.get(m.k) || { rate: 0, fresh: 0, total: 0 }; return {
          label: S.multiYear(c.period) ? monthLabel(m) : monthName(m.m), value: Math.round(x.rate * 100),
          tip: Charts.tipHtml(`${monthName(m.m, true)} ${m.y}`, [`${UI.P(Math.round(x.rate * 100))} · ${num(x.fresh)} / ${num(x.total)} ${t('artistS')}`]) }; }),
          { height: 200, fmt: v => `${UI.P(v)}` });
        Charts.bars(document.getElementById('dMonth'), ms.map(m => ({ label: S.multiYear(c.period) ? monthLabel(m) : monthName(m.m), value: d.byMonth.get(m.k) || 0,
          tip: Charts.tipHtml(`${monthName(m.m, true)} ${m.y}`, [`${num(d.byMonth.get(m.k) || 0)} ${t('newArtists').toLowerCase()}`]) })), { height: 220 });
        if (ry.known) {
          const lo = Math.max(ry.years[0], 1960), hi = ry.years[ry.years.length - 1];
          const items = [];
          for (let y = lo; y <= hi; y++) items.push({ label: String(y), value: ry.map.get(y) || 0 });
          Charts.bars(document.getElementById('dRel'), items, { height: 200, fmt: v => `${num(v)} ${t('plays')}` });
        }
      },
    };
  }

  // ================================================================= Zaman tüneli
  function timeline(c, st) {
    const yearsHtml = S.years.map(y => {
      const yc = S.ctx(String(y), st.mask);
      if (yc.empty) return '';
      const tot = yc.totals(), ta = yc.top('artist', 'plays', 1)[0], tt = yc.top('track', 'plays', 1)[0];
      if (!ta || !tt) return '';  // o yıl sadece kaldırılmış videolar
      return `<a class="card fact click" href="javascript:App.set({period:'${y}', route:'overview'})">
        ${cover('track', tt.id, 160)}<div class="body"><div class="k">${y}</div><div class="val">${num(mins(tot.sec))} ${t('minShort')}</div>
        <div class="ctx">${UI.favLines([{ kind: 'track', text: S.T[tt.id][0] }, { kind: 'artist', id: ta.id, text: S.A[ta.id][0] }])}</div></div></a>`;
    }).join('');
    const showC = c.period === 'all' ? S.ctx('all', st.mask) : c;
    const ms = showC.monthly().filter(m => m.plays && m.topTrack >= 0 && m.topArtist >= 0).reverse();
    const monthsHtml = ms.map(m => `<a class="card month" href="#/track/${m.topTrack}">${cover('track', m.topTrack, 400)}
      <div class="mb"><div class="mn">${monthName(m.m, true)} ${m.y}</div><div class="t">${esc(S.T[m.topTrack][0])}</div>
      <div class="s">${UI.ico('artist')}${esc(S.A[m.topArtist][0])} · ${num(mins(m.sec))} ${t('minShort')}</div></div></a>`).join('');
    const html = `
      <div class="page-h"><div><h1>${t('timeline')}</h1><p>${t('timelineD')}</p></div></div>
      <div class="months">${monthsHtml}</div>
      <section class="sec">${secH(t('yearsCompare'))}<div class="facts">${yearsHtml}</div></section>
      <section class="sec card"><h3>${t('monthly')} · ${periodLabel(c.period)}${UI.info('monthly')}</h3><div id="tlAll" class="chart"></div></section>
      <section class="sec">${secH(t('records'), periodLabel(c.period))}${c.empty ? '' : highlights(c)}</section>`;
    return { html, after: monthlyChart(c, 'tlAll') };
  }

  // ================================================================= YouTube
  function youtube(c, st) {
    const noShorts = localStorage.getItem('noShorts') === '1';
    const y = S.ytStats(st.period, noShorts);
    const chans = S.D.yt.channels;
    const chAvatar = (i, size = 120) => {
      const ch = chans[i];
      return `<div class="avatar">${UI.ph(ch[0])}${ch[2] ? `<img src="${esc(ch[2])}=s${size}" loading="lazy" crossorigin="anonymous" onerror="this.remove()">` : ''}</div>`;
    };
    const maxC = y.channels[0]?.plays || 1;
    const sr = S.searchStats(st.period);
    const ex = S.D.extras || {};
    const comments = (ex.comments || []).filter(ts => { const [f, tt] = S.periodRange(st.period); return ts >= f && ts < tt; }).length;
    const cats = t('cat');
    const html = `
      <div class="page-h"><div><h1>${t('youtube')}</h1><p>${t('ytNote')}</p></div>
        ${S.D.meta.api ? `<div class="seg"><button class="${noShorts ? '' : 'on'}" onclick="localStorage.setItem('noShorts','0');App.render()">${t('withShorts')}</button><button class="${noShorts ? 'on' : ''}" onclick="localStorage.setItem('noShorts','1');App.render()">${t('noShorts')}</button></div>` : ''}</div>
      ${y.count ? `<div class="kpis" style="margin-top:0">
        ${kpi(t('ytWatched'), num(y.count), null, 'big')}
        ${kpi(t('ytHours'), `${num(y.sec / 3600)} ${t('hourShort')}`)}
        ${S.D.meta.api ? kpi(noShorts ? t('ytShortsHidden') : t('ytShorts'), num(y.shorts)) : ''}
        ${kpi(t('searchTotal'), num(sr.total))}
        ${kpi(t('comments'), num(comments))}
        ${ex.subs ? kpi(t('subs'), num(ex.subs)) : ''}
      </div>
      <section class="sec grid g2">
        <div class="card"><h3>${t('ytChannels')}${UI.info('ytChannels')}</h3><div class="rows">${y.channels.slice(0, 15).map((x, i) => `
          <a class="row compact" ${chans[x.id][1] ? `href="https://www.youtube.com/channel/${esc(chans[x.id][1])}" target="_blank" rel="noopener"` : ''}>
          <span class="rk">${i + 1}</span>${chAvatar(x.id)}<div class="main"><div class="t">${esc(chans[x.id][0])}</div>
          <div class="bar"><i style="width:${x.plays / maxC * 100}%"></i></div></div><div class="v">${num(x.plays)}<small>${num(x.sec / 3600, 1)} ${t('hourShort')}</small></div></a>`).join('')}</div></div>
        <div class="stack">
          ${S.D.meta.api ? `<div class="card"><h3>${t('ytCats')}${UI.info('ytCats')}</h3><div class="rows">${y.cats.slice(0, 8).map(([k, v]) => `
            <div class="row compact" style="grid-template-columns:minmax(0,1fr) auto;cursor:default"><div class="main"><div class="t">${esc(cats[k] || k)}</div>
            <div class="bar"><i style="width:${v / y.cats[0][1] * 100}%"></i></div></div><div class="v">${num(v)}</div></div>`).join('')}</div></div>` : ''}
          <div class="card"><h3>${t('clock')}${UI.info('clock')}</h3><div id="ytClock" class="stack-fill"></div></div>
        </div>
      </section>
      ${st.period === 'all' ? `<section class="sec card"><h3>${t('yearOverYear')}${UI.info('yearOverYear')}</h3><div id="ytYears" class="chart"></div></section>` : ''}` : `<div class="empty">${t('noData')}</div>`}
      <section class="sec">${secH(t('searches'), `${num(sr.total)} · ${t('searchMusic')}: ${num(sr.music)}`)}
        <div class="card"><h3>${t('topSearches')}${UI.info('topSearches')}</h3><div class="qchips">${sr.top.slice(0, 60).map(q => `<span class="qchip">${esc(q.q)}<b>${q.count}</b></span>`).join('')}</div></div>
      </section>`;
    return {
      html,
      after() {
        if (!y.count) return;
        Charts.clock(document.getElementById('ytClock'), y.hours, { size: 220 });
        const el = document.getElementById('ytYears');
        if (el) Charts.bars(el, y.years.map(([yr, v]) => ({ label: String(yr), value: v })), { height: 200, fmt: v => `${num(v)} video` });
      },
    };
  }

  // ================================================================= Listeler
  function lists(c, st) {
    const all = S.ctx('all', 7).agg('track').plays;
    const by = localStorage.getItem('plSort') || 'plays';
    const SORTS = {
      plays: (a, b) => b.plays - a.plays,
      size: (a, b) => b.total - a.total,
      newest: (a, b) => (Date.parse(b.created) || 0) - (Date.parse(a.created) || 0),
      oldest: (a, b) => (Date.parse(a.created) || Infinity) - (Date.parse(b.created) || Infinity),
      name: (a, b) => a.name.localeCompare(b.name, LANG),
    };
    const pls = (S.D.playlists || []).map(([name, created, ids, total]) => ({ name, created, ids, total, plays: ids.reduce((a, i) => a + all[i], 0) }))
      .sort(SORTS[by] || SORTS.plays);
    const html = `
      <div class="page-h"><div><h1>${t('playlists')}</h1><p>${num(pls.length)}</p></div>
        <div class="seg" id="plSort">${Object.keys(SORTS).map(k => `<button data-s="${k}" class="${by === k ? 'on' : ''}">${t('plSort_' + k)}</button>`).join('')}</div></div>
      <div class="grid g-auto">${pls.map((p, k) => {
        const top = p.ids.filter(i => S.T[i] && S.T[i][0]).sort((a, b) => all[b] - all[a]);
        const mosaic = top.length >= 4 ? `<div class="pl-cover">${top.slice(0, 4).map(i => cover('track', i, 200)).join('')}</div>` : top.length ? cover('track', top[0], 400) : `<div class="cover">${UI.ph(p.name)}</div>`;
        return `<div class="card" style="padding:16px"><div style="display:grid;grid-template-columns:110px minmax(0,1fr);gap:16px;align-items:center">
          ${mosaic}<div style="min-width:0"><h3 style="margin:0 0 4px;color:var(--tx);font-size:18px">${esc(p.name)}</h3>
          <div class="muted">${t('plTracks', { n: num(p.total) })}${p.created ? ' · ' + date(Date.parse(p.created) / 1000, { month: 'short', year: 'numeric' }) : ''}</div>
          <div class="dim" style="font-size:13px">${t('plPlays', { n: num(p.plays) })}</div></div></div>
          <div class="rows" style="margin-top:12px">${top.slice(0, 5).map((i, n) => row({ kind: 'track', id: i, rank: n + 1, compact: true, value: num(all[i]) })).join('')}</div></div>`;
      }).join('')}</div>`;
    return { html, after() {
      document.querySelectorAll('#plSort button').forEach(b => b.onclick = () => { localStorage.setItem('plSort', b.dataset.s); App.render(); });
    } };
  }

  // ================================================================= Geçmiş
  // kayıt sayısı: hazır seçenekler, elle sayı ya da "tümü". Satırlar kaydırdıkça 300'erli parçalarla çizilir.
  function history(c) {
    const SIZES = [50, 100, 250, 500], CHUNK = 300;
    const saved = localStorage.getItem('histN');
    const all = saved === 'all';
    const size = all ? Infinity : (Number.isInteger(+saved) && +saved > 0 ? Math.min(+saved, 1e6) : 50);
    const withSkips = localStorage.getItem('histSkips') === '1';
    const h = S.history(c.period, c.mask, size, withSkips);
    const lbFrom = S.D.meta.lb ? S.D.meta.lb_from || 0 : 0;
    const SRC = ['YT Music', 'YouTube', 'Spotify'];
    const hm = ts => new Date(ts * 1000).toISOString().slice(11, 16);
    const dayH = ts => `<h3 class="hist-day">${UI.date(ts, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h3>`;
    const rowH = x => {
      const lb = lbFrom && x.ts >= lbFrom;
      const tags = `<span class="src-tag">${SRC[x.src]}</span>${lb ? '<span class="src-tag lb">ListenBrainz</span>' : ''}${x.skip ? `<span class="src-tag skip">${t('histSkipped')}</span>` : ''}`;
      return row({ kind: 'track', id: x.t, compact: true, sub: `${UI.artistLinks(S.T[x.t][1])} ${tags}`, value: `${hm(x.ts)}<small>${num(Math.round(x.sec / 60 * 10) / 10)} ${t('minShort')}</small>` })
        .replace('class="row compact"', `class="row compact${x.skip ? ' skipped' : ''}"`);
    };
    const custom = !all && !SIZES.includes(size);
    const lbNote = S.D.meta.lb ? `<p class="dim">${t('histLbNote', { n: num(S.D.meta.lb), d: UI.date(lbFrom, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) })}</p>` : '';
    const html = `
      <div class="page-h"><div><h1>${t('history')}</h1><p>${t('histShown', { n: num(h.items.length), total: num(h.total) })}</p></div>
        <div class="hist-ctl"><div class="seg" id="histN">${SIZES.map(k => `<button data-n="${k}" class="${size === k ? 'on' : ''}">${k}</button>`).join('')}<button data-n="all" class="${all ? 'on' : ''}">${t('all')}</button></div>
        <div class="hist-num${custom ? ' on' : ''}"><button type="button" class="step" data-d="-1" aria-label="${t('histLess')}">−</button><label><span class="sr-only">${t('histCustom')}</span><input id="histNum" type="number" min="1" step="1" inputmode="numeric" placeholder="${t('histCustom')}" value="${custom ? size : ''}"></label><button type="button" class="step" data-d="1" aria-label="${t('histMore')}">+</button></div>
        <div class="seg" id="histSk"><button data-v="0" class="${withSkips ? '' : 'on'}">${t('histPlays')}</button><button data-v="1" class="${withSkips ? 'on' : ''}">${t('histWithSkips')}</button></div></div></div>
      ${lbNote}
      ${h.items.length ? `<div class="card hist" id="histList"></div><div id="histMore" class="hist-more"></div>` : `<div class="empty">${t('noData')}</div>`}`;
    return { html, after() {
      document.querySelectorAll('#histN button').forEach(b => b.onclick = () => { localStorage.setItem('histN', b.dataset.n); App.render(); });
      document.querySelectorAll('#histSk button').forEach(b => b.onclick = () => { localStorage.setItem('histSkips', b.dataset.v); App.render(); });
      const inp = document.getElementById('histNum');
      const apply = () => { const v = Math.floor(+inp.value); if (v > 0) { localStorage.setItem('histN', String(Math.min(v, 1e6))); App.render(); } };
      inp.onkeydown = e => { if (e.key === 'Enter') apply(); };
      inp.onchange = apply;
      // −/+ : 50'şer adım (boşsa mevcut sayıdan başlar), art arda basmak için biraz bekleyip uygular
      let timer;
      document.querySelectorAll('.hist-num .step').forEach(btn => btn.onclick = () => {
        const cur = Math.floor(+inp.value) || (all ? h.total : size);
        inp.value = Math.max(1, Math.min(1e6, (Math.round(cur / 50) + +btn.dataset.d) * 50 || 1));
        clearTimeout(timer); timer = setTimeout(apply, 550);
      });
      const list = document.getElementById('histList'), more = document.getElementById('histMore');
      if (!list) return;
      let pos = 0, day = -1, rows = null;
      const draw = () => {
        const stop = Math.min(pos + CHUNK, h.items.length);
        for (; pos < stop; pos++) {
          const x = h.items[pos], d = S.dayOf(x.ts);
          if (d !== day) { day = d; list.insertAdjacentHTML('beforeend', dayH(x.ts) + '<div class="rows"></div>'); rows = list.lastElementChild; }
          rows.insertAdjacentHTML('beforeend', rowH(x));
        }
        more.textContent = pos < h.items.length ? t('histLoading', { n: num(pos), total: num(h.items.length) }) : '';
        return pos < h.items.length;
      };
      if (!draw()) return;
      const io = new IntersectionObserver(es => { if (es[0].isIntersecting && !draw()) io.disconnect(); }, { rootMargin: '1200px' });
      io.observe(more);
    } };
  }

  return { history, overview, tracks: listPage('track'), artists: listPage('artist'), albums: listPage('album'), habits, discover, timeline, youtube, lists };
})();
