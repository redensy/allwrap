#!/usr/bin/env python3
"""ytstats — YouTube Music / YouTube / Spotify dinleme geçmişinden kişisel yıl özeti (allwrap).

Kullanım:
    python build.py              # veriyi işle, uygulamayı tarayıcıda aç
    python build.py --no-lan     # sadece bu bilgisayardan (varsayılan: telefondan da açılır)
    python build.py --serve      # sadece sunucuyu başlat (veriyi tekrar işlemeden)
    python build.py --offline    # internete hiç çıkma, sadece önbelleği kullan
    python build.py --no-serve   # sadece app/data.js üret
"""
import argparse
import sys as _s

# Terminalsiz exe (Windows, tray modu): stdout/stderr yok → veri klasöründeki allwrap.log'a yaz (Belgeler\allwrap).
# Arka plan işleri aynı exe'nin kopyası ama çıktıları boruya bağlı, onlar buraya girmez.
if _s.stdout is None or _s.stderr is None:
    from core.paths import user_root as _ur
    _log = open(_ur() / "allwrap.log", "w", encoding="utf-8", buffering=1)
    _s.stdout = _s.stdout or _log
    _s.stderr = _s.stderr or _log

# Windows konsolu / yönlendirilmiş çıktı UTF-8 olmayabilir (cp1252, cp857): ▶ ve Türkçe karakterler çökertmesin
for _st in (_s.stdout, _s.stderr):
    try:
        _st.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass
import os as _os
import sys as _sys
from pathlib import Path as _P

# --test: dev/sample'daki küçük anonim örnek veriyle çalış, çıktıyı dev/test-out'a yaz (gerçek data.js'e dokunmaz).
# core içe aktarılmadan önce ayarlanmalı: klasörler orada belirleniyor. Arka plan işleri bu ortamı devralır.
if "--test" in _sys.argv:
    _d = _P(__file__).resolve().parent / "dev"
    _os.environ.setdefault("ALLWRAP_DATA", str(_d / "sample"))   # repodaki anonim örnek (~10 bin kayıt, dev/sample/ornek_uret.py)
    _os.environ.setdefault("ALLWRAP_OUT", str(_d / "test-out"))
    _os.environ["ALLWRAP_TEST"] = "1"  # ListenBrainz'e çıkma: sonuç her seferinde aynı ve hızlı olsun
import http.server
import os
import re
import socket
import tempfile
import subprocess
import shutil
import socketserver
import sys
import webbrowser
from functools import partial
from pathlib import Path

from core import enrich
from core.model import Builder
from core.export import export_html, package
from core.sources import extract_zips
from core.util import APP_DIR, CACHE_DIR, FROZEN, OUT_DIR, ROOT, load_env, log, save_env_value


def get_api_key(offline):
    """.env'deki YouTube API anahtarı (yoksa None: anahtarsız mod). Artık hiç sorulmuyor; sitedeki Gelişmiş'ten girilir."""
    load_env()
    key = os.environ.get("YT_API_KEY", "").strip()
    if not key or key == "BURAYA_ANAHTARINI_YAPISTIR":
        return None
    if offline or enrich.check_api_key(key):
        return key
    log("  ! .env'deki API anahtarı çalışmadı; anahtarsız devam ediliyor.")
    return None


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


class Console:
    """Sunucunun tüm çıktısının (stdout + stderr) son 2000 satırı: sitedeki salt okunur konsol için.
    Komut çalıştırmaz, sadece gösterir."""
    import threading as _th
    lock = _th.Lock()
    lines = []   # [id, unix zamanı, akış ("out"/"err"), metin]
    next_id = 1

    @classmethod
    def add(cls, text, stream="out"):
        import time
        with cls.lock:
            cls.lines.append([cls.next_id, round(time.time(), 2), stream, text])
            cls.next_id += 1
            if len(cls.lines) > 2000:
                del cls.lines[:-2000]

    @classmethod
    def since(cls, n):
        with cls.lock:
            return [l for l in cls.lines if l[0] > n], cls.next_id - 1

    class Tee:
        """sys.stdout/stderr yerine: yazılanı hem terminale hem konsola satır satır iletir."""
        def __init__(self, real, stream):
            self.real, self.stream, self.buf = real, stream, ""

        def write(self, s):
            self.real.write(s)
            self.buf += s.replace("\r", "\n")
            *done, self.buf = self.buf.split("\n")
            for line in done:
                if line.strip():
                    Console.add(line.rstrip(), self.stream)
            return len(s)

        def flush(self):
            self.real.flush()

        def isatty(self):
            return False  # ilerleme çubukları satır satır yazılsın

        def __getattr__(self, k):
            return getattr(self.real, k)


