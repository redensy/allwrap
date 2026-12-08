#!/usr/bin/env python3
"""Anonim örnek Takeout üretici → dev/sample/ornek-takeout.zip

Kimsenin gerçek geçmişi değildir: şarkılar YouTube Music'in herkese açık listelerinden alınır (havuz.json'a
kaydedilir, sonraki çalıştırmalar internetsiz ve aynı sonucu verir), dinleme davranışı tohumlu rastgele
sayılarla üretilir: favori sanatçılar, zamanla değişen zevk, akşam yoğunluğu, oturumlar, atlamalar,
takıntı haftaları, normal YouTube'dan müzik ve müzik dışı videolar, aramalar, çalma listeleri, abonelikler.

    .venv/bin/python dev/sample/ornek_uret.py            # havuz yoksa indirir, zip'i üretir
    .venv/bin/python dev/sample/ornek_uret.py --havuz    # havuzu yeniden indir
"""
import csv
import io
import json
import math
import random
import sys
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
POOL = HERE / "havuz.json"
OUT = HERE / "ornek-takeout.zip"
SEED = 2026
START, DAYS = datetime(2024, 12, 1, tzinfo=timezone.utc), 730

MUSIC_QUERIES = ["Türkçe rap hits", "Türkçe pop 2025", "Türkçe rock klasikleri", "anadolu rock",
                 "indie türkçe", "lofi hip hop", "rock classics", "global top hits", "arabesk klasikler"]
OTHER_QUERIES = ["yemek tarifi", "minecraft", "belgesel kısa", "futbol özet", "teknoloji inceleme", "komedi skeç"]


