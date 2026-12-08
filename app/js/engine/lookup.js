/* Bilgi servisi istemcisi (web/server.py). Eksik anahtarlar sunucuda kuyruğa girer; sonuçlar gelene ya da ilerleme
   durana kadar birkaç saniyede bir yeniden sorulur. Bulunamayanlar boş geçilir (motor onları tahminle doldurur). */
(function (root) {
  'use strict';
  const CHUNK = 4000, POLL = 2500, STALL = 90000;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function keyOf(table, k) {
    const { fold } = root.EU;
    if (table === 'asearch') return fold(k);
    if (table === 'asong') return 's|' + fold(k[0]);
    if (table === 'lbmatch') return fold(k[0]) + '|' + fold(k[1]);
    return k;
  }

  function make(base, onWait) {
    base = (base || '').replace(/\/$/, '');
    async function post(t, k) {
      for (let i = 0; ; i++) {
        try {
          const r = await fetch(base + '/api/lookup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t, k }) });
          if (r.ok) return await r.json();
          if (r.status === 400 || r.status === 413) return { r: {}, p: 0 };
        } catch (e) { /* ağ hatası: tekrar dene */ }
        if (i >= 4) return { r: {}, p: 0 };
        await sleep(2000 * (i + 1));
      }
    }

    /** lookup(table, keys) → {önbellek anahtarı: değer} */
    async function lookup(table, keys) {
      const out = {};
      let rest = keys.slice(), lastGain = Date.now();
      const total = rest.length;
      while (rest.length) {
        let pending = 0, gained = 0;
        for (let i = 0; i < rest.length; i += CHUNK) {
          const res = await post(table, rest.slice(i, i + CHUNK));
          for (const k in res.r) if (!(k in out)) { out[k] = res.r[k]; gained++; }
          pending += res.p || 0;
        }
        rest = rest.filter(k => !(keyOf(table, k) in out));
        if (onWait) onWait(table, total - rest.length, total);
        if (!pending) break;
        if (gained) lastGain = Date.now();
        else if (Date.now() - lastGain > STALL) break; // sunucu ilerlemiyor (YouTube yavaşlattı vb.): eldekiyle devam
        await sleep(POLL);
      }
      return out;
    }

    async function info() {
      try { const r = await fetch(base + '/api/info'); return r.ok ? await r.json() : { key: false }; } catch { return { key: false }; }
    }
    return { lookup, info };
  }

  root.ELookup = { make, keyOf };
})(typeof window !== 'undefined' ? window : globalThis);
