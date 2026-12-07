/* İstatistik motoru: data.js'deki sıkıştırılmış veriyi çözer, filtreler ve hesaplar.
   Zaman damgaları "yerel saat UTC gibi" kodlanmıştır → getUTC* yerel saati verir. */
'use strict';
// makeS: window.YTS'ten motoru kurar; yeni veri gelince App.refreshData yeniden çağırır (S yerinde değişir)
const makeS = () => {
  const D = window.YTS;
  if (!D) return null;
  const DAY = 86400;
  const T = D.tracks, A = D.artists, AL = D.albums;
  const n = D.ev.length / 4;
  const evT = new Int32Array(n), evTs = new Int32Array(n), evSrc = new Uint8Array(n), evSec = new Int32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    evT[i] = D.ev[j]; evTs[i] = D.ev[j + 1]; evSrc[i] = D.ev[j + 2]; evSec[i] = D.ev[j + 3];
  }
  const tArtist = new Int32Array(T.length), tAlbum = new Int32Array(T.length), tDur = new Int32Array(T.length);
  T.forEach((t, i) => { tArtist[i] = t[1][0]; tAlbum[i] = t[2]; tDur[i] = t[3]; });
  // Düetler/feat'ler: şarkı, listelenen tüm sanatçılara sayılır
  const tArtists = T.map(t => t[1]);
  // YouTube'dan kaldırılmış şarkılar: toplamlara dahil, sıralamalarda gizli
  const gone = Uint8Array.from(T, t => t[7] === 'GONE' ? 1 : 0);
  const hiddenA = Uint8Array.from(A, a => a[0] === '' ? 1 : 0);
  const visible = (kind, id) => kind === 'track' ? !gone[id] : kind === 'artist' ? !hiddenA[id] : true;
  // 30 sn'den kısa çalmalar "atlanan" sayılır (Spotify Wrapped'daki gibi) ve dinleme sayılmaz
  const isSkip = i => evSec[i] < 30 && (tDur[evT[i]] || 200) >= 60;
  // 5 sn'den kısa kayıtlar gerçek dinleme değil: YT Music kuyruk değişirken (albüm/liste açılınca)
  // önceki şarkıyı 0-4 sn'lik kayıt olarak bırakıyor. Ne dinleme ne atlama sayılır (skip=2).
  const skip = new Uint8Array(n);
  for (let i = 0; i < n; i++) skip[i] = isSkip(i) ? (evSec[i] < 5 ? 2 : 1) : 0;

  // ---- global ilk/son dinleme (tüm kaynaklar, tüm zamanlar)
  const firstT = new Int32Array(T.length).fill(2147483647), lastT = new Int32Array(T.length);
  const firstA = new Int32Array(A.length).fill(2147483647), lastA = new Int32Array(A.length);
  const firstAL = new Int32Array(AL.length).fill(2147483647);
  const firstTrackOfArtist = new Int32Array(A.length).fill(-1);
  for (let i = 0; i < n; i++) {
    if (skip[i]) continue;
    const t = evT[i], ts = evTs[i];
    if (ts < firstT[t]) firstT[t] = ts;
    if (ts > lastT[t]) lastT[t] = ts;
    for (const a of tArtists[t]) {
      if (ts < firstA[a]) { firstA[a] = ts; firstTrackOfArtist[a] = t; }
      if (ts > lastA[a]) lastA[a] = ts;
    }
    const al = tAlbum[t];
    if (al >= 0 && ts < firstAL[al]) firstAL[al] = ts;
  }
  const minTs = n ? evTs[0] : 0, maxTs = n ? evTs[n - 1] : 0;

  const years = [];
  {  // sadece dinleme olan yıllar (boş yıl çipi ve "her yıl ilk 20'de" hesabını bozmasın)
    const ys = new Set();
    for (let i = 0; i < n; i++) ys.add(new Date(evTs[i] * 1000).getUTCFullYear());
    years.push(...[...ys].sort((a, b) => b - a));
  }
  const yearRange = y => [Date.UTC(y, 0, 1) / 1000, Date.UTC(y + 1, 0, 1) / 1000];
  // dönem: 'all' | '2025' | özel aralık '2025-03-01_2025-06-30' (bitiş günü dahil)
  const RANGE = /^(\d{4})-(\d{2})-(\d{2})_(\d{4})-(\d{2})-(\d{2})$/;
  const isRange = p => RANGE.test(p || '');
  function periodRange(p) {
    if (p === 'all') return [-Infinity, Infinity];
    const m = String(p).match(RANGE);
    if (m) return [Date.UTC(+m[1], m[2] - 1, +m[3]) / 1000, Date.UTC(+m[4], m[5] - 1, +m[6]) / 1000 + DAY];
    return yearRange(+p);
  }
  const iso = ts => new Date(ts * 1000).toISOString().slice(0, 10);
  const makeRange = (from, toExcl) => `${iso(from)}_${iso(toExcl - DAY)}`;
  // grafikte ay adının yanına yıl da yazılsın mı (birden çok yıla yayılan dönemler)
  const multiYear = p => {
    if (p === 'all') return true;
    if (!isRange(p)) return false;
    const [f, tt] = periodRange(p);
    return new Date(f * 1000).getUTCFullYear() !== new Date((tt - 1) * 1000).getUTCFullYear();
  };
  const srcAvail = [0, 1, 2].filter(s => evSrc.some(x => x === s));

  const dayOf = ts => Math.floor(ts / DAY);
  const dateOf = ts => new Date(ts * 1000);

  // ------------------------------------------------------------ context (filtre)
  const ctxCache = new Map();
  function ctx(period, srcMask) {
    const key = period + '|' + srcMask;
    if (ctxCache.has(key)) return ctxCache.get(key);
    let from = -Infinity, to = Infinity;
    if (period !== 'all') [from, to] = periodRange(period);
    const idx = [];
    let skips = 0, skipSec = 0;
    for (let i = 0; i < n; i++) {
      const ts = evTs[i];
      if (ts >= from && ts < to && (srcMask >> evSrc[i]) & 1) {
        if (skip[i] === 2) continue;
        if (skip[i]) { skips++; skipSec += evSec[i]; } else idx.push(i);
      }
    }
    const c = new Ctx(Int32Array.from(idx), period, srcMask, from, to);
    c.skips = skips; c.skipSec = skipSec;
    ctxCache.set(key, c);
    return c;
  }

  // dinleme geçmişi: dönem + kaynak filtresine uyan son `limit` kayıt, en yeni başta
  function history(period, srcMask, limit, withSkips) {
    let from = -Infinity, to = Infinity;
    if (period !== 'all') [from, to] = periodRange(period);
    const out = [];
    let total = 0;
    for (let i = n - 1; i >= 0; i--) {
      const ts = evTs[i];
      if (ts >= to) continue;
      if (ts < from) break;
      if (!((srcMask >> evSrc[i]) & 1) || skip[i] === 2 || (skip[i] && !withSkips)) continue;
      total++;
      if (out.length < limit) out.push({ i, t: evT[i], ts, src: evSrc[i], sec: evSec[i], skip: skip[i] === 1 });
    }
    return { items: out, total };
  }

  function memo(target, name, fn) {
    const k = '_' + name;
    return target[k] || (target[k] = fn());
  }

  class Ctx {
    constructor(idx, period, mask, from, to) {
      this.idx = idx; this.period = period; this.mask = mask;
      this.from = Number.isFinite(from) ? from : (idx.length ? evTs[idx[0]] : 0);
      this.to = Number.isFinite(to) ? Math.min(to, maxTs + 1) : (idx.length ? evTs[idx[idx.length - 1]] + 1 : 0);
      this.realFrom = from; this.realTo = to;
    }
    get empty() { return this.idx.length === 0; }
    prev() {
      if (this.period === 'all') return null;
      if (isRange(this.period)) {  // aynı uzunlukta bir önceki dönem
        const [f, tt] = periodRange(this.period), len = tt - f;
        return f - len >= Math.floor(minTs / DAY) * DAY - DAY ? ctx(makeRange(f - len, f), this.mask) : null;
      }
      const y = +this.period - 1;
      return years.includes(y) ? ctx(String(y), this.mask) : null;
    }

    totals() {
      return memo(this, 'tot', () => {
        let sec = this.skipSec, goneP = 0;
        const tset = new Set(), aset = new Set(), alset = new Set(), dset = new Set();
        for (const i of this.idx) {
          sec += evSec[i]; const t = evT[i];
          if (gone[t]) { goneP++; continue; }
          tset.add(t); for (const a of tArtists[t]) aset.add(a); if (tAlbum[t] >= 0) alset.add(tAlbum[t]);
          dset.add(dayOf(evTs[i]));
        }
        const span = Math.max(1, Math.round((this.to - this.from) / DAY));
        const started = this.idx.length + this.skips;
        return { plays: this.idx.length, sec, tracks: tset.size, artists: aset.size, albums: alset.size, gone: goneP,
          days: dset.size, skips: this.skips, started, skipRate: started ? this.skips / started : 0, spanDays: span };
      });
    }

    // plays & sec per entity
    agg(kind) {
      return memo(this, 'agg' + kind, () => {
        const N = kind === 'track' ? T.length : kind === 'artist' ? A.length : AL.length;
        const plays = new Int32Array(N), sec = new Float64Array(N);
        for (const i of this.idx) {
          const t = evT[i];
          if (kind === 'artist') { for (const a of tArtists[t]) { plays[a]++; sec[a] += evSec[i]; } continue; }
          const id = kind === 'track' ? t : tAlbum[t];
          if (id < 0) continue;
          plays[id]++; sec[id] += evSec[i];
        }
        return { plays, sec };
      });
    }
    top(kind, by = 'plays', limit = 50) {
      const k = 'top' + kind + by;
      const all = memo(this, k, () => {
        const { plays, sec } = this.agg(kind);
        const ids = [];
        for (let i = 0; i < plays.length; i++) if (plays[i] && visible(kind, i)) ids.push(i);
        const p = by === 'sec' ? sec : plays;
        ids.sort((a, b) => p[b] - p[a] || sec[b] - sec[a]);
        return ids.map(id => ({ id, plays: plays[id], sec: sec[id] }));
      });
      return limit ? all.slice(0, limit) : all;
    }
    rankOf(kind, id) {
      const list = this.top(kind, 'plays', 0);
      const r = list.findIndex(x => x.id === id);
      return r < 0 ? null : r + 1;
    }

    monthly() {
      return memo(this, 'monthly', () => {
        const map = new Map();
        for (const i of this.idx) {
          const d = dateOf(evTs[i]);
          const k = d.getUTCFullYear() * 12 + d.getUTCMonth();
          let m = map.get(k);
          if (!m) map.set(k, m = { k, y: d.getUTCFullYear(), m: d.getUTCMonth(), plays: 0, sec: 0, src: [0, 0, 0], tracks: new Map(), artists: new Map() });
          m.plays++; m.sec += evSec[i]; m.src[evSrc[i]] += evSec[i];
          const t = evT[i];
          if (gone[t]) continue;
          m.tracks.set(t, (m.tracks.get(t) || 0) + 1);
          for (const a of tArtists[t]) m.artists.set(a, (m.artists.get(a) || 0) + 1);
        }
        if (!map.size) return [];
        const ks = [...map.keys()];
        const lo = Math.min(...ks), hi = Math.max(...ks), out = [];
        for (let k = lo; k <= hi; k++) {
          const m = map.get(k) || { k, y: Math.floor(k / 12), m: k % 12, plays: 0, sec: 0, src: [0, 0, 0], tracks: new Map(), artists: new Map() };
          m.topTrack = argmax(m.tracks); m.topArtist = argmax(m.artists);
          out.push(m);
        }
        return out;
      });
    }
    daily() {
      return memo(this, 'daily', () => {
        const map = new Map();
        for (const i of this.idx) {
          const d = dayOf(evTs[i]);
          let x = map.get(d);
          if (!x) map.set(d, x = { d, plays: 0, sec: 0, tracks: new Map() });
          x.plays++; x.sec += evSec[i];
          if (!gone[evT[i]]) x.tracks.set(evT[i], (x.tracks.get(evT[i]) || 0) + 1);
        }
        return map;
      });
    }
    hourWeek() {
      return memo(this, 'hw', () => {
        const m = Array.from({ length: 7 }, () => new Float64Array(24));
        for (const i of this.idx) {
          const d = dateOf(evTs[i]);
          m[(d.getUTCDay() + 6) % 7][d.getUTCHours()] += evSec[i];
        }
        return m;
      });
    }
    hours() {
      return memo(this, 'hours', () => {
        const h = new Float64Array(24);
        this.hourWeek().forEach(r => r.forEach((v, i) => h[i] += v));
        return h;
      });
    }
    weekdays() {
      return memo(this, 'wd', () => this.hourWeek().map(r => r.reduce((a, b) => a + b, 0)));
    }
    persona() {
      return memo(this, 'persona', () => {
        const h = this.hours(); const tot = h.reduce((a, b) => a + b, 0) || 1;
        const sum = (a, b) => { let s = 0; for (let i = a; i !== b; i = (i + 1) % 24) s += h[i]; return s / tot; };
        const buckets = { morning: sum(5, 12), afternoon: sum(12, 17), evening: sum(17, 22), night: sum(22, 5) };
        // profil = toplamda en çok dinlenen dilim (alttaki yüzdelerle birebir uyuşsun diye; kullanıcı tercihi)
        const top = Object.keys(buckets).sort((a, b) => buckets[b] - buckets[a])[0];
        const peak = h.indexOf(Math.max(...h));
        return { buckets, top, peak };
      });
    }
    discoveries() {
      return memo(this, 'disc', () => {
        const inP = ts => ts >= this.from && ts < this.to;
        const ag = this.agg('artist'), tg = this.agg('track');
        const artists = [], tracks = [];
        for (let a = 0; a < A.length; a++) if (ag.plays[a] && !hiddenA[a] && inP(firstA[a])) artists.push({ id: a, plays: ag.plays[a], sec: ag.sec[a], first: firstA[a] });
        for (let t = 0; t < T.length; t++) if (tg.plays[t] && !gone[t] && inP(firstT[t])) tracks.push({ id: t, plays: tg.plays[t], sec: tg.sec[t], first: firstT[t] });
        artists.sort((a, b) => b.plays - a.plays); tracks.sort((a, b) => b.plays - a.plays);
        const byMonth = new Map();
        for (const a of artists) { const d = dateOf(a.first); const k = d.getUTCFullYear() * 12 + d.getUTCMonth(); byMonth.set(k, (byMonth.get(k) || 0) + 1); }
        return { artists, tracks, byMonth };
      });
    }
    records() {
      return memo(this, 'rec', () => {
        const days = this.daily();
        let bigDay = null;
        for (const x of days.values()) if (!bigDay || x.sec > bigDay.sec) bigDay = x;
        // seri (art arda gün)
        const ds = [...days.keys()].sort((a, b) => a - b);
        let streak = { len: 0, from: 0, to: 0 }, cur = 0, start = 0;
        ds.forEach((d, i) => {
          if (i && d === ds[i - 1] + 1) cur++; else { cur = 1; start = d; }
          if (cur > streak.len) streak = { len: cur, from: start, to: d };
        });
        // tek günde en çok çalınan şarkı
        let dayTrack = null;
        for (const x of days.values()) for (const [t, c] of x.tracks) if (!dayTrack || c > dayTrack.count) dayTrack = { id: t, count: c, d: x.d };
        // art arda tekrar (aynı şarkı)
        let loop = null, run = 1;
        for (let k = 1; k < this.idx.length; k++) {
          const a = this.idx[k - 1], b = this.idx[k];
          if (evT[a] === evT[b] && evTs[b] - evTs[a] < 3600) run++; else run = 1;
          if (gone[evT[b]]) continue;
          if (!loop || run > loop.count) loop = { id: evT[b], count: run, ts: evTs[b] };
        }
        // oturumlar (30 dk sessizlik = yeni oturum)
        let sess = null, sStart = 0, sSec = 0, sPlays = 0, longest = null, sessions = 0, totalSess = 0;
        for (let k = 0; k < this.idx.length; k++) {
          const i = this.idx[k];
          const prevEnd = k ? evTs[this.idx[k - 1]] + Math.max(evSec[this.idx[k - 1]], 0) : -1e12;
          if (evTs[i] - prevEnd > 1800) {
            if (k) { sessions++; totalSess += sSec; if (!longest || sSec > longest.sec) longest = { from: sStart, sec: sSec, plays: sPlays }; }
            sStart = evTs[i]; sSec = 0; sPlays = 0;
          }
          sSec += evSec[i]; sPlays++;
        }
        if (this.idx.length) { sessions++; totalSess += sSec; if (!longest || sSec > longest.sec) longest = { from: sStart, sec: sSec, plays: sPlays }; }
        // obsesyon: 7 günlük pencerede en çok çalınan şarkı
        const byT = new Map();
        for (const i of this.idx) { if (gone[evT[i]]) continue; let arr = byT.get(evT[i]); if (!arr) byT.set(evT[i], arr = []); arr.push(evTs[i]); }
        let obs = null;
        for (const [t, arr] of byT) {
          if (arr.length < 5 || (obs && arr.length <= obs.count)) continue;
          let lo = 0;
          for (let hi = 0; hi < arr.length; hi++) {
            while (arr[hi] - arr[lo] > 7 * DAY) lo++;
            const c = hi - lo + 1;
            if (!obs || c > obs.count) obs = { id: t, count: c, from: arr[lo], to: arr[hi] };
          }
        }
        // ilk şarkı
        const fi = this.idx.find(i => !gone[evT[i]]);
        const first = fi != null ? { id: evT[fi], ts: evTs[fi] } : null;
        return { bigDay, streak, dayTrack, loop, longest, sessions, avgSession: sessions ? totalSess / sessions : 0, obs, first };
      });
    }
    // dinleme serileri: hiç boş gün olmadan art arda dinlenen günler [başlangıç günü, bitiş günü]
    streaks() {
      return memo(this, 'streaks', () => {
        const days = [...new Set(Array.from(this.idx, i => dayOf(evTs[i])))].sort((a, b) => a - b);
        const st = [];
        for (let k = 0; k < days.length; k++) {
          if (k && days[k] === days[k - 1] + 1) st[st.length - 1][1] = days[k]; else st.push([days[k], days[k]]);
        }
        return { list: st, days: days.length, from: dayOf(this.from), to: dayOf(this.to - 1) };
      });
    }
    // dinlediklerinin çıkış yılları
    releaseYears() {
      return memo(this, 'ry', () => {
        const m = new Map(); let sum = 0, cnt = 0;
        for (const i of this.idx) {
          const y = T[evT[i]][6];
          if (!y || y < 1950) continue;
          m.set(y, (m.get(y) || 0) + 1); sum += y; cnt++;
        }
        const ys = [...m.keys()].sort((a, b) => a - b);
        return { map: m, years: ys, avg: cnt ? sum / cnt : 0, known: cnt };
      });
    }
    // sanatçı çeşitliliği: dinlemelerin ne kadarı ilk 10 sanatçıdan
    concentration() {
      return memo(this, 'conc', () => {
        const top = new Set(this.top('artist', 'plays', 10).map(x => x.id));
        let p = 0;
        for (const i of this.idx) if (tArtists[evT[i]].some(a => top.has(a))) p++;
        return this.idx.length ? p / this.idx.length : 0;
      });
    }
    repeatShare() {
      return memo(this, 'rep', () => {
        const seen = new Set(); let rep = 0;
        for (const i of this.idx) { if (seen.has(evT[i])) rep++; else seen.add(evT[i]); }
        return this.idx.length ? rep / this.idx.length : 0;
      });
    }
    srcSplit() {
      return memo(this, 'src', () => {
        const s = [0, 0, 0], p = [0, 0, 0];
        for (const i of this.idx) { s[evSrc[i]] += evSec[i]; p[evSrc[i]]++; }
        return { sec: s, plays: p };
      });
    }
    // dönem içi yükselenler (önceki yıla göre)
    movers(kind) {
      const pv = this.prev();
      if (!pv) return null;
      const cur = this.top(kind, 'plays', 0), prv = pv.top(kind, 'plays', 0);
      const prank = new Map(prv.map((x, i) => [x.id, i + 1]));
      return cur.map((x, i) => ({ ...x, rank: i + 1, prev: prank.get(x.id) || null }));
    }
    // seçili entity için olay listesi
    // ------------------------------------------------------------ şarkı ömrü
    lifespan() {
      return memo(this, 'life', () => {
        const m = new Map();
        for (const i of this.idx) {
          const t = evT[i]; if (gone[t]) continue;
          let x = m.get(t);
          if (!x) m.set(t, x = { id: t, first: evTs[i], last: evTs[i], plays: 0, days: new Map() });
          x.last = evTs[i]; x.plays++; (x.ts || (x.ts = [])).push(evTs[i]);
          const d = dayOf(evTs[i]); x.days.set(d, (x.days.get(d) || 0) + 1);  // idx zaman sıralı → günler de sıralı
        }
        const all = [...m.values()];
        for (const x of all) {
          x.span = Math.round((x.last - x.first) / DAY); x.nDays = x.days.size;
          // en yoğun 7 günlük pencere
          x.peak = 0; let lo = 0;
          for (let hi = 0; hi < x.ts.length; hi++) {
            while (x.ts[hi] - x.ts[lo] > 7 * DAY) lo++;
            if (hi - lo + 1 > x.peak) { x.peak = hi - lo + 1; x.peakDay = dayOf(x.ts[lo]); }
          }
        }
        // eskimeyenler: uzun süre boyunca, farklı günlerde dönüp dolaşıp dinlenenler
        const evergreen = all.filter(x => x.plays >= 10 && x.nDays >= 6).sort((a, b) => b.span - a.span || b.plays - a.plays).slice(0, 10);
        // tek haftalık aşklar: dinlemelerin çoğu tek bir haftada, sonra neredeyse hiç
        const flings = all.filter(x => x.peak >= 4 && x.peak / x.plays >= .7 && this.to - x.last > 21 * DAY).sort((a, b) => b.peak - a.peak || b.plays - a.plays).slice(0, 10);
        // hızlı tükenenler: çok dinlenip %80'i ilk 2 haftada bitmiş ve son 30 günde hiç açılmamış
        const burn = [];
        for (const x of all) {
          if (x.plays < 10) continue;
          const target = Math.ceil(x.plays * .8), d0 = dayOf(x.first);
          let acc = 0; x.d80 = 0;
          for (const [d, c] of x.days) { acc += c; if (acc >= target) { x.d80 = d - d0; break; } }
          if (x.d80 <= 21 && this.to - x.last > 30 * DAY) burn.push(x);
        }
        burn.sort((a, b) => b.plays - a.plays);
        const spans = all.filter(x => x.plays >= 5).map(x => x.span).sort((a, b) => a - b);
        return { evergreen, flings, burn: burn.slice(0, 10), median: spans.length ? spans[spans.length >> 1] : 0, n: spans.length };
      });
    }

    // ------------------------------------------------------------ atlama & sadakat
    skipStats() {
      return memo(this, 'skipst', () => {
        const started = new Int32Array(T.length), skipped = new Int32Array(T.length);
        const aStarted = new Int32Array(A.length), aSkipped = new Int32Array(A.length);
        const lo = Number.isFinite(this.realFrom) ? this.realFrom : -Infinity, hi = Number.isFinite(this.realTo) ? this.realTo : Infinity;
        for (let i = 0; i < n; i++) {
          const ts = evTs[i];
          if (ts < lo || ts >= hi || !((this.mask >> evSrc[i]) & 1)) continue;
          const t = evT[i]; if (gone[t] || skip[i] === 2) continue;
          started[t]++; if (skip[i]) skipped[t]++;
          for (const a of tArtists[t]) { aStarted[a]++; if (skip[i]) aSkipped[a]++; }
        }
        const tr = [], ar = [], never = [];
        for (let t = 0; t < T.length; t++) {
          if (started[t] >= 8 && skipped[t]) tr.push({ id: t, started: started[t], skipped: skipped[t], rate: skipped[t] / started[t] });
          if (started[t] >= 15 && !skipped[t]) never.push({ id: t, plays: started[t] });
        }
        for (let a = 0; a < A.length; a++) if (!hiddenA[a] && aStarted[a] >= 25 && aSkipped[a]) ar.push({ id: a, started: aStarted[a], skipped: aSkipped[a], rate: aSkipped[a] / aStarted[a] });
        const byRate = (a, b) => b.rate - a.rate || b.skipped - a.skipped;
        return { tracks: tr.sort(byRate).slice(0, 10), artists: ar.sort(byRate).slice(0, 10), never: never.sort((a, b) => b.plays - a.plays).slice(0, 10) };
      });
    }
    // sanatçı maratonları: aynı oturumda aynı sanatçıyı art arda en uzun dinleyiş
    marathons() {
      return memo(this, 'mara', () => {
        const best = new Map();
        let run = 0, rsec = 0, rstart = 0, ra = -1, prev = -1;
        const close = () => {
          if (ra >= 0 && !hiddenA[ra] && run >= 3) {
            const b = best.get(ra);
            if (!b || run > b.count) best.set(ra, { id: ra, count: run, sec: rsec, ts: rstart });
          }
        };
        for (const i of this.idx) {
          const a = tArtist[evT[i]];
          const cont = prev >= 0 && a === ra && evTs[i] - (evTs[prev] + evSec[prev]) <= 1800;
          if (!cont) { close(); run = 0; rsec = 0; rstart = evTs[i]; ra = a; }
          run++; rsec += evSec[i]; prev = i;
        }
        close();
        return [...best.values()].sort((a, b) => b.count - a.count).slice(0, 10);
      });
    }

    // ------------------------------------------------------------ zaman karşılaştırmaları
    timeSplits() {
      return memo(this, 'splits', () => {
        const mk = () => ({ sec: 0, plays: 0, t: new Map(), a: new Map() });
        const wk = [mk(), mk()], seasons = [mk(), mk(), mk(), mk()], parts = [mk(), mk(), mk(), mk()];
        const hours = Array.from({ length: 24 }, mk);
        const SEASON = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 0];  // kış, ilkbahar, yaz, sonbahar
        const PART = h => h >= 5 && h < 12 ? 0 : h < 17 ? 1 : h < 22 ? 2 : 3;  // sabah, öğle, akşam, gece
        const add = (b, t, sec) => {
          b.sec += sec; b.plays++;
          if (gone[t]) return;
          b.t.set(t, (b.t.get(t) || 0) + 1);
          for (const a of tArtists[t]) if (!hiddenA[a]) b.a.set(a, (b.a.get(a) || 0) + 1);
        };
        for (const i of this.idx) {
          const d = dateOf(evTs[i]), t = evT[i], sec = evSec[i], wd = d.getUTCDay(), h = d.getUTCHours();
          add(wk[wd === 0 || wd === 6 ? 1 : 0], t, sec);
          add(seasons[SEASON[d.getUTCMonth()]], t, sec);
          add(parts[PART(h)], t, sec);
          add(hours[h], t, sec);
        }
        const fin = b => ({ sec: b.sec, plays: b.plays,
          topT: [...b.t].sort((x, y) => y[1] - x[1]).slice(0, 5).map(x => ({ id: x[0], plays: x[1] })),
          topA: [...b.a].sort((x, y) => y[1] - x[1]).slice(0, 5).map(x => ({ id: x[0], plays: x[1] })) });
        return { week: wk.map(fin), seasons: seasons.map(fin), parts: parts.map(fin), hours: hours.map(fin) };
      });
    }

    // ------------------------------------------------------------ keşif & albüm
    // her ay dinlenen sanatçıların yüzde kaçı o ay ilk kez dinlendi
    discoveryRate() {
      return memo(this, 'drate', () => {
        const seen = new Map();
        for (const i of this.idx) {
          const d = dateOf(evTs[i]), k = d.getUTCFullYear() * 12 + d.getUTCMonth();
          let s = seen.get(k); if (!s) seen.set(k, s = new Set());
          for (const a of tArtists[evT[i]]) if (!hiddenA[a]) s.add(a);
        }
        const nw = this.discoveries().byMonth, out = new Map();
        for (const [k, s] of seen) out.set(k, { total: s.size, fresh: nw.get(k) || 0, rate: s.size ? (nw.get(k) || 0) / s.size : 0 });
        return out;
      });
    }
    // albümü baştan sona mı, tek tek şarkı mı: aynı oturumda aynı albümden ≥4 farklı şarkı = albüm dinleme
    albumRuns() {
      return memo(this, 'aruns', () => {
        let inAlbum = 0, sessions = 0, run = [], prev = -1, al = -1;
        const per = new Map();
        const close = () => {
          if (al >= 0 && new Set(run).size >= 4) { inAlbum += run.length; sessions++; per.set(al, (per.get(al) || 0) + 1); }
        };
        for (const i of this.idx) {
          const a = tAlbum[evT[i]];
          const cont = prev >= 0 && a >= 0 && a === al && evTs[i] - (evTs[prev] + evSec[prev]) <= 1800;
          if (!cont) { close(); run = []; al = a; }
          run.push(evT[i]); prev = i;
        }
        close();
        return { share: this.idx.length ? inAlbum / this.idx.length : 0, sessions,
          top: [...per].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, count]) => ({ id, count })) };
      });
    }
    // arayıp bulduğun şarkılar: müzik aramasından sonraki 20 dk içinde çalınan ve adı aramayla eşleşen şarkı
    searchHits() {
      return memo(this, 'shits', () => {
        const key = s => fold(s).replace(/[^\p{L}\p{N}]/gu, '');
        const tk = new Map();
        const tKey = t => { let k = tk.get(t); if (k == null) tk.set(t, k = key(T[t][0])); return k; };
        const idx = this.idx, per = new Map();
        let total = 0, hits = 0;
        for (const [ts, isMusic, q] of D.search || []) {
          if (!isMusic || ts < this.from || ts >= this.to) continue;
          const qk = key(q); if (qk.length < 3) continue;
          total++;
          let lo = 0, hi = idx.length;  // ilk ts'den büyük eşit dinleme
          while (lo < hi) { const m = (lo + hi) >> 1; if (evTs[idx[m]] < ts) lo = m + 1; else hi = m; }
          for (let k = lo; k < idx.length && k < lo + 4 && evTs[idx[k]] - ts <= 1200; k++) {
            const t = evT[idx[k]]; if (gone[t]) continue;
            const tkk = tKey(t);
            if (tkk.length >= 3 && (qk.includes(tkk) || (qk.length >= 5 && tkk.includes(qk)))) {
              hits++; per.set(t, (per.get(t) || 0) + 1); break;
            }
          }
        }
        return { total, hits, top: [...per].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, count]) => ({ id, count })) };
      });
    }

    eventsOf(kind, id) {
      const out = [];
      for (const i of this.idx) {
        const t = evT[i];
        const v = kind === 'track' ? t : kind === 'artist' ? null : tAlbum[t];
        if (kind === 'artist') { if (!T[t][1].includes(id)) continue; } else if (v !== id) continue;
        out.push(i);
      }
      return out;
    }
  }

  function argmax(map) {
    let best = -1, bv = -1;
    for (const [k, v] of map) if (v > bv) { bv = v; best = k; }
    return best;
  }

  // ------------------------------------------------------------ entity detay
  function entityStats(c, kind, id) {
    const ev = c.eventsOf(kind, id);
    const monthly = new Map(), hours = new Float64Array(24), tracks = new Map(), days = new Map();
    let sec = 0, primary = 0;
    for (const i of ev) {
      sec += evSec[i];
      const d = dateOf(evTs[i]);
      const k = d.getUTCFullYear() * 12 + d.getUTCMonth();
      monthly.set(k, (monthly.get(k) || 0) + 1);
      hours[d.getUTCHours()] += 1;
      const t = evT[i];
      tracks.set(t, (tracks.get(t) || 0) + 1);
      const dd = dayOf(evTs[i]); days.set(dd, (days.get(dd) || 0) + 1);
      if (kind === 'artist' && tArtist[t] === id) primary++;
    }
    let peakDay = null;
    for (const [d, v] of days) if (!peakDay || v > peakDay.count) peakDay = { d, count: v };
    let peakMonth = null;
    for (const [k, v] of monthly) if (!peakMonth || v > peakMonth.count) peakMonth = { k, count: v };
    return {
      plays: ev.length, sec, monthly, hours, peakDay, peakMonth, days: days.size, primary,
      tracks: [...tracks.entries()].sort((a, b) => b[1] - a[1]).map(([id, plays]) => ({ id, plays })),
      first: ev.length ? evTs[ev[0]] : null, last: ev.length ? evTs[ev[ev.length - 1]] : null,
    };
  }

  // tüm zamanlar: unutulan favoriler
  function forgotten(limit = 12) {
    const c = ctx('all', 7);
    const cutoff = maxTs - 150 * DAY;
    return c.top('artist', 'plays', 0).filter(x => lastA[x.id] < cutoff && x.plays >= 20).slice(0, limit)
      .map(x => ({ ...x, last: lastA[x.id] }));
  }
  function forgottenTracks(limit = 12) {
    const c = ctx('all', 7);
    const cutoff = maxTs - 150 * DAY;
    return c.top('track', 'plays', 0).filter(x => lastT[x.id] < cutoff && x.plays >= 10).slice(0, limit)
      .map(x => ({ ...x, last: lastT[x.id] }));
  }
  // her yıl ilk 20'de olan sanatçılar
  function loyal(mask) {
    if (years.length < 2) return [];
    const sets = years.map(y => new Set(ctx(String(y), mask).top('artist', 'plays', 20).map(x => x.id)));
    const all = ctx('all', mask).top('artist', 'plays', 60);
    return all.filter(x => sets.every(s => s.has(x.id))).map(x => x.id);
  }

  // ------------------------------------------------------------ YouTube (müzik dışı)
  const Y = D.yt || { channels: [], ev: [] };
  const yn = Y.ev.length / 5;
  function ytStats(period, noShorts = false) {
    let from = -Infinity, to = Infinity;
    if (period !== 'all') [from, to] = periodRange(period);
    const ch = new Map(), cats = new Map(), years = new Map(), hours = new Float64Array(24);
    let count = 0, sec = 0, shorts = 0;
    for (let i = 0, j = 0; i < yn; i++, j += 5) {
      const ts = Y.ev[j + 1];
      if (ts < from || ts >= to) continue;
      if (noShorts && Y.ev[j + 4]) { shorts++; continue; }
      count++; sec += Y.ev[j + 3]; shorts += Y.ev[j + 4];
      const c = Y.ev[j];
      const x = ch.get(c) || { id: c, plays: 0, sec: 0 };
      x.plays++; x.sec += Y.ev[j + 3]; ch.set(c, x);
      cats.set(Y.ev[j + 2], (cats.get(Y.ev[j + 2]) || 0) + 1);
      const d = dateOf(ts);
      years.set(d.getUTCFullYear(), (years.get(d.getUTCFullYear()) || 0) + 1);
      hours[d.getUTCHours()]++;
    }
    return {
      count, sec, shorts, hours,
      channels: [...ch.values()].sort((a, b) => b.plays - a.plays),
      cats: [...cats.entries()].sort((a, b) => b[1] - a[1]),
      years: [...years.entries()].sort((a, b) => a[0] - b[0]),
    };
  }
  function searchStats(period) {
    let from = -Infinity, to = Infinity;
    if (period !== 'all') [from, to] = periodRange(period);
    const q = new Map(); let total = 0, music = 0; const byYear = new Map();
    for (const [ts, m, text] of D.search || []) {
      if (ts < from || ts >= to) continue;
      total++; if (m) music++;
      const k = text.toLocaleLowerCase('tr').trim();
      const x = q.get(k) || { q: text, count: 0, music: 0, last: ts };
      x.count++; x.music += m; x.last = Math.max(x.last, ts); q.set(k, x);
      const y = dateOf(ts).getUTCFullYear(); byYear.set(y, (byYear.get(y) || 0) + 1);
    }
    return { total, music, top: [...q.values()].sort((a, b) => b.count - a.count), byYear: [...byYear.entries()].sort((a, b) => a[0] - b[0]) };
  }

  // ------------------------------------------------------------ arama
  const fold = s => (s || '').toLocaleLowerCase('tr').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
  let searchIndex = null;
  function search(q, limit = 30) {
    if (!searchIndex) {
      const all = ctx('all', 7);
      const ap = all.agg('artist').plays, tp = all.agg('track').plays, alp = all.agg('album').plays;
      searchIndex = [
        ...A.map((a, i) => ({ kind: 'artist', id: i, k: fold(a[0]), w: ap[i] })),
        ...T.map((t, i) => ({ kind: 'track', id: i, k: fold(t[0] + ' ' + A[t[1][0]][0]), w: tp[i] })),
        ...AL.map((a, i) => ({ kind: 'album', id: i, k: fold(a[0] + ' ' + A[a[1]][0]), w: alp[i] })),
      ].filter(x => x.w > 0);
    }
    const terms = fold(q).split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    return searchIndex.filter(x => terms.every(t => x.k.includes(t)))
      .sort((a, b) => (b.kind === 'artist') - (a.kind === 'artist') || b.w - a.w).slice(0, limit);
  }

  return {
    D, T, A, AL, n, gone, hiddenA, visible, skip, evT, evTs, evSrc, evSec, tArtist, tAlbum, firstT, lastT, firstA, lastA, firstAL, firstTrackOfArtist,
    minTs, maxTs, years, srcAvail, ctx, isRange, periodRange, multiYear, entityStats, forgotten, forgottenTracks, loyal, ytStats, searchStats, search,
    dayOf, dateOf, DAY, history,
  };
};
let S = makeS();
