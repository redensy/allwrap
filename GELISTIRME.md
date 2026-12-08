# allwrap — geliştirici rehberi

Bu belge, projeyi ilk kez açan birinin kodu anlayıp güvenle değiştirebilmesi için yazıldı. Kullanıcı tarafı için
[README.md](README.md)'ye bak.

## Kısaca mimari

```
Google Takeout / Spotify / ListenBrainz
        │
        ▼
core/sources.py   ham dosyaları okur (zip açar, JSON/CSV ayrıştırır)
        │
        ▼
core/model.py     Builder: şarkıları/sanatçıları birleştirir, dinleme olaylarını üretir
        │  ▲
        │  └── core/enrich.py   YouTube / YT Music / Spotify / ListenBrainz'den bilgi çeker (cache/ içinde saklar)
        ▼
app/data.js       window.YTS = {...}  (sıkıştırılmış, tek JSON)
        │
        ▼
app/ (PWA)        vanilla JS; istatistikleri tarayıcıda hesaplar ve çizer
        ▲
build.py          yerel HTTP sunucusu + arka plan işi (Job) + ayar/yükleme API'si + tray
```

İki ayrı yarı var ve aralarındaki tek sözleşme **`app/data.js`'in biçimi**:

- **Python tarafı** (`build.py`, `core/`): ağır işi bir kez yapar, sonucu önbelleğe ve `data.js`'e yazar.
  Tek dış bağımlılık `ytmusicapi` (bkz. `requirements.txt`); gerisi standart kütüphane.
- **Tarayıcı tarafı** (`app/`): derleme adımı, paketleyici, framework yok. Dosyalar `index.html`'deki sırayla
  `<script>` olarak yüklenir ve global modüller (`S`, `UI`, `App`…) üzerinden konuşur. Filtreleme (tarih aralığı,
  kaynak) ve bütün hesaplar tarayıcıda yapılır; bu yüzden tek dosyalık dışa aktarma sunucusuz çalışır.

## Hızlı başlangıç

```bash
git clone https://github.com/redensy/allwrap.git && cd allwrap
./run.sh --test      # dev/sample'daki anonim örnek veriyle → http://localhost:8790 (gerçek veriye dokunmaz)
./run.sh             # kendi verinle (port 8765)
```

`run.sh` ilk seferde `.venv` kurar. Elle: `python -m venv .venv && .venv/bin/pip install -r requirements.txt`,
sonra `.venv/bin/python build.py …`. Sık kullanılan bayraklar: `--no-serve` (sadece veriyi üret), `--serve` (sadece
sunucu), `--offline` (ağ yok, yalnız önbellek), `--no-ytmusic`, `--no-open`. Tam liste: `python build.py --help`.

## Dosya haritası

