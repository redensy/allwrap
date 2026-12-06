#!/usr/bin/env python3
"""Tek dosyalık allwrap programı üretir (PyInstaller). Windows'ta allwrap.exe, Linux/macOS'ta allwrap.

    pip install -r requirements.txt pyinstaller pillow pystray
    python packaging/build_exe.py            # → dist/allwrap(.exe)

Windows exe'si Windows'ta üretilmeli (PyInstaller çapraz derleme yapmaz): GitHub Actions bunu
.github/workflows/release.yml ile yapar. Kişisel veri pakete girmez: site dosyaları temiz bir kopyadan alınır.
"""
import os
import sys as _s

# Windows konsolu / yönlendirilmiş çıktı UTF-8 olmayabilir (cp1252, cp857): ▶ ve Türkçe karakterler çökertmesin
for _st in (_s.stdout, _s.stderr):
    try:
        _st.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PERSONAL = {"data.js", "data.js.tmp", "data-ver.json"}  # app/ içinde olabilecek kişisel rapor dosyaları


def main():
    import PyInstaller.__main__

    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        app = tmp / "app"
        shutil.copytree(ROOT / "app", app, ignore=lambda d, names: [n for n in names if n in PERSONAL])
        leaked = [p for p in app.rglob("*") if p.name in PERSONAL]
        if leaked:
            raise SystemExit(f"Kişisel dosya pakete girecekti: {leaked}")

        # Windows: terminal penceresi yok, allwrap simge alanında (tray) çalışır; loglar sitede ve allwrap.log'da
        mode = "--windowed" if sys.platform == "win32" else "--console"
        args = [str(ROOT / "build.py"), "--onefile", mode, "--name", "allwrap", "--noconfirm",
                "--distpath", str(ROOT / "dist"), "--workpath", str(tmp / "build"), "--specpath", str(tmp),
                "--add-data", f"{app}{os.pathsep}app", "--collect-data", "ytmusicapi", "--hidden-import", "pystray._win32" if sys.platform == "win32" else "pystray",
                "--paths", str(ROOT)]
        try:  # Windows simgesi: PNG'den .ico (Pillow yoksa simgesiz)
            from PIL import Image
            ico = tmp / "allwrap.ico"
            Image.open(ROOT / "app/img/icon-512.png").save(ico, sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
            args += ["--icon", str(ico)]
        except Exception as e:  # noqa: BLE001
            print(f"(simge eklenmedi: {e})")
        PyInstaller.__main__.run(args)
    out = ROOT / "dist" / ("allwrap.exe" if sys.platform == "win32" else "allwrap")
    print(f"\n▶ {out.relative_to(ROOT)} ({out.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
