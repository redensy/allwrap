"""Ortak yardımcılar: normalizasyon, önbellek, .env okuma."""
import json
import os
import re
import sys
import unicodedata
from pathlib import Path

# Tek dosyalık exe (PyInstaller): site dosyaları her açılışta geçici bir klasöre açılır ve kapanınca silinir;
# arka plan işi de ayrı bir exe kopyası olduğu için kendi geçici klasörünü görür. Bu yüzden kullanıcı verisi (data, cache,
# .env, rapor) kalıcı bir yerde: Windows'ta Belgeler\allwrap, diğerlerinde exe'nin yanı (bkz. core/paths.py).
from .paths import user_root

FROZEN = bool(getattr(sys, "frozen", False))
ROOT = user_root()
APP_DIR = Path(getattr(sys, "_MEIPASS", ROOT)) / "app" if FROZEN else ROOT / "app"
# --test modunda (build.py --test) girdi ve çıktı ayrı klasörlere gider: gerçek veriye dokunulmaz
DATA_DIR = Path(os.environ["ALLWRAP_DATA"]) if os.environ.get("ALLWRAP_DATA") else ROOT / "data"
CACHE_DIR = Path(os.environ["ALLWRAP_CACHE"]) if os.environ.get("ALLWRAP_CACHE") else ROOT / "cache"  # test: boş önbellek
OUT_DIR = (Path(os.environ["ALLWRAP_OUT"]) if os.environ.get("ALLWRAP_OUT")
           else ROOT / "rapor" if FROZEN else APP_DIR)  # data.js, data-ver.json


def log(msg, end="\n"):
    print(msg, end=end, flush=True)


_prog_last = {}


def progress(label, done, total):
    if not sys.stdout.isatty():
        # terminal yoksa (site üzerinden çalışırken) her %2'de bir satır: sunucu bunu ilerleme çubuğuna çevirir
        step = int(50 * done / max(total, 1))
        if done == total or step != _prog_last.get(label):
            _prog_last[label] = step
            log(f"  {label}: {done}/{total}")
        return
    w = 28
    filled = int(w * done / max(total, 1))
    log(f"\r  {label}: [{'█' * filled}{'·' * (w - filled)}] {done}/{total}", end="")
    if done >= total:
        log("")


# ---------------------------------------------------------------- .env
def load_env():
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            v = v.strip().strip('"').strip("'")
            if v and k.strip() not in os.environ:
                os.environ[k.strip()] = v


def save_env_value(key, value):
    env_file = ROOT / ".env"
    lines = env_file.read_text(encoding="utf-8").splitlines() if env_file.exists() else []
    lines = [l for l in lines if not l.strip().startswith(key + "=")]
    lines.append(f"{key}={value}")
    env_file.write_text("\n".join(lines) + "\n", encoding="utf-8")