| Yol | Ne yapar |
|---|---|
| `build.py` | Giriş noktası. Argümanlar, HTTP sunucusu (`Handler`), arka planda veri işleyen `Job`, ListenBrainz otomatik yenileme, yedek/geri yükleme (`Backup`), Chromium "uygulama penceresi", Windows tray. |
| `core/paths.py` | Kullanıcı verisinin kök klasörü (Windows exe: `Belgeler\allwrap`; aksi hâlde proje klasörü). Eski konumdan taşıma. |
| `core/sources.py` | Takeout izleme/arama geçmişi, kütüphane CSV'si, çalma listeleri, profil ekstraları, Spotify JSON'ları. Zip'leri `data/` altında açar. |
| `core/model.py` | `Builder`: müzik/müzik değil ayrımı, şarkı kataloğu (sürüm birleştirme), sanatçı ayrıştırma ve `duzeltmeler.txt` kuralları, Spotify ve ListenBrainz ekleme, sanatçı görselleri, `data.js` yazımı (`_serialize`). |
| `core/enrich.py` | Ağ istekleri. Resmi YouTube Data API (anahtarlı), anahtarsız "innertube" yolu, ytmusicapi, Spotify oEmbed kapakları, ListenBrainz, Shorts kontrolü. |
| `core/util.py` | `JsonCache`, `fold` (karşılaştırma için ad normalleştirme), başlık temizleme, `.env` okuma/yazma, `duzeltmeler.txt` okuma, ilerleme çıktısı. |
| `core/export.py` | Tek dosyalık HTML (`--export`) ve kişisel veri içermeyen program zip'i (`--package`). |
| `app/index.html` | Kabuk; script yükleme sırası burada. |
| `app/js/stats.js` | **İstatistik motoru** (`makeS` → `S`). `data.js`'i tipli dizilere açar, filtre uygular, her şeyi hesaplar. |
| `app/js/ui.js` | Ortak yardımcılar: görsel adresleri (`trackImg`, `artistImg`, görsel vekili), avatar/kart HTML'i, ikonlar. |
| `app/js/views.js`, `details.js` | Sayfalar (genel bakış, listeler, YouTube, geçmiş…) ve şarkı/sanatçı/albüm ayrıntı sayfaları. |
| `app/js/charts.js` | SVG grafikler. |
| `app/js/story.js`, `video.js` | Hikaye modu ve canvas → MediaRecorder video kaydı. |
| `app/js/share.js`, `builder.js` | Paylaşım görselleri ve kart oluşturucu (canvas). |
| `app/js/fixes.js`, `setup.js` | Sanatçı düzeltmeleri penceresi; kurulum/ayarlar/yükleme/konsol. |
| `app/js/app.js` | Yönlendirme (hash), filtre durumu, arama, veri canlı yenileme, PWA kaydı. |
| `app/js/i18n.js` | TR/EN metinler. |
| `app/sw.js` | Service worker: uygulama dosyaları + görsel önbelleği. |
| `packaging/` | Windows exe derleme (PyInstaller) ve sürüm notları. |
| `dev/sample/ornek-takeout.zip` | Anonim örnek veri (~10 bin izleme, 2 yıl; CI ve `--test` kullanır). Kimsenin gerçek geçmişi değil: `ornek_uret.py` herkese açık YT Music listelerinden şarkı havuzu (`havuz.json`) alıp tohumlu rastgele bir dinleyici üretir. Yeniden üretmek: `.venv/bin/python dev/sample/ornek_uret.py` (`--havuz` havuzu yeniler). |

## İşleme hattı (`Builder.build`)

1. **Kaynakları oku** (`sources.py`). Zip'ler açılır, alt klasörler taranır.
2. **Video bilgileri**: süre, kategori, kanal. API anahtarı varsa 50'şer toplu (`fetch_videos`), yoksa video başına
   anahtarsız istek (`fetch_videos_keyless`).
3. **Müzik mi?** YT Music'ten gelen her şey müzik. Normal YouTube: kategori 10 (Müzik) + "Sanatçı - Şarkı" başlığı ya
   da bilinen sanatçı kanalı. Podcast bölümleri ve 15 dk'dan uzun videolar düşülür.
4. **YT Music zenginleştirme** (`fetch_ytmusic_tracks`): gerçek şarkı adı, sanatçılar (kimlikleriyle), albüm, yıl, kapak.
5. **Katalog** (`_build_catalog`): aynı şarkının farklı yüklemeleri `title_key` + sanatçı ile tek şarkıda birleşir.
   Sanatçı ayrıştırma (`split_artists`), hayran yüklemelerinde başlıktaki gerçek sanatçı, `duzeltmeler.txt` kuralları.
6. **Olaylar** (`_music_events`): dinlenen süre = bir sonraki kayda kadar geçen süre, şarkı süresiyle sınırlı.
7. **Spotify** ve **ListenBrainz** eklenir. ListenBrainz yalnız son Takeout kaydından sonrası için kullanılır.
8. **Sanatçı görselleri** (`_artist_images`), aşağıdaki sırayla:
   kanal fotoğrafı (API) → API boş dönerse anahtarsız kanal sayfası → YT Music'te adla arama (ad birebir eşleşmeli) →
   adla bulunamazsa "ad + en çok dinlenen şarkı" ile şarkı araması → "A V B" gibi ortak adlarda üyelerden birinin
   fotoğrafı. Hiçbiri yoksa `data.js` sanatçıya en çok dinlenen şarkısının sırasını yazar, arayüz onun kapağını gösterir.
   İlke: **yanlış kişinin fotoğrafı, hiç olmamasından kötü**; eşleşme koşullarını gevşetirken buna dikkat et.