def fetch_pool():
    from ytmusicapi import YTMusic
    y = YTMusic()
    songs, seen = [], set()
    for q in MUSIC_QUERIES:
        for pl in y.search(q, filter="community_playlists", limit=3)[:2]:
            try:
                tracks = y.get_playlist(pl["browseId"].removeprefix("VL"), limit=80).get("tracks") or []
            except Exception as e:  # noqa: BLE001
                print("  atlandı:", pl.get("title"), e)
                continue
            for t in tracks:
                a = [x for x in (t.get("artists") or []) if x.get("id")]
                if not t.get("videoId") or not a or t["videoId"] in seen or not t.get("duration_seconds"):
                    continue
                if t["duration_seconds"] > 600:
                    continue
                seen.add(t["videoId"])
                songs.append({"v": t["videoId"], "t": t["title"], "a": a[0]["name"], "c": a[0]["id"],
                              "d": t["duration_seconds"], "g": q})
        print(f"  {q}: toplam {len(songs)} şarkı")
    other = []
    for q in OTHER_QUERIES:
        for r in y.search(q, filter="videos", limit=10)[:8]:
            ar = (r.get("artists") or [{}])[0]
            if r.get("videoId") and ar.get("id"):
                other.append({"v": r["videoId"], "t": r["title"], "a": ar["name"], "c": ar["id"],
                              "d": r.get("duration_seconds") or 600})
    POOL.write_text(json.dumps({"songs": songs, "other": other}, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"havuz.json: {len(songs)} şarkı, {len(other)} müzik dışı video")


def iso(t):
    return t.strftime("%Y-%m-%dT%H:%M:%S.000Z")


def entry(header, song, t, music_app):
    host = "music.youtube.com" if music_app else "www.youtube.com"
    name = song["a"] + (" - Topic" if music_app else "")
    return {"header": header, "title": f"{song['t']} adlı videoyu izlediniz",
            "titleUrl": f"https://{host}/watch?v={song['v']}",
            "subtitles": [{"name": name, "url": f"https://www.youtube.com/channel/{song['c']}"}],
            "products": ["YouTube"], "activityControls": ["YouTube izleme geçmişi"], "time": iso(t)}


def generate():
    pool = json.loads(POOL.read_text(encoding="utf-8"))
    songs, other = pool["songs"], pool["other"]
    rnd = random.Random(SEED)
    by_artist = {}
    for s in songs:
        by_artist.setdefault(s["a"], []).append(s)
    artists = list(by_artist)
    rnd.shuffle(artists)

    def weights(day):
        # zevk zamanla kayar: her sanatçının popülerliği farklı fazda dalgalanır, en baştakiler genel favori
        w = {}
        for i, a in enumerate(artists):
            base = 1 / (1 + i) ** 0.9
            wave = 0.55 + 0.45 * math.sin(day / (60 + i % 7 * 15) + i)
            w[a] = base * wave
        return w

    hist, searches, obsession = [], [], None
    for day in range(DAYS):
        date = START + timedelta(days=day)
        if day % 7 == 0:
            w = weights(day)
            aw = [w[a] for a in artists]
            if rnd.random() < 0.25:  # takıntı haftası: tek şarkı tekrar tekrar
                obsession = rnd.choice(by_artist[rnd.choices(artists, aw)[0]])
            else:
                obsession = None
        weekend = date.weekday() >= 5
        n_sessions = max(0, int(rnd.gauss(2.2 if weekend else 1.7, 1)))
        if rnd.random() < 0.08:
            n_sessions = 0  # müziksiz gün
        for _ in range(n_sessions):
            hour = rnd.choices(range(24), [1, .6, .3, .1, .1, .1, .3, 1.2, 1.5, 1, .8, .8, 1, 1, 1, 1.2,
                                           1.5, 1.8, 2, 2.4, 2.6, 2.4, 2, 1.5])[0]
            t = date + timedelta(hours=hour, minutes=rnd.randrange(60), seconds=rnd.randrange(60))
            music_app = rnd.random() < 0.78
            header = "YouTube Music" if music_app else "YouTube"
            artist_focus = rnd.choices(artists, aw)[0] if rnd.random() < 0.35 else None  # albüm/sanatçı dinleme
            for _ in range(max(2, int(rnd.expovariate(1 / 11)))):
                if obsession and rnd.random() < 0.3:
                    s = obsession
                elif artist_focus:
                    s = rnd.choice(by_artist[artist_focus])
                else:
                    s = rnd.choice(by_artist[rnd.choices(artists, aw)[0]])
                hist.append(entry(header, s, t, music_app))
                r = rnd.random()
                listened = rnd.uniform(3, 25) if r < 0.14 else s["d"] * rnd.uniform(0.6, 1) if r < 0.25 else s["d"]
                t += timedelta(seconds=listened + rnd.uniform(1, 6))
            if rnd.random() < 0.3:
                q = rnd.choice(songs)
                searches.append({"header": header, "title": f"{q['a']} {q['t'].split('(')[0].strip()} için arama yaptınız",
                                 "products": ["YouTube"], "activityControls": ["YouTube arama geçmişi"],
                                 "time": iso(t - timedelta(minutes=1))})
        # müzik dışı YouTube
        for _ in range(rnd.choice([0, 0, 1, 2, 3])):
            o = rnd.choice(other)
            t = date + timedelta(hours=rnd.choice([13, 16, 18, 22, 23]), minutes=rnd.randrange(60))
            hist.append(entry("YouTube", o, t, False))

    hist.sort(key=lambda e: e["time"], reverse=True)  # Takeout yeniden eskiye sıralar
    searches.sort(key=lambda e: e["time"], reverse=True)

    # çalma listeleri: en çok dinlenen şarkılardan iki liste
    plays = {}
    for e in hist:
        plays[e["titleUrl"].split("v=")[1]] = plays.get(e["titleUrl"].split("v=")[1], 0) + 1
    top = sorted(plays, key=plays.get, reverse=True)
    lists = {"Favoriler": top[:40], "Gece": top[40:70]}

    def csv_text(rows):
        b = io.StringIO()
        csv.writer(b).writerows(rows)
        return b.getvalue()

    root = "Takeout/YouTube ve YouTube Music/"
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        z.writestr(root + "geçmiş/izleme geçmişi.json", json.dumps(hist, ensure_ascii=False))
        z.writestr(root + "geçmiş/arama geçmişi.json", json.dumps(searches, ensure_ascii=False))
        z.writestr(root + "oynatma listeleri/oynatma listeleri.csv", csv_text(
            [["Oynatma Listesi Kimliği", "Oynatma Listesi Adı (Orijinal)", "Oynatma Listesi Oluşturma Zaman Damgası"]]
            + [[f"PL{i}", n, iso(START + timedelta(days=30 * i))] for i, n in enumerate(lists)]))
        for n, vids in lists.items():
            z.writestr(root + f"oynatma listeleri/{n}-videolar.csv", csv_text(
                [["Video Kimliği", "Oynatma Listesi Videosu Oluşturma Zaman Damgası"]] + [[v, iso(START)] for v in vids]))
        chans = sorted({(s["c"], s["a"]) for s in songs})[:60]
        z.writestr(root + "abonelikler/abonelikler.csv", csv_text(
            [["Kanal Kimliği", "Kanal URL'si", "Kanal Başlığı"]]
            + [[c, f"http://www.youtube.com/channel/{c}", a] for c, a in chans]))
    print(f"{OUT.name}: {len(hist):,} izleme, {len(searches):,} arama, {OUT.stat().st_size / 1e3:.0f} KB")


if __name__ == "__main__":
    if "--havuz" in sys.argv or not POOL.exists():
        fetch_pool()
    generate()
