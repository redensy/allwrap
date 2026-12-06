"""Paylaşım: (1) tek dosyalık HTML rapor, (2) kişisel veri içermeyen program paketi."""
import base64
import json
import re
import zipfile
from datetime import datetime

from .util import APP_DIR, OUT_DIR, ROOT, log

DIST = ROOT / "dist"


def export_html(full=False):
    """app/ içindeki her şeyi tek bir HTML dosyasına gömer. full=False iken arama geçmişi,
    müzik dışı YouTube izlemeleri ve yorum zamanları çıkarılır."""
    raw = (OUT_DIR / "data.js").read_text(encoding="utf-8")
    data = json.loads(raw[raw.index("=") + 1:].rstrip().rstrip(";"))
    if not full:
        data["search"] = []
        data["yt"] = {"channels": [], "ev": []}
        data["extras"] = {"subs": 0, "comments": []}
    data["meta"]["export"] = True
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

    html = (APP_DIR / "index.html").read_text(encoding="utf-8")
    css = (APP_DIR / "style.css").read_text(encoding="utf-8")
    icon = "data:image/svg+xml;base64," + base64.b64encode((APP_DIR / "img/icon.svg").read_bytes()).decode()
    html = re.sub(r'<link rel="manifest"[^>]*>\n?', "", html)
    html = re.sub(r'<link rel="apple-touch-icon"[^>]*>\n?', "", html)
    html = html.replace('href="img/icon.svg"', f'href="{icon}"')
    html = html.replace('<link rel="stylesheet" href="style.css">', f"<style>\n{css}\n</style>")
    html = html.replace('<script src="data.js"></script>', f"<script>window.YTS={payload};</script>")

    def inline(m):
        js = (APP_DIR / m.group(1)).read_text(encoding="utf-8").replace("</script", "<\\/script")
        return f"<script>\n{js}\n</script>"

    html = re.sub(r'<script src="(js/[\w]+\.js)"></script>', inline, html)
    DIST.mkdir(exist_ok=True)
    out = DIST / f"allwrap-{datetime.now():%Y-%m-%d}{'-tam' if full else ''}.html"
    out.write_text(html, encoding="utf-8")
    log(f"▶ Tek dosyalık rapor: {out.relative_to(ROOT)} ({out.stat().st_size / 1e6:.1f} MB)")
    log("  Bu dosyayı WhatsApp/Telegram/e-posta ile gönderebilirsin; açan kişi tarayıcıda görür (internet gerekir: kapaklar).")
    if not full:
        log("  Gizlilik: arama geçmişi ve müzik dışı YouTube izlemeleri dahil edilmedi (dahil etmek için --export-full).")
    return out


PACKAGE_FILES = ["build.py", "requirements.txt", "run.sh", "run.bat", "README.md"]
PACKAGE_DIRS = ["core", "app"]
SKIP = re.compile(r"(__pycache__|\.pyc$|^app/data\.js(\.tmp)?$|^app/data-ver\.json$)")


def package():
    """Programı kişisel veri olmadan zip'ler (data/, cache/, .env, app/data.js hariç)."""
    DIST.mkdir(exist_ok=True)
    out = DIST / f"ytstats-program-{datetime.now():%Y-%m-%d}.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for f in PACKAGE_FILES:
            z.write(ROOT / f, f"ytstats/{f}")
        for d in PACKAGE_DIRS:
            for p in sorted((ROOT / d).rglob("*")):
                rel = p.relative_to(ROOT).as_posix()
                if p.is_file() and not SKIP.search(rel):
                    z.write(p, f"ytstats/{rel}")
        # .env ve duzeltmeler.txt pakette YOK: yeni sürüm eski klasörün üzerine açılınca kullanıcının
        # anahtarı / kullanıcı adı / düzeltmeleri ezilmesin. İkisi de ilk ihtiyaçta kendiliğinden oluşur.
        z.writestr("ytstats/OKU-BENI.txt",
                   "allwrap — başlatmak için:\n"
                   "  Windows: run.bat dosyasına çift tıkla\n"
                   "  Linux / macOS: run.sh\n\n"
                   "Site tarayıcıda açılır; Takeout dosyalarını, API anahtarını ve ListenBrainz kullanıcı adını oradan girersin.\n"
                   "Güncellerken yeni paketi bu klasörün üzerine açabilirsin: ayarların ve verilerin korunur.\n")
    log(f"▶ Program paketi: {out.relative_to(ROOT)} ({out.stat().st_size / 1e3:.0f} KB) — kişisel veri içermez.")
    return out