class Job:
    """Veri işlemeyi (build.py --no-serve) ayrı süreçte çalıştırır; çıktısını satır satır okuyup
    sitenin göstereceği duruma çevirir. Aynı anda tek iş çalışır."""
    import threading as _th
    lock = _th.Lock()
    proc = None
    lines = []          # son çıktı satırları
    step = ""           # "[2/5] Video bilgileri..." gibi
    prog = None         # {"label", "done", "total"}
    ok = None           # son işin sonucu (None = hiç çalışmadı / sürüyor)
    started = 0
    finished = 0
    again = False       # iş sürerken yeni istek geldiyse bitince bir kez daha çalıştır
    phases = []         # [("preview"|"full", komut)]
    phase = ""

    @classmethod
    def running(cls):
        return cls.started > cls.finished  # aşamalar arasında da "çalışıyor" say

    @staticmethod
    def need_preview():
        """Ön izleme (internetsiz hızlı geçiş) gerekli mi: henüz rapor yok ya da data/'ya yeni dosya gelmiş."""
        from core.util import DATA_DIR
        out = OUT_DIR / "data.js"
        if not out.exists():
            return True
        t = out.stat().st_mtime
        return any(p.stat().st_mtime > t for p in DATA_DIR.rglob("*")
                   if p.is_file() and p.suffix.lower() in UPLOAD_EXT) if DATA_DIR.exists() else False

    @classmethod
    def start(cls):
        import threading
        import time
        with cls.lock:
            if cls.running():
                cls.again = True
                return False
            cls.lines, cls.step, cls.prog, cls.ok = [], "Başlatılıyor...", None, None
            cls.started, cls.finished, cls.again = time.time(), 0, False
            base = [sys.executable, "--no-serve"] if FROZEN else [sys.executable, str(ROOT / "build.py"), "--no-serve"]
            # önce internetsiz hızlı geçiş (birkaç saniyede rapor açılır), sonra tam geçiş (kapaklar, sanatçılar, Shorts)
            # ilk kurulum / yeni dosya: ön izleme (internetsiz, saniyeler) → kapaklar (görseller, dakikalar) → tam (YouTube videoları, Shorts)
            cls.phases = ([("preview", base + ["--offline"]), ("covers", base)] if cls.need_preview() else []) + [("full", base)]
            cls.phase = cls.phases[0][0]
            cls.proc = cls._spawn(cls.phases[0][1])
        threading.Thread(target=cls._run, daemon=True).start()
        return True

    @classmethod
    def _spawn(cls, cmd):
        env = {**os.environ, "PYTHONUNBUFFERED": "1", "PYTHONIOENCODING": "utf-8", "ALLWRAP_JOB": "1"}
        if cls.phase == "covers":
            env["ALLWRAP_DEFER_VIDEOS"] = "1"
        if len(cls.phases) > 1:  # ilk kurulum: tam geçiş de ara sonuç yazsın, site adım adım dolsun
            env["ALLWRAP_PARTIAL"] = "1"
        return subprocess.Popen(cmd, cwd=ROOT, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                                stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", bufsize=1)

    @classmethod
    def _run(cls):
        import time
        ok = True
        for i, (name, cmd) in enumerate(cls.phases):
            if i:
                cls.phase, cls.step, cls.prog = name, "Başlatılıyor...", None
                cls.proc = cls._spawn(cmd)
            cls._read(cls.proc)
            ok = cls.proc.returncode == 0
            if not ok:
                break
        cls.ok, cls.finished, cls.prog = ok, time.time(), None
        cls.step = "Bitti" if ok else "Hata"
        if cls.again:
            cls.start()

    @classmethod
    def _read(cls, proc):
        pr = re.compile(r"^\s*(.+?): (?:\[[^\]]*\] )?([\d.,]+)/([\d.,]+)\s*$")
        for raw in proc.stdout:
            for line in raw.replace("\r", "\n").split("\n"):
                line = line.rstrip()
                if not line.strip():
                    continue
                print(line, flush=True)  # terminalde / journal'da / sitedeki konsolda da görünsün
                m = pr.match(line)
                if m:
                    num = lambda x: int(x.replace(".", "").replace(",", ""))
                    cls.prog = {"label": m.group(1).strip(), "done": num(m.group(2)), "total": num(m.group(3))}
                    continue
                if re.match(r"^\[(\d+/\d+|\+)\]", line):
                    cls.step, cls.prog = line, None
                cls.lines = (cls.lines + [line])[-200:]
        proc.wait()

    @classmethod
    def state(cls):
        return {"running": cls.running(), "ok": cls.ok, "step": cls.step, "prog": cls.prog,
                "phase": cls.phase, "phases": [p[0] for p in cls.phases],
                "log": cls.lines[-60:], "started": cls.started, "finished": cls.finished}


UPLOAD_EXT = (".zip", ".json", ".csv")


class Overrides:
    """duzeltmeler.txt'yi siteden düzenler. Dosya baştan yazılmaz, satır satır değiştirilir:
    kullanıcının açıklama satırları ve gruplaması yerinde kalır."""
    SITE_HEADER = "# Siteden eklenenler:"

    @staticmethod
    def _path():
        from core.util import OVERRIDES_FILE, OVERRIDES_TEMPLATE
        if not OVERRIDES_FILE.exists():
            OVERRIDES_FILE.write_text(OVERRIDES_TEMPLATE, encoding="utf-8")
        return OVERRIDES_FILE

    @staticmethod
    def _parse(line):
        """'A => B + C   # not' → (A, [B, C], not) ; kural değilse None"""
        t = line.strip()
        if not t or t.startswith("# ") or t == "#" or "=>" not in t:
            return None
        parts = re.split(r"\s+#\s", t, 1)
        src, dst = (x.strip() for x in parts[0].split("=>", 1))
        if not src:
            return None
        to = [] if dst in ("-", "") else [d.strip() for d in dst.split("+") if d.strip()]
        return src, to, parts[1].strip() if len(parts) > 1 else ""

    @classmethod
    def read(cls):
        from core.util import fold
        rules, section = [], ""
        for line in cls._path().read_text(encoding="utf-8").splitlines():
            t = line.strip()
            if t.startswith("# ") and t.endswith(":") and len(t) < 120:  # "# Başlık:" → grup adı
                section = t[2:].rstrip(":").strip()
            r = cls._parse(line)
            if r:
                rules.append({"src": r[0], "to": r[1], "note": r[2], "section": section, "key": fold(r[0])})
        return rules

    @staticmethod
    def _fmt(src, to, note):
        line = f"{src} => {' + '.join(to) if to else '-'}"
        return line + (f"   # {note}" if note else "")

    @classmethod
    def set(cls, src, to, note="", old=""):
        from core.util import fold
        bad = lambda x: not x or len(x) > 120 or any(c in x for c in "\n\r") or "=>" in x or " # " in f" {x} " or "+" in x
        src, to, note = src.strip(), [t.strip() for t in to if t.strip()], note.strip().replace("\n", " ")[:200]
        if bad(src) or any(bad(t) for t in to) or (to and fold(src) in [fold(t) for t in to] and len(to) == 1):
            raise ValueError("Geçersiz ad (=>, + ve # kullanılamaz; ad kendisine yönlendirilemez).")
        p = cls._path()
        lines = p.read_text(encoding="utf-8").splitlines()
        new = cls._fmt(src, to, note)
        keys = {fold(src), fold(old)} - {""}
        hit = [i for i, l in enumerate(lines) if (r := cls._parse(l)) and fold(r[0]) in keys]
        if hit:  # var olan kuralı yerinde değiştir, aynı ada ait fazlalıkları sil
            lines[hit[0]] = new
            for i in reversed(hit[1:]):
                del lines[i]
        else:
            if cls.SITE_HEADER not in lines:
                while lines and not lines[-1].strip():
                    lines.pop()
                lines += ["", cls.SITE_HEADER]
            idx = lines.index(cls.SITE_HEADER) + 1
            while idx < len(lines) and cls._parse(lines[idx]):
                idx += 1
            lines.insert(idx, new)
        p.write_text("\n".join(lines) + "\n", encoding="utf-8")

    @classmethod
    def delete(cls, src):
        from core.util import fold
        p = cls._path()
        lines = [l for l in p.read_text(encoding="utf-8").splitlines() if not ((r := cls._parse(l)) and fold(r[0]) == fold(src))]
        p.write_text("\n".join(lines) + "\n", encoding="utf-8")


def has_inputs():
    """data/ klasöründe işlenecek bir şey var mı (yüklenen ya da elle konan Takeout/Spotify dosyası)."""
    from core.util import DATA_DIR
    return DATA_DIR.exists() and any(p.is_file() and p.suffix.lower() in UPLOAD_EXT and p.name != "placeholder_history.json"
                                     for p in DATA_DIR.rglob("*"))


_lbc = {"m": None, "v": {}}


def lb_clients():
    """ListenBrainz önbelleğinden: dinlemeler hangi uygulamadan/cihazdan geliyor (Ayarlar → Bağlı platformlar).
    {istemci: {"n": sayı, "last": son dinleme zamanı}}; istemci: android | pear | web | spotify | other. Dosya değişmedikçe önbellekte."""
    import json
    f = CACHE_DIR / "listenbrainz.json"
    try:
        m = f.stat().st_mtime
    except OSError:
        return {}
    if _lbc["m"] == m:
        return _lbc["v"]
    out = {}
    try:
        for l in json.loads(f.read_text(encoding="utf-8")).get("listens") or []:
            svc = (l[5] if len(l) > 5 else "") or ""
            k = ("spotify" if "spotify" in svc else "android" if "pano" in svc else "pear" if "desktop app" in svc or "pear" in svc
                 else "web" if "web scrobbler" in svc else "other")
            c = out.setdefault(k, {"n": 0, "last": 0})
            c["n"] += 1
            c["last"] = max(c["last"], int(l[0] or 0))
    except (OSError, ValueError, TypeError, IndexError):
        out = {}
    _lbc.update(m=m, v=out)
    return out


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".webmanifest": "application/manifest+json", ".js": "text/javascript"}

    def end_headers(self):
        # görseller değişmez (adres = içerik): tarayıcı bir kez alsın; geri kalan her şey hep tazelensin
        self.send_header("Cache-Control", "public, max-age=31536000, immutable" if self.path.startswith("/img?") else "no-cache")
        super().end_headers()

    def log_message(self, *a):
        pass

    # /img?u=<adres>: kapak/sanatçı görselleri sunucu üzerinden. Her görsel bir kez indirilip diske yazılır
    # (cache/img), sonra hep oradan verilir. Google aynı anda çok görsel istenince 429 veriyor: aynı anda en fazla
    # 4 indirme, 429/5xx'te bekleyip yeniden dene. Sadece bilinen görsel sunucuları (açık vekil olmasın).
    _img_sem = __import__("threading").Semaphore(4)
    _img_miss = {}  # adres → bulunamadı zamanı (404'leri tekrar tekrar sorma)
    IMG_HOSTS = ("googleusercontent.com", "ggpht.com", "ytimg.com", "scdn.co", "spotifycdn.com")

    def _img(self):
        import hashlib
        import time
        import urllib.parse
        import urllib.request
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        url = (q.get("u") or [""])[0]
        host = urllib.parse.urlparse(url).hostname or ""
        if not url.startswith("https://") or not any(host == h or host.endswith("." + h) for h in Handler.IMG_HOSTS):
            return self._json({"error": "izin verilmeyen adres"}, 400)
        d = CACHE_DIR / "img"
        f = d / hashlib.sha1(url.encode("utf-8")).hexdigest()
        body, ctype = None, "image/jpeg"
        if f.exists():
            body = f.read_bytes()
        elif time.time() - Handler._img_miss.get(url, 0) > 3600:
            with Handler._img_sem:
                if f.exists():  # aynı anda başka istek indirmiş olabilir
                    body = f.read_bytes()
                for wait in (0, 2, 5, 10):
                    if body is not None:
                        break
                    time.sleep(wait)
                    try:
                        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
                        with urllib.request.urlopen(req, timeout=20) as r:
                            body = r.read()
                        d.mkdir(parents=True, exist_ok=True)
                        tmp = f.with_suffix(".tmp")
                        tmp.write_bytes(body)
                        tmp.replace(f)
                    except urllib.error.HTTPError as e:
                        if e.code in (404, 410, 400, 403):
                            Handler._img_miss[url] = time.time()
                            break
                    except Exception:
                        pass
        if body is None:
            self.send_response(404)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if body[:4] == b"\x89PNG":
            ctype = "image/png"
        elif body[:4] == b"RIFF":
            ctype = "image/webp"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Img-Cache", "1")
        self.end_headers()
        self.wfile.write(body)

    # /api/suggest?v=<videoId>: YouTube Music "radyo" (ilgili şarkılar) — öneri kartı. Süzme istemcide (geçmiş orada).
    _sug = {}  # videoId → (zaman, gövde)

    def _suggest(self):
        import json
        import time
        import urllib.parse
        vid = (urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("v") or [""])[0]
        if not re.fullmatch(r"[\w-]{11}", vid):
            return self._json({"error": "Geçersiz video"}, 400)
        hit = Handler._sug.get(vid)
        if hit and time.time() - hit[0] < 6 * 3600:
            body = hit[1]
        else:
            try:
                from ytmusicapi import YTMusic
                w = YTMusic().get_watch_playlist(videoId=vid, limit=40)
            except Exception as e:  # ytmusicapi yok / ağ yok
                return self._json({"error": f"Öneri alınamadı: {type(e).__name__}"}, 503)
            out = []
            for t in w.get("tracks") or []:
                v = t.get("videoId")
                if not v or v == vid:
                    continue
                th = (t.get("thumbnail") or [{}])[-1].get("url", "")
                out.append({"vid": v, "title": t.get("title") or "", "artists": [a.get("name") for a in t.get("artists") or [] if a.get("name")],
                            "img": re.sub(r"=w\d+-h\d+.*$", "", th) if "googleusercontent" in th else th, "len": t.get("length") or ""})
            body = json.dumps({"tracks": out}, ensure_ascii=False).encode("utf-8")
            Handler._sug[vid] = (time.time(), body)
            if len(Handler._sug) > 200:
                Handler._sug.pop(next(iter(Handler._sug)))
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    _now = {"t": 0, "body": b"{}"}
    _now_lock = __import__("threading").Lock()

    def _json(self, obj, code=200):
        import json
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _local(self):
        """Ayar/yükleme gibi değiştiren istekler: sadece bu bilgisayardan ve sadece uygulamanın kendisinden.
        Özel başlık başka sitelerin tarayıcı üzerinden istek atmasını engeller (CORS ön kontrolüne takılır)."""
        return self.client_address[0] in ("127.0.0.1", "::1", "::ffff:127.0.0.1") and self.headers.get("X-Allwrap") == "1"

    def _status(self):
        import json
        load_env()
        key = os.environ.get("YT_API_KEY", "").strip()
        if key == "BURAYA_ANAHTARINI_YAPISTIR":
            key = ""
        try:
            dv = json.loads((OUT_DIR / "data-ver.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            dv = {}
        ver = dv.get("t", 0)
        # boş rapor (0 dinleme) "veri var" sayılmaz: kullanıcı kurulum ekranını görmeli
        has_data = (OUT_DIR / "data.js").exists() and dv.get("n", 1) > 0
        files = []
        from core.util import DATA_DIR
        if DATA_DIR.exists():
            for p in sorted(DATA_DIR.iterdir()):
                if p.is_file() and p.suffix.lower() in UPLOAD_EXT and p.name != "placeholder_history.json":
                    files.append({"name": p.name, "size": p.stat().st_size})
        self._json({**Job.state(), "hasData": has_data, "dataVer": ver, "files": files, "inputs": has_inputs(),
                    "clients": lb_clients(),
                    "local": self._local() or self.client_address[0] in ("127.0.0.1", "::1", "::ffff:127.0.0.1"),
                    "settings": {"ytKey": bool(key), "ytKeyHint": key[-4:] if key else "",
                                 "lbUser": os.environ.get("LB_USER", "").strip(),
                                 "lan": Server.lan, "lanUrl": f"http://{lan_ip()}:{Server.port}/" if Server.lan else ""}})

    def translate_path(self, path):
        # data.js / data-ver.json: --test modunda dev/test-out'tan
        if path.split("?")[0].lstrip("/") in ("data.js", "data-ver.json") and OUT_DIR != APP_DIR:
            return str(OUT_DIR / path.split("?")[0].lstrip("/"))
        return super().translate_path(path)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api/status":
            return self._status()
        if path == "/api/overrides":
            return self._json({"rules": Overrides.read()})
        if path == "/api/log":  # salt okunur konsol
            import urllib.parse
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            lines, last = Console.since(int((q.get("since") or ["0"])[0] or 0))
            return self._json({"lines": lines, "last": last})
        if path == "/img":
            return self._img()
        if path == "/api/suggest":
            return self._suggest()
        # /now: ListenBrainz'te şu an çalan şarkı. Kullanıcı adı .env'de kalır, uygulama verisine girmez.
        if path != "/now":
            return super().do_GET()
        import json
        import time
        import urllib.parse
        import urllib.request
        c = Handler._now
        user = os.environ.get("LB_USER", "").strip()
        # 5 sn önbellek: her sekme/telefon ayrı istek atmasın (LB hız sınırı). Kilit: aynı anda tek istek.
        if user and time.time() - c["t"] > 5 and Handler._now_lock.acquire(blocking=False):
            c["t"] = time.time()
            try:
                url = f"https://api.listenbrainz.org/1/user/{urllib.parse.quote(user)}/playing-now"
                with urllib.request.urlopen(urllib.request.Request(url, headers=enrich.UA), timeout=8) as r:
                    ls = (json.loads(r.read().decode("utf-8")).get("payload") or {}).get("listens") or []
                out = {}
                if ls:
                    md = ls[0].get("track_metadata") or {}
                    ai = md.get("additional_info") or {}
                    m = re.search(r"[?&]v=([A-Za-z0-9_-]{11})", ai.get("origin_url") or "")
                    out = {"artist": md.get("artist_name") or "", "track": md.get("track_name") or "",
                           "album": md.get("release_name") or "", "vid": m.group(1) if m else "",
                           "dur": int(ai.get("duration") or (ai.get("duration_ms") or 0) / 1000)}
                c["body"] = json.dumps(out, ensure_ascii=False).encode("utf-8")
            except Exception:  # ağ / bot sayfası: son bilinen yanıtı koru, ~2 sn sonra yeniden dene
                c["t"] = time.time() - 3
            finally:
                Handler._now_lock.release()
        body = c["body"] if user else b"{}"
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        """/convert: tarayıcının kaydettiği WebM videoyu ffmpeg ile MP4'e çevirir (Firefox MP4 kaydedemiyor).
        /api/settings, /api/upload, /api/build, /api/delete: sitedeki kurulum ekranı."""
        path = self.path.split("?")[0]
        if path.startswith("/api/"):
            if not self._local():
                return self._json({"error": "Sadece bu bilgisayardan değiştirilebilir."}, 403)
            return self._api(path)
        if self.path != "/convert":
            return self.send_error(404)
        n = int(self.headers.get("Content-Length") or 0)
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg or not 0 < n <= 300 * 1024 * 1024:
            return self.send_error(501 if not ffmpeg else 413)
        with tempfile.TemporaryDirectory() as d:
            src, dst = os.path.join(d, "in.webm"), os.path.join(d, "out.mp4")
            with open(src, "wb") as f:
                left = n
                while left:
                    chunk = self.rfile.read(min(left, 1 << 20))
                    if not chunk:
                        break
                    f.write(chunk)
                    left -= len(chunk)
            try:
                subprocess.run([ffmpeg, "-v", "error", "-y", "-i", src, "-c:v", "libx264", "-preset", "fast", "-crf", "20",
                                "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart", "-an", dst],
                               check=True, timeout=300, capture_output=True,
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            except (subprocess.SubprocessError, OSError):
                return self.send_error(500)
            data = open(dst, "rb").read()
        self.send_response(200)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


    def _read_json(self):
        import json
        n = int(self.headers.get("Content-Length") or 0)
        if not 0 <= n <= 64 * 1024:
            return None
        try:
            return json.loads(self.rfile.read(n).decode("utf-8") or "{}")
        except ValueError:
            return None

    def _api(self, path):
        import urllib.parse
        from core.util import DATA_DIR
        if path == "/api/settings":
            body = self._read_json()
            if not isinstance(body, dict):
                return self._json({"error": "Geçersiz istek"}, 400)
            out = {}
            if "lbUser" in body:
                user = str(body["lbUser"] or "").strip()
                if user and not re.fullmatch(r"[\w.\-]{1,64}", user):
                    return self._json({"error": "Geçersiz ListenBrainz kullanıcı adı"}, 400)
                save_env_value("LB_USER", user)
                os.environ["LB_USER"] = user
                Handler._now["t"] = 0
                if Job.running():  # işleme sürerken değişti: bitince yeni ayarla bir kez daha
                    Job.again = True
            if "lan" in body:
                on = bool(body["lan"])
                save_env_value("ALLWRAP_LAN", "1" if on else "0")
                os.environ["ALLWRAP_LAN"] = "1" if on else "0"
                Server.set_lan(on)
            if "ytKey" in body:
                key = str(body["ytKey"] or "").strip()
                if key and not re.fullmatch(r"[\w\-]{20,60}", key):
                    return self._json({"error": "Bu bir API anahtarına benzemiyor"}, 400)
                if key and not enrich.check_api_key(key):
                    return self._json({"error": "Anahtar çalışmadı (YouTube Data API v3 açık mı?)"}, 400)
                save_env_value("YT_API_KEY", key)
                os.environ["YT_API_KEY"] = key
                if Job.running():
                    Job.again = True
                out["ytKeyOk"] = bool(key)
            return self._json({"ok": True, **out})
        if path == "/api/upload":
            name = os.path.basename(urllib.parse.unquote(urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("name", [""])[0]))
            if not name or name.startswith(".") or not name.lower().endswith(UPLOAD_EXT):
                return self._json({"error": "Sadece .zip, .json veya .csv yüklenebilir"}, 400)
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0:
                return self._json({"error": "Boş dosya"}, 400)
            DATA_DIR.mkdir(exist_ok=True)
            dst, part = DATA_DIR / name, DATA_DIR / (name + ".part")
            try:
                with open(part, "wb") as f:
                    left = n
                    while left:
                        chunk = self.rfile.read(min(left, 1 << 20))
                        if not chunk:
                            break
                        f.write(chunk)
                        left -= len(chunk)
                if left:
                    raise OSError("bağlantı koptu")
                os.replace(part, dst)
            except OSError as e:
                part.unlink(missing_ok=True)
                return self._json({"error": f"Kaydedilemedi: {e}"}, 500)
            log(f"  ⇪ Yüklendi: data/{name} ({n / 1e6:.1f} MB)")
            return self._json({"ok": True, "name": name})
        if path == "/api/delete":
            body = self._read_json() or {}
            name = os.path.basename(str(body.get("name") or ""))
            p = DATA_DIR / name
            if not name or not name.lower().endswith(UPLOAD_EXT) or not p.is_file():
                return self._json({"error": "Dosya bulunamadı"}, 404)
            p.unlink()
            return self._json({"ok": True})
        if path == "/api/overrides":
            body = self._read_json() or {}
            try:
                if body.get("op") == "del":
                    Overrides.delete(str(body.get("src") or ""))
                else:
                    to = body.get("to") or []
                    Overrides.set(str(body.get("src") or ""), [str(x) for x in to] if isinstance(to, list) else [],
                                  str(body.get("note") or ""), str(body.get("old") or ""))
            except ValueError as e:
                return self._json({"error": str(e)}, 400)
            return self._json({"ok": True, "rules": Overrides.read()})
        if path in ("/api/backup", "/api/restore", "/api/reset"):
            if Job.running():
                return self._json({"error": "Veriler işlenirken yapılamaz; işleme bitince tekrar dene."}, 409)
            if path == "/api/backup":
                body = self._read_json() or {}
                tmp = Backup.make(inputs=bool(body.get("inputs")), settings=bool(body.get("settings")), images=bool(body.get("images")))
                try:
                    n = tmp.stat().st_size
                    self.send_response(200)
                    self.send_header("Content-Type", "application/zip")
                    self.send_header("Content-Length", str(n))
                    self.end_headers()
                    with open(tmp, "rb") as f:
                        shutil.copyfileobj(f, self.wfile, 1 << 20)
                finally:
                    tmp.unlink(missing_ok=True)
                return
            if path == "/api/reset":
                body = self._read_json() or {}
                if body.get("confirm") != "SİL":
                    return self._json({"error": "Onay eksik"}, 400)
                saved = Backup.reset(settings=bool(body.get("settings")))
                Handler._now.update(t=0, body=b"{}")
                return self._json({"ok": True, "saved": saved})
            # /api/restore: gövde = yedek zip
            n = int(self.headers.get("Content-Length") or 0)
            if not 0 < n <= 4 * 1024 ** 3:
                return self._json({"error": "Geçersiz dosya"}, 400)
            fd, tmpname = tempfile.mkstemp(suffix=".zip")
            try:
                with os.fdopen(fd, "wb") as f:
                    left = n
                    while left:
                        chunk = self.rfile.read(min(left, 1 << 20))
                        if not chunk:
                            break
                        f.write(chunk)
                        left -= len(chunk)
                if left:
                    return self._json({"error": "Yükleme yarıda kaldı"}, 400)
                try:
                    saved = Backup.restore(Path(tmpname))
                except ValueError as e:
                    return self._json({"error": str(e)}, 400)
            finally:
                os.unlink(tmpname)
            Handler._now.update(t=0)
            return self._json({"ok": True, "saved": saved})
        if path == "/api/build":
            if not has_inputs():
                return self._json({"error": "Önce bir Takeout dosyası ekle."}, 400)
            Job.start()
            return self._json({"ok": True})
        return self._json({"error": "Bilinmeyen istek"}, 404)


class Backup:
    """Kullanıcı verisini yedekle / geri yükle / sıfırla (Ayarlar → Veriler).
    Zip içi düzen: out/ (data.js, data-ver.json), cache/, data/ (girdiler), settings/ (.env, duzeltmeler.txt), allwrap-backup.json.
    Geri yükleme ve silme öncesi mevcut hâl otomatik olarak yedekler/ klasörüne yazılır (geri alınabilsin)."""
    KEEP = 5  # yedekler/ içinde tutulacak otomatik yedek sayısı

    @staticmethod
    def _parts(inputs, settings, images):
        from core.util import DATA_DIR
        out = []  # (diskteki yol, zip içi ad)
        for name in ("data.js", "data-ver.json"):
            if (OUT_DIR / name).is_file():
                out.append((OUT_DIR / name, f"out/{name}"))
        if CACHE_DIR.is_dir():
            for f in CACHE_DIR.rglob("*"):
                rel = f.relative_to(CACHE_DIR).as_posix()
                if f.is_file() and (images or not rel.startswith("img/")):
                    out.append((f, f"cache/{rel}"))
        if inputs and DATA_DIR.is_dir():
            for f in DATA_DIR.rglob("*"):
                if f.is_file() and not f.name.endswith(".part"):
                    out.append((f, f"data/{f.relative_to(DATA_DIR).as_posix()}"))
        if settings:
            for name in (".env", "duzeltmeler.txt"):
                if (ROOT / name).is_file():
                    out.append((ROOT / name, f"settings/{name}"))
        return out

    @staticmethod
    def make(inputs=False, settings=False, images=False, dest=None):
        import json
        import time
        import zipfile
        if dest is None:
            fd, name = tempfile.mkstemp(suffix=".zip")
            os.close(fd)
            dest = Path(name)
        meta = {"app": "allwrap", "v": 1, "t": int(time.time()), "inputs": inputs, "settings": settings, "images": images}
        # Takeout zip'leri zaten sıkıştırılmış: tekrar sıkıştırma (hızlı)
        with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED, compresslevel=5) as z:
            z.writestr("allwrap-backup.json", json.dumps(meta))
            for f, arc in Backup._parts(inputs, settings, images):
                z.write(f, arc, compress_type=zipfile.ZIP_STORED if f.suffix.lower() in (".zip", ".jpg", ".png", ".webp") else None)
        return dest

    @staticmethod
    def autosave(reason):
        """Değiştirmeden önce mevcut hâlin tam yedeği (girdiler + ayarlar, görseller hariç) → yedekler/."""
        import time
        d = ROOT / "yedekler"
        d.mkdir(exist_ok=True)
        dest = d / f"allwrap-{reason}-{time.strftime('%Y%m%d-%H%M%S')}.zip"
        Backup.make(inputs=True, settings=True, dest=dest)
        olds = sorted(d.glob("allwrap-*.zip"))
        for o in olds[:-Backup.KEEP]:
            o.unlink(missing_ok=True)
        log(f"  ⛁ Önceki hâl yedeklendi: yedekler/{dest.name}")
        return dest.name

    @staticmethod
    def _clear(path):
        if path.is_dir():
            shutil.rmtree(path, ignore_errors=True)
        path.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def _reload_settings():
        for k in ("LB_USER", "YT_API_KEY", "ALLWRAP_LAN"):
            os.environ.pop(k, None)
        load_env()

    @staticmethod
    def reset(settings=False):
        from core.util import DATA_DIR
        saved = Backup.autosave("silmeden-once")
        Backup._clear(DATA_DIR)
        Backup._clear(CACHE_DIR)
        for name in ("data.js", "data-ver.json"):
            (OUT_DIR / name).unlink(missing_ok=True)
        if settings:
            for name in (".env", "duzeltmeler.txt"):
                (ROOT / name).unlink(missing_ok=True)
            Backup._reload_settings()
        log("  ✖ Kullanıcı verileri silindi" + (" (ayarlar dahil)" if settings else " (ayarlar korundu)"))
        return saved

    @staticmethod
    def restore(zpath):
        import json
        import zipfile
        from core.util import DATA_DIR
        try:
            z = zipfile.ZipFile(zpath)
        except zipfile.BadZipFile:
            raise ValueError("Bu bir zip dosyası değil")
        with z:
            names = z.namelist()
            if "allwrap-backup.json" not in names:
                raise ValueError("Bu bir allwrap yedeği değil")
            meta = json.loads(z.read("allwrap-backup.json"))
            roots = {"out": OUT_DIR, "cache": CACHE_DIR, "data": DATA_DIR, "settings": ROOT}
            plan = []
            for n in names:
                if n.endswith("/") or n == "allwrap-backup.json":
                    continue
                top, _, rest = n.partition("/")
                if top not in roots or not rest or ".." in Path(rest).parts or Path(rest).is_absolute():
                    raise ValueError(f"Yedekte beklenmeyen dosya: {n}")
                if top in ("out", "settings") and "/" in rest:
                    raise ValueError(f"Yedekte beklenmeyen dosya: {n}")
                plan.append((n, top, rest))
            if not any(top == "out" for _, top, _ in plan):
                raise ValueError("Yedekte işlenmiş veri yok")
            saved = Backup.autosave("geri-yuklemeden-once")
            # yedekte olan klasörler tamamen yedektekiyle değişir (cache/img yedekte yoksa korunur)
            Backup._clear(DATA_DIR) if meta.get("inputs") else None
            if CACHE_DIR.is_dir():
                for f in CACHE_DIR.iterdir():
                    if f.is_file() or (f.name != "img" or meta.get("images")):
                        shutil.rmtree(f, ignore_errors=True) if f.is_dir() else f.unlink(missing_ok=True)
            for n, top, rest in plan:
                if top == "out":
                    continue  # en son: uygulama yeni veriyi ancak her şey yerindeyken görsün
                dst = roots[top] / rest
                dst.parent.mkdir(parents=True, exist_ok=True)
                with z.open(n) as src, open(dst, "wb") as out:
                    shutil.copyfileobj(src, out, 1 << 20)
            for n, top, rest in plan:
                if top == "out":
                    tmp = OUT_DIR / (rest + ".tmp")
                    with z.open(n) as src, open(tmp, "wb") as out:
                        shutil.copyfileobj(src, out, 1 << 20)
                    os.replace(tmp, OUT_DIR / rest)
            if meta.get("settings"):
                Backup._reload_settings()
        log(f"  ⛁ Yedek geri yüklendi ({'girdiler dahil' if meta.get('inputs') else 'girdiler hariç'})")
        return saved


def auto_refresh(minutes):
    """Sunucu açıkken arada bir ListenBrainz'e bakar; yeni dinleme varsa veriyi arka planda yeniden işler.
    Kontrol tek küçük istek (son dinlemenin zamanı); yeniden işleme ayrı süreçte çalışır, sunucu takılmaz."""
    import json
    import threading
    import time
    import urllib.parse
    import urllib.request
    if minutes <= 0:
        return
    cache_file = CACHE_DIR / "listenbrainz.json"

    def newest_cached():
        try:
            return max((l[0] for l in json.loads(cache_file.read_text(encoding="utf-8")).get("listens") or []), default=0)
        except (OSError, ValueError):
            return 0

    def loop():
        while True:
            time.sleep(minutes * 60)
            user = os.environ.get("LB_USER", "").strip()  # siteden değiştirilmiş olabilir
            if not user or Job.running() or not has_inputs():
                continue
            try:
                url = f"https://api.listenbrainz.org/1/user/{urllib.parse.quote(user)}/listens?count=1"
                with urllib.request.urlopen(urllib.request.Request(url, headers=enrich.UA), timeout=30) as r:
                    latest = int((json.loads(r.read().decode("utf-8")).get("payload") or {}).get("latest_listen_ts") or 0)
            except Exception:  # ağ yok / bot sayfası: bir sonraki turda tekrar dene
                continue
            if latest <= newest_cached():
                continue
            log(f"\n↻ ListenBrainz'te yeni dinleme var, veri güncelleniyor... ({time.strftime('%H:%M')})")
            Job.start()

    threading.Thread(target=loop, daemon=True).start()
    log(f"  ListenBrainz her {minutes} dakikada bir kontrol ediliyor (--refresh 0 ile kapatılır).")


def already_running(port, build, open_browser):
    """allwrap bu bilgisayarda zaten açıksa (servis ya da ikinci tıklama) yenisini başlatma: onu aç."""
    import json
    import urllib.request
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/status", timeout=1.5) as r:
            if "settings" not in json.loads(r.read().decode("utf-8")):
                return False
    except Exception:
        return False
    url = f"http://localhost:{port}/"
    log(f"▶ allwrap zaten açık: {url}")
    if build:  # yeni dosya atılmış olabilir: çalışan sunucuya işlemesini söyle
        try:
            urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/api/build", data=b"{}", method="POST",
                                                          headers={"X-Allwrap": "1", "Content-Type": "application/json"}), timeout=3)
        except Exception:
            pass
    if open_browser:
        open_app_window(url)
    return True


