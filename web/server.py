#!/usr/bin/env python3
"""allwrap web: bilgi servisi (şarkı/kapak/sanatçı fotoğrafı) + statik site.

Takeout tarayıcıda işlenir; buraya sadece video/kanal kimlikleri, sanatçı adları ve (sanatçı, şarkı) çiftleri gelir —
dinleme zamanları, arama geçmişi ya da kullanıcıyı tanıtan bir şey gelmez ve hiçbiri kaydedilmez/loglanmaz.
Sonuçlar herkes için ortak önbellekte (SQLite) tutulur: aynı şarkıyı ikinci soran beklemez.

    python web/server.py [--port 8800] [--host 127.0.0.1] [--db web-cache.sqlite3] [--static app]

Ortam: YT_API_KEY (isteğe bağlı; varsa video bilgileri ve kanal görselleri resmi API'den, yoksa anahtarsız yoldan).
Üretimde önünde Caddy durur (HTTPS + sıkıştırma), bu süreç sadece 127.0.0.1'i dinler.
"""
import argparse
import json
import os
import re
import sqlite3
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("ALLWRAP_CACHE", str(ROOT / "web" / ".cache-unused"))  # core.util JsonCache yolu; burada kullanılmıyor
from core import enrich  # noqa: E402
from core.util import fold  # noqa: E402

MAX_KEYS = 5000            # tek istekte en çok anahtar
MAX_BODY = 4 << 20         # 4 MB
RETRY_AFTER = 6 * 3600     # bulunamayan (ağ hatası) anahtar en erken ne zaman tekrar denensin
NEW_PER_IP_DAY = 150_000   # bir IP'nin günde kuyruğa ekleyebileceği yeni anahtar (kötüye kullanım sınırı)
FB_PER_IP_DAY = 8          # geri bildirim: bir IP'nin günde gönderebileceği mesaj (IP sadece bellekte sayılır, yazılmaz)
FB_KINDS = ("bug", "idea", "access", "other")
EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$")

VID = re.compile(r"^[A-Za-z0-9_-]{11}$")
CID = re.compile(r"^UC[A-Za-z0-9_-]{22}$")
SPURI = re.compile(r"^spotify:track:[A-Za-z0-9]{22}$")


def _name(x):
    return isinstance(x, str) and 0 < len(x) <= 200


def _pair(x):
    return isinstance(x, list) and len(x) == 2 and _name(x[0]) and isinstance(x[1], str) and len(x[1]) <= 300


# tablo: (anahtar doğrulama, istekten önbellek anahtarı, çekme işlevi)
def _tables(key):
    return {
        "videos": (lambda k: isinstance(k, str) and VID.match(k), lambda k: k,
                   (lambda ks, c: enrich.fetch_videos(ks, key, c)) if key else enrich.fetch_videos_keyless),
        "ytm": (lambda k: isinstance(k, str) and VID.match(k), lambda k: k, enrich.fetch_ytmusic_tracks),
        "chan": (lambda k: isinstance(k, str) and CID.match(k), lambda k: k,
                 (lambda ks, c: enrich.fetch_channels(ks, key, c)) if key else enrich.fetch_ytmusic_artists),
        "chanweb": (lambda k: isinstance(k, str) and CID.match(k), lambda k: k, enrich.fetch_channels_keyless),
        "shorts": (lambda k: isinstance(k, str) and VID.match(k), lambda k: k, enrich.check_shorts),
        "spcov": (lambda k: isinstance(k, str) and SPURI.match(k), lambda k: k, enrich.fetch_spotify_covers),
        "asearch": (_name, fold, enrich.search_ytmusic_artists),
        "asong": (_pair, lambda p: "s|" + fold(p[0]), lambda ps, c: enrich.search_ytmusic_artists_by_song([tuple(p) for p in ps], c)),
        "lbmatch": (_pair, lambda p: fold(p[0]) + "|" + fold(p[1]), lambda ps, c: enrich.search_ytmusic_songs([tuple(p) for p in ps], c)),
    }


# asong sonuçları Python'daki gibi sanatçı aramasıyla aynı önbellekte durur
STORE = {"asong": "asearch"}
SITE = ROOT / "web" / "site"  # arama motorları ve tanıtım sayfaları (yalnız web sürümünde)
SITE_FILES = {"/robots.txt": ("robots.txt", "text/plain; charset=utf-8"), "/sitemap.xml": ("sitemap.xml", "application/xml; charset=utf-8"),
              "/tr/": ("tr.html", "text/html; charset=utf-8"), "/en/": ("en.html", "text/html; charset=utf-8"),
              "/site/site.css": ("site.css", "text/css; charset=utf-8"),
              **{f"/site/{n}-{g}.{e}": (f"{n}-{g}.{e}", f"image/{e}") for n, e in (("og", "png"), ("ekran", "webp")) for g in ("tr", "en")}}
