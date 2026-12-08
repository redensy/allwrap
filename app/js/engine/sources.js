/* core/sources.py'nin tarayıcı karşılığı. Girdi: [{path, text}] (zip'lerden ya da klasörden okunmuş json/csv dosyaları).
   Zaman damgaları ms (UTC epoch). Birden çok Takeout verilirse kayıtlar birleştirilir ve tekilleştirilir. */
(function (root) {
  'use strict';
  const WATCH = new Set(['izleme geçmişi.json', 'izleme-gecmisi.json', 'watch-history.json', 'watch history.json']);
  const SEARCH = new Set(['arama geçmişi.json', 'search-history.json', 'search history.json']);
  const LIBRARY = new Set(['music library songs.csv']);
  const PL_INDEX = new Set(['oynatma listeleri.csv', 'playlists.csv']);
  const SUBS = new Set(['abonelikler.csv', 'subscriptions.csv']);
  const COMMENT_DIRS = new Set(['yorumlar', 'comments']);

  const base = p => p.split('/').pop();
  const dir = p => p.split('/').slice(0, -1).join('/');
  // HTML olarak indirilmiş geçmiş: yüklenirken JSON'a çevrilir, adı "<ad>.html.json" olur
  const WATCH_HTML = new Set(['izleme geçmişi.html', 'izleme-gecmisi.html', 'watch-history.html', 'watch history.html']);
  const SEARCH_HTML = new Set(['arama geçmişi.html', 'search-history.html', 'search history.html']);
  const plusJson = s => new Set([...s].map(n => n + '.json'));
  const WATCH_HJ = plusJson(WATCH_HTML), SEARCH_HJ = plusJson(SEARCH_HTML);
  const find = (files, names) => files.filter(f => names.has(base(f.path).normalize('NFC').toLowerCase()))
    .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

  /** Kullanıcının sürüklediği şeylerden işe yarayanları seç (videolar vb. hiç okunmaz) */
  const isHistHtml = p => { const b = base(p).normalize('NFC').toLowerCase(); return WATCH_HTML.has(b) || SEARCH_HTML.has(b); };
  const wanted = p => /\.(json|csv)$/i.test(p) || isHistHtml(p);

  // ---- HTML geçmiş → Takeout JSON biçimi
  // Tarih hesabın dilinde yazılır: "8 Ara 2026 12:36:16 GMT+03:00", "Dec 8, 2026, 4:00:00 PM GMT+03:00", "8 déc. 2026, 12:36:16 UTC" ...
  const MONTHS = [
    ['oca', 'şub', 'mar', 'nis', 'may', 'haz', 'tem', 'ağu', 'eyl', 'eki', 'kas', 'ara'],
    ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'],
    ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'],
    ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'],
    ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
    ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'],
    ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  ];
  const MON = MONTHS.flatMap(l => l.map((n, i) => [n, i])).sort((a, b) => b[0].length - a[0].length);
  function htmlTime(s) {
    s = s.replace(/[\u00a0\u202f]/g, ' ').trim();
    const tz = s.match(/(?:GMT|UTC)\s*(?:([+-])(\d{1,2})(?::?(\d{2}))?)?\s*$/);
    if (!tz) return null;
    const off = tz[1] ? (tz[1] === '-' ? -1 : 1) * (+tz[2] * 60 + +(tz[3] || 0)) : 0;
    const clk = s.match(/(\d{1,2}):(\d{2}):(\d{2})(?:\s*([AaPp])\.?\s*[Mm]\.?)?/);
    if (!clk) return null;
    const words = s.slice(0, clk.index).toLowerCase().normalize('NFC');
    const w = words.match(/\p{L}+/u);
    let mon = -1;
    if (w) for (const [n, i] of MON) if (w[0].startsWith(n)) { mon = i; break; }
    const nums = (words.match(/\d+/g) || []).map(Number);
    const year = nums.find(n => n > 1900);
    const day = nums.find(n => n >= 1 && n <= 31);
    if (mon < 0 || !year || !day) return null;
    let h = +clk[1];
    if (clk[4]) { const pm = /p/i.test(clk[4]); if (h === 12) h = 0; if (pm) h += 12; }
    const t = Date.UTC(year, mon, day, h, +clk[2], +clk[3]) - off * 60000;
    return new Date(t).toISOString();
  }
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', emsp: ' ' };
  const unesc = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e] ?? m));
  const strip = s => unesc(s.replace(/<[^>]*>/g, '')).replace(/[\u00a0\u202f]/g, ' ').trim();
  /** Takeout "MyActivity" HTML'ini Takeout JSON kayıtlarına çevirir (title, titleUrl, subtitles, time, header, details) */
  function historyHtml(text) {
    const out = [];
    for (const cell of text.split('<div class="outer-cell').slice(1)) {
      const hd = cell.match(/mdl-typography--title">([\s\S]*?)<\/p>/);
      const body = cell.match(/mdl-typography--body-1">([\s\S]*?)<\/div>/);
      if (!body) continue;
      const lines = body[1].split(/<br\s*\/?>/);
      let time = null, ti = -1;
      for (let i = lines.length - 1; i >= 0 && !time; i--) { const l = strip(lines[i]); if (l) { time = htmlTime(l); ti = i; } }
      if (!time) continue;
      const a = lines[0].match(/<a href="([^"]*)">/);
      const it = { header: hd ? strip(hd[1]) : '', title: strip(lines[0]), time };
      if (a) it.titleUrl = unesc(a[1]);
      const sub = lines.slice(1, ti).map(l => l.match(/<a href="([^"]*)">([\s\S]*?)<\/a>/)).find(Boolean);
      if (sub) it.subtitles = [{ name: strip(sub[2]), url: unesc(sub[1]) }];
      // reklamlar: JSON'da "details" alanı; HTML'de alt kısımda Ayrıntılar/Details başlığı
      const cap = cell.match(/mdl-typography--caption">([\s\S]*)$/);
      if (cap && /<b>[^<]*(Ayrıntılar|Details|Détails|Detalles|Details|Dettagli|Detalhes)[^<]*<\/b>/.test(cap[1])) it.details = [{}];
      out.push(it);
    }
    return out;
  }
  /** Yüklenen dosya: geçmiş HTML ise JSON'a çevrilmiş halini döndür, değilse aynen */
  function convert(f) {
    if (!isHistHtml(f.path)) return f;
    return { path: f.path + '.json', text: JSON.stringify(historyHtml(f.text)) };
  }
  // aynı geçmişin hem JSON hem HTML hali varsa JSON kullanılır (HTML'de milisaniye yok, ikisi birlikte çift sayılırdı)
  const findHist = (files, names, htmlNames) => { const j = find(files, names); return j.length ? j : find(files, htmlNames); };

  function parseTime(s) {
    if (typeof s !== 'string' || !s) return null;
    const t = Date.parse(s);
    return Number.isNaN(t) ? null : t;
  }

  function videoId(url) {
    if (!url) return null;
    let u;
    try { u = new URL(url); } catch { return null; }
    let v;
    if (u.hostname.endsWith('youtube.com') && u.pathname === '/watch') v = (u.searchParams.get('v') || '').slice(0, 11);
    else if (u.hostname === 'youtu.be') v = u.pathname.replace(/^\/+/, '').slice(0, 11);
    else return null;
    return /^[A-Za-z0-9_-]{11}$/.test(v) ? v : null;
  }

  const channelId = url => ((url || '').match(/\/channel\/(UC[\w-]{22})/) || [])[1] || null;

  const TITLE_PATTERNS = [/^([\s\S]*) adlı videoyu izlediniz$/, /^Watched ([\s\S]*)$/, /^([\s\S]*) a regardé$/,
    /^Visto ([\s\S]*)$/, /^([\s\S]*) angesehen$/];
  function cleanWatchTitle(t) {
    for (const p of TITLE_PATTERNS) { const m = t.match(p); if (m) return m[1].trim(); }
    return t.trim();
  }

  function json(f) {
    try { const d = JSON.parse(f.text.replace(/^﻿/, '')); return Array.isArray(d) ? d : []; } catch { return []; }
  }

  function csv(text) {
    text = text.replace(/^﻿/, '');
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  function watchHistory(files) {
    const seen = new Set(), out = [];
    for (const f of findHist(files, WATCH, WATCH_HJ)) {
      for (const it of json(f)) {
        if (it.details) continue; // Google Reklamlar
        const vid = videoId(it.titleUrl);
        if (!vid) continue;
        const t = parseTime(it.time);
        if (t == null) continue;
        const key = it.time + '|' + vid;
        if (seen.has(key)) continue;
        seen.add(key);
        const sub = (it.subtitles || [{}])[0] || {};
        let title = cleanWatchTitle(it.title || '');
        if (title.startsWith('http')) title = '';
        out.push({ t, vid, title, channel: sub.name || '', channel_id: channelId(sub.url), music_app: it.header === 'YouTube Music' });
      }
    }
    out.sort((a, b) => a.t - b.t);
    return out;
  }

  const SEARCH_PATTERNS = [/^([\s\S]*) araması yaptınız$/, /^Searched for ([\s\S]*)$/];
  function searchHistory(files) {
    const out = [], seen = new Set();
    for (const f of findHist(files, SEARCH, SEARCH_HJ)) {
      for (const it of json(f)) {
        const t = parseTime(it.time), title = it.title || '';
        let q = null;
        for (const p of SEARCH_PATTERNS) { const m = title.match(p); if (m) q = m[1]; }
        if (q == null) {
          try { q = new URL(it.titleUrl || '', 'https://x').searchParams.get('search_query'); } catch { q = null; }
        }
        if (t == null || !q || seen.has(it.time + '|' + q)) continue;
        seen.add(it.time + '|' + q);
        out.push({ t, q: q.trim(), music_app: it.header === 'YouTube Music' || it.header === 'Ask Music' });
      }
    }
    out.sort((a, b) => a.t - b.t);
    return out;
  }

  function library(files) {
    const lib = {};
    for (const f of find(files, LIBRARY)) {
      for (const r of csv(f.text).slice(1)) {
        if (r.length < 4 || !r[0]) continue;
        lib[r[0]] = { title: r[1], album: r[2], artists: r.slice(3).filter(Boolean) };
      }
    }
    return lib;
  }

  function playlists(files) {
    const out = [];
    for (const idx of find(files, PL_INDEX)) {
      const rows = csv(idx.text);
      if (!rows.length) continue;
      const head = rows[0];
      const nameCol = head.findIndex(h => h.includes('Adı') || h.includes('Title'));
      const createdCol = head.findIndex(h => (h.includes('Oluşturma Zaman') && !h.includes('Resmi')) || h.toLowerCase().startsWith('playlist create'));
      const names = {};
      for (const r of rows.slice(1)) {
        if (nameCol >= 0 && nameCol < r.length) names[r[nameCol].trim()] = createdCol >= 0 && createdCol < r.length ? r[createdCol] : '';
      }
      const folder = dir(idx.path);
      const lists = files.filter(f => dir(f.path) === folder && /\.csv$/i.test(f.path))
        .sort((a, b) => a.path < b.path ? -1 : 1);
      for (const p of lists) {
        const m = base(p.path).normalize('NFC').match(/^([\s\S]*)-(videolar|videos)\.csv$/);
        if (!m) continue;
        const vids = csv(p.text).slice(1).filter(r => r.length && r[0]).map(r => r[0]);
        const pname = m[1].trim();
        out.push({ name: pname, created: names[pname] || '', vids });
      }
    }
    const uniq = new Map();
    for (const p of out) if (!uniq.has(p.name) || p.vids.length > uniq.get(p.name).vids.length) uniq.set(p.name, p);
    return [...uniq.values()];
  }

  function profileExtras(files) {
    const ex = { subs: 0, comments: [] };
    for (const f of find(files, SUBS)) ex.subs = Math.max(ex.subs, csv(f.text).length - 1);
    for (const f of files) {
      if (!/\.csv$/i.test(f.path) || !COMMENT_DIRS.has(base(dir(f.path)).normalize('NFC').toLowerCase())) continue;
      const rows = csv(f.text);
      if (!rows.length) continue;
      const tcol = rows[0].findIndex(h => h.includes('Zaman') || h.toLowerCase().includes('timestamp'));
      for (const r of rows.slice(1)) {
        if (tcol >= 0 && tcol < r.length) { const t = parseTime(r[tcol]); if (t != null) ex.comments.push(t); }
      }
    }
    ex.comments = [...new Set(ex.comments)].sort((a, b) => a - b);
    return ex;
  }

  function spotify(files) {
    const out = [], seen = new Set();
    const ext = files.filter(f => /^Streaming_History_Audio_.*\.json$/.test(base(f.path)));
    const basic = files.filter(f => /^StreamingHistory(_music)?_?\d*\.json$/.test(base(f.path)));
    const push = (startMs, it) => {
      const k = Math.round(startMs / 1000) + '|' + it.title;
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ t: startMs, ...it });
    };
    for (const f of ext) {
      for (const it of json(f)) {
        const name = it.master_metadata_track_name;
        if (!name) continue;
        const end = parseTime(it.ts), ms = parseInt(it.ms_played || 0, 10) || 0;
        if (end == null) continue;
        push(end - ms, { title: name, artist: it.master_metadata_album_artist_name || '',
          album: it.master_metadata_album_album_name || '', uri: it.spotify_track_uri || '', ms,
          skipped: !!it.skipped || it.reason_end === 'fwdbtn' });
      }
    }
    if (!ext.length) {
      for (const f of basic) {
        for (const it of json(f)) {
          const name = it.trackName;
          if (!name || !('msPlayed' in it)) continue;
          const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(it.endTime || '');
          if (!m) continue;
          const end = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
          const ms = parseInt(it.msPlayed, 10) || 0;
          push(end - ms, { title: name, artist: it.artistName || '', album: '', uri: '', ms, skipped: ms < 30000 });
        }
      }
    }
    out.sort((a, b) => a.t - b.t);
    return out;
  }

  function loadAll(files) {
    return { watch: watchHistory(files), library: library(files), searches: searchHistory(files),
      playlists: playlists(files), extras: profileExtras(files), spotify: spotify(files) };
  }

  /** Kayıtlı kaynaklarla yenilerini birleştir (yeni Takeout eskisini kapsasa da kapsamasa da hiçbir kayıt iki kez sayılmaz) */
  function merge(a, b) {
    const uni = (x, y, key) => { const m = new Map(); for (const r of x.concat(y)) m.set(key(r), r); return [...m.values()].sort((p, q) => p.t - q.t); };
    const pl = new Map(); for (const p of (a.playlists || []).concat(b.playlists || [])) pl.set(p.name, p);
    return {
      watch: uni(a.watch || [], b.watch || [], r => r.t + '|' + r.vid),
      searches: uni(a.searches || [], b.searches || [], r => r.t + '|' + r.q),
      spotify: uni(a.spotify || [], b.spotify || [], r => Math.round(r.t / 1000) + '|' + r.title),
      library: { ...(a.library || {}), ...(b.library || {}) },
      playlists: [...pl.values()],
      extras: { subs: (b.extras && b.extras.subs) || (a.extras && a.extras.subs) || 0,
        comments: [...new Set([...(a.extras?.comments || []), ...(b.extras?.comments || [])])].sort((p, q) => p - q) },
    };
  }

  root.ESources = { wanted, convert, historyHtml, htmlTime, loadAll, merge, csv, videoId };
})(typeof window !== 'undefined' ? window : globalThis);