def _chromium():
    """Uygulama penceresi açabilen tarayıcı (Edge / Chrome / Chromium / Brave) yolu ya da None."""
    names = ["msedge", "chrome", "google-chrome", "google-chrome-stable", "chromium", "chromium-browser",
             "brave", "brave-browser", "microsoft-edge", "microsoft-edge-stable"]
    for n in names:
        p = shutil.which(n)
        if p:
            return p
    if sys.platform == "win32":  # Windows'ta genelde PATH'te değiller
        roots = [os.environ.get(k, "") for k in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA")]
        rel = [r"Microsoft\Edge\Application\msedge.exe", r"Google\Chrome\Application\chrome.exe",
               r"BraveSoftware\Brave-Browser\Application\brave.exe"]
        for r in rel:
            for root in roots:
                p = os.path.join(root, r) if root else ""
                if p and os.path.isfile(p):
                    return p
    if sys.platform == "darwin":
        for p in ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
                  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"):
            if os.path.isfile(p):
                return p
    return None


def open_app_window(url):
    """Siteyi adres çubuğu/sekme olmadan ayrı bir pencerede aç (Chromium tabanlı tarayıcının uygulama modu).
    Uygun tarayıcı yoksa ya da ALLWRAP_BROWSER=1 ise normal tarayıcı."""
    exe = None if os.environ.get("ALLWRAP_BROWSER") else _chromium()
    if exe:
        try:
            flags = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NO_WINDOW", 0)
            subprocess.Popen([exe, f"--app={url}", "--window-size=1320,880"], stdin=subprocess.DEVNULL,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=flags,
                             start_new_session=sys.platform != "win32")
            return
        except OSError:
            pass
    webbrowser.open(url)


def run_tray(url, stop):
    """Simge alanında (system tray) allwrap simgesi: Aç / Klasörü aç / Çıkış. Ana iş parçacığında çalışır.
    pystray yoksa ya da masaüstü desteklemiyorsa False döner (o zaman eskisi gibi terminalde çalışılır)."""
    try:
        import pystray
        from PIL import Image
    except Exception:  # noqa: BLE001
        return False
    try:
        img = Image.open(APP_DIR / "img" / "icon-192.png")
    except OSError:
        img = Image.new("RGBA", (64, 64), (255, 79, 123, 255))

    def open_folder(_icon=None, _item=None):
        p = str(ROOT)
        if sys.platform == "win32":
            os.startfile(p)  # noqa: S606
        else:
            subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", p])

    def quit_app(icon, _item=None):
        icon.visible = False
        icon.stop()
        stop()

    menu = pystray.Menu(pystray.MenuItem("allwrap'i aç", lambda *_: open_app_window(url), default=True),
                        pystray.MenuItem("Klasörü aç", open_folder),
                        pystray.Menu.SEPARATOR,
                        pystray.MenuItem("Çıkış", quit_app))
    icon = pystray.Icon("allwrap", img, "allwrap çalışıyor", menu)

    def ready(ic):
        ic.visible = True
        try:
            ic.notify("allwrap simge alanında çalışıyor. Kapatmak için simgeye sağ tıkla → Çıkış.", "allwrap")
        except Exception:  # noqa: BLE001  bildirim desteklenmiyorsa önemli değil
            pass

    try:
        icon.run(setup=ready)
    except Exception as e:  # noqa: BLE001
        log(f"  ! Simge alanı kullanılamadı ({e}).")
        return False
    return True


class Server:
    """Çalışan sunucu: sitedeki "Telefondan erişim" anahtarı onu kapatmadan yeniden bağlar (aynı port)."""
    httpd = None
    port = 0
    lan = False
    rebind = False

    @classmethod
    def set_lan(cls, on):
        import threading
        if on == cls.lan or not cls.httpd:
            return
        cls.lan, cls.rebind = on, True
        threading.Timer(0.3, cls.httpd.shutdown).start()  # yanıt gittikten sonra


def lan_wanted(cli_lan):
    """--no-lan verilmişse kapalı; yoksa sitedeki ayar (.env ALLWRAP_LAN), o da yoksa açık."""
    load_env()
    return cli_lan and os.environ.get("ALLWRAP_LAN", "1").strip() != "0"


def serve(port, lan, open_browser=True, refresh=20, build=False, tray=False):
    if already_running(port, build, open_browser):
        return
    sys.stdout, sys.stderr = Console.Tee(sys.stdout, "out"), Console.Tee(sys.stderr, "err")
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    _he = socketserver.ThreadingTCPServer.handle_error
    def _quiet(self, req, addr):  # tarayıcı isteği yarıda kesince (sayfa yenileme vb.) çıkan zararsız hatalar
        if isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError, ConnectionAbortedError)): return
        _he(self, req, addr)
    socketserver.ThreadingTCPServer.handle_error = _quiet
    lan = lan_wanted(lan)
    handler = partial(Handler, directory=str(APP_DIR))
    for p in range(port, port + 20):
        try:
            httpd = socketserver.ThreadingTCPServer(("0.0.0.0" if lan else "127.0.0.1", p), handler)
            break
        except OSError:
            continue
    else:
        raise SystemExit("Boş port bulunamadı.")
    Server.httpd, Server.port, Server.lan = httpd, p, lan
    url = f"http://localhost:{p}/"
    log(f"\n▶ Uygulama: {url}")
    if lan:
        log(f"▶ Telefondan (aynı Wi-Fi): http://{lan_ip()}:{p}/")
    auto_refresh(refresh)
    if build and has_inputs():  # dosya yoksa boşuna işleme: site kurulum ekranını açar
        Job.start()
        log("  Veri arka planda işleniyor; ilerlemeyi sitede görebilirsin.")
    if open_browser:
        open_app_window(url)

    def loop():
        while True:
            Server.httpd.serve_forever()
            if not Server.rebind:
                break
            Server.rebind = False
            Server.httpd.server_close()
            try:
                Server.httpd = socketserver.ThreadingTCPServer(("0.0.0.0" if Server.lan else "127.0.0.1", p), handler)
            except OSError as e:  # port o an alınamadıysa eski hâline dön
                log(f"  ! Yeniden bağlanamadı ({e}); eski ayarla devam.")
                Server.lan = not Server.lan
                Server.httpd = socketserver.ThreadingTCPServer(("0.0.0.0" if Server.lan else "127.0.0.1", p), handler)
            log(f"▶ Telefondan erişim açık: http://{lan_ip()}:{p}/" if Server.lan else "▶ Telefondan erişim kapatıldı (sadece bu bilgisayar).")

    if tray:
        import threading

        def stop():
            Server.rebind = False
            if Job.proc and Job.proc.poll() is None:  # yarım kalan işleme: sonraki açılışta baştan yapılır
                Job.proc.kill()
            threading.Thread(target=Server.httpd.shutdown, daemon=True).start()

        t = threading.Thread(target=loop, daemon=True)
        t.start()
        if run_tray(url, stop):
            t.join(timeout=5)
            log("Kapatıldı.")
            return
        log("  (simge alanı yok; terminalde çalışılıyor)")
        t.join()
        return
    log("  Kapatmak için Ctrl+C")
    try:
        loop()
    except KeyboardInterrupt:
        log("\nKapatıldı.")


