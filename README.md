# allwrap. — kişisel müzik istatistiklerin

YouTube Music, YouTube, (isteğe bağlı) Spotify ve ListenBrainz geçmişinden yıl özeti tarzında, detaylı bir uygulama üretir.
Arayüz bir web uygulaması (PWA): Linux, Windows, macOS ve telefonda aynı şekilde çalışır, ana ekrana kurulabilir.

## Çalıştırma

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

**1. Takeout'u otomatik al (her ay):** takeout.google.com → sadece "YouTube ve YouTube Music"i seç →
"Tüm YouTube verileri dahil"den *geçmiş*, *müzik (kütüphane)* ve *oynatma listeleri*ni bırak, **biçimi JSON** yap →
Sonraki adım → Sıklık: **"1 yıl boyunca her ay dışa aktar"** (yoksa "2 ayda bir"). Google her seferinde e-postayla link yollar;
zip'i sitedeki ⚙ penceresine sürüklemen yeterli, kendiliğinden işlenir: önce birkaç saniyede bir ön izleme açılır,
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

## YouTube API anahtarı (önerilen)

Normal YouTube'da izlediğin müzik videolarını ayırmak, şarkı sürelerini ve kanal fotoğraflarını almak için kullanılır.
Sitede ⚙ → YouTube API anahtarı alanına yapıştır (çalışıp çalışmadığı hemen kontrol edilir; `.env`'e `YT_API_KEY=...` olarak kaydedilir).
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

