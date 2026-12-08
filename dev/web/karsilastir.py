#!/usr/bin/env python3
"""Tarayıcı motorunu (app/js/engine) Python işleyiciyle karşılaştırır: aynı Takeout + aynı önbellek → aynı data.js mi?

    .venv/bin/python dev/web/karsilastir.py [takeout.zip]     (varsayılan: dev/sample/ornek-takeout.zip)

İnternete çıkmaz: iki taraf da cache/ klasöründeki önbelleği kullanır (Python --offline, JS sahte bilgi servisi).
"""
import json
import os
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ZIP = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "dev/sample/ornek-takeout.zip"
tmp = Path(tempfile.mkdtemp(prefix="allwrap-cmp-"))
(tmp / "data").mkdir()
(tmp / "data" / ZIP.name).symlink_to(ZIP.resolve())

# 1) Python
env = dict(os.environ, ALLWRAP_DATA=str(tmp / "data"), ALLWRAP_OUT=str(tmp / "py"), ALLWRAP_TEST="1")
code = ("import sys; sys.path.insert(0, %r)\nfrom core.sources import extract_zips\nfrom core.model import Builder\nextract_zips()\nBuilder(offline=True).build()" % str(ROOT))
subprocess.run([sys.executable, "-c", code], env=env, check=True, stdout=subprocess.DEVNULL)
py = json.loads((tmp / "py/data.js").read_text(encoding="utf-8")[len("window.YTS="):].rstrip().rstrip(";"))

# 2) JS: zip'teki json/csv'ler + önbellek dosyaları node'a verilir
with zipfile.ZipFile(ZIP) as z:
    files = [{"path": n, "text": z.read(n).decode("utf-8")} for n in z.namelist() if n.lower().endswith((".json", ".csv"))]
(tmp / "files.json").write_text(json.dumps(files, ensure_ascii=False), encoding="utf-8")
ov = ROOT / "duzeltmeler.txt"
res = subprocess.run(["node", str(ROOT / "dev/web/motor.mjs"), str(tmp / "files.json"), str(ROOT / "cache"),
                      ov.read_text(encoding="utf-8") if ov.exists() else ""], capture_output=True, text=True, check=True)
js = json.loads(res.stdout)

# 3) karşılaştır
def trk(d, i):
    t = d["tracks"][i]
    return (t[0], tuple(d["artists"][a][0] for a in t[1]), d["albums"][t[2]][0] if t[2] >= 0 else None, t[3], t[4], t[5], t[6], t[7])

ok = True
for k in ("ev", "search", "extras"):
    if py[k] != js[k] if k != "ev" else len(py[k]) != len(js[k]):
        ok = False
        print(f"FARK {k}: py {len(str(py[k]))} / js {len(str(js[k]))}")
pe = [(trk(py, py["ev"][i]), *py["ev"][i + 1:i + 4]) for i in range(0, len(py["ev"]), 4)]
je = [(trk(js, js["ev"][i]), *js["ev"][i + 1:i + 4]) for i in range(0, len(js["ev"]), 4)]
diff = [(a, b) for a, b in zip(pe, je) if a != b]
print(f"müzik dinlemesi: py {len(pe):,} · js {len(je):,} · farklı {len(diff):,}")
for a, b in diff[:8]:
    print("  py", a, "\n  js", b)
for k in ("tracks", "artists", "albums"):
    print(f"{k}: py {len(py[k]):,} · js {len(js[k]):,}")
pa = {a[0]: a[1] for a in py["artists"]}
ja = {a[0]: a[1] for a in js["artists"]}
bad = [n for n in pa if pa[n] != ja.get(n)]
print(f"sanatçı görseli farklı: {len(bad)}", bad[:5])
print(f"YouTube: py {len(py['yt']['ev']):,} · js {len(js['yt']['ev']):,} · aynı: {py['yt']['ev'] == js['yt']['ev']}")
print(f"çalma listeleri aynı: {py['playlists'] == js['playlists']}")
print("SONUÇ:", "AYNI" if ok and not diff and len(pe) == len(je) and not bad else "FARK VAR")

if os.environ.get("DETAY"):
    import collections
    cnt = collections.Counter()
    ex = {}
    for a, b in diff:
        if a[0][0] != b[0][0]:
            kind = "başlık"
        elif tuple(x.lower() for x in a[0][1]) == tuple(x.lower() for x in b[0][1]):
            kind = "sanatçı (sadece büyük/küçük harf)" if a[0][1] != b[0][1] else "diğer:" + str([i for i in range(8) if a[0][i] != b[0][i]])
        else:
            kind = "sanatçı"
        cnt[kind] += 1
        ex.setdefault(kind, set()).add((a[0][:2], b[0][:2]))
    for k, n in cnt.most_common():
        print(f"{n:6} {k}")
        for e in list(ex[k])[:4]:
            print("        py", e[0], "\n        js", e[1])
    pv = collections.Counter(py["ev"][i + 1] for i in range(0, len(py["ev"]), 4))
    jv = collections.Counter(js["ev"][i + 1] for i in range(0, len(js["ev"]), 4))
    print("sadece js'te olan dinleme zamanları:", list((jv - pv).items())[:5], " sadece py:", list((pv - jv).items())[:5])
    pyt = collections.Counter(py["yt"]["ev"][i + 1] for i in range(0, len(py["yt"]["ev"]), 5))
    jyt = collections.Counter(js["yt"]["ev"][i + 1] for i in range(0, len(js["yt"]["ev"]), 5))
    print("yt sadece py:", list((pyt - jyt).items())[:5], " sadece js:", list((jyt - pyt).items())[:5])