9. **`_serialize`** → `app/data.js` (önce `.tmp`'ye yazılıp atomik değiştirilir) ve `app/data-ver.json`.
   Açık uygulamalar `data-ver.json`'u yoklar; değişince `data.js`'i arka planda indirip sayfayı yenilemeden günceller.

`ALLWRAP_PARTIAL` ortam değişkeniyle (sunucunun başlattığı işlerde açık) yavaş adımlardan önce ara sonuç yazılır;
kullanıcı birkaç saniyede bir ön izleme görür.

## `data.js` biçimi

`window.YTS = { v: 2, meta, artists, albums, tracks, ev, yt, search, playlists, extras }`. Boyut için nesne yerine
diziler kullanılır; **sütun sırası sözleşmedir**, değiştirirsen hem `_serialize`'ı hem `stats.js`/`ui.js`'i güncelle.

| Alan | Satır biçimi |
|---|---|
| `artists[i]` | `[ad, fotoğraf_url, kanal_id, (fotoğraf yoksa) yedek_şarkı_sırası]`. Adı `''` olan sanatçı = kaldırılmış videolar, arayüzde gizli. |
| `albums[i]` | `[ad, sanatçı_sırası, kapak_url, yıl]` |
| `tracks[i]` | `[ad, [sanatçı_sıraları], albüm_sırası|-1, süre_sn, video_id, kapak_url, yıl, tür]`. Tür `ATV`/`OMV`/`UGC`/`SP`/`GONE`… (`GONE` = YouTube'dan kaldırılmış). |
| `ev` | Düz dizi, 4'erli: `şarkı, zaman, kaynak, dinlenen_sn`. Kaynak 0 = YT Music, 1 = YouTube, 2 = Spotify. |
| `yt.channels[i]` / `yt.ev` | `[ad, kanal_id, avatar]`; 5'erli: `kanal, zaman, kategori, izlenen_sn, shorts`. |
| `search` | `[zaman, ytmusic_mi, sorgu]` |
| `playlists` | `[ad, oluşturma_tarihi, [şarkı_sıraları], toplam_öğe]` |

**Zaman damgaları "yerel saat UTC'ymiş gibi"** kodlanır (`local_ts`). Tarayıcıda `getUTCHours()` vb. kullan, `getHours()` değil;
yoksa saat dilimi iki kez uygulanır.

## Önbellek (`cache/`)

Her ağ sonucu `JsonCache` ile JSON dosyasına yazılır ve bir daha sorulmaz. `''` = "baktık, yok"; anahtar hiç yoksa =
"henüz bakılmadı". Ağ hatasında sonuç **yazılmaz** ki sonraki çalıştırmada tekrar denensin; yeni bir fonksiyon
yazarken bu ayrımı koru.

| Dosya | Anahtar → değer |
|---|---|
| `yt_videos.json` | video_id → süre, kategori, kanal, başlık… |
| `ytm_tracks.json` | video_id → YT Music şarkı bilgisi (`{"x":1}` = kaldırılmış) |
| `channels.json` / `channels_web.json` | kanal_id → avatar (API / anahtarsız yedek) |
| `artist_search.json` | `fold(ad)` → fotoğraf (adla arama); `s|fold(ad)` → fotoğraf (şarkıyla arama) |
| `spotify_covers.json`, `shorts.json`, `listenbrainz*.json` | adlarından belli |
| `img/` | sunucunun görsel vekili için indirilmiş görseller |

Bir sezgiyi değiştirdiysen ilgili `''` girdilerini silmek yeterli; bütün önbelleği silmek ilk işlemeyi baştan (uzun) yaptırır.

## Yerel sunucu (`build.py`)

`python -m http.server` tabanlı, `app/`'i servis eder ve `/api/*` uçlarını sağlar:

- Okuma: `/api/status` (iş ilerlemesi), `/api/log` (salt okunur konsol), `/api/overrides`, `/api/suggest`.
- `/img?u=…`: dış görselleri önbellekleyen vekil (izinli alan adları `IMG_HOSTS`). Aynı anda çok istek gidince
  Google'ın 429 döndürmesini önler.
- Değiştirenler (POST): `/api/settings`, `/api/upload`, `/api/delete`, `/api/overrides`, `/api/build`,
  `/api/backup|restore|reset`. **Sadece localhost'tan ve `X-Allwrap` başlığıyla** kabul edilir; telefondan
  (LAN) gelen istekler salt okunurdur. Yeni bir değiştirici uç eklerken bu kontrolü atlama.
- Konsol bilinçli olarak **komut çalıştırmaz**; öyle kalmalı.

Veri işleme sunucuyu kilitlemez: `Job` aynı programı alt süreç olarak çalıştırır, çıktısını okuyup ilerlemeyi yayınlar.

## Arayüz kuralları

- **Sitede değişiklik yaptıysan `app/sw.js`'teki `APP` sürümünü bir artır** (`ytstats-app-vNN`). Yoksa kullanıcılar
  eski dosyaları önbellekten görür. Görsel önbelleği biçimi değişirse `IMG`'yi artır.
- Her yeni metin `i18n.js`'te hem `tr` hem `en` altında olmalı. İstatistik kartlarındaki (i) açıklaması için `i_<anahtar>`.
- Görsel adreslerini doğrudan yazma; `UI.trackImg/albumImg/artistImg` kullan (boyut kovaları ve vekil oradan geçer).
- Uzun listeler ve hesaplar `S` içinde önbelleklenir; filtre değişince `S` yeniden hesaplar. Ağır hesabı görünüm
  koduna değil `stats.js`'e koy.
- "Hareketi azalt" tercihine saygı göster (`prefers-reduced-motion`): yeni animasyonlar orada durmalı.
- Hedef kitle teknik olmayan kullanıcı: yeni özellik terminal ya da dosya gezgini gerektirmemeli, ayarı sitede olmalı.
- Görsel kalite önceliklidir: düz metin listesi yerine kapak/fotoğraf, tutarlı boşluk ve tema değişkenleri.

## Kişisel veri

`data/`, `cache/`, `.env`, `app/data.js`, `app/data-ver.json`, `dist/`, `duzeltmeler.txt`, `yedekler/` ve
`dev/` (örnek zip hariç) `.gitignore`'da. **Bunlar asla repoya girmez.** `git status`'ta biri görünüyorsa commit etme.
Hata ayıklamak için gerçek veriden parça paylaşacaksan önce anonimleştir. Yeni bir veri/ayar dosyası eklersen hem
`.gitignore`'a hem `core/paths.py`'deki `USER_FILES`'a ekle (yedekleme ve exe taşıması onu kullanır).

## Test

Otomatik test paketi yok; güvence şu üç adımdan geliyor (CI de aynısını yapar, `.github/workflows/ci.yml`):

```bash
python -m py_compile build.py core/*.py packaging/*.py
for f in app/js/*.js app/sw.js; do node --check "$f"; done
python build.py --test --no-serve --offline     # örnek veriyle baştan sona; dev/test-out/data.js üretmeli
```

Arayüz değişikliklerini `./run.sh --test` ile tarayıcıda, mümkünse telefon genişliğinde de dene. Yeni bir istatistik
eşiği eklerken gerçek bir geçmişle kontrol et: örnek veri küçük, eşikler orada yanıltıcı sonuç verebilir.

## Katkı akışı

1. `git config user.email` GitHub hesabındaki bir adres olmalı (yoksa commit'ler profilde görünmez).
2. `main`'e doğrudan yazma: dal aç (`git switch -c ozellik-adi`), push'la, pull request aç.
3. CI (`kontrol`) yeşil olmadan birleştirme.
4. Kullanıcıya görünen bir değişiklikse `packaging/release-notes.md`'ye bir satır ekle.

## Sürüm çıkarmak

```bash
git tag v1.4.0 && git push origin v1.4.0
```

`release.yml` Windows'ta PyInstaller ile `allwrap.exe`'yi derler ve notları `packaging/release-notes.md`'den alarak
Release açar. Exe'yi yerelde denemek: `pip install pyinstaller pillow && python packaging/build_exe.py`.

## Bilinen kırılgan noktalar

- **Anahtarsız YouTube yolu ve ytmusicapi resmi değil.** YouTube değişiklik yaparsa bozulabilir. Belirti: işleme
  sırasında çok sayıda boş sonuç. İlk bakılacak yer `core/enrich.py` (`_innertube`, `_IT_CLIENT` sürümü) ve
  `pip install -U ytmusicapi`.
- **Takeout biçimi** zaman zaman değişir (alan adları, dil). Ayrıştırma `core/sources.py`'de; yeni biçimi eskisini
  bozmadan ekle.
- **ListenBrainz API'si** ara sıra bot korumasından HTML döndürür; `enrich._get_json` yeniden dener.
- **Sanatçı ayrıştırma** sezgiseldir (`split_artists`, hayran yüklemesi tespiti). Burada yapılan değişiklik herkesin
  listesini değiştirir; büyük bir değişiklikten önce ve sonra en çok dinlenen 50 sanatçıyı karşılaştır.
