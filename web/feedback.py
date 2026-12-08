#!/usr/bin/env python3
"""Geri bildirimleri sunucuda takip et (sunucuda: allwrap-feedback ...).

    allwrap-feedback               açık olanlar
    allwrap-feedback hepsi         çözülenler dahil
    allwrap-feedback goster 12     tek kaydın tamamı
    allwrap-feedback cozuldu 12    çözüldü işaretle (birden çok: cozuldu 12 13)
    allwrap-feedback ac 12         yeniden açık yap
"""
import json
import os
import sys
from pathlib import Path

PATH = Path(os.environ.get("ALLWRAP_FEEDBACK", Path(__file__).resolve().parents[1] / "data" / "feedback.jsonl"))
KIND = {"bug": "hata", "idea": "öneri", "access": "ERİŞİM", "other": "diğer"}


def load():
    if not PATH.exists():
        return []
    return [json.loads(x) for x in PATH.read_text(encoding="utf-8").splitlines() if x.strip()]


def save(rows):
    tmp = PATH.with_suffix(".tmp")
    tmp.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    try:
        st = PATH.stat()
        os.chown(tmp, st.st_uid, st.st_gid)  # sunucu (allwrap kullanıcısı) yazmaya devam edebilsin
    except (OSError, AttributeError):
        pass
    tmp.replace(PATH)


def line(r):
    msg = " ".join(r["msg"].split())
    msg = msg if len(msg) <= 70 else msg[:69] + "…"
    mark = "✓" if r.get("status") == "done" else "•"
    return f"{mark} #{r['no']:<4} {r['t'][:16]}  {KIND.get(r['kind'], r['kind']):<7} {r.get('email') or '-':<28} {msg}"


def main(a):
    rows = load()
    cmd = a[0] if a else "liste"
    if cmd in ("liste", "hepsi"):
        show = [r for r in rows if cmd == "hepsi" or r.get("status") != "done"]
        for r in show:
            print(line(r))
        opn = sum(r.get("status") != "done" for r in rows)
        print(f"\n{opn} açık · {len(rows) - opn} çözüldü · toplam {len(rows)}")
        return 0
    nos = {int(x.lstrip("#")) for x in a[1:] if x.lstrip("#").isdigit()}
    hit = [r for r in rows if r["no"] in nos]
    if not hit:
        print("Kayıt bulunamadı. Örnek: allwrap-feedback cozuldu 12", file=sys.stderr)
        return 1
    if cmd == "goster":
        for r in hit:
            print(f"#{r['no']}  {r['t']}  {KIND.get(r['kind'], r['kind'])}  {r.get('email') or '-'}  dil:{r.get('lang') or '-'}"
                  f"  durum:{'çözüldü' if r.get('status') == 'done' else 'açık'}\n\n{r['msg']}\n")
        return 0
    if cmd in ("cozuldu", "ac"):
        for r in hit:
            r["status"] = "done" if cmd == "cozuldu" else "open"
            if cmd == "cozuldu":
                r["done"] = __import__("time").strftime("%Y-%m-%d %H:%M")
            else:
                r.pop("done", None)
            print(line(r))
        save(rows)
        return 0
    print(__doc__)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
