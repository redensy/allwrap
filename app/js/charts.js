/* Bağımlılıksız SVG grafikler. Her grafik kendi kabının genişliğine göre çizilir, yeniden boyutlanınca yeniden çizilir.
   Kurallar: tek serili grafiklerde marka rengi, sıralı yoğunlukta tek ton (şeffaflık rampası),
   kaynaklar için sabit kategorik sıra (YTM=slot1, YT=slot2, Spotify=slot3), her işarette tooltip. */
'use strict';
const Charts = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const SRC_COLORS = () => [css('--s-ytm'), css('--s-yt'), css('--s-sp')];
  const observers = new WeakMap();

  function mount(el, draw) {
    const run = () => { const w = el.clientWidth; if (w > 0) draw(w); };
    run();
    if (!observers.has(el)) {
      let last = el.clientWidth;
      const ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - last) > 4) { last = el.clientWidth; run(); } });
      ro.observe(el); observers.set(el, ro);
    }
  }
  const niceMax = v => {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  };
  const fmtAxis = v => v >= 10000 ? UI.compact(v) : UI.num(v);
  const tipHtml = (title, lines) => `<b>${title}</b>${lines.map(l => `<div class="tv">${l}</div>`).join('')}`;

  // ---------------------------------------------------------- alan grafiği (zaman serisi)
  function area(el, pts, { height = 220, fmt = v => UI.num(v), color = css('--accent') } = {}) {
    mount(el, W => {
      const H = height, L = 44, R = 10, Tp = 12, B = 26;
      const iw = W - L - R, ih = H - Tp - B;
      const max = niceMax(Math.max(...pts.map(p => p.value), 1));
      const x = i => L + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw);
      const y = v => Tp + ih - (v / max) * ih;
      const id = 'g' + Math.random().toString(36).slice(2);
      const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
      const areaD = `${line}L${x(pts.length - 1)},${Tp + ih}L${x(0)},${Tp + ih}Z`;
      const ticks = [0, .25, .5, .75, 1].map(f => f * max);
      const step = Math.max(1, Math.ceil(pts.length / Math.max(2, Math.floor(iw / 70))));
      el.innerHTML = `<svg height="${H}" viewBox="0 0 ${W} ${H}">
        <defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".45"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
        <g class="grid">${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`).join('')}</g>
        <g class="axis">${ticks.map(v => `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fmtAxis(v)}</text>`).join('')}
        ${pts.map((p, i) => i % step === 0 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${UI.esc(p.label)}</text>` : '').join('')}</g>
        <path d="${areaD}" fill="url(#${id})" stroke="none"/>
        <path d="${line}" stroke="${color}" stroke-width="2" fill="none"/>
        <line class="cross" x1="0" x2="0" y1="${Tp}" y2="${Tp + ih}" visibility="hidden"/>
        <circle class="dot" r="5" fill="${color}" stroke="${css('--bg')}" stroke-width="2" visibility="hidden"/>
        <rect class="hit" x="${L}" y="${Tp}" width="${iw}" height="${ih}"/></svg>`;
      const svg = el.firstChild, cross = svg.querySelector('.cross'), dot = svg.querySelector('.dot');
      const hit = svg.querySelector('.hit');
      const move = e => {
        const r = svg.getBoundingClientRect();
        const px = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
        const i = Math.max(0, Math.min(pts.length - 1, Math.round(((px - L) / iw) * (pts.length - 1))));
        const p = pts[i];
        cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
        dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(p.value)); dot.setAttribute('visibility', 'visible');
        UI.showTip(p.tip || tipHtml(p.label, [fmt(p.value)]), r.left + x(i), r.top + y(p.value));
      };
      hit.addEventListener('mousemove', move); hit.addEventListener('touchmove', move, { passive: true });
      hit.addEventListener('mouseleave', () => { cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); UI.hideTip(); });
      if (pts.onClick) hit.addEventListener('click', e => { /* opsiyonel */ });
    });
  }

  // ---------------------------------------------------------- dikey çubuklar (tek seri veya yığılmış)
  function bars(el, items, { height = 200, fmt = v => UI.num(v), colors = null, onClick = null, labelEvery = 0 } = {}) {
    mount(el, W => {
      const H = height, L = 44, R = 6, Tp = 10, B = 26;
      const iw = W - L - R, ih = H - Tp - B;
      const stacked = Array.isArray(items[0]?.value);
      const tot = it => stacked ? it.value.reduce((a, b) => a + b, 0) : it.value;
      const max = niceMax(Math.max(...items.map(tot), 1));
      const bw = iw / items.length, gap = Math.min(bw * .25, 6), w = Math.max(1, bw - gap);
      const y = v => Tp + ih - (v / max) * ih;
      const ticks = [0, .5, 1].map(f => f * max);
      const step = labelEvery || Math.max(1, Math.ceil(items.length / Math.max(2, Math.floor(iw / 44))));
      const accent = css('--accent');
      const r = Math.min(4, w / 2);
      const barPath = (x0, y0, y1, round) => {
        const h = y1 - y0;
        if (h <= 0) return '';
        const rr = round ? Math.min(r, h) : 0;
        return `M${x0},${y1}V${y0 + rr}Q${x0},${y0} ${x0 + rr},${y0}H${x0 + w - rr}Q${x0 + w},${y0} ${x0 + w},${y0 + rr}V${y1}Z`;
      };
      let marks = '';
      items.forEach((it, i) => {
        const x0 = L + i * bw + gap / 2;
        if (stacked) {
          let acc = 0; const n = it.value.length;
          const top = it.value.reduce((last, v, k) => v > 0 ? k : last, -1);
          it.value.forEach((v, k) => {
            if (v <= 0) return;
            const y1 = y(acc), y0 = y(acc + v) + (k < top ? 1 : 0); acc += v;
            marks += `<path d="${barPath(x0, y0, y1 - (acc - v > 0 ? 1 : 0), k === top)}" fill="${(colors || SRC_COLORS())[k % n]}"/>`;
          });
        } else {
          marks += `<path d="${barPath(x0, y(it.value), y(0), true)}" fill="${it.color || accent}" opacity="${it.dim ? .35 : 1}"/>`;
        }
      });
      el.innerHTML = `<svg height="${H}" viewBox="0 0 ${W} ${H}">
        <g class="grid">${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`).join('')}</g>
        <g class="axis">${ticks.map(v => `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fmtAxis(v)}</text>`).join('')}
        ${items.map((it, i) => i % step === 0 ? `<text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${UI.esc(it.label)}</text>` : '').join('')}</g>
        ${marks}
        ${items.map((it, i) => `<rect class="hit" data-i="${i}" x="${L + i * bw}" y="${Tp}" width="${bw}" height="${ih}" style="cursor:${onClick ? 'pointer' : 'default'}"/>`).join('')}</svg>`;
      el.querySelectorAll('.hit').forEach(h => {
        const it = items[+h.dataset.i];
        h.addEventListener('mousemove', e => UI.showTip(it.tip || tipHtml(it.label, [fmt(tot(it))]), e.clientX, e.clientY));
        h.addEventListener('mouseleave', UI.hideTip);
        if (onClick) h.addEventListener('click', () => onClick(it));
      });
    });
  }

  // ---------------------------------------------------------- hafta × saat ısı haritası
  function heatmap(el, m, { fmt = v => UI.dur(v) } = {}) {
    const max = Math.max(...m.flatMap(r => [...r]), 1);
    const nz = m.flatMap(r => [...r]).filter(v => v > 0), min = nz.length ? Math.min(...nz) : -1;
    const days = t('weekdays').split(',');
    let html = `<div class="heat" style="grid-template-columns:34px repeat(24, minmax(0,1fr))"><span></span>`;
    for (let h = 0; h < 24; h++) html += `<span class="lab">${h % 3 === 0 ? h : ''}</span>`;
    m.forEach((r, d) => {
      html += `<span class="lab" style="justify-content:flex-start">${days[d]}</span>`;
      r.forEach((v, h) => {
        const a = v / max;
        const ext = v === max ? ' hi' : v === min && min !== max ? ' lo' : '';
        html += `<span class="c${ext}" data-d="${d}" data-h="${h}" style="background:${a ? `rgba(${UI.theme().rgb},${(0.08 + a * .92).toFixed(3)})` : ''}"></span>`;
      });
    });
    el.innerHTML = html + '</div>' + extremesLegend(fmt(max), min > 0 ? fmt(min) : null);
    el.querySelectorAll('.c').forEach(c => {
      c.addEventListener('mousemove', e => {
        const d = +c.dataset.d, h = +c.dataset.h;
        UI.showTip(tipHtml(`${days[d]} ${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00`, [fmt(m[d][h])]), e.clientX, e.clientY);
      });
      c.addEventListener('mouseleave', UI.hideTip);
    });
  }

  // en çok / en az hücrelerin açıklaması (en az: dinleme olanların en azı)
  const extremesLegend = (hi, lo) => `<div class="extremes"><span><i class="hi"></i>${t('mostL')} · ${hi}</span>${lo ? `<span><i class="lo"></i>${t('leastL')} · ${lo}</span>` : ''}</div>`;

  // ---------------------------------------------------------- GitHub tarzı takvim
  function calendar(el, daily, fromTs, toTs, { onClick } = {}) {
    const DAY = 86400;
    const d0 = Math.floor(fromTs / DAY), d1 = Math.floor((toTs - 1) / DAY);
    const start = d0 - ((new Date(d0 * DAY * 1000).getUTCDay() + 6) % 7);
    const weeks = Math.ceil((d1 - start + 1) / 7);
    const cs = 13, g = 3, L = 30, Tp = 18;
    let max = 1, min = Infinity;
    for (const [d, x] of daily) if (d >= d0 && d <= d1) { max = Math.max(max, x.sec); if (x.sec > 0) min = Math.min(min, x.sec); }
    let cells = '', months = '';
    let lastM = -1;
    for (let w = 0; w < weeks; w++) {
      for (let k = 0; k < 7; k++) {
        const d = start + w * 7 + k;
        if (d < d0 || d > d1) continue;
        const x = daily.get(d);
        const a = x ? Math.sqrt(x.sec / max) : 0;
        const ext = x && x.sec === max ? ' class="hi"' : x && x.sec === min && min !== max ? ' class="lo"' : '';
        cells += `<rect${ext} data-d="${d}" x="${L + w * (cs + g)}" y="${Tp + k * (cs + g)}" width="${cs}" height="${cs}" rx="3" fill="${x ? `rgba(${UI.theme().rgb},${(0.15 + a * .85).toFixed(3)})` : 'rgba(255,255,255,.05)'}"/>`;
        const dt = new Date(d * DAY * 1000);
        if (k === 0 && dt.getUTCMonth() !== lastM && dt.getUTCDate() <= 7) {
          lastM = dt.getUTCMonth();
          months += `<text class="lbl" x="${L + w * (cs + g)}" y="11">${UI.monthName(lastM)}</text>`;
        }
      }
    }
    const days = t('weekdays').split(',');
    const W = L + weeks * (cs + g), H = Tp + 7 * (cs + g);
    el.innerHTML = `<div class="cal"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${months}
      ${[0, 2, 4].map(k => `<text class="lbl" x="0" y="${Tp + k * (cs + g) + 10}">${days[k]}</text>`).join('')}${cells}</svg></div>` +
      extremesLegend(`${UI.num(UI.mins(max))} ${t('minShort')}`, Number.isFinite(min) ? `${UI.num(UI.mins(min))} ${t('minShort')}` : null);
    el.querySelectorAll('rect').forEach(r => {
      const d = +r.dataset.d, x = daily.get(d);
      r.addEventListener('mousemove', e => {
        const top = x ? [...x.tracks.entries()].sort((a, b) => b[1] - a[1])[0] : null;
        UI.showTip(tipHtml(UI.dayDate(d), x ? [`${UI.num(UI.mins(x.sec))} ${t('minutes')} · ${UI.num(x.plays)} ${t('plays')}`,
          top ? `${UI.ico('track')} ${UI.esc(S.T[top[0]][0])} ×${top[1]}` : ''] : ['—']), e.clientX, e.clientY);
      });
      r.addEventListener('mouseleave', UI.hideTip);
      if (onClick && x) { r.style.cursor = 'pointer'; r.addEventListener('click', () => onClick(d)); }
    });
    const sc = el.querySelector('.cal'); sc.scrollLeft = sc.scrollWidth;
  }

  // ---------------------------------------------------------- 24 saatlik radyal saat
  function clock(el, hours, { size = 260, color = css('--accent'), labels = true } = {}) {
    const max = Math.max(...hours, 1), c = size / 2, r0 = size * .2, r1 = size * .48;
    let paths = '';
    for (let h = 0; h < 24; h++) {
      const a0 = (h / 24) * Math.PI * 2 - Math.PI / 2 + .02, a1 = ((h + 1) / 24) * Math.PI * 2 - Math.PI / 2 - .02;
      const rr = r0 + (hours[h] / max) * (r1 - r0);
      const p = (a, r) => `${(c + Math.cos(a) * r).toFixed(1)},${(c + Math.sin(a) * r).toFixed(1)}`;
      paths += `<path data-h="${h}" d="M${p(a0, r0)}L${p(a0, rr)}A${rr},${rr} 0 0 1 ${p(a1, rr)}L${p(a1, r0)}A${r0},${r0} 0 0 0 ${p(a0, r0)}Z" fill="${color}" opacity="${(0.35 + .65 * hours[h] / max).toFixed(2)}"/>`;
    }
    const lbl = labels ? [0, 6, 12, 18].map(h => {
      const a = (h / 24) * Math.PI * 2 - Math.PI / 2, r = r0 - 14;
      return `<text class="lbl" x="${c + Math.cos(a) * r}" y="${c + Math.sin(a) * r + 4}" text-anchor="middle">${String(h).padStart(2, '0')}</text>`;
    }).join('') : '';
    el.innerHTML = `<svg viewBox="0 0 ${size} ${size}" style="max-width:${size}px;margin:auto"><circle cx="${c}" cy="${c}" r="${r1}" fill="none" stroke="rgba(255,255,255,.05)"/>${paths}${lbl}</svg>`;
    const tot = hours.reduce((a, b) => a + b, 0) || 1;
    el.querySelectorAll('path').forEach(p => {
      const h = +p.dataset.h;
      p.addEventListener('mousemove', e => UI.showTip(tipHtml(`${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00`, [`${UI.P(UI.num(hours[h] / tot * 100, 1))}`]), e.clientX, e.clientY));
      p.addEventListener('mouseleave', UI.hideTip);
    });
  }

  // ---------------------------------------------------------- kaynak dağılım çubuğu
  function splitBar(values, labels) {
    const tot = values.reduce((a, b) => a + b, 0) || 1;
    const cols = SRC_COLORS();
    return `<div class="legend">${values.map((v, i) => v ? `<span><i style="background:${cols[i]}"></i>${labels[i]} · ${UI.P(UI.num(v / tot * 100, 1))}</span>` : '').join('')}</div>
      <div class="split-bar">${values.map((v, i) => v ? `<i style="width:${v / tot * 100}%;background:${cols[i]}"></i>` : '').join('')}</div>`;
  }

  return { area, bars, heatmap, calendar, clock, splitBar, SRC_COLORS, tipHtml };
})();
