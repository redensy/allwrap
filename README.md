# allwrap. — kişisel müzik istatistiklerin

YouTube Music, YouTube, Spotify ve ListenBrainz dinleme geçmişinden, yıl sonu özetlerine benzeyen ama **her gün
bakabileceğin** kişisel bir müzik uygulaması üretir: en çok dinlediğin şarkılar, sanatçılar, albümler, saat saat
dinleme alışkanlıkların, hikaye modu, paylaşım görselleri ve video.

- Her şey **kendi bilgisayarında** işlenir. Verin hiçbir sunucuya gönderilmez, hesap açman gerekmez.
- Bilgisayarda kendi penceresinde açılır; aynı Wi-Fi'deki **telefondan da** bakabilir, ana ekrana uygulama gibi ekleyebilirsin.
- Türkçe ve İngilizce.

> Geliştirici misin? Kodun yapısı ve katkı kuralları için: [GELISTIRME.md](GELISTIRME.md)

---

## 1. Kurulum

**Windows**
1. [Releases](https://github.com/redensy/allwrap/releases) sayfasından `allwrap.exe`'yi indir, istediğin yere koy, çift tıkla.
2. "Windows bilgisayarınızı korudu" uyarısı çıkarsa **Ek bilgi → Yine de çalıştır** (program imzasız, o yüzden çıkıyor).
3. Pencere açılmazsa saatin yanındaki simge alanına bak: allwrap orada çalışır (sağ tık → **Aç** / **Klasörü aç** / **Çıkış**).

Kurulum ya da Python gerekmez. Verilerin **Belgeler\allwrap** klasöründe durur.

**Linux / macOS**
Kodu indir (yeşil **Code → Download ZIP**), klasörde `run.sh`'i çalıştır. İlk açılışta gerekenleri kendisi kurar
(bilgisayarda Python 3 olmalı). Python kurulu bir Windows'ta da `run.bat` aynı işi görür.

## 2. İlk açılış: verini yükle

İlk açılışta kurulum ekranı gelir. Senden sadece geçmişini içeren zip dosyası istenir:

1. Sitedeki **Google Takeout'u aç** düğmesine bas (YouTube seçili açılır).
2. "Tüm YouTube verileri dahil"e tıkla → sadece **geçmiş**, **müzik (kütüphane)** ve **oynatma listeleri** kalsın.
3. **Birden çok biçim** → geçmiş için **JSON** seç.
4. Dışa aktarmayı oluştur. Google birkaç dakika–birkaç saat içinde e-postayla indirme linki yollar.
5. İnen zip'i allwrap'e **sürükle-bırak** (ya da "göz at"). Açmana gerek yok.

Birkaç saniye içinde bir ön izleme açılır; kapaklar, albümler ve sanatçı fotoğrafları arkadan gelir (ilerleme sol
alttaki kartta). İlk seferde geçmişin büyükse bu birkaç dakika–yarım saat sürebilir; sonraki açılışlar hızlıdır.

**Spotify da kullanıyorsan (isteğe bağlı):** spotify.com → Hesap → Gizlilik ayarları → **Extended streaming history**
iste. Gelen zip'i aynı şekilde sürükle-bırak; iki geçmiş birleştirilir.

## 3. Güncel tutmak

**Takeout'u düzenli al:** Google Takeout'ta "Sıklık" adımında **düzenli dışa aktarma**'yı seç (1 yıl boyunca 2 ayda
bir). Her e-posta geldiğinde yeni zip'i ⚙ penceresine sürükle ve **Verileri işle**'ye bas. Eski zip'leri silebilirsin;
dursalar da hiçbir dinleme iki kez sayılmaz. Bir yıl dolunca düzenli dışa aktarmayı yeniden kur.

