"""Tüm kaynakları tek bir veri modelinde birleştirir ve app/data.js olarak yazar."""
import json
import os
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone

from . import enrich
from .sources import (load_library, load_playlists, load_profile_extras, load_search_history, load_spotify,
                      load_watch_history)
from .util import APP_DIR, OUT_DIR, JsonCache, clean_channel, load_overrides, clean_display_title, fold, log, split_artists, title_key

DEFAULT_DUR = 200  # süresi bilinmeyen şarkı için varsayım (sn)


def local_ts(dt):
    """Yerel duvar saatini UTC epoch gibi kodla: tarayıcıda getUTC* yerel saati verir."""
    return int(dt.astimezone().replace(tzinfo=timezone.utc).timestamp())


def is_short(dur, title, checked=None):
    """Takeout Shorts'u işaretlemiyor. ≤60 sn → Shorts. 61-180 sn (2024'ten beri Shorts 3 dk'ya kadar):
    youtube.com/shorts/ kontrolünün sonucu (checked), yoksa başlıkta #shorts."""
    if 0 < dur <= 60:
        return True
    if 60 < dur <= 180:
        return bool(checked) if checked is not None else "#short" in (title or "").lower()
    return False


def parse_len(s):
    if not s:
        return 0
    try:
        parts = [int(x) for x in s.split(":")]
    except ValueError:
        return 0
    sec = 0
    for p in parts:
        sec = sec * 60 + p
    return sec


