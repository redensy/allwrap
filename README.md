# allwrap. — kişisel müzik istatistiklerin

YouTube Music, YouTube, (isteğe bağlı) Spotify ve ListenBrainz geçmişinden yıl özeti tarzında, detaylı bir uygulama üretir.
Arayüz bir web uygulaması (PWA): Linux, Windows, macOS ve telefonda aynı şekilde çalışır, ana ekrana kurulabilir.

## İndir

- **Windows:** [Releases](https://github.com/redensy/allwrap/releases)'tan `allwrap.exe`'yi indir, istediğin yere koyup
  çift tıkla. Kurulum ve Python gerekmez; veriler (`data`, `cache`, `rapor`, `.env`, `duzeltmeler.txt`, `allwrap.log`)
  **Belgeler\allwrap** klasöründe durur (1.1 ve öncesinde exe'nin yanındaydı: ilk açılışta oraya taşınır). "Bilgisayarınız korundu" uyarısı çıkarsa **Ek bilgi → Yine de çalıştır** (exe imzasız).
  Terminal penceresi açılmaz: allwrap sağ alttaki simge alanında çalışır (sağ tık → Aç / Klasörü aç / Çıkış);
  loglar sitedeki **Konsol**'da ve `allwrap.log`'da.
- **Linux / macOS (ya da Python'lu Windows):** kodu indir, `run.sh` / `run.bat` çalıştır (ilk seferde Python ortamını kurar).

## Çalıştırma

Site, Edge / Chrome / Chromium / Brave varsa adres çubuğu olmadan **kendi penceresinde** açılır (yoksa normal
tarayıcıda; her zaman normal tarayıcı için `ALLWRAP_BROWSER=1`). Chrome/Edge'de Ayarlar'daki **Uygulama olarak yükle**
ile Başlat menüsüne kısayol eklenir. Simge alanı (tray) exe'de varsayılan; kaynak koddan `--tray` ile açılır
(`pip install pystray pillow` gerekir), `--no-tray` kapatır.

`run.sh`'e (Windows'ta `run.bat`'a) çift tıkla, gerisi sitede: uygulama hemen açılır, veriyi arka planda işler ve
ilerlemeyi canlı gösterir. İlk açılışta (veri yoksa) kurulum ekranı gelir: Takeout zip'lerini sürükle-bırak ya da
"göz at" ile yükle, istersen API anahtarını ve ListenBrainz kullanıcı adını gir; `.env`'e kaydedilir. Sonradan değiştirmek
için üst çubuktaki ⚙ (Ayarlar ve veri). Ayarlar ve yükleme sadece allwrap'in çalıştığı bilgisayardan yapılabilir
(telefondan girince bu kısım kilitli). **Konsol** düğmesi (ya da Ctrl+\`) sunucunun çıktısını salt okunur gösterir.

```bash
./run.sh              # Linux/macOS  (Windows: run.bat)
./run.sh --no-lan     # sadece bu bilgisayardan (varsayılan: aynı Wi-Fi'deki telefon da açabilir;
                      # sitede ⚙ → "Telefondan erişim" ile de açılıp kapanır, ayar hatırlanır)
./run.sh --serve      # veriyi tekrar işlemeden sadece uygulamayı aç
./run.sh --no-serve   # sadece veriyi işle (terminalde, site açmadan)
./run.sh --test       # dev/sample'daki anonim ~130 kayıtlık örnekle hızlı dene (port 8790, gerçek veriye dokunmaz)
./run.sh --offline    # internete çıkmadan, sadece önbellekle
```

## Paylaşma

```bash
./run.sh --export        # dist/allwrap-<tarih>.html → tek dosya; WhatsApp/e-posta ile gönder, kurulum gerekmez
./run.sh --export-full   # aynısı + arama geçmişi ve müzik dışı YouTube izlemeleri (varsayılan: gizli)
./run.sh --package       # dist/ytstats-program-<tarih>.zip → programın kendisi, kişisel veri içermez
```

**Hikaye videosu:** Genel Bakış'taki veya hikayenin sonundaki "🎬 Video olarak indir" butonu 1080×1920 bir hikaye
videosu kaydeder. Chrome/Edge doğrudan MP4 üretir; Firefox WebM kaydeder ama uygulama `run.sh` ile açıldıysa yerel sunucu
bilgisayardaki `ffmpeg` ile otomatik MP4'e çevirir (tek dosyalık HTML'de çeviri yok, WebM iner). Video sessizdir —
YouTube sesi tarayıcı güvenliği gereği kayda alınamaz; müziği paylaşırken eklersin.

## Veri

Sitedeki kurulum ekranından yükle (dosyalar `data/` klasörüne kaydedilir; elle de koyabilirsin — alt klasörler taranır,
zip'ler otomatik açılır, videolar atlanır):

- **Google Takeout** → "YouTube ve YouTube Music" (JSON formatında geçmiş). İzleme geçmişi, arama geçmişi,
  kütüphane ve çalma listeleri kullanılır.
- **Spotify** (isteğe bağlı) → spotify.com → Hesap → Gizlilik ayarları → **Extended streaming history**
  (`Streaming_History_Audio_*.json`). Standart "Account data" (`StreamingHistory_music_*.json`) da okunur.

## Otomatik güncel tutma

**1. Takeout'u otomatik al:** sitedeki **Google Takeout'u aç** düğmesi YouTube seçili hâlde açar (adımlar sitede) →
"Tüm YouTube verileri dahil"den *geçmiş*, *müzik (kütüphane)* ve *oynatma listeleri*ni bırak, **biçimi JSON** yap →
Sonraki adım → Sıklık: **düzenli dışa aktarma** (1 yıl boyunca 2 ayda bir). Google her seferinde e-postayla link yollar;
zip'i sitedeki ⚙ penceresine sürükleyip **Verileri işle**'ye basman yeterli: önce birkaç saniyede bir ön izleme açılır,
kapaklar ve ayrıntılar arkadan gelir (ilerleme kenar çubuğundaki kartta). Her zip tüm geçmişi içerir: eskileri silebilirsin, kalsalar da
tekrarlar ayıklanır. Bir yıl dolunca düzenli dışa aktarmayı aynı ayarlarla yeniden kur.

**2. Aradaki dinlemeleri anlık kaydet (ListenBrainz):** Takeout en fazla bir ay geriden gelir; aradaki dinlemeler için
ücretsiz ve açık kaynak [ListenBrainz](https://listenbrainz.org) kullanılır.

1. listenbrainz.org'da hesap aç (MusicBrainz hesabıyla giriş), kullanıcı adını not et.
2. **Telefon (Android):** [Pano Scrobbler](https://github.com/kawaiiDango/pano-scrobbler) (Play Store / F-Droid) kur →
   ListenBrainz hesabını bağla → bildirim erişimine izin ver → uygulama listesinden YouTube Music, YouTube ve Spotify'ı seç.
3. **Bilgisayar:** tarayıcıya [Web Scrobbler](https://web-scrobbler.com) eklentisini kur → Ayarlar → Hesaplar → ListenBrainz
   (kullanıcı jetonunu listenbrainz.org → Ayarlar'dan kopyala). music.youtube.com, YouTube ve Spotify Web'i kendisi tanır.
4. Sitede ⚙ → ListenBrainz kullanıcı adı (ya da `.env`'e `LB_USER=kullanıcı_adın`).

`run.sh` açık kaldığı sürece ListenBrainz'i **20 dakikada bir** kontrol eder; yeni dinleme varsa veriyi arka planda günceller,
açık uygulama (telefon dahil) kendini yeniler (`--refresh 10` ile sıklığı değiştir, `--refresh 0` ile kapat). Her çalıştırmada da yeni dinlemeleri çeker ve **sadece son Takeout'tan sonraki** dinlemeleri ekler; yeni Takeout
gelince o dönem Takeout'un kayıtlarıyla (atlamalar dahil) değiştirilir, hiçbir dinleme iki kez sayılmaz.
Not: ListenBrainz şarkıyı yarısını dinleyince kaydeder, atlamaları kaydetmez; bu yüzden son haftaların atlama oranı Takeout gelene kadar eksik görünür.

## Sanatçı düzeltmeleri (`duzeltmeler.txt`)

Bazı hayran hesapları şarkıları kendi adıyla yüklüyor ve YouTube Music onları sanatçı sanıyor. Sitede ⚙ → **Sanatçı
düzeltmeleri** (ya da sanatçı sayfasındaki **Düzelt** düğmesi) ile kural ekle, sonra **Şimdi uygula**. Kurallar proje
klasöründeki `duzeltmeler.txt`'ye yazılır; dosyayı elle de düzenleyebilirsin, site açıklama satırlarını ve gruplamayı korur:

```
Tolga Karaoğlan => Farazi V Kayra      # yükleyeni gerçek sanatçıyla değiştir / birleştir
Pit10, Sansar Salvo => Pit10 + Sansar Salvo
Bir Kanal => -                         # listeden çıkar
```

Başlıkta sanatçı adı geçen hayran yüklemeleri ("Şarkı (ft. Kayra)") zaten otomatik olarak gerçek sanatçıya yazılır.

## YouTube API anahtarı (isteğe bağlı)

Gerekmez: video bilgileri (süre, kategori, kanal) anahtarsız da YouTube'dan alınır. Anahtarsız yöntem video başına bir
istek yaptığı için ilk işleme uzun sürebilir (dakikada ~1000 video; sonuçlar önbellekte kalır). Anahtar bunu 50'şer
toplu sorguyla hızlandırır: sitede ⚙ → **Gelişmiş** → YouTube API anahtarı (hemen denenir, `.env`'e kaydedilir).
Anahtar: console.cloud.google.com → yeni proje → "YouTube Data API v3"ü etkinleştir → Kimlik bilgileri → API anahtarı.

## Nasıl hesaplanıyor?

- Takeout gerçek dinleme süresini vermez: süre = bir sonraki kayda kadar geçen zaman (şarkı süresiyle sınırlı).
- Düet/feat şarkılar listelenen tüm sanatçılara sayılır.
- Normal YouTube'dan sadece gerçekten şarkı olan videolar alınır (Müzik kategorisi + "Sanatçı - Şarkı" başlığı veya bilinen sanatçı kanalı;
  podcast'ler ve 15 dk'dan uzun mix/belgeseller hariç).
- 30 saniyeden kısa çalmalar "atlanan" sayılır, dinleme sayısına girmez. 5 saniyeden kısa kayıtlar hiç sayılmaz:
  YT Music liste/albüm açılırken kuyruğun önceki şarkısını 0-4 sn'lik kayıt olarak bırakıyor.
- Shorts: ≤60 sn ya da ≤3 dk ve başlığında #shorts olan videolar (YouTube sayfasında gizlenebilir).
- Aynı şarkının klip / stüdyo / farklı yükleme sürümleri tek şarkıda birleştirilir.
- Albüm, yıl, kapak ve sanatçılar YouTube Music'ten (ytmusicapi) çekilir; her şey `cache/` içinde saklanır.

## Geliştirme (ortak çalışma)

```bash
git clone https://github.com/redensy/allwrap.git && cd allwrap
git config user.name "Adın"
git config user.email "<id>+<kullanıcı>@users.noreply.github.com"   # GitHub → Settings → Emails'teki adres
./run.sh --test      # anonim örnek veriyle hızlı deneme → http://localhost:8790
./run.sh             # kendi verinle (Takeout'u sitedeki kurulum ekranından yükle)
```

- Commit e-postası GitHub hesabındaki adreslerden biri olmalı; yoksa commit'ler profilde görünmez. Gizli repodaki
  katkıların grafikte sayılması için profilde *Contribution settings → Private contributions* açık olmalı.
- **Kişisel veri asla repoya girmez:** `data/`, `cache/`, `.env`, `app/data.js`, `dist/`, `duzeltmeler.txt` ve
  `dev/` (`dev/sample/ornek-takeout.zip` hariç) `.gitignore`'da. Herkesin Takeout'u, anahtarı ve düzeltmeleri kendi
  bilgisayarında kalır. `git status`'ta bunlardan biri görünürse commit etme.
- Çalışma düzeni: `main`'e doğrudan yazmak yerine dal aç (`git switch -c ozellik-adi`), push'la, GitHub'da pull
  request aç; diğerimiz bakıp birleştirir.
- Sitede değişiklik yapınca `app/sw.js`'teki `APP` sürümünü bir artır (yoksa tarayıcı eski dosyaları önbellekten gösterebilir).
- Her push'ta GitHub Actions (`kontrol`) kodu derler ve anonim örnekle baştan sona işler; kırmızıysa birleştirme.
- **Sürüm çıkarmak:** `git tag v1.2.0 && git push origin v1.2.0` → Actions Windows'ta `allwrap.exe`'yi derler, Release'i
  açar (notlar: `packaging/release-notes.md`). Exe'yi yerelde denemek: `pip install pyinstaller pillow && python packaging/build_exe.py`.