SAMPLE = ROOT / "web" / "sample.json"  # örnek veri (dev/web/ornek_veri.sh ile üretilir)


class SqlCache:
    """core.util.JsonCache ile aynı arayüz (enrich işlevleri bunu bekler), SQLite üstünde, iş parçacığı güvenli."""

    def __init__(self, db, table):
        self.db, self.table = db, table

    def __contains__(self, k):
        return self.db.get(self.table, k) is not None

    def get(self, k, default=None):
        v = self.db.get(self.table, k)
        return default if v is None else v

    def __setitem__(self, k, v):
        self.db.put(self.table, k, v)

    def save(self):
        self.db.commit()


class DB:
    """Tek bağlantı + kilit: enrich işlevleri kendi iş parçacıklarından yazar, hepsi aynı işleme (transaction) düşsün."""

    def __init__(self, path):
        self.lock = threading.RLock()
        self.c = sqlite3.connect(path, timeout=30, check_same_thread=False)
        self.c.execute("PRAGMA journal_mode=WAL")
        self.c.execute("CREATE TABLE IF NOT EXISTS kv (t TEXT, k TEXT, v TEXT, at INTEGER, PRIMARY KEY (t, k)) WITHOUT ROWID")
        self.c.commit()

    def get(self, t, k):
        with self.lock:
            r = self.c.execute("SELECT v FROM kv WHERE t=? AND k=?", (t, k)).fetchone()
        return None if r is None else json.loads(r[0])

    def many(self, t, keys):
        out = {}
        with self.lock:
            for i in range(0, len(keys), 500):
                part = keys[i:i + 500]
                q = f"SELECT k, v FROM kv WHERE t=? AND k IN ({','.join('?' * len(part))})"
                for k, v in self.c.execute(q, (t, *part)):
                    out[k] = json.loads(v)
        return out

    def put(self, t, k, v):
        with self.lock:
            self.c.execute("INSERT OR REPLACE INTO kv VALUES (?,?,?,?)",
                           (t, k, json.dumps(v, ensure_ascii=False, separators=(",", ":")), int(time.time())))

    def commit(self):
        with self.lock:
            self.c.commit()

    def count(self):
        with self.lock:
            return dict(self.c.execute("SELECT t, COUNT(*) FROM kv GROUP BY t").fetchall())


class Queue:
    """Tablo başına bir kuyruk ve bir işçi: eksik anahtarlar partiler hâlinde enrich ile çekilir."""

    def __init__(self, db, name, keyof, fetch, store):
        self.db, self.name, self.keyof, self.fetch = db, name, keyof, fetch
        self.cache = SqlCache(db, store)
        self.pending = {}   # önbellek anahtarı -> istek değeri (sıralı)
        self.tried = {}     # önbellek anahtarı -> son deneme zamanı (bulunamadıysa)
        self.cv = threading.Condition()
        threading.Thread(target=self.run, daemon=True, name=f"q-{name}").start()

    def add(self, items):
        """items: [(önbellek anahtarı, değer)] → kaçı kuyrukta bekliyor"""
        now, waiting = time.time(), 0
        with self.cv:
            for k, v in items:
                if k in self.pending:
                    waiting += 1
                elif now - self.tried.get(k, 0) > RETRY_AFTER:
                    self.pending[k] = v
                    waiting += 1
            if waiting:
                self.cv.notify()
        return waiting

    def run(self):
        while True:
            with self.cv:
                while not self.pending:
                    self.cv.wait()
                batch = list(self.pending.items())[:400]
            try:
                self.fetch([v for _, v in batch], self.cache)
            except Exception as e:  # noqa: BLE001
                print(f"[{self.name}] hata: {type(e).__name__}: {e}", flush=True)
                time.sleep(10)
            self.cache.save()
            now = time.time()
            with self.cv:
                for k, _ in batch:
                    self.pending.pop(k, None)
                    if self.db.get(self.cache.table, k) is None:
                        self.tried[k] = now