# ---------------------------------------------------------------- cache
class JsonCache:
    def __init__(self, name):
        self.path = CACHE_DIR / name
        self.data = {}
        if self.path.exists():
            try:
                self.data = json.loads(self.path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                self.data = {}
        self._dirty = 0

    def __contains__(self, k):
        return k in self.data

    def get(self, k, default=None):
        return self.data.get(k, default)

    def __setitem__(self, k, v):
        self.data[k] = v
        self._dirty += 1
        if self._dirty >= 500:
            self.save()

    def save(self):
        CACHE_DIR.mkdir(exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        tmp.replace(self.path)
        self._dirty = 0


# ---------------------------------------------------------------- text
_TR = str.maketrans({"ı": "i", "İ": "i", "I": "i", "ß": "ss", "ø": "o", "æ": "ae", "đ": "d", "ł": "l"})


def fold(s):
    """Eşleştirme anahtarı: küçük harf, aksansız, sadece harf/rakam."""
    s = (s or "").translate(_TR).lower()
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.replace("&", " and ")
    return re.sub(r"[\W_]+", "", s)  # tüm alfabeler (Yunanca, Hintçe… boş anahtara düşmesin)


NOISE = re.compile(
    r"official|offical|video|klip|clip|audio|lyric|lyrics|sözleri|sozleri|visuali[sz]er|"
    r"music video|mv|hd|4k|hq|resmi|prod|teaser|stüdyo|studio|remaster|kalite|quality|ses kalitesi|full album|tam albüm",
    re.I,
)
KEEP = re.compile(r"remix|live|canlı|akustik|acoustic|version|versiyon|slowed|sped|instrumental|mix|edit|cover", re.I)


def clean_display_title(t):
    """Görsel başlıktan (Official Video) gibi gürültüyü at."""
    def repl(m):
        inner = m.group(0)[1:-1]
        if KEEP.search(inner) and not re.search(r"official|resmi", inner, re.I):
            return m.group(0)
        if NOISE.search(inner):
            return ""
        return m.group(0)

    t = re.sub(r"[\(\[\{][^\)\]\}]*[\)\]\}]", repl, t)
    t = re.sub(r"\s*[|｜/]\s*(official|resmi).*$", "", t, flags=re.I)
    t = re.sub(r"\s+(official\s+(music\s+)?video|video\s+klip|official\s+audio)\s*$", "", t, flags=re.I)
    return re.sub(r"\s{2,}", " ", t).strip(" -–—|")


def title_key(t):
    """Aynı şarkının klip/stüdyo sürümlerini birleştirmek için anahtar."""
    def repl(m):
        inner = m.group(0)[1:-1]
        return " " + inner + " " if KEEP.search(inner) and not NOISE.search(inner) else " "

    t = re.sub(r"[\(\[\{][^\)\]\}]*[\)\]\}]", repl, t)
    t = re.split(r"\s(?:feat\.?|ft\.?|featuring)\s", t, flags=re.I)[0]
    return fold(t)


SPLIT_ARTISTS = re.compile(r"\s*(?:,|&|\+|\sx\s|\sX\s|\svs\.?\s|\sfeat\.?\s|\sft\.?\s|\sfeaturing\s|\sv\.?\s|\swith\s)\s*", re.I)


def split_artists(s):
    return [a.strip() for a in SPLIT_ARTISTS.split(s or "") if a and a.strip()]


def clean_channel(name):
    n = re.sub(r"\s*-\s*Topic$", "", name or "").strip()
    n = re.sub(r"\s*-\s*Konu$", "", n).strip()
    n = re.sub(r"VEVO$", "", n).strip()
    n = re.sub(r"\s+(Official|Resmi|Official Channel|Music)$", "", n, flags=re.I).strip()
    return n or (name or "").strip()


OVERRIDES_FILE = ROOT / "duzeltmeler.txt"


OVERRIDES_TEMPLATE = ("# Sanatçı düzeltmeleri. Her satır bir kural; değiştirince sitede ⚙ → Verileri işle.\n#\n"
                      "#   Yanlış Ad => Doğru Ad          adı düzelt / iki sanatçıyı birleştir\n"
                      "#   Yanlış Ad => Ad 1 + Ad 2       birden çok sanatçıya böl\n"
                      "#   Yanlış Ad => -                 sanatçıyı listeden çıkar\n#\n"
                      "# Büyük/küçük harf ve Türkçe karakter farkı önemsiz. \"# \" ile başlayan satırlar açıklamadır.\n")


def load_overrides():
    """duzeltmeler.txt → {fold(yanlış ad): [doğru adlar]}  (boş liste = sanatçıyı çıkar)"""
    out = {}
    if not OVERRIDES_FILE.exists():  # ilk çalıştırma: açıklamalı boş şablon bırak (paket bunu taşımaz, kullanıcınınkini ezmesin)
        try:
            OVERRIDES_FILE.write_text(OVERRIDES_TEMPLATE, encoding="utf-8")
        except OSError:
            pass
        return out
    for line in OVERRIDES_FILE.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("# ") or line == "#":  # yorum ("#AD" gibi adlar yorum değil)
            continue
        line = re.split(r"\s+#\s", line, 1)[0]  # satır sonu açıklaması: "A => B   # not"
        if "=>" not in line:
            continue
        src, dst = (x.strip() for x in line.split("=>", 1))
        if fold(src):
            out[fold(src)] = [] if dst in ("-", "") else [d.strip() for d in dst.split("+") if d.strip()]
    return out
