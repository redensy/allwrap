"""Dış kaynaklardan bilgi çekme (hepsi önbellekli, tekrar çalıştırmada sadece yeniler istenir).

- YouTube Data API v3  : süre, kategori (Müzik=10), kanal, yayın tarihi   (API anahtarı gerekir)
- ytmusicapi           : albüm, yıl, gerçek sanatçı listesi, kare albüm kapağı (anahtar gerekmez)
- Kanal/sanatçı görselleri: API varsa channels.list, yoksa ytmusicapi.get_artist
- Spotify oEmbed       : Spotify'a özel şarkıların kapakları
- ListenBrainz         : Takeout'tan sonraki anlık dinlemeler (Pano Scrobbler / Web Scrobbler ile gönderilen)
"""
import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

from .util import JsonCache, fold, log, progress

UA = {"User-Agent": "ytstats/2.0"}


class QuotaExceeded(Exception):
    pass


def _get_json(url, retries=3):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "ignore")
            if e.code == 403 and ("quota" in body.lower() or "rateLimit" in body):
                raise QuotaExceeded(body[:200])
            if e.code in (400, 403):
                raise RuntimeError(f"API hatası {e.code}: {body[:300]}")
            if i == retries - 1:
                raise
        except (urllib.error.URLError, TimeoutError):
            if i == retries - 1:
                raise
        except json.JSONDecodeError:
            # ListenBrainz ara sıra "tarayıcı doğrulanıyor" HTML sayfası döndürüyor: biraz bekleyip tekrar dene
            if i == retries - 1:
                raise
            time.sleep(4)
        time.sleep(1.5 * (i + 1))


