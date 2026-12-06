## 1.2.0'da yeni

- Görseller (kapaklar, sanatçı fotoğrafları) artık uzun YouTube taramasını beklemeden önce gelir.
- Hikâye: düğmeler hikâyeyi ileri/geri atlatmıyor; sese ses seviyesi kaydırıcısı eklendi.
- "Yılın favorileri" kartlarında favori şarkı ve favori sanatçı ayrı etiketlerle gösteriliyor.
- ListenBrainz için adım adım "Nasıl yapılır?" rehberi; bağlı değilse canlı kartında kırmızı nokta ve **Bağla**.
- Windows: veriler **Belgeler\allwrap**'ta (exe artık her yerden çalışır); uygulama olarak yüklenince başlık çubuğu temaya uyar.

## İndir

- **Windows:** `allwrap.exe`: kurulum yok, Python gerekmez. İstediğin yere koyup çift tıkla; uygulama penceresi açılır.
  Verilerin, ayarların ve raporun **Belgeler\allwrap** klasöründe tutulur (eski sürümün exe yanındaki verisi oraya taşınır).
  Windows "bilgisayarınız korundu" uyarısı verirse: **Ek bilgi → Yine de çalıştır** (exe imzasız olduğu için).
- **Linux / macOS / Python ile:** `allwrap-program.zip`: aç, `run.sh` (Windows'ta `run.bat`) çalıştır.

## Kullanım

1. Sitedeki **Google Takeout'u aç** düğmesiyle geçmişini iste (YouTube seçili gelir, rehber sitede).
2. Google'ın e-postasındaki zip'i siteye sürükle, **Verileri işle**'ye bas.
3. Önce birkaç saniyede ön izleme açılır; kapaklar ve ayrıntılar arkadan gelir.

API anahtarı gerekmez (Ayarlar → Gelişmiş'ten girilirse ilk işleme hızlanır).