class Builder:
    def __init__(self, api_key=None, use_ytmusic=True, offline=False):
        self.key = api_key
        self.use_ytm = use_ytmusic and enrich.ytmusic_available() and not offline
        self.offline = offline
        self.c_videos = JsonCache("yt_videos.json")
        self.c_ytm = JsonCache("ytm_tracks.json")
        self.c_chan = JsonCache("channels.json")
        self.c_spcov = JsonCache("spotify_covers.json")
        self.c_asearch = JsonCache("artist_search.json")
        self.c_chanweb = JsonCache("channels_web.json")  # API'nin boş döndüğü kanallar, anahtarsız yoldan
        self.c_shorts = JsonCache("shorts.json")
        self.c_lb = JsonCache("listenbrainz.json")
        self.c_lbmatch = JsonCache("listenbrainz_match.json")
        self.lb_count = 0
        self.lb_from = 0

    # ------------------------------------------------------------ main
    def build(self):
        log("[1/5] Takeout okunuyor...")
        watch = load_watch_history()
        library = load_library()
        searches = load_search_history()
        playlists = load_playlists()
        extras = load_profile_extras()
        spotify = load_spotify()
        log(f"  Kütüphane: {len(library):,} şarkı · Arama: {len(searches):,} · Çalma listesi: {len(playlists)}"
            f" · Spotify: {len(spotify):,} dinleme")

        ytm_vids = {w["vid"] for w in watch if w["music_app"]}
        all_vids = list(dict.fromkeys(w["vid"] for w in watch))

        log("[2/5] Video bilgileri (süre, kategori)...")
        # "kapaklar" aşaması: uzun video taramasını sonraya bırak, önce görseller gelsin (büyük geçmişte saatler sürebiliyor)
        defer = bool(os.environ.get("ALLWRAP_DEFER_VIDEOS"))
        if defer:
            log("  Önce kapaklar ve sanatçı görselleri; YouTube video bilgileri bir sonraki aşamada.")
        elif self.key and not self.offline:
            enrich.fetch_videos(all_vids, self.key, self.c_videos)
        elif not self.offline:  # anahtarsız: sadece normal YouTube izlemeleri (YT Music bilgisi ayrıca geliyor)
            enrich.fetch_videos_keyless([v for v in all_vids if v not in ytm_vids], self.c_videos)

        # --- bilinen sanatçılar (YT Music'te dinlenenler + resmi Topic kanalları)
        def build_known():
            self.known_artists = {}
            for v in ytm_vids:
                for a in (self.c_ytm.get(v) or {}).get("a") or []:
                    if fold(a[0]):
                        self.known_artists.setdefault(fold(a[0]), a[0])
            for w in watch:
                if (w["channel"] or "").endswith(" - Topic"):
                    n = clean_channel(w["channel"])
                    if fold(n):
                        self.known_artists.setdefault(fold(n), n)

        build_known()

        # --- hangi izlemeler müzik?
        def is_music(w):
            if w["music_app"] or w["vid"] in ytm_vids or w["vid"] in library:
                return True
            ch = w["channel"] or ""
            if ch.endswith(" - Topic") or ch.endswith("VEVO"):
                return True
            v = self.c_videos.get(w["vid"])
            if not v or "c" not in v:
                return False
            if v["c"] != 10 or not (45 <= v.get("d", 0) <= 900) or "#short" in (v.get("t") or "").lower():
                return False
            if self.c_shorts.get(w["vid"]):
                return False
            # YouTube Music'in kendisi şarkı/resmi klip olarak tanıyorsa kesin müzik
            vt = (self.c_ytm.get(w["vid"]) or {}).get("vt")
            if vt in ("ATV", "OMV", "OFFICIAL_SOURCE_MUSIC"):
                return True
            if vt == "PODCAST_EPISODE":
                return False
            # Diğerleri (hayran yüklemesi, normal video): "Müzik" kategorisi ve sanatçı kanalı tek başına yetmez
            # ("şehinşah hidra'yı sorguya çekiyor!" gibi videolar da bu kategoride). Başlık "Sanatçı - Şarkı"
            # olmalı ve tiredeki sol taraf bilinen bir sanatçı olmalı.
            title = (v.get("t") or w["title"] or "").split(" | ")[0]
            title = re.sub(r"^\d{1,3}\s*[.)]\s+", "", title)
            m = re.match(r"^(.{1,80}?\S)\s*[-–—]\s+(.+)$", title)
            if not m:
                return False
            return any(fold(a) in self.known_artists for a in split_artists(m.group(1)) if len(fold(a)) >= 2)

        def is_candidate(w):  # YouTube'da müzik olabilecek video (Müzik kategorisi, şarkı uzunluğu)
            v = self.c_videos.get(w["vid"]) or {}
            return v.get("c") == 10 and 45 <= v.get("d", 0) <= 900

        for w in watch:
            w["music"] = is_music(w)

        log("[3/5] Şarkı bilgileri (albüm, kapak, sanatçılar)...")
        plays_by_vid = Counter(w["vid"] for w in watch if w["music"])
        if self.use_ytm:
            # YouTube'daki aday videolar tek dinleme de olsa sorulur: YT Music'in "şarkı mı" cevabı (vt) sınıflandırmada kullanılıyor
            cands = {w["vid"] for w in watch if not w["music_app"] and is_candidate(w)}
            targets = [v for v, n in plays_by_vid.most_common() if v in ytm_vids or n >= 2] + sorted(cands - set(plays_by_vid))
            targets += [v for v in cands if v in plays_by_vid and plays_by_vid[v] < 2 and v not in ytm_vids]
            enrich.fetch_ytmusic_tracks(list(dict.fromkeys(targets)), self.c_ytm)
            # İlk çalıştırmada önbellek boştu → bilinen sanatçılar eksikti. Şimdi tekrar hesapla ki
            # ilk ve sonraki çalıştırmalar aynı sonucu versin.
            build_known()
            for w in watch:
                w["music"] = is_music(w)
            plays_by_vid = Counter(w["vid"] for w in watch if w["music"])
            enrich.fetch_ytmusic_tracks([v for v, n in plays_by_vid.most_common() if v in ytm_vids or n >= 2], self.c_ytm)
        elif not self.offline:
            log("  ytmusicapi kurulu değil: albüm bilgisi sadece kütüphane CSV'sinden gelecek. (pip install ytmusicapi)")

        # --- şarkı olmayanları ayıkla: podcast bölümleri, 15 dk'dan uzun mix/belgesel/full albüm
        dropped = 0
        for w in watch:
            if not w["music"]:
                continue
            ytm = self.c_ytm.get(w["vid"]) or {}
            dur = (self.c_videos.get(w["vid"]) or {}).get("d") or parse_len(ytm.get("len"))
            if ytm.get("vt") == "PODCAST_EPISODE" or dur > 900:
                w["music"] = False
                dropped += 1
        music_watch = [w for w in watch if w["music"]]
        plays_by_vid = Counter(w["vid"] for w in music_watch)
        log(f"  Müzik: {len(music_watch):,} dinleme ({sum(1 for w in music_watch if w['music_app']):,} YT Music,"
            f" {sum(1 for w in music_watch if not w['music_app']):,} YouTube) · şarkı olmadığı için ayrılan: {dropped:,}")

        # YT Music'te sanatçı olarak görünen herkes (kütüphane CSV'sindeki yapımcı/söz yazarı
        # kredilerini gerçek sanatçılardan ayırmak için)
        self.performer_names = dict(self.known_artists)
        for r in self.c_ytm.data.values():
            if isinstance(r, dict) and r.get("t") and r.get("vt") != "UGC":
                for a in r.get("a") or []:
                    if fold(a[0]):
                        self.performer_names.setdefault(fold(a[0]), a[0])
        self.performers = set(self.performer_names)
        self.overrides = load_overrides()
        if self.overrides:
            log(f"  duzeltmeler.txt: {len(self.overrides)} sanatçı kuralı")

        self._build_catalog(music_watch, library, plays_by_vid)
        events = self._music_events(watch)
        self._add_spotify(spotify, events)
        self._add_listenbrainz(watch, spotify, events)

        if os.environ.get("ALLWRAP_PARTIAL") and not self.offline and not defer:  # şarkı bilgileri geldi: siteye hemen yansısın
            log("[+] Ara sonuç yazılıyor (kapaklar, albümler)...")
            self._serialize(events, watch, searches, playlists, extras, spotify)

        log("[4/5] Sanatçı görselleri...")
        self._artist_images()

        log("[5/5] Rapor verisi yazılıyor...")
        out = self._serialize(events, watch, searches, playlists, extras, spotify)
        for c in (self.c_videos, self.c_ytm, self.c_chan, self.c_chanweb, self.c_spcov, self.c_asearch):
            c.save()

        # Shorts kontrolü en sona: rapor önce açılır, kontrol bitince veri yeniden yazılır (site kendini yeniler)
        if not self.offline and not defer:  # müzik dışı 61-180 sn videolar: gerçekten Shorts mu?
            vids = [w["vid"] for w in watch if not w["music"]
                    and 60 < ((self.c_videos.get(w["vid"]) or {}).get("d") or 0) <= 180]
            before = len(self.c_shorts.data)
            enrich.check_shorts(vids, self.c_shorts)
            if len(self.c_shorts.data) != before:
                log("[+] Shorts sonuçlarıyla rapor güncelleniyor...")
                out = self._serialize(events, watch, searches, playlists, extras, spotify)
        return out

    # ------------------------------------------------------------ catalog
    def _vid_info(self, w, library):
        vid = w["vid"]
        api = self.c_videos.get(vid) or {}
        ytm = self.c_ytm.get(vid) or {}
        lib = library.get(vid)
        info = {"vid": vid, "album": None, "album_id": None, "year": None, "img": "", "kind": "",
                "artist_ids": [], "dur": api.get("d") or 0}
        if ytm.get("t") and ytm.get("vt") != "UGC":
            info["title"] = ytm["t"]
            info["artists"] = [a[0] for a in ytm.get("a") or []]
            info["artist_ids"] = [a[1] for a in ytm.get("a") or []]
            if ytm.get("al"):
                info["album"], info["album_id"] = ytm["al"]
            info["year"] = ytm.get("y")
            info["img"] = ytm.get("img") or ""
            info["kind"] = ytm.get("vt") or ""
            info["dur"] = info["dur"] or parse_len(ytm.get("len"))
        elif lib:
            info["title"], info["artists"], info["album"] = lib["title"], self._lib_artists(lib), lib["album"] or None
            info["kind"] = "ATV"
        else:
            # hayran yüklemesi (UGC) veya normal YouTube videosu: sanatçıyı başlıktan çıkar
            raw = ytm.get("t") or api.get("t") or w["title"] or ""
            uploader = [a[0] for a in ytm.get("a") or []] if ytm.get("t") else []
            ch = clean_channel(api.get("cn") or w["channel"])
            artists = uploader or ([ch] if ch else [])
            title = raw.split(" | ")[0].strip() or raw
            title = re.sub(r"^\d{1,3}\s*[.)]\s+", "", title)  # "03. Pit10 - Şarkı"
            m = re.match(r"^(.{1,80}?\S)\s*[-–—]\s+(.+)$", title)
            if m:
                la = split_artists(m.group(1))
                if la:
                    artists, title = la, m.group(2)
            in_title = [] if m else self._artists_in_title(title, artists)
            if in_title:
                # hayran yüklemesi: "Ne Hale Geldi (ft. Kayra)" → yükleyen kanal (#AD) değil, başlıktaki sanatçılar
                # yükleyen de bilinen bir sanatçıysa (90bpm, KAYRA…) onu koru, başlıktakileri ekle
                keep = [a for a in artists[:1] if fold(a) in self.performers]
                artists = keep + in_title
            info["title"], info["artists"] = title, [self._canon(a) for a in artists]
            info["artist_ids"] = [] if (m or in_title) else [a[1] for a in ytm.get("a") or []]
            info["dur"] = info["dur"] or parse_len(ytm.get("len"))
            info["img"] = ytm.get("img") or ""
            info["kind"] = "UGC" if ytm.get("vt") == "UGC" else "ATV" if (w["channel"] or "").endswith(" - Topic") else "VID"
            if not raw.strip() and not ch:
                # YouTube'dan kaldırılmış / gizlenmiş: hiçbir kaynakta bilgisi yok
                info.update(title="", artists=[""], kind="GONE")
                return info
        if not info["artists"]:
            info["artists"] = [clean_channel(w["channel"]) or "?"]
        if self.overrides:
            info["artists"], info["artist_ids"] = self._apply_overrides(info["artists"], info["artist_ids"])
        if lib and not info["album"]:
            info["album"] = lib["album"] or None
        if not info["artist_ids"] and w.get("channel_id"):
            info["artist_ids"] = [w["channel_id"]]
        # "Sanatçı - Şarkı (Official Video)" → "Şarkı"
        t = clean_display_title(info["title"])
        if " - " in t:
            left, right = t.split(" - ", 1)
            if fold(info["artists"][0]) and fold(info["artists"][0]) in fold(left):
                t = right
        info["title"] = t or info["title"]
        if not info["year"] and api.get("p") and info["kind"] in ("OMV", "VID"):
            info["year"] = api["p"][:4]
        return info

    def _artists_in_title(self, title, uploader):
        """Bilinen sanatçılardan başlıkta geçenler (başlıktaki sırayla). Yükleyen kanal hariç."""
        ft = fold(title)
        up = {fold(a) for a in uploader}
        hits = []
        for k, name in self.performer_names.items():
            if len(k) >= 4 and k not in up and k != ft and k in ft:
                hits.append((ft.index(k), -len(k), name))
        hits.sort()
        out, used = [], []
        for pos, neg, name in hits:  # "Beta Berk Bayındır" eşleşince içindeki "Beta"yı tekrar ekleme
            if any(u[0] <= pos < u[1] for u in used):
                continue
            used.append((pos, pos - neg))
            out.append(name)
        return out

    def _apply_overrides(self, artists, ids):
        """duzeltmeler.txt: "Yanlış => Doğru", "Yanlış => A + B", "Yanlış => -" (çıkar)."""
        out, oids = [], []
        for n, a in enumerate(artists):
            rule = self.overrides.get(fold(a))
            if rule is None:
                out.append(a); oids.append(ids[n] if n < len(ids) else None)
                continue
            for r in rule:  # boş liste = çıkar
                if fold(r) not in {fold(x) for x in out}:
                    out.append(r); oids.append(None)
        if not out:  # hepsi çıkarıldıysa olduğu gibi bırak
            return artists, ids
        # aynı sanatçı iki kez geçmesin
        seen, fa, fi = set(), [], []
        for a, i in zip(out, oids):
            if fold(a) not in seen:
                seen.add(fold(a)); fa.append(a); fi.append(i)
        return fa, [i for i in fi]

    def _lib_artists(self, lib):
        """Kütüphane CSV'si "Artist Name 1..20" sütunlarında yapımcı, söz yazarı, miks gibi tüm
        kredileri de listeliyor ("Ceg, Volkan Ayvazoğlu, Mahir Akın"). İlk ad + YT Music'te sanatçı
        olarak görünenler + başlıkta geçenler kalır."""
        title = fold(lib["title"])
        out = [a for n, a in enumerate(lib["artists"])
               if n == 0 or fold(a) in self.performers or (len(fold(a)) >= 3 and fold(a) in title)]
        return out or lib["artists"][:1]

    def _canon(self, name):
        """Başlıktan çıkan sanatçı adını bilinen sanatçıya eşle ("Beta" → "Beta Berk Bayındır")."""
        f = fold(name)
        if not f or f in self.known_artists:
            return self.known_artists.get(f, name)
        if len(f) >= 4:
            cands = [k for k in self.known_artists if k.startswith(f)]
            if len(cands) == 1:
                return self.known_artists[cands[0]]
        return name

    def _artist(self, name, cid=None, weight=1):
        key = fold(name) or name or "__gone__"
        key = self.alias.get(key, key)
        a = self.artist_by_key.get(key)
        if a is None:
            a = {"key": key, "names": Counter(), "ids": Counter(), "idx": len(self.artists)}
            self.artists.append(a)
            self.artist_by_key[key] = a
        a["names"][name] += weight
        if cid:
            a["ids"][cid] += weight
        return a["idx"]

    def _build_catalog(self, music_watch, library, plays_by_vid):
        self.artists, self.artist_by_key, self.alias = [], {}, {}
        first_seen = {}
        for w in music_watch:  # başlığı olan ilk kaydı tercih et
            if w["vid"] not in first_seen or (not first_seen[w["vid"]]["title"] and w["title"]):
                first_seen[w["vid"]] = w
        infos = {v: self._vid_info(w, library) for v, w in first_seen.items()}

        # Kanal takma adları: "Şanışer - Eskiler" → "Şanışer"
        known = {fold(a) for i in infos.values() for a in i["artists"][:1] if i["kind"] == "ATV"}
        for i in infos.values():
            name = i["artists"][0]
            if " - " in name:
                left = fold(name.split(" - ", 1)[0])
                if left in known:
                    self.alias[fold(name)] = left
                    i["artists"][0] = name.split(" - ", 1)[0].strip()

        # Şarkıları birleştir
        self.tracks, self.track_by_key, self.vid2track = [], {}, {}
        rank = {"ATV": 0, "OMV": 1, "UGC": 2, "VID": 3}
        order = sorted(infos.values(), key=lambda i: (rank.get(i["kind"], 4), -plays_by_vid[i["vid"]]))
        for i in order:
            prim = i["artists"][0]
            k = ("", i["vid"]) if i["kind"] == "GONE" else (self.alias.get(fold(prim), fold(prim)), title_key(i["title"]) or i["vid"])
            tr = self.track_by_key.get(k)
            w = plays_by_vid[i["vid"]]
            aidx = [self._artist(a, i["artist_ids"][n] if n < len(i["artist_ids"]) else None, w)
                    for n, a in enumerate(i["artists"])]
            if tr is None:
                tr = {"idx": len(self.tracks), "title": i["title"], "artists": list(dict.fromkeys(aidx)),
                      "album": i["album"], "album_id": i["album_id"], "year": i["year"], "img": i["img"],
                      "vid": i["vid"], "dur": i["dur"], "kind": i["kind"], "vids": [], "sp_uri": ""}
                self.tracks.append(tr)
                self.track_by_key[k] = tr
            else:
                for f in ("album", "album_id", "year", "img"):
                    if not tr[f] and i[f]:
                        tr[f] = i[f]
                if not tr["dur"]:
                    tr["dur"] = i["dur"]
            tr["vids"].append(i["vid"])
            self.vid2track[i["vid"]] = tr["idx"]
        log(f"  {len(self.tracks):,} şarkı · {len(self.artists):,} sanatçı "
            f"({len(infos) - len(self.tracks):,} klip/alternatif sürüm birleştirildi)")

    # ------------------------------------------------------------ events
    def _music_events(self, watch):
        """[track, ts_local, src(0=YTM,1=YT,2=Spotify), dinlenen sn]. Dinlenen süre: bir sonraki
        kayda kadar geçen süre ile şarkı süresinin küçüğü (takeout gerçek süreyi vermez)."""
        ev = []
        for n, w in enumerate(watch):
            if not w["music"]:
                continue
            tr = self.tracks[self.vid2track[w["vid"]]]
            dur = tr["dur"] or DEFAULT_DUR
            gap = (watch[n + 1]["t"] - w["t"]).total_seconds() if n + 1 < len(watch) else dur
            listened = int(max(0, min(dur, gap)))
            ev.append([tr["idx"], local_ts(w["t"]), 0 if w["music_app"] else 1, listened])
        return ev

    def _add_spotify(self, spotify, events):
        if not spotify:
            return
        counts = Counter()
        for s in spotify:
            prim = s["artist"] or "?"
            if self.overrides.get(fold(prim)):
                prim = self.overrides[fold(prim)][0]
            k = (self.alias.get(fold(prim), fold(prim)), title_key(s["title"]) or s["uri"] or s["title"])
            tr = self.track_by_key.get(k)
            if tr is None:
                tr = {"idx": len(self.tracks), "title": s["title"], "artists": [self._artist(prim)],
                      "album": s["album"] or None, "album_id": None, "year": None, "img": "", "vid": None,
                      "dur": 0, "kind": "SP", "vids": [], "sp_uri": s["uri"]}
                self.tracks.append(tr)
                self.track_by_key[k] = tr
            else:
                self._artist(prim)
                tr["album"] = tr["album"] or s["album"] or None
                tr["sp_uri"] = tr["sp_uri"] or s["uri"]
            counts[tr["idx"]] += 1
            tr["dur"] = max(tr["dur"], s["ms"] // 1000) if not tr["vid"] else tr["dur"]
            events.append([tr["idx"], local_ts(s["t"]), 2, s["ms"] // 1000])
        events.sort(key=lambda e: e[1])
        if not self.offline:
            need = [self.tracks[i]["sp_uri"] for i, n in counts.items()
                    if n >= 3 and not self.tracks[i]["img"] and not self.tracks[i]["vid"]]
            enrich.fetch_spotify_covers(need, self.c_spcov)
        for tr in self.tracks:
            if tr["kind"] == "SP" and not tr["img"]:
                tr["sp_img"] = self.c_spcov.get(tr["sp_uri"], "")

    def _add_listenbrainz(self, watch, spotify, events):
        """.env'de LB_USER varsa ListenBrainz'deki dinlemeleri ekle. Sadece Takeout/Spotify verisinin
        bittiği andan SONRAKİLER alınır: aynı dinleme iki kez sayılmaz, yeni Takeout gelince onun
        (atlamaları da içeren) kayıtları geçerli olur."""
        user = os.environ.get("LB_USER", "").strip()
        if not user or os.environ.get("ALLWRAP_TEST"):  # --test: gerçek hesabı karıştırma
            return
        log("  ListenBrainz okunuyor...")
        listens = (self.c_lb.get("listens") or []) if self.offline else enrich.fetch_listenbrainz(user, self.c_lb)
        ends = [max(w["t"] for w in watch).timestamp()] if watch else []
        if spotify:
            ends.append(max(x["t"] for x in spotify).timestamp())
        cutoff = max(ends, default=0)
        new = [list(l) for l in listens if l[0] > cutoff + 60 and l[1] and l[2]]
        for l in new:  # bazı oynatıcılar başlığı "Sanatçı - Şarkı" diye gönderiyor
            m = re.match(r"^(.+?)\s+[-–—]\s+(.+)$", l[2])
            if m and fold(m.group(1)) == fold(l[1]):
                l[2] = m.group(2)
        if not new:
            log("  ListenBrainz: Takeout'tan sonra yeni dinleme yok.")
            return

        def parts(l):
            names = [self._canon(a) for a in split_artists(l[1])] or [l[1]]
            if self.overrides:
                names, _ = self._apply_overrides(names, [])
            return names
        if self.use_ytm and not self.offline:
            enrich.search_ytmusic_songs([(l[1], l[2]) for l in new], self.c_lbmatch)
        for l in new:
            names = parts(l)
            prim = names[0]
            k = (self.alias.get(fold(prim), fold(prim)), title_key(l[2]) or l[2])
            tr = self.track_by_key.get(k)
            m = self.c_lbmatch.get(fold(l[1]) + "|" + fold(l[2])) or {}
            if tr is None and m.get("v") in self.vid2track:
                tr = self.tracks[self.vid2track[m["v"]]]
            if tr is None:
                ids = {fold(a[0]): a[1] for a in m.get("a") or []}
                aidx = [self._artist(n, ids.get(fold(n))) for n in names]
                tr = {"idx": len(self.tracks), "title": clean_display_title(l[2]) or l[2], "artists": list(dict.fromkeys(aidx)),
                      "album": (m.get("al") or [None])[0] or l[3] or None, "album_id": (m.get("al") or [None, None])[1],
                      "year": m.get("y"), "img": m.get("img") or "", "vid": m.get("v"),
                      "dur": parse_len(m.get("len")) or l[4] // 1000, "kind": "ATV" if m.get("v") else "LB", "vids": [], "sp_uri": ""}
                self.tracks.append(tr)
                self.track_by_key[k] = tr
                if m.get("v"):
                    self.vid2track[m["v"]] = tr["idx"]
            else:
                for n in names:
                    self._artist(n)
            svc = l[5]
            src = 2 if "spotify" in svc else 0 if ("music.youtube" in svc or "youtube.music" in svc or "youtube music" in svc) \
                else 1 if "youtube" in svc else 0
            dur = tr["dur"] or (l[4] // 1000) or 180
            events.append([tr["idx"], local_ts(datetime.fromtimestamp(l[0], timezone.utc)), src, dur])
        events.sort(key=lambda e: e[1])
        self.lb_count = len(new)
        self.lb_from = local_ts(datetime.fromtimestamp(cutoff + 60, timezone.utc))
        log(f"  ListenBrainz: Takeout'tan sonraki {len(new):,} dinleme eklendi.")

    # ------------------------------------------------------------ images
    def _artist_images(self):
        ids = []
        for a in self.artists:
            a["cid"] = a["ids"].most_common(1)[0][0] if a["ids"] else None
            if a["cid"]:
                ids.append(a["cid"])
        if self.offline:
            return
        if self.key:
            enrich.fetch_channels(ids, self.key, self.c_chan)
        elif self.use_ytm:
            plays = Counter()
            for tr in self.tracks:
                for ai in tr["artists"][:1]:
                    plays[ai] += len(tr["vids"])
            top = [self.artists[i]["cid"] for i, _ in plays.most_common(250) if self.artists[i]["cid"]]
            enrich.fetch_ytmusic_artists(top, self.c_chan)
        # API kanal görselini boş döndürdüyse anahtarsız yoldan (kanal sayfası) bir kez daha dene
        empty = [c for c in dict.fromkeys(ids) if c in self.c_chan and not self.c_chan.get(c)]
        if empty:
            enrich.fetch_channels_keyless(empty, self.c_chanweb)
            self.c_chanweb.save()
        # Kanalı yok ya da kanal görseli boş (kapatılmış/gizli kanal) → YT Music'te adla ara
        if self.use_ytm:
            need = sorted((a for a in self.artists if a["key"] != "__gone__" and not self._img_of(a, search=False)),
                          key=lambda a: -sum(a["names"].values()))[:400]
            enrich.search_ytmusic_artists([a["names"].most_common(1)[0][0] for a in need], self.c_asearch)
            # adla bulunamayanlar: en çok dinlenen şarkısıyla ara (aynı adlı başka sanatçıyı eler)
            best = {}  # sanatçı sırası -> (çalma, şarkı adı)
            for tr in self.tracks:
                for ai in tr["artists"]:
                    if len(tr["vids"]) > best.get(ai, (0, ""))[0]:
                        best[ai] = (len(tr["vids"]), tr["title"])
            idx = {id(a): i for i, a in enumerate(self.artists)}
            pairs = [(a["names"].most_common(1)[0][0], best.get(idx[id(a)], (0, ""))[1])
                     for a in need if not self._img_of(a)]
            enrich.search_ytmusic_artists_by_song([p for p in pairs if p[1]][:200], self.c_asearch)

    _GROUP_SPLIT = re.compile(r"\s+(?:V|ve|x|X|&|\+|feat\.?|ft\.?)\s+|\s*,\s*")

    def _img_of(self, a, search=True, group=True):
        cid = a.get("cid")
        img = (self.c_chan.get(cid, "") or self.c_chanweb.get(cid, "")) if cid else ""
        name = a["names"].most_common(1)[0][0]
        if not img and search:
            img = self.c_asearch.get(fold(name), "") or self.c_asearch.get("s|" + fold(name), "")
        if not img and group:
            # "Farazi V Kayra", "Pit10 + Sansar Salvo" gibi ortak adlar: fotoğrafı olan ilk üye
            parts = [p for p in self._GROUP_SPLIT.split(name) if p.strip()]
            if len(parts) > 1:
                by_name = getattr(self, "_by_fold", None)
                if by_name is None:
                    by_name = self._by_fold = {fold(x["names"].most_common(1)[0][0]): x for x in self.artists}
                for p in parts:
                    m = by_name.get(fold(p))
                    img = (self._img_of(m, search, group=False) if m else "") or self.c_asearch.get(fold(p), "")
                    if img:
                        break
        return img

    # ------------------------------------------------------------ output
    def _serialize(self, events, watch, searches, playlists, extras, spotify):
        # albümler
        albums, album_by_key = [], {}
        track_rows = []
        for tr in self.tracks:
            alb = -1
            if tr["album"]:
                k = tr["album_id"] or (fold(self.artists[tr["artists"][0]]["key"]) + "|" + fold(tr["album"]))
                if k not in album_by_key:
                    album_by_key[k] = len(albums)
                    albums.append([tr["album"], tr["artists"][0], tr["img"] or tr.get("sp_img", ""),
                                   int(tr["year"]) if str(tr["year"] or "").isdigit() else 0])
                alb = album_by_key[k]
                if not albums[alb][2] and tr["img"]:
                    albums[alb][2] = tr["img"]
            year = int(tr["year"]) if str(tr["year"] or "").isdigit() else 0
            track_rows.append([tr["title"], tr["artists"], alb, tr["dur"], tr["vid"] or "",
                               tr["img"] or tr.get("sp_img", ""), year, tr["kind"]])

        # fotoğrafı bulunamayan sanatçı için en çok dinlenen şarkısının sırası (arayüz kapağını gösterir)
        top_track = {}
        for ti, tr in enumerate(self.tracks):
            for ai in tr["artists"]:
                if len(tr["vids"]) > top_track.get(ai, (0, -1))[0]:
                    top_track[ai] = (len(tr["vids"]), ti)
        artist_rows = []
        for n, a in enumerate(self.artists):
            img = self._img_of(a)
            artist_rows.append([a["names"].most_common(1)[0][0], img, a.get("cid") or ""]
                               + ([] if img else [top_track.get(n, (0, -1))[1]]))

        # müzik dışı YouTube
        chans, chan_idx, yt_ev = [], {}, []
        nonmusic = [(n, w) for n, w in enumerate(watch) if not w["music"]]
        for n, w in nonmusic:
            api = self.c_videos.get(w["vid"]) or {}
            cid = api.get("ch") or w["channel_id"] or w["channel"]
            if not cid:
                continue
            if cid not in chan_idx:
                chan_idx[cid] = len(chans)
                chans.append([api.get("cn") or w["channel"] or "?", cid if str(cid).startswith("UC") else "", ""])
            dur = api.get("d") or 0
            gap = (watch[n + 1]["t"] - w["t"]).total_seconds() if n + 1 < len(watch) else 0
            watched = int(max(0, min(dur, gap))) if dur else int(max(0, min(gap, 1800)))
            yt_ev.append([chan_idx[cid], local_ts(w["t"]), api.get("c", 0), watched, 1 if is_short(dur, api.get("t") or w["title"], self.c_shorts.get(w["vid"])) else 0])
        if not self.offline:
            ccount = Counter(e[0] for e in yt_ev)
            top_c = [chans[i][1] for i, _ in ccount.most_common(150) if chans[i][1]]
            if self.key:
                enrich.fetch_channels(top_c, self.key, self.c_chan)
            else:
                enrich.fetch_channels_keyless(top_c, self.c_chan)
        for c in chans:
            c[2] = self.c_chan.get(c[1], "") if c[1] else ""

        flat = [x for e in events for x in e]
        ytflat = [x for e in yt_ev for x in e]
        pls = []
        for p in playlists:
            ids = [self.vid2track.get(v, -1) for v in p["vids"]]
            pls.append([p["name"], p["created"][:10], [i for i in ids if i >= 0], len(ids)])

        data = {
            "v": 2,
            "meta": {
                "generated": datetime.now().strftime("%Y-%m-%d %H:%M"),
                "api": bool(self.c_videos.data), "ytm": self.use_ytm or bool(self.c_ytm.data),
                "spotify": len(spotify), "lb": self.lb_count, "lb_from": self.lb_from, "first_yt": local_ts(watch[0]["t"]) if watch else 0,
            },
            "artists": artist_rows, "albums": albums, "tracks": track_rows, "ev": flat,
            "yt": {"channels": chans, "ev": ytflat},
            "search": [[local_ts(s["t"]), 1 if s["music_app"] else 0, s["q"]] for s in searches],
            "playlists": pls,
            "extras": {"subs": extras["subs"], "comments": [local_ts(t) for t in extras["comments"]]},
        }
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        # önce geçici dosyaya yaz, sonra değiştir: sunucu yazma sırasında yarım dosya servis etmesin
        tmp = OUT_DIR / "data.js.tmp"
        tmp.write_text("window.YTS=" + payload + ";\n", encoding="utf-8")
        os.replace(tmp, OUT_DIR / "data.js")
        # açık uygulamalar bu küçük dosyayı yoklayıp yeni veri gelince kendini yeniler
        (OUT_DIR / "data-ver.json").write_text(json.dumps({"v": data["meta"]["generated"], "t": int(datetime.now().timestamp()), "n": len(events)}), encoding="utf-8")
        log(f"  {'app' if OUT_DIR == APP_DIR else OUT_DIR.name}/data.js yazıldı ({len(payload) / 1e6:.1f} MB) — {len(events):,} müzik dinlemesi,"
            f" {len(yt_ev):,} YouTube izlemesi")
        return data