def parse_iso_duration(s):
    m = re.match(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", s or "")
    if not m:
        return 0
    d, h, mi, se = [int(x) if x else 0 for x in m.groups()]
    return d * 86400 + h * 3600 + mi * 60 + se


def check_api_key(key):
    try:
        _get_json(f"https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key={key}", retries=1)
        return True
    except QuotaExceeded:
        log("  ! API kotası bugünlük dolmuş; anahtar geçerli, önbellekle devam ediliyor.")
        return True
    except RuntimeError as e:  # 400/403: anahtar gerçekten geçersiz
        log(f"  ! API anahtarı çalışmadı: {e}")
        return False
    except Exception as e:  # noqa: BLE001  ağ hatası: anahtarı silme
        log(f"  ! API'ye ulaşılamadı ({type(e).__name__}); anahtar korunuyor.")
        return True


# ---------------------------------------------------------------- YouTube Data API
def fetch_videos(vids, key, cache: JsonCache):
    """cache[vid] = {d: süre sn, c: kategori, ch: kanal id, cn: kanal adı, t: başlık, p: yayın tarihi} | {x:1}"""
    missing = [v for v in vids if v not in cache]
    if not missing:
        return
    log(f"  YouTube API: {len(missing):,} video sorgulanacak ({(len(missing) + 49) // 50} istek, ~{(len(missing) + 49) // 50} kota birimi)")
    fields = "items(id,snippet(title,channelId,channelTitle,categoryId,publishedAt),contentDetails(duration))"
    batches = [missing[i:i + 50] for i in range(0, len(missing), 50)]
    lock = threading.Lock()
    done = 0

    def work(batch):
        url = ("https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails"
               f"&id={','.join(batch)}&fields={urllib.parse.quote(fields)}&key={key}")
        data = _get_json(url)
        found = {}
        for it in data.get("items", []):
            sn = it.get("snippet", {})
            found[it["id"]] = {
                "d": parse_iso_duration(it.get("contentDetails", {}).get("duration")),
                "c": int(sn.get("categoryId") or 0), "ch": sn.get("channelId"), "cn": sn.get("channelTitle"),
                "t": sn.get("title"), "p": (sn.get("publishedAt") or "")[:10],
            }
        return batch, found

    with ThreadPoolExecutor(6) as ex:
        futs = [ex.submit(work, b) for b in batches]
        try:
            failed = 0
            for f in as_completed(futs):
                try:
                    batch, found = f.result()
                except QuotaExceeded:
                    raise
                except Exception:  # noqa: BLE001  ağ hatası: bu partiyi önbelleğe yazma, sonraki çalıştırmada tekrar denenir
                    failed += 1
                    continue
                with lock:
                    for v in batch:
                        cache[v] = found.get(v, {"x": 1})
                    done += 1
                    progress("YouTube API", done, len(batches))
            if failed:
                log(f"\n  ! {failed} parti ağ hatası yüzünden alınamadı; bir sonraki çalıştırmada tekrar denenecek.")
        except QuotaExceeded:
            for f in futs:
                f.cancel()
            log("\n  ! Günlük API kotası doldu. Şimdiye kadar çekilenler kaydedildi; yarın tekrar çalıştırınca kaldığı yerden devam eder.")
        finally:
            cache.save()


def fetch_channels(ids, key, cache: JsonCache):
    """cache[channel_id] = avatar url | '' """
    missing = [c for c in ids if c and c not in cache]
    if not missing:
        return
    batches = [missing[i:i + 50] for i in range(0, len(missing), 50)]
    for n, b in enumerate(batches, 1):
        try:
            data = _get_json(f"https://www.googleapis.com/youtube/v3/channels?part=snippet&id={','.join(b)}"
                             f"&fields=items(id,snippet(thumbnails))&key={key}")
        except QuotaExceeded:
            log("\n  ! API kotası doldu (kanal görselleri).")
            break
        except Exception as e:  # noqa: BLE001  ağ hatası: kalanları sonraki çalıştırmaya bırak
            log(f"\n  ! Kanal görselleri alınamadı ({type(e).__name__}); sonraki çalıştırmada tekrar denenecek.")
            break
        got = {}
        for it in data.get("items", []):
            th = it["snippet"]["thumbnails"]
            url = (th.get("high") or th.get("medium") or th.get("default") or {}).get("url", "")
            got[it["id"]] = re.sub(r"=s\d+.*$", "", url)
        for c in b:
            cache[c] = got.get(c, "")
        progress("Kanal görselleri", n, len(batches))
    cache.save()


# ---------------------------------------------------------------- anahtarsız (YouTube'un kendi sitesinin kullandığı arayüz)
# Resmi API'nin yerine: anahtar gerekmez ama video başına bir istek yapılır (API 50'yi tek istekte alır).
# Resmi değil: YouTube değiştirirse bozulabilir; bu yüzden anahtar girilmişse her zaman resmi API kullanılır.
_IT_CLIENT = {"clientName": "WEB", "clientVersion": "2.20241201.00.00", "hl": "en", "gl": "US"}
_CATEGORIES = {"Film & Animation": 1, "Autos & Vehicles": 2, "Music": 10, "Pets & Animals": 15, "Sports": 17,
               "Travel & Events": 19, "Gaming": 20, "People & Blogs": 22, "Comedy": 23, "Entertainment": 24,
               "News & Politics": 25, "Howto & Style": 26, "Education": 27, "Science & Technology": 28,
               "Nonprofits & Activism": 29}


class Throttled(Exception):
    pass


def _innertube(endpoint, body):
    req = urllib.request.Request(f"https://www.youtube.com/youtubei/v1/{endpoint}?prettyPrint=false",
                                 data=json.dumps({"context": {"client": _IT_CLIENT}, **body}).encode(),
                                 headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0", "Accept-Language": "en"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code == 429:
            raise Throttled() from e
        raise


def _parallel(items, work, cache, label, workers):
    """work(x) → değer | None (geçici hata: önbelleğe yazma). 429 gelirse durur, kalanlar sonraki çalıştırmaya."""
    stop = threading.Event()

    def guarded(x):
        if stop.is_set():
            return x, None
        try:
            return x, work(x)
        except Throttled:
            stop.set()
        except Exception:  # noqa: BLE001  ağ hatası: sonraki çalıştırmada tekrar
            pass
        return x, None

    done = 0
    with ThreadPoolExecutor(workers) as ex:
        for f in as_completed([ex.submit(guarded, x) for x in items]):
            x, res = f.result()
            if res is not None:
                cache[x] = res
            done += 1
            if done % 100 == 0 or done == len(items):
                progress(label, done, len(items))
    cache.save()
    if stop.is_set():
        log(f"\n  ! YouTube istekleri yavaşlatmamızı istedi; kalan {label.lower()} sonraki işlemede alınacak.")


def fetch_videos_keyless(vids, cache: JsonCache, workers=12):
    """fetch_videos ile aynı önbellek biçimi, anahtarsız."""
    missing = [v for v in dict.fromkeys(vids) if v not in cache]
    if not missing:
        return
    log(f"  YouTube (anahtarsız): {len(missing):,} video sorgulanacak — ilk sefer uzun sürebilir"
        f" (~{max(1, len(missing) // 900)} dk), sonra önbellekten. API anahtarı girersen çok daha hızlı.")

    def work(v):
        d = _innertube("player", {"videoId": v})
        vd = d.get("videoDetails") or {}
        mf = (d.get("microformat") or {}).get("playerMicroformatRenderer") or {}
        if not vd and not mf:  # silinmiş / gizli video
            st = (d.get("playabilityStatus") or {}).get("status")
            return {"x": 1} if st in ("ERROR", "LOGIN_REQUIRED") else None
        return {"d": int(vd.get("lengthSeconds") or mf.get("lengthSeconds") or 0),
                "c": _CATEGORIES.get(mf.get("category") or "", 0), "ch": vd.get("channelId") or mf.get("externalChannelId"),
                "cn": vd.get("author") or mf.get("ownerChannelName"), "t": vd.get("title") or "",
                "p": (mf.get("publishDate") or "")[:10]}

    _parallel(missing, work, cache, "Video bilgileri", workers)


def fetch_channels_keyless(ids, cache: JsonCache, workers=8):
    """fetch_channels ile aynı önbellek biçimi (kanal fotoğrafı), anahtarsız."""
    missing = [c for c in dict.fromkeys(ids) if c and c not in cache]
    if not missing:
        return

    def work(c):
        d = _innertube("browse", {"browseId": c})
        m = (d.get("metadata") or {}).get("channelMetadataRenderer") or {}
        url = (((m.get("avatar") or {}).get("thumbnails") or [{}])[0]).get("url", "")
        return re.sub(r"=s\d+.*$", "", url)

    _parallel(missing, work, cache, "Kanal görselleri", workers)


# ---------------------------------------------------------------- ytmusicapi
def ytmusic_available():
    try:
        import ytmusicapi  # noqa: F401
        return True
    except ImportError:
        return False


def _strip_size(url):
    return re.sub(r"=w\d+-h\d+.*$", "", url or "")


def fetch_ytmusic_tracks(vids, cache: JsonCache, workers=8):
    """cache[vid] = {t, a:[[ad,id]], al:[ad,id]|None, y, img, len, vt} | {x:1}"""
    from ytmusicapi import YTMusic

    missing = [v for v in vids if v not in cache]
    if not missing:
        return
    log(f"  YouTube Music: {len(missing):,} şarkının albüm/kapak bilgisi çekiliyor (ilk sefer biraz sürer)...")
    tl = threading.local()

    def work(v):
        if not hasattr(tl, "y"):
            tl.y = YTMusic()
        for attempt in range(3):
            try:
                tracks = tl.y.get_watch_playlist(videoId=v, limit=1).get("tracks") or []
                break
            except Exception as e:  # noqa: BLE001
                if "No content returned" in str(e) or "private playlist" in str(e):
                    return v, {"x": 1}  # video kaldırılmış
                if attempt == 2:
                    return v, None
                time.sleep(2 * (attempt + 1))
        tr = next((t for t in tracks if t.get("videoId") == v), None)
        if not tr:
            return v, {"x": 1}
        al = tr.get("album")
        thumbs = tr.get("thumbnail") or []
        img = thumbs[-1]["url"] if thumbs else ""
        return v, {
            "t": tr.get("title"),
            "a": [[a.get("name"), a.get("id")] for a in (tr.get("artists") or []) if a.get("name")],
            "al": [al.get("name"), al.get("id")] if al else None,
            "y": tr.get("year"),
            "img": _strip_size(img) if "googleusercontent" in img else "",
            "len": tr.get("length"),
            "vt": (tr.get("videoType") or "").replace("MUSIC_VIDEO_TYPE_", ""),
        }

    done = 0
    try:
        with ThreadPoolExecutor(workers) as ex:
            for f in as_completed([ex.submit(work, v) for v in missing]):
                v, res = f.result()
                if res is not None:
                    cache[v] = res
                done += 1
                if done % 25 == 0 or done == len(missing):
                    progress("YT Music", done, len(missing))
    except KeyboardInterrupt:
        log("\n  Durduruldu, ilerleme kaydedildi.")
        cache.save()
        raise
    cache.save()


def fetch_ytmusic_artists(ids, cache: JsonCache, workers=6):
    from ytmusicapi import YTMusic

    missing = [i for i in ids if i and i not in cache]
    if not missing:
        return
    tl = threading.local()

    def work(i):
        if not hasattr(tl, "y"):
            tl.y = YTMusic()
        try:
            th = tl.y.get_artist(i).get("thumbnails") or []
            return i, re.sub(r"=w\d+-h\d+.*$", "", th[-1]["url"]) if th else ""
        except Exception:  # noqa: BLE001
            return i, ""

    done = 0
    with ThreadPoolExecutor(workers) as ex:
        for f in as_completed([ex.submit(work, i) for i in missing]):
            i, url = f.result()
            cache[i] = url
            done += 1
            if done % 10 == 0 or done == len(missing):
                progress("Sanatçı görselleri", done, len(missing))
    cache.save()


# ---------------------------------------------------------------- Spotify oEmbed
def fetch_spotify_covers(uris, cache: JsonCache, workers=6):
    missing = [u for u in uris if u and u not in cache]
    if not missing:
        return

    def work(u):
        tid = u.split(":")[-1]
        try:
            d = _get_json(f"https://open.spotify.com/oembed?url=https://open.spotify.com/track/{tid}", retries=2)
            return u, d.get("thumbnail_url", "")
        except Exception:  # noqa: BLE001
            return u, ""

    done = 0
    with ThreadPoolExecutor(workers) as ex:
        for f in as_completed([ex.submit(work, u) for u in missing]):
            u, url = f.result()
            cache[u] = url
            done += 1
            if done % 20 == 0 or done == len(missing):
                progress("Spotify kapakları", done, len(missing))
    cache.save()


def search_ytmusic_artists(names, cache: JsonCache, workers=6):
    """Kanalı olmayan / kanal görseli boş gelen sanatçılar için YT Music'te ada göre ara.
    Sadece adı birebir (fold) eşleşen sonucu kabul eder: yanlış kişinin fotoğrafı hiç yoktan kötü.
    cache[fold(name)] = avatar url | '' """
    from ytmusicapi import YTMusic

    missing = list(dict.fromkeys(n for n in names if n and fold(n) and fold(n) not in cache))
    if not missing:
        return
    tl = threading.local()

    def work(name):
        if not hasattr(tl, "y"):
            tl.y = YTMusic()
        try:
            for r in tl.y.search(name, filter="artists", limit=5)[:5]:
                url = (r.get("thumbnails") or [{}])[-1].get("url", "")
                if fold(r.get("artist") or "") == fold(name) and "googleusercontent" in url:
                    return name, re.sub(r"=w\d+-h\d+.*$", "", url)
            return name, ""
        except Exception:  # noqa: BLE001
            return name, None  # ağ hatası: önbelleğe yazma, sonra tekrar dene

    done = 0
    with ThreadPoolExecutor(workers) as ex:
        for f in as_completed([ex.submit(work, n) for n in missing]):
            name, url = f.result()
            if url is not None:
                cache[fold(name)] = url
            done += 1
            if done % 10 == 0 or done == len(missing):
                progress("Sanatçı arama", done, len(missing))
    cache.save()


def search_ytmusic_artists_by_song(pairs, cache: JsonCache, workers=6):
    """Ada göre arama tutmayan sanatçılar için "ad + en çok dinlenen şarkı" ile şarkı ara; şarkının
    sanatçı listesinde adı birebir eşleşen ve sanatçı sayfası olan varsa onun fotoğrafını al. Şarkı
    adı aynı adlı başka sanatçıları eler. pairs = [(ad, şarkı), ...]; cache["s|"+fold(ad)] = url | '' """
    from ytmusicapi import YTMusic

    missing = list({fold(n): (n, t) for n, t in pairs if n and fold(n) and "s|" + fold(n) not in cache}.values())
    if not missing:
        return
    tl = threading.local()

    def work(nt):
        name, title = nt
        if not hasattr(tl, "y"):
            tl.y = YTMusic()
        try:
            fn, ft = fold(name), fold(title)
            for r in tl.y.search(f"{name} {title}", filter="songs", limit=5)[:5]:
                same_song = ft and (ft in fold(r.get("title") or "") or fold(r.get("title") or "") in ft)
                for a in r.get("artists") or []:
                    an = fold(a.get("name") or "")
                    # ad birebir; ya da şarkı da tutuyorsa ad başı ("Dramelodi" → "Dramelodi Project")
                    if a.get("id") and (an == fn or (same_song and an.startswith(fn + " "))):
                        th = tl.y.get_artist(a["id"]).get("thumbnails") or []
                        return name, _strip_size(th[-1]["url"]) if th else ""
            return name, ""
        except Exception:  # noqa: BLE001
            return name, None  # ağ hatası: önbelleğe yazma

    done = 0
    with ThreadPoolExecutor(workers) as ex:
        for f in as_completed([ex.submit(work, nt) for nt in missing]):
            name, url = f.result()
            if url is not None:
                cache["s|" + fold(name)] = url
            done += 1
            if done % 10 == 0 or done == len(missing):
                progress("Sanatçı arama (şarkıyla)", done, len(missing))
    cache.save()


# ---------------------------------------------------------------- ListenBrainz
def fetch_listenbrainz(user, cache: JsonCache):
    """Kullanıcının herkese açık dinlemelerini çeker; önbellekte olanlardan sonrakileri ister.
    cache["listens"] = [[ts, sanatçı, şarkı, albüm, süre_ms, kaynak], ...]"""
    if cache.get("user") != user:  # kullanıcı adı değiştiyse baştan al
        cache["user"], cache["listens"] = user, []
    listens = cache.get("listens") or []
    newest = max((l[0] for l in listens), default=0)
    got, max_ts = [], int(time.time()) + 60
    base = f"https://api.listenbrainz.org/1/user/{urllib.parse.quote(user)}/listens?count=1000"
    try:
        while True:
            data = _get_json(f"{base}&max_ts={max_ts}&min_ts={newest}")
            batch = (data.get("payload") or {}).get("listens") or []
            for it in batch:
                md = it.get("track_metadata") or {}
                ai = md.get("additional_info") or {}
                svc = " ".join(str(ai.get(k) or "") for k in ("music_service", "origin_url", "media_player",
                                                              "submission_client", "music_service_name")).lower()
                got.append([int(it["listened_at"]), md.get("artist_name") or "", md.get("track_name") or "",
                            md.get("release_name") or "", int(ai.get("duration_ms") or (ai.get("duration") or 0) * 1000), svc])
            progress("ListenBrainz", len(got), len(got))
            if len(batch) < 1000:
                break
            max_ts = min(int(it["listened_at"]) for it in batch)
            time.sleep(0.5)  # nazik ol: ListenBrainz hız sınırı
    except json.JSONDecodeError:
        # API JSON yerine HTML döndü: ListenBrainz geçici bot koruması ("Verifying your browser") açmış
        log("\n  ! ListenBrainz şu an bot koruması nedeniyle veri vermiyor (geçici olmalı); "
            "önbellekteki dinlemelerle devam, sonraki çalıştırmada tekrar denenecek.")
    except Exception as e:  # noqa: BLE001
        log(f"\n  ! ListenBrainz'e ulaşılamadı ({type(e).__name__}); önbellekteki dinlemelerle devam.")
    if got:
        seen = {(l[0], l[2]) for l in listens}
        listens += [g for g in got if (g[0], g[2]) not in seen]
        listens.sort(key=lambda l: l[0])
        cache["listens"] = listens
        cache.save()
        log(f"\n  ListenBrainz: {len(got):,} yeni dinleme")
    return listens


def search_ytmusic_songs(queries, cache: JsonCache, workers=6):
    """(sanatçı, şarkı) → YT Music'teki şarkı: video id, albüm, kapak, sanatçı kimlikleri.
    cache["fold(sanatçı)|fold(şarkı)"] = {v, t, a:[[ad, id]], al:[ad, id], img, len, y} | {x:1}"""
    from ytmusicapi import YTMusic

    def ck(a, t):
        return fold(a) + "|" + fold(t)
    missing = list({ck(a, t): (a, t) for a, t in queries if ck(a, t) not in cache}.values())
    if not missing:
        return
    tl = threading.local()

    def work(q):
        a, t = q
        if not hasattr(tl, "y"):
            tl.y = YTMusic()
        try:
            ft, fa = fold(t), fold(a)
            for r in tl.y.search(f"{a} {t}", filter="songs", limit=5)[:5]:
                rt = fold(r.get("title") or "")
                ra = [x for x in r.get("artists") or [] if x.get("name")]
                if not rt or not (rt.startswith(ft[:12]) or ft.startswith(rt[:12])):
                    continue
                if not any(fold(x["name"]) and (fold(x["name"]) in fa or fa.startswith(fold(x["name"]))) for x in ra):
                    continue
                th = r.get("thumbnails") or []
                al = r.get("album") or {}
                return q, {"v": r.get("videoId"), "t": r.get("title"), "a": [[x["name"], x.get("id")] for x in ra],
                           "al": [al.get("name"), al.get("id")] if al.get("name") else None,
                           "img": re.sub(r"=w\d+-h\d+.*$", "", th[-1]["url"]) if th else "",
                           "len": r.get("duration") or "", "y": r.get("year")}
            return q, {"x": 1}
        except Exception:  # noqa: BLE001
            return q, None

    done = 0
    with ThreadPoolExecutor(workers) as ex:
        for f in as_completed([ex.submit(work, q) for q in missing]):
            q, res = f.result()
            if res is not None:
                cache[ck(*q)] = res
            done += 1
            if done % 10 == 0 or done == len(missing):
                progress("ListenBrainz şarkı eşleştirme", done, len(missing))
    cache.save()


# ---------------------------------------------------------------- Shorts
class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def check_shorts(vids, cache: JsonCache, workers=8):
    """youtube.com/shorts/ID: Shorts ise 200 döner, normal videoysa /watch'a yönlendirir (303).
    Takeout ve API Shorts'u işaretlemediği için tek güvenilir yol bu. cache[vid] = 1 (Shorts) | 0"""
    missing = [v for v in dict.fromkeys(vids) if v not in cache]
    if not missing:
        return
    log(f"  Shorts kontrolü: {len(missing):,} video (bir kerelik, sonra önbellekten)")
    opener = urllib.request.build_opener(_NoRedirect)
    stop = threading.Event()

    def work(v):
        if stop.is_set():
            return v, None
        req = urllib.request.Request(f"https://www.youtube.com/shorts/{v}", method="HEAD",
                                     headers={"User-Agent": "Mozilla/5.0"})
        try:
            with opener.open(req, timeout=15) as r:
                return v, 1 if r.status == 200 else 0
        except urllib.error.HTTPError as e:
            if e.code in (301, 302, 303, 307, 308):
                return v, 0
            if e.code == 429:
                stop.set()
            return v, None
        except Exception:  # noqa: BLE001
            return v, None

    done = 0
    with ThreadPoolExecutor(workers) as ex:
        for f in as_completed([ex.submit(work, v) for v in missing]):
            v, res = f.result()
            if res is not None:
                cache[v] = res
            done += 1
            if done % 200 == 0 or done == len(missing):
                progress("Shorts kontrolü", done, len(missing))
    if stop.is_set():
        log("\n  ! YouTube istekleri yavaşlatmamızı istedi; kalan videolar sonraki çalıştırmada kontrol edilecek.")
    cache.save()