def main():
    ap = argparse.ArgumentParser(description="allwrap — YT Music / YouTube / Spotify dinleme özeti")
    ap.add_argument("--serve", action="store_true", help="veriyi işlemeden sadece sunucuyu başlat")
    ap.add_argument("--no-serve", action="store_true", help="sunucuyu başlatma")
    ap.add_argument("--no-lan", dest="lan", action="store_false",
                    help="sadece bu bilgisayardan açılsın (varsayılan: aynı Wi-Fi'deki telefon da açabilir)")
    ap.add_argument("--lan", action="store_true", default=True, help=argparse.SUPPRESS)  # eski komutlar bozulmasın
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--refresh", type=int, default=20, metavar="DK",
                    help="sunucu açıkken ListenBrainz'i kaç dakikada bir kontrol etsin (0 = kapalı, varsayılan 20)")
    ap.add_argument("--no-open", action="store_true", help="tarayıcıyı otomatik açma")
    ap.add_argument("--tray", action="store_true", default=None,
                    help="terminal yerine simge alanında çalış (Windows exe'sinde varsayılan)")
    ap.add_argument("--no-tray", dest="tray", action="store_false", help="simge alanı kullanma")
    ap.add_argument("--offline", action="store_true", help="ağ isteği yapma, sadece önbelleği kullan")
    ap.add_argument("--no-ytmusic", action="store_true", help="ytmusicapi zenginleştirmesini atla")
    ap.add_argument("--export", action="store_true", help="paylaşmak için tek dosyalık HTML üret (dist/)")
    ap.add_argument("--export-full", action="store_true", help="--export + arama geçmişi ve YouTube izlemeleri dahil")
    ap.add_argument("--test", action="store_true", help="dev/sample'daki küçük anonim örnek veriyle dene (gerçek veriye dokunmaz, port 8790)")
    ap.add_argument("--package", action="store_true", help="programı kişisel veri olmadan zip'le (dist/)")
    args = ap.parse_args()
    if args.test and args.port == 8765:  # gerçek sunucuyla karışmasın
        args.port = 8790

    os.chdir(ROOT)
    if args.package:
        package()
        return
    if args.export or args.export_full:
        if not (OUT_DIR / "data.js").exists():
            raise SystemExit("Önce veriyi işlemek için: python build.py")
        export_html(full=args.export_full)
        return
    if args.no_serve:  # sadece veriyi işle (site arka planda bunu çağırır)
        extract_zips()
        key = get_api_key(args.offline)
        Builder(api_key=key, use_ytmusic=not args.no_ytmusic, offline=args.offline).build()
        return
    if not args.serve and (args.offline or args.no_ytmusic):  # bu seçenekler arka plan işine geçmez: önde işle
        extract_zips()
        Builder(api_key=get_api_key(args.offline), use_ytmusic=not args.no_ytmusic, offline=args.offline).build()
        args.serve = True
    # Sunucu hemen açılır; veri arka planda işlenir, site ilerlemeyi canlı gösterir.
    # Hiç veri yoksa site kurulum ekranını açar (anahtar, kullanıcı adı, Takeout yükleme).
    serve(args.port, args.lan, open_browser=not args.no_open, refresh=args.refresh, build=not args.serve,
          tray=args.tray if args.tray is not None else (FROZEN and sys.platform == "win32"))


if __name__ == "__main__":
    main()
