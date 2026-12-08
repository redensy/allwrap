"""Girdi dosyalarını bulma ve okuma: Google Takeout (YouTube / YT Music) + Spotify."""
import csv
import html
import json
import re
import zipfile
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, unquote_plus, urlparse

from .util import DATA_DIR, log

WATCH_NAMES = {"izleme geçmişi.json", "izleme-gecmisi.json", "watch-history.json", "watch history.json"}
SEARCH_NAMES = {"arama geçmişi.json", "search-history.json", "search history.json"}
WATCH_HTML = {n[:-5] + ".html" for n in WATCH_NAMES}
SEARCH_HTML = {n[:-5] + ".html" for n in SEARCH_NAMES}
LIBRARY_NAMES = {"music library songs.csv"}
PLAYLIST_INDEX = {"oynatma listeleri.csv", "playlists.csv"}
SUBS_NAMES = {"abonelikler.csv", "subscriptions.csv"}
COMMENT_DIRS = {"yorumlar", "comments"}


def _nfc(s):
    import unicodedata
    return unicodedata.normalize("NFC", s)


def extract_zips():
    """data/ içindeki takeout zip'lerinden sadece json/csv dosyalarını çıkarır (videolar atlanır)."""
    out = DATA_DIR / "takeout"
    for z in sorted(DATA_DIR.glob("*.zip")):
        marker = out / f".{z.name}.done"
        if marker.exists():
            continue
        log(f"  Zip açılıyor: {z.name}")
        with zipfile.ZipFile(z) as zf:
            for info in zf.infolist():
                low = info.filename.lower()
                name = _nfc(low.rsplit("/", 1)[-1])
                if (low.endswith((".json", ".csv")) or name in WATCH_HTML or name in SEARCH_HTML) and not info.is_dir():
                    zf.extract(info, out)
        out.mkdir(parents=True, exist_ok=True)
        marker.touch()


def find_files(names):
    found = []
    for p in DATA_DIR.rglob("*"):
        if p.is_file() and _nfc(p.name).lower() in names:
            found.append(p)
    return sorted(found)