class Service:
    def __init__(self, db_path, key):
        self.db = DB(db_path)
        self.key = key
        self.tables = _tables(key)
        self.queues = {n: Queue(self.db, n, kf, fn, STORE.get(n, n)) for n, (_, kf, fn) in self.tables.items()}
        self.quota, self.quota_day = {}, 0
        self.sug = {}  # öneri önbelleği: videoId -> (zaman, yanıt)
        self.fb_path, self.fb_lock, self.fb_count = None, threading.Lock(), {}

    def feedback(self, ip, req):
        """Geri bildirimi dosyaya ekler (JSON satırı). Kaydedilenler: zaman, tür, mesaj, kişinin yazdığı e-posta, dil.
        IP kaydedilmez; sadece günlük sınır için bellekte sayılır. → (kod, yanıt)"""
        kind = req.get("kind") if req.get("kind") in FB_KINDS else "other"
        msg = str(req.get("msg") or "").strip()[:4000]
        email = str(req.get("email") or "").strip()[:254]
        if email and not EMAIL.match(email):
            return 400, {"error": "email"}
        if kind == "access" and not email:
            return 400, {"error": "email"}
        if not msg and kind != "access":
            return 400, {"error": "msg"}
        day = int(time.time() // 86400)
        with self.fb_lock:
            if self.fb_count.get("_day") != day:
                self.fb_count = {"_day": day}
            if self.fb_count.get(ip, 0) >= FB_PER_IP_DAY:
                return 429, {"error": "limit"}
            self.fb_count[ip] = self.fb_count.get(ip, 0) + 1
            n = 1
            if self.fb_path.exists():
                with open(self.fb_path, encoding="utf-8") as f:
                    n = sum(1 for line in f if line.strip()) + 1
            rec = {"no": n, "t": time.strftime("%Y-%m-%d %H:%M:%S"), "kind": kind, "msg": msg, "email": email,
                   "lang": str(req.get("lang") or "")[:5], "status": "open"}
            with open(self.fb_path, "a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        return 200, {"ok": True, "no": n}

    def lookup(self, ip, table, keys):
        if table not in self.tables or not isinstance(keys, list) or len(keys) > MAX_KEYS:
            return None
        valid, keyof, _ = self.tables[table]
        items = [(keyof(k), k) for k in keys if valid(k)]
        found = self.db.many(STORE.get(table, table), list(dict.fromkeys(k for k, _ in items)))
        missing = [(k, v) for k, v in items if k not in found]
        day = int(time.time() // 86400)
        if day != self.quota_day:
            self.quota, self.quota_day = {}, day
        room = NEW_PER_IP_DAY - self.quota.get(ip, 0)
        if len(missing) > room:
            missing = missing[:max(0, room)]
        self.quota[ip] = self.quota.get(ip, 0) + len(missing)
        return {"r": found, "p": self.queues[table].add(missing)}


def make_handler(svc, static):
    class H(SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=str(static), **k)

        def log_message(self, fmt, *args):  # erişim kaydı tutma (gizlilik); hatalar yine yazılır
            pass

        def end_headers(self):
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")  # YouTube gömülü oynatıcı adres bilgisi ister (yoksa hikayede ses çalmaz)
            if getattr(self, "_static", False):  # site dosyaları: tarayıcı her açılışta sorsun (değişmediyse 304, hızlı)
                self.send_header("Cache-Control", "no-cache")
            super().end_headers()

        def _json(self, code, obj):
            body = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _ip(self):
            # Caddy önünde: gerçek istemci X-Forwarded-For'da (sadece yerelden gelen isteklere güven)
            if self.client_address[0] in ("127.0.0.1", "::1"):
                return (self.headers.get("X-Forwarded-For") or "127.0.0.1").split(",")[0].strip()
            return self.client_address[0]

        def do_HEAD(self):  # bağlantı önizleyiciler HEAD ile sorabilir
            if self.path.split("?")[0] in SITE_FILES or self.path in ("/tr", "/en"):
                return self.do_GET()
            return super().do_HEAD()

        def do_GET(self):
            if self.path.startswith("/api/suggest"):
                return self._suggest()
            if self.path == "/api/info":
                return self._json(200, {"key": bool(svc.key), "v": 1})
            if self.path.startswith("/api/"):
                return self._json(404, {"error": "yok"})
            path = self.path.split("?")[0]
            if path in SITE_FILES:
                f, ctype = SITE_FILES[path]
                return self._raw((SITE / f).read_bytes(), ctype)
            if path in ("/tr", "/en"):
                self.send_response(301)
                self.send_header("Location", path + "/")
                self.send_header("Content-Length", "0")
                return self.end_headers()
            if path == "/data.js":  # web sürümü: veri yok, arayüz web modunda açılır (veri tarayıcıda/Drive'da)
                return self._raw(b"window.ALLWRAP_WEB=1;\n", "text/javascript; charset=utf-8")
            if path == "/sample.json" and SAMPLE.exists():
                return self._raw(SAMPLE.read_bytes(), "application/json; charset=utf-8", "public, max-age=3600")
            if path in ("/data-ver.json", "/img"):
                return self._json(404, {"error": "yok"})
            self._static = True
            return super().do_GET()

        def _raw(self, body, ctype, cache="no-cache"):
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _suggest(self):
            """YouTube Music radyosu (ilgili şarkılar) — 'Bi dinle' kartı. Gelen tek şey bir şarkı kimliği; süzme tarayıcıda."""
            import urllib.parse
            vid = (urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("v") or [""])[0]
            if not VID.match(vid):
                return self._json(400, {"error": "Geçersiz video"})
            hit = svc.sug.get(vid)
            if not hit or time.time() - hit[0] > 6 * 3600:
                try:
                    from ytmusicapi import YTMusic
                    w = YTMusic().get_watch_playlist(videoId=vid, limit=40)
                except Exception as e:  # noqa: BLE001
                    return self._json(503, {"error": f"Öneri alınamadı: {type(e).__name__}"})
                out = []
                for t in w.get("tracks") or []:
                    v = t.get("videoId")
                    if not v or v == vid:
                        continue
                    th = (t.get("thumbnail") or [{}])[-1].get("url", "")
                    out.append({"vid": v, "title": t.get("title") or "",
                                "artists": [a.get("name") for a in t.get("artists") or [] if a.get("name")],
                                "img": re.sub(r"=w\d+-h\d+.*$", "", th) if "googleusercontent" in th else th, "len": t.get("length") or ""})
                hit = svc.sug[vid] = (time.time(), {"tracks": out})
                if len(svc.sug) > 2000:
                    svc.sug.pop(next(iter(svc.sug)))
            return self._json(200, hit[1])

        def do_POST(self):
            if self.path not in ("/api/lookup", "/api/feedback"):
                return self._json(404, {"error": "yok"})
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0 or n > MAX_BODY:
                return self._json(413, {"error": "çok büyük"})
            if self.path == "/api/feedback":
                try:
                    req = json.loads(self.rfile.read(n))
                    assert isinstance(req, dict)
                except (ValueError, AssertionError):
                    return self._json(400, {"error": "geçersiz istek"})
                return self._json(*svc.feedback(self._ip(), req))
            try:
                req = json.loads(self.rfile.read(n))
                res = svc.lookup(self._ip(), req.get("t"), req.get("k"))
            except (ValueError, AttributeError):
                res = None
            if res is None:
                return self._json(400, {"error": "geçersiz istek"})
            return self._json(200, res)

    return H


class Server(ThreadingHTTPServer):
    # Varsayılan 5: bir sayfa açılışı 20'den çok dosyayı birden ister, sıra dolunca bağlantı düşer ve sayfa yarım açılır
    request_queue_size = 256


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8800)
    ap.add_argument("--db", default=str(ROOT / "web" / "cache.sqlite3"))
    ap.add_argument("--static", default=str(ROOT / "app"))
    ap.add_argument("--feedback", help="geri bildirim dosyası (varsayılan: veritabanının yanında feedback.jsonl)")
    ap.add_argument("--seed-from", help="mevcut cache/ klasöründeki JSON önbellekleri veritabanına aktar")
    a = ap.parse_args()
    svc = Service(a.db, os.environ.get("YT_API_KEY", "").strip() or None)
    svc.fb_path = Path(a.feedback) if a.feedback else Path(a.db).resolve().parent / "feedback.jsonl"
    if a.seed_from:
        names = {"yt_videos.json": "videos", "ytm_tracks.json": "ytm", "channels.json": "chan",
                 "channels_web.json": "chanweb", "artist_search.json": "asearch", "spotify_covers.json": "spcov",
                 "shorts.json": "shorts", "listenbrainz_match.json": "lbmatch"}
        for f, t in names.items():
            p = Path(a.seed_from) / f
            if p.exists():
                d = json.loads(p.read_text(encoding="utf-8"))
                for k, v in d.items():
                    svc.db.put(t, k, v)
                svc.db.commit()
                print(f"  {f}: {len(d):,}")
    print(f"allwrap bilgi servisi: http://{a.host}:{a.port}  önbellek: {svc.db.count()}  API anahtarı: {'var' if svc.key else 'yok'}",
          flush=True)
    Server((a.host, a.port), make_handler(svc, Path(a.static))).serve_forever()


if __name__ == "__main__":
    main()