**Aradaki günleri anında görmek için (ListenBrainz, isteğe bağlı):** Takeout bir ay geriden gelebilir. Ücretsiz
[ListenBrainz](https://listenbrainz.org) dinlediklerini anlık kaydeder, allwrap da 20 dakikada bir oradan çeker.

1. listenbrainz.org'da hesap aç, kullanıcı adını not et.
2. **Android telefon:** [Pano Scrobbler](https://github.com/kawaiiDango/pano-scrobbler) kur → ListenBrainz hesabını bağla →
   bildirim erişimine izin ver → YouTube Music, YouTube ve Spotify'ı seç.
3. **Bilgisayar:** tarayıcına [Web Scrobbler](https://web-scrobbler.com) eklentisini kur → Ayarlar → Hesaplar → ListenBrainz.
4. allwrap'te ⚙ → **ListenBrainz kullanıcı adı**'nı yaz.

Yeni Takeout gelince o dönem Takeout'taki kayıtlarla değiştirilir. Not: ListenBrainz atlanan şarkıları kaydetmez, bu
yüzden son haftaların "atlama oranı" Takeout gelene kadar eksik görünür.

## 4. Telefondan bakmak

allwrap bilgisayarda açıkken telefonun **aynı Wi-Fi**'deyse, ⚙ penceresindeki **Telefondan erişim** bölümünde yazan adresi telefonun tarayıcısında aç.
Tarayıcı menüsünden **Ana ekrana ekle** dersen uygulama gibi açılır. Ayarlar ve veri yükleme güvenlik için sadece
bilgisayardan yapılabilir. Telefondan erişimi kapatmak için ⚙ → **Telefondan erişim**.

## 5. Paylaşmak

- **Hikaye:** Genel Bakış'taki hikaye düğmesi yıl özetini sayfa sayfa gösterir.
- **Görsel:** listelerdeki ve sanatçı sayfasındaki paylaş düğmeleri hazır kartlar üretir; kart oluşturucuyla kendin de düzenleyebilirsin.
- **Video:** "🎬 Video olarak indir" 1080×1920'lik bir hikaye videosu kaydeder (~40 sn, sekme açık kalmalı).
  Chrome/Edge doğrudan MP4 verir. Video sessizdir; müziği paylaşırken eklersin.
- **Tüm uygulamayı tek dosya olarak:** `run.sh --export` (Windows: `run.bat --export`) `dist/` klasörüne tek bir HTML üretir. Çıkan HTML dosyasını WhatsApp/e-posta ile
  gönderebilirsin; karşı taraf kurulum yapmadan açar. Arama geçmişin ve müzik dışı YouTube izlemelerin varsayılan olarak
  **dahil edilmez**.

## 6. Yanlış görünen sanatçılar

Bazı hayran kanalları şarkıları kendi adıyla yükler; YouTube Music de o kanalı sanatçı sanar. Düzeltmek için sanatçı
sayfasındaki **Düzelt** düğmesine bas (ya da ⚙ → **Sanatçı düzeltmeleri**), sonra **Şimdi uygula**. Yapabileceklerin:

- yükleyeni gerçek sanatçıyla değiştirmek / iki sanatçıyı birleştirmek,
- bir kanalı listeden tamamen çıkarmak.

Kurallar `duzeltmeler.txt` dosyasında saklanır, yeni veri gelince de uygulanır.

## 7. Sık sorulanlar

**Neden bazı sanatçıların fotoğrafı yerine şarkı kapağı var?**
YouTube Music'te sanatçı sayfası olmayan (genelde sadece hayran yüklemesi olan) sanatçıların gerçek fotoğrafı
bulunamaz; onların yerine en çok dinlediğin şarkısının görseli gösterilir.

**Dinleme süreleri tam doğru mu?**
Takeout gerçek dinleme süresini vermez; süre, bir sonraki şarkıya kadar geçen zamandan tahmin edilir (şarkının
uzunluğunu aşmaz). Toplamlar bu yüzden yaklaşıktır ama sıralamalar güvenilirdir.

**Hangi kayıtlar sayılmıyor?**
30 saniyeden kısa çalmalar "atlanan" sayılır, dinlemeye girmez. 5 saniyeden kısa kayıtlar hiç sayılmaz (YT Music liste
açarken böyle sahte kayıtlar bırakıyor). Normal YouTube'dan sadece gerçekten şarkı olan videolar alınır; podcast'ler ve
15 dakikadan uzun mix'ler hariç. Düetler tüm sanatçılara sayılır; aynı şarkının klip / stüdyo sürümleri tek şarkıdır.

**2022–2023 neden boş görünüyor?**
YouTube geçmişin o dönemde kapalıysa Google'da kayıt yoktur; allwrap da göremez.

**İlk işleme çok uzun sürüyor.**
Video bilgileri tek tek alınıyor. Hızlandırmak istersen ⚙ → Gelişmiş → **YouTube API anahtarı** gir (ücretsiz:
console.cloud.google.com → yeni proje → "YouTube Data API v3"ü etkinleştir → Kimlik bilgileri → API anahtarı).
Gerekli değildir; sonuçlar önbellekte kaldığı için bu bekleme sadece ilk seferde olur.

**Site eski hâliyle açılıyor / güncelleme görünmüyor.**
Sayfada Ctrl+Shift+R yap. Telefonda uygulamayı kapatıp yeniden aç.

**Bir şeyler ters gitti.**
Üst çubuktaki **Konsol** (ya da Ctrl+\`) programın ne yaptığını gösterir. Windows'ta aynı kayıt `Belgeler\allwrap\allwrap.log`'da.
Hata bildirirken bu çıktıyı ekle (içinde kişisel veri olup olmadığına bir göz at).

**Verimi silmek / yedeklemek istiyorum.**
⚙ penceresinde yedek alma, geri yükleme ve sıfırlama var. Elle silmek istersen `data`, `cache` ve `.env`'i silmen yeterli.

## 8. Gizlilik

- Takeout dosyaların, ayarların ve önbellek sadece bu bilgisayarda durur.
- İnternete yalnızca şarkı/sanatçı bilgisi ve kapak almak için YouTube'a (isteğe bağlı Spotify kapakları ve ListenBrainz'e) çıkılır;
  bu isteklerde geçmişin gönderilmez, sadece tek tek video/sanatçı kimlikleri sorulur.
- Hiç internete çıkmadan açmak için: `./run.sh --offline`.

## 9. Kod imzalama politikası

Windows sürümleri ücretsiz olarak [SignPath.io](https://about.signpath.io) ile imzalanır, sertifika
[SignPath Foundation](https://signpath.org)'ındır.

- Sadece bu repodaki koddan, GitHub Actions'ta (`.github/workflows/release.yml`) derlenen dosyalar imzalanır.
- Yazar ve onaylayan: [redensy](https://github.com/redensy). Her imza isteğini elle onaylar.
- Gizlilik: allwrap kişisel verini hiçbir yere göndermez (bkz. 8. Gizlilik). İnternete yalnızca kullanıcı istediğinde
  ya da bilgi/kapak almak için YouTube, YouTube Music, Spotify ve ListenBrainz'e çıkar.

## Privacy (English)

allwrap does not collect, transmit or store any user data on external servers. Your Google Takeout / Spotify exports,
settings and caches stay on your own computer. The app only contacts YouTube, YouTube Music, Spotify and ListenBrainz to
look up public track/artist information and cover images (individual video/artist IDs, never your history), and it can
run fully offline with `--offline`. There is no telemetry and no account.

## Code signing policy (English)

Windows releases use free code signing provided by [SignPath.io](https://about.signpath.io), certificate by
[SignPath Foundation](https://signpath.org). Only binaries built by GitHub Actions from this repository are signed;
every signing request is manually approved by the maintainer ([redensy](https://github.com/redensy)).

## Lisans

[MIT](LICENSE)

## Ek: komut satırı seçenekleri

Normal kullanımda gerekmez; her şey sitedeki ⚙'dan yapılabilir.

```bash
./run.sh              # aç ve veriyi işle (Windows: run.bat)
./run.sh --serve      # veriyi tekrar işlemeden sadece aç
./run.sh --no-lan     # telefondan erişimi kapat
./run.sh --offline    # internete çıkmadan, sadece önbellekle
./run.sh --refresh 10 # ListenBrainz'i 10 dakikada bir kontrol et (0 = kapalı)
./run.sh --export     # paylaşmak için tek dosyalık HTML (dist/)
./run.sh --export-full  # aynısı + arama geçmişi ve müzik dışı YouTube izlemeleri
./run.sh --test       # anonim örnek veriyle dene (gerçek verine dokunmaz)
```

Normal tarayıcıda açılmasını istersen ortam değişkeni `ALLWRAP_BROWSER=1`.