# ---- HTML olarak indirilmiş geçmiş (app/js/engine/sources.js historyHtml ile aynı mantık)
_MONTHS = [
    ["oca", "şub", "mar", "nis", "may", "haz", "tem", "ağu", "eyl", "eki", "kas", "ara"],
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"],
    ["jan", "feb", "mär", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"],
    ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"],
    ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
    ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"],
    ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"],
]
_MON = sorted({(n, i) for l in _MONTHS for i, n in enumerate(l)}, key=lambda x: -len(x[0]))


def html_time(s):
    s = re.sub("[\u00a0\u202f]", " ", s).strip()
    tz = re.search(r"(?:GMT|UTC)\s*(?:([+-])(\d{1,2})(?::?(\d{2}))?)?\s*$", s)
    clk = re.search(r"(\d{1,2}):(\d{2}):(\d{2})(?:\s*([AaPp])\.?\s*[Mm]\.?)?", s)
    if not tz or not clk:
        return None
    off = (-1 if tz.group(1) == "-" else 1) * (int(tz.group(2)) * 60 + int(tz.group(3) or 0)) if tz.group(1) else 0
    words = _nfc(s[:clk.start()].lower())
    w = re.search(r"[^\W\d_]+", words)
    mon = next((i for n, i in _MON if w and w.group(0).startswith(n)), -1)
    nums = [int(x) for x in re.findall(r"\d+", words)]
    year = next((n for n in nums if n > 1900), None)
    day = next((n for n in nums if 1 <= n <= 31), None)
    if mon < 0 or not year or not day:
        return None
    h = int(clk.group(1))
    if clk.group(4):
        h = (0 if h == 12 else h) + (12 if clk.group(4) in "pP" else 0)
    try:
        t = datetime(year, mon + 1, day, h, int(clk.group(2)), int(clk.group(3)), tzinfo=timezone.utc) - timedelta(minutes=off)
    except ValueError:
        return None
    return t.strftime("%Y-%m-%dT%H:%M:%S.000Z")


def _strip(s):
    return re.sub("[\u00a0\u202f]", " ", html.unescape(re.sub(r"<[^>]*>", "", s))).strip()


def history_html(text):
    """Takeout "MyActivity" HTML'ini Takeout JSON kayıtlarına çevirir."""
    out = []
    for cell in text.split('<div class="outer-cell')[1:]:
        body = re.search(r'mdl-typography--body-1">([\s\S]*?)</div>', cell)
        if not body:
            continue
        lines = re.split(r"<br\s*/?>", body.group(1))
        time, ti = None, -1
        for i in range(len(lines) - 1, -1, -1):
            l = _strip(lines[i])
            if l:
                time, ti = html_time(l), i
                break
        if not time:
            continue
        hd = re.search(r'mdl-typography--title">([\s\S]*?)</p>', cell)
        it = {"header": _strip(hd.group(1)) if hd else "", "title": _strip(lines[0]), "time": time}
        a = re.search(r'<a href="([^"]*)">', lines[0])
        if a:
            it["titleUrl"] = html.unescape(a.group(1))
        for l in lines[1:ti]:
            m = re.search(r'<a href="([^"]*)">([\s\S]*?)</a>', l)
            if m:
                it["subtitles"] = [{"name": _strip(m.group(2)), "url": html.unescape(m.group(1))}]
                break
        cap = re.search(r'mdl-typography--caption">([\s\S]*)$', cell)
        if cap and re.search(r"<b>[^<]*(Ayrıntılar|Details|Détails|Detalles|Dettagli|Detalhes)[^<]*</b>", cap.group(1)):
            it["details"] = [{}]
        out.append(it)
    return out


def _hist_files(names, html_names):
    """JSON geçmiş varsa o; yoksa HTML olanlar JSON'a çevrilip (yanına .html.json) kullanılır."""
    files = find_files(names)
    if files:
        return files
    out = []
    for h in find_files(html_names):
        j = h.with_name(h.name + ".json")
        if not j.exists() or j.stat().st_mtime < h.stat().st_mtime:
            log(f"  HTML geçmiş JSON'a çevriliyor: {h.name}")
            j.write_text(json.dumps(history_html(h.read_text(encoding="utf-8")), ensure_ascii=False), encoding="utf-8")
        out.append(j)
    return out


def parse_time(s):
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return None


def video_id(url):
    if not url:
        return None
    u = urlparse(url)
    if u.hostname and u.hostname.endswith("youtube.com") and u.path == "/watch":
        v = (parse_qs(u.query).get("v", [None])[0] or "")[:11]
    elif u.hostname == "youtu.be":
        v = u.path.lstrip("/")[:11]
    else:
        return None
    # YouTube kimliği sadece harf, rakam, - ve _ olabilir (iframe/URL'ye güvenle girsin)
    return v if re.fullmatch(r"[A-Za-z0-9_-]{11}", v or "") else None
    return None


def channel_id(url):
    m = re.search(r"/channel/(UC[\w-]{22})", url or "")
    return m.group(1) if m else None


TITLE_PATTERNS = [
    re.compile(r"^(.*) adlı videoyu izlediniz$", re.S),
    re.compile(r"^Watched (.*)$", re.S),
    re.compile(r"^(.*) a regardé$", re.S),
    re.compile(r"^Visto (.*)$", re.S),
    re.compile(r"^(.*) angesehen$", re.S),
]


def clean_watch_title(t):
    for p in TITLE_PATTERNS:
        m = p.match(t)
        if m:
            return m.group(1).strip()
    return t.strip()


def load_watch_history():
    """Tüm izleme geçmişi dosyalarını okur, birleştirir, tekilleştirir.
    Döndürür: [{t: datetime(UTC), vid, title, channel, channel_id, music_app: bool}]"""
    files = _hist_files(WATCH_NAMES, WATCH_HTML)
    if not files:
        # gerçek geçmiş yoksa boş yer tutucuyla devam et (ör. sadece Spotify verisi varken)
        ph = DATA_DIR / "placeholder_history.json"
        if not ph.exists():
            ph.write_text("[]\n", encoding="utf-8")
        log("  İzleme geçmişi bulunamadı, boş placeholder_history.json kullanılıyor.")
        files = [ph]
    seen = set()
    out = []
    skipped = {"reklam": 0, "video_yok": 0, "tarih": 0}
    for f in files:
        log(f"  Okunuyor: {f.relative_to(DATA_DIR)}")
        for it in json.loads(f.read_text(encoding="utf-8")):
            if it.get("details"):  # Google Reklamlar'dan
                skipped["reklam"] += 1
                continue
            vid = video_id(it.get("titleUrl"))
            if not vid:
                skipped["video_yok"] += 1
                continue
            t = parse_time(it.get("time"))
            if not t:
                skipped["tarih"] += 1
                continue
            key = (it.get("time"), vid)
            if key in seen:
                continue
            seen.add(key)
            sub = (it.get("subtitles") or [{}])[0]
            title = clean_watch_title(it.get("title", ""))
            if title.startswith("http"):
                title = ""
            out.append({
                "t": t.astimezone(timezone.utc),
                "vid": vid,
                "title": title,
                "channel": sub.get("name", ""),
                "channel_id": channel_id(sub.get("url")),
                "music_app": it.get("header") == "YouTube Music",
            })
    out.sort(key=lambda r: r["t"])
    log(f"  {len(out):,} izleme kaydı (atlanan: {skipped['reklam']:,} reklam, {skipped['video_yok']:,} video olmayan)")
    return out


SEARCH_PATTERNS = [re.compile(r"^(.*) araması yaptınız$", re.S), re.compile(r"^Searched for (.*)$", re.S)]


def load_search_history():
    out, seen = [], set()
    for f in _hist_files(SEARCH_NAMES, SEARCH_HTML):
        for it in json.loads(f.read_text(encoding="utf-8")):
            t = parse_time(it.get("time"))
            title = it.get("title", "")
            q = None
            for p in SEARCH_PATTERNS:
                m = p.match(title)
                if m:
                    q = m.group(1)
            if q is None:
                qs = parse_qs(urlparse(it.get("titleUrl", "")).query).get("search_query")
                q = unquote_plus(qs[0]) if qs else None
            if not t or not q or (it.get("time"), q) in seen:
                continue
            seen.add((it.get("time"), q))
            out.append({"t": t, "q": q.strip(), "music_app": it.get("header") in ("YouTube Music", "Ask Music")})
    out.sort(key=lambda r: r["t"])
    return out


def _read_csv(p):
    with open(p, encoding="utf-8-sig", newline="") as fh:
        return list(csv.reader(fh))


def load_library():
    """music library songs.csv → {vid: {title, album, artists[]}}"""
    lib = {}
    for f in find_files(LIBRARY_NAMES):
        rows = _read_csv(f)
        for r in rows[1:]:
            if len(r) < 4 or not r[0]:
                continue
            lib[r[0]] = {"title": r[1], "album": r[2], "artists": [a for a in r[3:] if a]}
    return lib


def load_playlists():
    """Çalma listeleri: [{name, created, vids[]}]"""
    out = []
    for idx in find_files(PLAYLIST_INDEX):
        rows = _read_csv(idx)
        if not rows:
            continue
        head = rows[0]
        name_col = next((i for i, h in enumerate(head) if "Adı" in h or "Title" in h), None)
        created_col = next((i for i, h in enumerate(head) if "Oluşturma Zaman" in h and "Resmi" not in h
                            or h.lower().startswith("playlist create")), None)
        names = {}
        for r in rows[1:]:
            if name_col is not None and name_col < len(r):
                names[r[name_col].strip()] = r[created_col] if created_col is not None and created_col < len(r) else ""
        folder = idx.parent
        for p in sorted(folder.glob("*.csv")):
            n = _nfc(p.name)
            m = re.match(r"^(.*)-(videolar|videos)\.csv$", n)
            if not m:
                continue
            rows = _read_csv(p)
            vids = [r[0] for r in rows[1:] if r and r[0]]
            pname = m.group(1).strip()
            out.append({"name": pname, "created": names.get(pname, ""), "vids": vids})
    # aynı Takeout iki kez (zip + açılmış klasör) bulunursa listeler çift görünmesin
    uniq = {}
    for p in out:
        k = p["name"]
        if k not in uniq or len(p["vids"]) > len(uniq[k]["vids"]):
            uniq[k] = p
    return list(uniq.values())


def load_profile_extras():
    extras = {"subs": 0, "comments": []}
    for f in find_files(SUBS_NAMES):
        extras["subs"] = max(extras["subs"], len(_read_csv(f)) - 1)
    for p in DATA_DIR.rglob("*.csv"):
        if _nfc(p.parent.name).lower() in COMMENT_DIRS:
            rows = _read_csv(p)
            if not rows:
                continue
            tcol = next((i for i, h in enumerate(rows[0]) if "Zaman" in h or "timestamp" in h.lower()), None)
            for r in rows[1:]:
                if tcol is not None and tcol < len(r):
                    t = parse_time(r[tcol])
                    if t:
                        extras["comments"].append(t)
    extras["comments"] = sorted(set(extras["comments"]))  # aynı Takeout iki kez bulunursa çift sayma
    return extras


# ---------------------------------------------------------------- Spotify
def load_spotify():
    """Spotify Extended Streaming History (Streaming_History_Audio_*.json) veya
    standart hesap verisi (StreamingHistory_music_*.json / StreamingHistory*.json).
    Döndürür: [{t(start, UTC), title, artist, album, uri, ms, skipped}]"""
    out, seen = [], set()
    ext = [p for p in DATA_DIR.rglob("*.json") if re.match(r"Streaming_History_Audio_.*\.json$", p.name)]
    basic = [p for p in DATA_DIR.rglob("*.json") if re.match(r"StreamingHistory(_music)?_?\d*\.json$", p.name)]
    for f in ext:
        for it in json.loads(f.read_text(encoding="utf-8")):
            name = it.get("master_metadata_track_name")
            if not name:
                continue  # podcast / audiobook
            end = parse_time(it.get("ts"))
            ms = int(it.get("ms_played") or 0)
            if not end:
                continue
            start = end.timestamp() - ms / 1000
            k = (round(start), name)
            if k in seen:
                continue
            seen.add(k)
            out.append({
                "t": datetime.fromtimestamp(start, timezone.utc), "title": name,
                "artist": it.get("master_metadata_album_artist_name") or "",
                "album": it.get("master_metadata_album_album_name") or "",
                "uri": it.get("spotify_track_uri") or "", "ms": ms,
                "skipped": bool(it.get("skipped")) or it.get("reason_end") == "fwdbtn",
            })
    if not ext:
        for f in basic:
            for it in json.loads(f.read_text(encoding="utf-8")):
                name = it.get("trackName")
                if not name or "msPlayed" not in it:
                    continue
                try:
                    end = datetime.strptime(it["endTime"], "%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc)
                except (KeyError, ValueError):
                    continue
                ms = int(it["msPlayed"])
                start = end.timestamp() - ms / 1000
                k = (round(start), name)
                if k in seen:
                    continue
                seen.add(k)
                out.append({"t": datetime.fromtimestamp(start, timezone.utc), "title": name,
                            "artist": it.get("artistName", ""), "album": "", "uri": "", "ms": ms,
                            "skipped": ms < 30000})
    out.sort(key=lambda r: r["t"])
    return out
