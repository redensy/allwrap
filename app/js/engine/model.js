/* core/model.py'nin tarayıcı karşılığı: Takeout kayıtlarını uygulamanın veri biçimine (window.YTS, v2) çevirir.
   Dış bilgiler (süre, kategori, albüm, kapak, sanatçı fotoğrafı) sunucudaki bilgi servisinden `lookup` ile istenir;
   servise sadece video/kanal kimlikleri ve sanatçı adları gider, dinleme geçmişi (zamanlar) gitmez.

   lookup(table, keys) → Promise<{anahtar: değer}>  tablolar: videos, ytm, chan, chanweb, asearch, asong, spcov, shorts, lbmatch
   (biçimler core/enrich.py'deki önbelleklerle aynı). Python'daki mantıkla birebir tutulmalı. */
(function (root) {
  'use strict';
  const { fold, cleanDisplayTitle, titleKey, splitArtists, cleanChannel, Counter } = root.EU;
  const DEFAULT_DUR = 200;
  const ARTIST_SEP = /^(.{1,80}?\S)\s*[-–—]\s+(.+)$/su;
  const GROUP_SPLIT = /\s+(?:V|ve|x|X|&|\+|feat\.?|ft\.?)\s+|\s*,\s*/u;

  /** Yerel duvar saatini UTC epoch gibi kodla (arayüz getUTC* ile yerel saati okur) */
  const localTs = ms => Math.floor(ms / 1000) - new Date(ms).getTimezoneOffset() * 60;
  const isDigits = y => /^\d+$/.test(String(y || ''));

  function isShort(dur, title, checked) {
    if (dur > 0 && dur <= 60) return true;
    if (dur > 60 && dur <= 180) return checked != null ? !!checked : (title || '').toLowerCase().includes('#short');
    return false;
  }

  function parseLen(s) {
    if (!s) return 0;
    let sec = 0;
    for (const p of String(s).split(':')) {
      if (!/^\s*[+-]?\d+\s*$/.test(p)) return 0;
      sec = sec * 60 + parseInt(p, 10);
    }
    return sec;
  }

  class Builder {
    /** opts: {lookup, info:{key:bool}, overrides:{}, listens:[], progress(stage, done, total)} */
    constructor(opts) {
      this.lookup = opts.lookup;
      this.hasKey = !!(opts.info && opts.info.key);
      this.overrides = opts.overrides || {};
      this.listens = opts.listens || null;
      this.allYtm = opts.allYtm || null; // sadece karşılaştırma testi: Python tüm önbelleği görüyor
      this.progress = opts.progress || (() => {});
      this.C = { videos: {}, ytm: {}, chan: {}, chanweb: {}, asearch: {}, spcov: {}, shorts: {}, lbmatch: {} };
      this.lbCount = 0; this.lbFrom = 0;
    }

    async need(table, keys, store) {
      const s = this.C[store || table];
      const miss = [...new Set(keys)].filter(k => k && !(k in s));
      if (!miss.length) return;
      Object.assign(s, await this.lookup(table, miss));
    }
    async needPairs(table, pairs, keyOf, store) {
      const s = this.C[store];
      const uniq = new Map();
      for (const p of pairs) { const k = keyOf(p); if (!(k in s) && !uniq.has(k)) uniq.set(k, p); }
      if (!uniq.size) return;
      Object.assign(s, await this.lookup(table, [...uniq.values()]));
    }

    // ---------------------------------------------------------- main
    async build(src, onPartial) {
      const { watch, library, searches, playlists, extras, spotify } = src;
      this.progress('read', 1, 1);
      const ytmVids = new Set(watch.filter(w => w.music_app).map(w => w.vid));
      const allVids = [...new Set(watch.map(w => w.vid))];

      this.progress('videos', 0, 1);
      await this.need('videos', this.hasKey ? allVids : allVids.filter(v => !ytmVids.has(v)));

      const V = this.C.videos, Y = this.C.ytm;
      const buildKnown = () => {
        this.known = new Map();
        for (const v of ytmVids) for (const a of (Y[v] || {}).a || []) if (fold(a[0]) && !this.known.has(fold(a[0]))) this.known.set(fold(a[0]), a[0]);
        for (const w of watch) {
          if ((w.channel || '').endsWith(' - Topic')) {
            const n = cleanChannel(w.channel);
            if (fold(n) && !this.known.has(fold(n))) this.known.set(fold(n), n);
          }
        }
      };
      buildKnown();

      const isMusic = w => {
        if (w.music_app || ytmVids.has(w.vid) || w.vid in library) return true;
        const ch = w.channel || '';
        if (ch.endsWith(' - Topic') || ch.endsWith('VEVO')) return true;
        const v = V[w.vid];
        if (!v || !('c' in v)) return false;
        if (v.c !== 10 || !((v.d || 0) >= 45 && (v.d || 0) <= 900) || (v.t || '').toLowerCase().includes('#short')) return false;
        if (this.C.shorts[w.vid]) return false;
        const vt = (Y[w.vid] || {}).vt;
        if (vt === 'ATV' || vt === 'OMV' || vt === 'OFFICIAL_SOURCE_MUSIC') return true;
        if (vt === 'PODCAST_EPISODE') return false;
        let title = (v.t || w.title || '').split(' | ')[0];
        title = title.replace(/^\d{1,3}\s*[.)]\s+/u, '');
        const m = title.match(ARTIST_SEP);
        if (!m) return false;
        return splitArtists(m[1]).some(a => fold(a).length >= 2 && this.known.has(fold(a)));
      };
      const isCandidate = w => { const v = V[w.vid] || {}; return v.c === 10 && (v.d || 0) >= 45 && (v.d || 0) <= 900; };
      // müzik adayı 61-180 sn videolar: Shorts mu? (sınıflandırmadan önce sor ki sonuç ilk seferden itibaren aynı olsun)
      await this.need('shorts', watch.filter(w => isCandidate(w) && (V[w.vid].d || 0) > 60 && V[w.vid].d <= 180).map(w => w.vid));
      for (const w of watch) w.music = isMusic(w);

      this.progress('tracks', 0, 1);
      const countPlays = () => { const c = new Counter(); for (const w of watch) if (w.music) c.add(w.vid); return c; };
      let plays = countPlays();
      const cands = new Set(watch.filter(w => !w.music_app && isCandidate(w)).map(w => w.vid));
      let targets = plays.mostCommon().filter(([v, n]) => ytmVids.has(v) || n >= 2).map(e => e[0]);
      targets = targets.concat([...cands].filter(v => !plays.has(v)).sort());
      targets = targets.concat([...cands].filter(v => plays.has(v) && plays.get(v) < 2 && !ytmVids.has(v)));
      await this.need('ytm', targets);
      buildKnown();
      for (const w of watch) w.music = isMusic(w);
      plays = countPlays();
      await this.need('ytm', plays.mostCommon().filter(([v, n]) => ytmVids.has(v) || n >= 2).map(e => e[0]));

      for (const w of watch) {
        if (!w.music) continue;
        const ytm = Y[w.vid] || {};
        const dur = (V[w.vid] || {}).d || parseLen(ytm.len);
        if (ytm.vt === 'PODCAST_EPISODE' || dur > 900) w.music = false;
      }
      const musicWatch = watch.filter(w => w.music);
      plays = new Counter(); for (const w of musicWatch) plays.add(w.vid);

      this.performerNames = new Map(this.known);
      for (const r of Object.values(this.allYtm || Y)) {
        if (r && r.t && r.vt !== 'UGC') for (const a of r.a || []) if (fold(a[0]) && !this.performerNames.has(fold(a[0]))) this.performerNames.set(fold(a[0]), a[0]);
      }
      this.performers = new Set(this.performerNames.keys());
      this.hasOverrides = Object.keys(this.overrides).length > 0;

      this.buildCatalog(musicWatch, library, plays);
      const events = this.musicEvents(watch);
      await this.addSpotify(spotify, events);
      await this.addListenbrainz(watch, spotify, events);
      const args = [events, watch, searches, playlists, extras, spotify];
      if (onPartial) onPartial(await this.serialize(...args, false));

      this.progress('artists', 0, 1);
      await this.artistImages();
      let out = await this.serialize(...args, true);

      const shortVids = watch.filter(w => !w.music && ((V[w.vid] || {}).d || 0) > 60 && ((V[w.vid] || {}).d || 0) <= 180).map(w => w.vid);
      const before = Object.keys(this.C.shorts).length;
      await this.need('shorts', shortVids);
      if (Object.keys(this.C.shorts).length !== before) out = await this.serialize(...args, false);
      this.progress('done', 1, 1);
      return out;
    }

    // ---------------------------------------------------------- catalog
    vidInfo(w, library) {
      const vid = w.vid, api = this.C.videos[vid] || {}, ytm = this.C.ytm[vid] || {}, lib = library[vid];
      const info = { vid, album: null, album_id: null, year: null, img: '', kind: '', artist_ids: [], dur: api.d || 0 };
      if (ytm.t && ytm.vt !== 'UGC') {
        info.title = ytm.t;
        info.artists = (ytm.a || []).map(a => a[0]);
        info.artist_ids = (ytm.a || []).map(a => a[1]);
        if (ytm.al) [info.album, info.album_id] = ytm.al;
        info.year = ytm.y; info.img = ytm.img || ''; info.kind = ytm.vt || '';
        info.dur = info.dur || parseLen(ytm.len);
      } else if (lib) {
        info.title = lib.title; info.artists = this.libArtists(lib); info.album = lib.album || null; info.kind = 'ATV';
      } else {
        const raw = ytm.t || api.t || w.title || '';
        const uploader = ytm.t ? (ytm.a || []).map(a => a[0]) : [];
        const ch = cleanChannel(api.cn || w.channel);
        let artists = uploader.length ? uploader : (ch ? [ch] : []);
        let title = raw.split(' | ')[0].trim() || raw;
        title = title.replace(/^\d{1,3}\s*[.)]\s+/u, '');
        const m = title.match(ARTIST_SEP);
        if (m) { const la = splitArtists(m[1]); if (la.length) { artists = la; title = m[2]; } }
        const inTitle = m ? [] : this.artistsInTitle(title, artists);
        if (inTitle.length) artists = artists.slice(0, 1).filter(a => this.performers.has(fold(a))).concat(inTitle);
        info.title = title; info.artists = artists.map(a => this.canon(a));
        info.artist_ids = (m || inTitle.length) ? [] : (ytm.a || []).map(a => a[1]);
        info.dur = info.dur || parseLen(ytm.len);
        info.img = ytm.img || '';
        info.kind = ytm.vt === 'UGC' ? 'UGC' : (w.channel || '').endsWith(' - Topic') ? 'ATV' : 'VID';
        if (!raw.trim() && !ch) { Object.assign(info, { title: '', artists: [''], kind: 'GONE' }); return info; }
      }
      if (!info.artists.length) info.artists = [cleanChannel(w.channel) || '?'];
      if (this.hasOverrides) [info.artists, info.artist_ids] = this.applyOverrides(info.artists, info.artist_ids);
      if (lib && !info.album) info.album = lib.album || null;
      if (!info.artist_ids.length && w.channel_id) info.artist_ids = [w.channel_id];
      let t = cleanDisplayTitle(info.title);
      const i = t.indexOf(' - ');
      if (i >= 0) {
        const left = t.slice(0, i), right = t.slice(i + 3);
        if (fold(info.artists[0]) && fold(left).includes(fold(info.artists[0]))) t = right;
      }
      info.title = t || info.title;
      if (!info.year && api.p && (info.kind === 'OMV' || info.kind === 'VID')) info.year = api.p.slice(0, 4);
      return info;
    }

    artistsInTitle(title, uploader) {
      const ft = fold(title), up = new Set(uploader.map(fold)), hits = [];
      for (const [k, name] of this.performerNames) {
        if (k.length >= 4 && !up.has(k) && k !== ft && ft.includes(k)) hits.push([ft.indexOf(k), -k.length, name]);
      }
      hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0));
      const out = [], used = [];
      for (const [pos, neg, name] of hits) {
        if (used.some(u => u[0] <= pos && pos < u[1])) continue;
        used.push([pos, pos - neg]); out.push(name);
      }
      return out;
    }

    applyOverrides(artists, ids) {
      const out = [], oids = [];
      artists.forEach((a, n) => {
        const rule = this.overrides[fold(a)];
        if (rule == null) { out.push(a); oids.push(n < ids.length ? ids[n] : null); return; }
        for (const r of rule) if (!out.some(x => fold(x) === fold(r))) { out.push(r); oids.push(null); }
      });
      if (!out.length) return [artists, ids];
      const seen = new Set(), fa = [], fi = [];
      out.forEach((a, i) => { if (!seen.has(fold(a))) { seen.add(fold(a)); fa.push(a); fi.push(oids[i]); } });
      return [fa, fi];
    }

    libArtists(lib) {
      const title = fold(lib.title);
      const out = lib.artists.filter((a, n) => n === 0 || this.performers.has(fold(a)) || (fold(a).length >= 3 && title.includes(fold(a))));
      return out.length ? out : lib.artists.slice(0, 1);
    }

    canon(name) {
      const f = fold(name);
      if (!f || this.known.has(f)) return this.known.get(f) ?? name;
      if (f.length >= 4) {
        const c = [...this.known.keys()].filter(k => k.startsWith(f));
        if (c.length === 1) return this.known.get(c[0]);
      }
      return name;
    }

    artist(name, cid, weight = 1) {
      let key = fold(name) || name || '__gone__';
      key = this.alias.get(key) ?? key;
      let a = this.artistByKey.get(key);
      if (!a) {
        a = { key, names: new Counter(), ids: new Counter(), idx: this.artists.length };
        this.artists.push(a); this.artistByKey.set(key, a);
      }
      a.names.add(name, weight);
      if (cid) a.ids.add(cid, weight);
      return a.idx;
    }

    buildCatalog(musicWatch, library, plays) {
      this.artists = []; this.artistByKey = new Map(); this.alias = new Map();
      const first = new Map();
      for (const w of musicWatch) if (!first.has(w.vid) || (!first.get(w.vid).title && w.title)) first.set(w.vid, w);
      const infos = new Map([...first].map(([v, w]) => [v, this.vidInfo(w, library)]));

      const known = new Set();
      for (const i of infos.values()) if (i.kind === 'ATV') for (const a of i.artists.slice(0, 1)) known.add(fold(a));
      for (const i of infos.values()) {
        const name = i.artists[0], p = name.indexOf(' - ');
        if (p >= 0) {
          const left = fold(name.slice(0, p));
          if (known.has(left)) { this.alias.set(fold(name), left); i.artists[0] = name.slice(0, p).trim(); }
        }
      }

      this.tracks = []; this.trackByKey = new Map(); this.vid2track = new Map();
      const rank = { ATV: 0, OMV: 1, UGC: 2, VID: 3 };
      const order = [...infos.values()].sort((a, b) => (rank[a.kind] ?? 4) - (rank[b.kind] ?? 4) || (plays.get(b.vid) || 0) - (plays.get(a.vid) || 0));
      for (const i of order) {
        const prim = i.artists[0];
        const k = i.kind === 'GONE' ? '\u0000' + i.vid : (this.alias.get(fold(prim)) ?? fold(prim)) + '\u0000' + (titleKey(i.title) || i.vid);
        let tr = this.trackByKey.get(k);
        const w = plays.get(i.vid) || 0;
        const aidx = i.artists.map((a, n) => this.artist(a, n < i.artist_ids.length ? i.artist_ids[n] : null, w));
        if (!tr) {
          tr = { idx: this.tracks.length, title: i.title, artists: [...new Set(aidx)], album: i.album, album_id: i.album_id,
            year: i.year, img: i.img, vid: i.vid, dur: i.dur, kind: i.kind, vids: [], sp_uri: '' };
          this.tracks.push(tr); this.trackByKey.set(k, tr);
        } else {
          for (const f of ['album', 'album_id', 'year', 'img']) if (!tr[f] && i[f]) tr[f] = i[f];
          if (!tr.dur) tr.dur = i.dur;
        }
        tr.vids.push(i.vid);
        this.vid2track.set(i.vid, tr.idx);
      }
    }

    // ---------------------------------------------------------- events
    musicEvents(watch) {
      const ev = [];
      watch.forEach((w, n) => {
        if (!w.music) return;
        const tr = this.tracks[this.vid2track.get(w.vid)];
        const dur = tr.dur || DEFAULT_DUR;
        const gap = n + 1 < watch.length ? (watch[n + 1].t - w.t) / 1000 : dur;
        ev.push([tr.idx, localTs(w.t), w.music_app ? 0 : 1, Math.trunc(Math.max(0, Math.min(dur, gap)))]);
      });
      return ev;
    }

    key(prim, t) { return (this.alias.get(fold(prim)) ?? fold(prim)) + '\u0000' + t; }

    async addSpotify(spotify, events) {
      if (!spotify.length) return;
      const counts = new Counter();
      for (const s of spotify) {
        let prim = s.artist || '?';
        const ov = this.overrides[fold(prim)];
        if (ov && ov.length) prim = ov[0];
        const k = this.key(prim, titleKey(s.title) || s.uri || s.title);
        let tr = this.trackByKey.get(k);
        if (!tr) {
          tr = { idx: this.tracks.length, title: s.title, artists: [this.artist(prim)], album: s.album || null, album_id: null,
            year: null, img: '', vid: null, dur: 0, kind: 'SP', vids: [], sp_uri: s.uri };
          this.tracks.push(tr); this.trackByKey.set(k, tr);
        } else {
          this.artist(prim);
          tr.album = tr.album || s.album || null;
          tr.sp_uri = tr.sp_uri || s.uri;
        }
        counts.add(tr.idx);
        if (!tr.vid) tr.dur = Math.max(tr.dur, Math.floor(s.ms / 1000));
        events.push([tr.idx, localTs(s.t), 2, Math.floor(s.ms / 1000)]);
      }
      events.sort((a, b) => a[1] - b[1]);
      const need = [...counts].filter(([i, n]) => n >= 3 && !this.tracks[i].img && !this.tracks[i].vid).map(([i]) => this.tracks[i].sp_uri);
      await this.need('spcov', need);
      for (const tr of this.tracks) if (tr.kind === 'SP' && !tr.img) tr.sp_img = this.C.spcov[tr.sp_uri] || '';
    }

    /** listens: [[ts, sanatçı, şarkı, albüm, süre_ms, kaynak]] — tarayıcı ListenBrainz'den doğrudan çeker */
    async addListenbrainz(watch, spotify, events) {
      if (!this.listens || !this.listens.length) return;
      const ends = [];
      if (watch.length) ends.push(watch.reduce((m, w) => Math.max(m, w.t), -Infinity) / 1000);
      if (spotify.length) ends.push(spotify.reduce((m, x) => Math.max(m, x.t), -Infinity) / 1000);
      const cutoff = ends.length ? Math.max(...ends) : 0;
      const fresh = this.listens.filter(l => l[0] > cutoff + 60 && l[1] && l[2]).map(l => [...l]);
      for (const l of fresh) {
        const m = l[2].match(/^(.+?)\s+[-–—]\s+(.+)$/su);
        if (m && fold(m[1]) === fold(l[1])) l[2] = m[2];
      }
      if (!fresh.length) return;
      const parts = l => {
        let names = splitArtists(l[1]).map(a => this.canon(a));
        if (!names.length) names = [l[1]];
        if (this.hasOverrides) names = this.applyOverrides(names, [])[0];
        return names;
      };
      const ck = (a, t) => fold(a) + '|' + fold(t);
      await this.needPairs('lbmatch', fresh.map(l => [l[1], l[2]]), p => ck(p[0], p[1]), 'lbmatch');
      for (const l of fresh) {
        const names = parts(l), prim = names[0];
        const k = this.key(prim, titleKey(l[2]) || l[2]);
        let tr = this.trackByKey.get(k);
        const m = this.C.lbmatch[ck(l[1], l[2])] || {};
        if (!tr && m.v && this.vid2track.has(m.v)) tr = this.tracks[this.vid2track.get(m.v)];
        if (!tr) {
          const ids = new Map((m.a || []).map(a => [fold(a[0]), a[1]]));
          const aidx = names.map(n => this.artist(n, ids.get(fold(n))));
          tr = { idx: this.tracks.length, title: cleanDisplayTitle(l[2]) || l[2], artists: [...new Set(aidx)],
            album: (m.al || [null])[0] || l[3] || null, album_id: (m.al || [null, null])[1], year: m.y, img: m.img || '',
            vid: m.v, dur: parseLen(m.len) || Math.floor(l[4] / 1000), kind: m.v ? 'ATV' : 'LB', vids: [], sp_uri: '' };
          this.tracks.push(tr); this.trackByKey.set(k, tr);
          if (m.v) this.vid2track.set(m.v, tr.idx);
        } else for (const n of names) this.artist(n);
        const svc = l[5] || '';
        const src = svc.includes('spotify') ? 2 : (svc.includes('music.youtube') || svc.includes('youtube.music') || svc.includes('youtube music')) ? 0
          : svc.includes('youtube') ? 1 : 0;
        events.push([tr.idx, localTs(l[0] * 1000), src, tr.dur || Math.floor(l[4] / 1000) || 180]);
      }
      events.sort((a, b) => a[1] - b[1]);
      this.lbCount = fresh.length;
      this.lbFrom = localTs((cutoff + 60) * 1000);
    }

    // ---------------------------------------------------------- images
    async artistImages() {
      const ids = [];
      for (const a of this.artists) { a.cid = a.ids.size ? a.ids.top() : null; if (a.cid) ids.push(a.cid); }
      if (this.hasKey) await this.need('chan', ids);
      else {
        const plays = new Counter();
        for (const tr of this.tracks) for (const ai of tr.artists.slice(0, 1)) plays.add(ai, tr.vids.length);
        await this.need('chan', plays.mostCommon(250).map(([i]) => this.artists[i].cid).filter(Boolean));
      }
      const empty = [...new Set(ids)].filter(c => c in this.C.chan && !this.C.chan[c]);
      await this.need('chanweb', empty);
      const need = this.artists.filter(a => a.key !== '__gone__' && !this.imgOf(a, false))
        .sort((a, b) => b.names.total() - a.names.total()).slice(0, 400);
      await this.needPairs('asearch', need.map(a => a.names.top()), fold, 'asearch');
      const best = new Map();
      this.tracks.forEach(tr => { for (const ai of tr.artists) if (tr.vids.length > (best.get(ai) || [0])[0]) best.set(ai, [tr.vids.length, tr.title]); });
      const pairs = need.filter(a => !this.imgOf(a)).map(a => [a.names.top(), (best.get(a.idx) || [0, ''])[1]]).filter(p => p[1]).slice(0, 200);
      await this.needPairs('asong', pairs, p => 's|' + fold(p[0]), 'asearch');
    }

    imgOf(a, search = true, group = true) {
      const C = this.C, cid = a.cid;
      let img = cid ? (C.chan[cid] || C.chanweb[cid] || '') : '';
      const name = a.names.top();
      if (!img && search) img = C.asearch[fold(name)] || C.asearch['s|' + fold(name)] || '';
      if (!img && group) {
        const parts = name.split(GROUP_SPLIT).filter(p => p && p.trim());
        if (parts.length > 1) {
          if (!this.byFold) { this.byFold = new Map(); for (const x of this.artists) this.byFold.set(fold(x.names.top()), x); }
          for (const p of parts) {
            const m = this.byFold.get(fold(p));
            img = (m ? this.imgOf(m, search, false) : '') || C.asearch[fold(p)] || '';
            if (img) break;
          }
        }
      }
      return img;
    }

    // ---------------------------------------------------------- output
    async serialize(events, watch, searches, playlists, extras, spotify, fetchChannels) {
      const C = this.C;
      const albums = [], albumByKey = new Map(), trackRows = [];
      for (const tr of this.tracks) {
        let alb = -1;
        if (tr.album) {
          const k = tr.album_id || (fold(this.artists[tr.artists[0]].key) + '|' + fold(tr.album));
          if (!albumByKey.has(k)) {
            albumByKey.set(k, albums.length);
            albums.push([tr.album, tr.artists[0], tr.img || tr.sp_img || '', isDigits(tr.year) ? parseInt(tr.year, 10) : 0]);
          }
          alb = albumByKey.get(k);
          if (!albums[alb][2] && tr.img) albums[alb][2] = tr.img;
        }
        trackRows.push([tr.title, tr.artists, alb, tr.dur, tr.vid || '', tr.img || tr.sp_img || '', isDigits(tr.year) ? parseInt(tr.year, 10) : 0, tr.kind]);
      }
      const topTrack = new Map();
      this.tracks.forEach((tr, ti) => { for (const ai of tr.artists) if (tr.vids.length > (topTrack.get(ai) || [0])[0]) topTrack.set(ai, [tr.vids.length, ti]); });
      this.byFold = null;
      const artistRows = this.artists.map((a, n) => {
        const img = this.imgOf(a);
        return [a.names.top(), img, a.cid || ''].concat(img ? [] : [(topTrack.get(n) || [0, -1])[1]]);
      });

      const chans = [], chanIdx = new Map(), ytEv = [];
      watch.forEach((w, n) => {
        if (w.music) return;
        const api = C.videos[w.vid] || {};
        const cid = api.ch || w.channel_id || w.channel;
        if (!cid) return;
        if (!chanIdx.has(cid)) { chanIdx.set(cid, chans.length); chans.push([api.cn || w.channel || '?', String(cid).startsWith('UC') ? cid : '', '']); }
        const dur = api.d || 0;
        const gap = n + 1 < watch.length ? (watch[n + 1].t - w.t) / 1000 : 0;
        const watched = Math.trunc(dur ? Math.max(0, Math.min(dur, gap)) : Math.max(0, Math.min(gap, 1800)));
        ytEv.push([chanIdx.get(cid), localTs(w.t), api.c || 0, watched, isShort(dur, api.t || w.title, C.shorts[w.vid]) ? 1 : 0]);
      });
      if (fetchChannels) {
        const cc = new Counter(); for (const e of ytEv) cc.add(e[0]);
        const top = cc.mostCommon(150).map(([i]) => chans[i][1]).filter(Boolean);
        await this.need(this.hasKey ? 'chan' : 'chanweb', top);
      }
      for (const c of chans) c[2] = c[1] ? (C.chan[c[1]] || C.chanweb[c[1]] || '') : '';

      const pls = playlists.map(p => {
        const ids = p.vids.map(v => this.vid2track.has(v) ? this.vid2track.get(v) : -1);
        return [p.name, p.created.slice(0, 10), ids.filter(i => i >= 0), ids.length];
      });
      const d = new Date(), pad = x => String(x).padStart(2, '0');
      return {
        v: 2,
        meta: {
          generated: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
          api: Object.keys(C.videos).length > 0, ytm: true, spotify: spotify.length, lb: this.lbCount, lb_from: this.lbFrom,
          first_yt: watch.length ? localTs(watch[0].t) : 0, web: true,
        },
        artists: artistRows, albums, tracks: trackRows, ev: events.flat(),
        yt: { channels: chans, ev: ytEv.flat() },
        search: searches.map(s => [localTs(s.t), s.music_app ? 1 : 0, s.q]),
        playlists: pls,
        extras: { subs: extras.subs, comments: extras.comments.map(localTs) },
      };
    }
  }

  root.EModel = { Builder, localTs, parseLen };
})(typeof window !== 'undefined' ? window : globalThis);
