"""Kullanıcı verisinin klasörü (yan etkisiz: build.py en başta, ortam ayarlanmadan önce de çağırır).

Windows exe'si: Belgeler\\allwrap (exe Program Files gibi yazılamayan bir yerde olabilir; Belgeler'i kullanıcı da bulur).
Eski sürümler (≤1.1) veriyi exe'nin yanına yazıyordu: ilk açılışta oradan taşınır.
Diğer durumlar: exe'nin yanı (Linux/macOS tek dosya) ya da proje klasörü.
"""
import os
import shutil
import sys
from pathlib import Path

USER_FILES = ("data", "cache", "rapor", "yedekler", ".env", "duzeltmeler.txt")


def documents_dir():
    if sys.platform == "win32":
        try:  # OneDrive'a taşınmış ya da yeri değiştirilmiş Belgeler klasörü de doğru bulunur
            import ctypes
            from ctypes import wintypes

            class GUID(ctypes.Structure):
                _fields_ = [("a", wintypes.DWORD), ("b", wintypes.WORD), ("c", wintypes.WORD), ("d", ctypes.c_ubyte * 8)]
            fid = GUID(0xFDD39AD0, 0x238F, 0x46AF, (ctypes.c_ubyte * 8)(0xAD, 0xB4, 0x6C, 0x85, 0x48, 0x03, 0x69, 0xC7))
            ptr = ctypes.c_wchar_p()
            if ctypes.windll.shell32.SHGetKnownFolderPath(ctypes.byref(fid), 0, None, ctypes.byref(ptr)) == 0:
                path = ptr.value
                ctypes.windll.ole32.CoTaskMemFree(ptr)
                if path:
                    return Path(path)
        except Exception:  # noqa: BLE001
            pass
    return Path.home() / "Documents"


def user_root():
    frozen = bool(getattr(sys, "frozen", False))
    if os.environ.get("ALLWRAP_HOME"):
        return Path(os.environ["ALLWRAP_HOME"])
    if not frozen:
        return Path(__file__).resolve().parent.parent
    exe_dir = Path(sys.executable).resolve().parent
    if sys.platform != "win32":
        return exe_dir
    root = documents_dir() / "allwrap"
    try:
        root.mkdir(parents=True, exist_ok=True)
    except OSError:
        return exe_dir
    _migrate(exe_dir, root)
    return root


def _migrate(old, new):
    if old.resolve() == new.resolve():
        return
    for name in USER_FILES:
        src, dst = old / name, new / name
        if not src.exists() or dst.exists():
            continue
        try:
            shutil.move(str(src), str(dst))
        except OSError:  # taşınamazsa (izin) kopyala; eskisi yerinde kalır
            try:
                (shutil.copytree if src.is_dir() else shutil.copy2)(src, dst)
            except OSError:
                pass
