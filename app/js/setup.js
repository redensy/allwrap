/* Kurulum ve ayarlar: API anahtarı, ListenBrainz kullanıcı adı, Takeout yükleme, arka plandaki veri işlemenin canlı durumu.
   Sadece run.sh/run.bat sunucusunda çalışır (tek dosyalık paylaşım HTML'inde gizli). */
'use strict';
/* Salt okunur geliştirici konsolu: sunucunun /api/log çıktısını canlı gösterir. Komut çalıştırmaz. */
const Con = (() => {
  const $ = s => document.querySelector(s);
  let last = 0, lines = [], timer = 0, follow = true, q = '', errs = false;
  const ERR = /traceback|error|exception|hata|başarısız|failed|^\s*!|^\s+File "/i;
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const tm = ts => new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const isErr = l => l[2] === 'err' || ERR.test(l[3]);
  const cls = l => isErr(l) ? 'e' : /^\[(\d+\/\d+|\+)\]/.test(l[3]) ? 'h' : /✓|⇪|▶/.test(l[3]) ? 'ok' : '';
  async function poll() {
    clearTimeout(timer);
    if ($('#conSheet').hidden) return;
    try {
      const r = await fetch('api/log?since=' + last, { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        if (j.last < last) { lines = []; last = 0; return poll(); }  // sunucu yeniden başladı
        last = j.last;
        if (j.lines.length) { lines = lines.concat(j.lines).slice(-2000); draw(); }
      }
    } catch { /* sunucu kapalı */ }
    timer = setTimeout(poll, document.hidden ? 5000 : 1000);
  }
  function draw() {
    const out = $('#conOut'), ql = q.toLocaleLowerCase();
    const shown = lines.filter(l => (!errs || isErr(l)) && (!ql || l[3].toLocaleLowerCase().includes(ql)));
    out.innerHTML = shown.length ? shown.map(l => `<div class="cl ${cls(l)}"><time>${tm(l[1])}</time><span>${esc(l[3])}</span></div>`).join('')
      : `<div class="cl none">${Setup.tx('empty')}</div>`;
    $('#conCount').textContent = `${shown.length.toLocaleString()} / ${lines.length.toLocaleString()}`;
    if (follow) out.scrollTop = out.scrollHeight;
  }
  function open() {
    const sh = $('#conSheet'), tx = Setup.tx;
    sh.innerHTML = `<div class="con-box"><div class="con-head"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 8 4 4-4 4M12 17h7"/></svg>
        <div><b>${tx('console')}</b><small>${tx('consoleD')}</small></div>
        <input id="conQ" type="search" placeholder="${tx('filter')}" spellcheck="false" value="${esc(q)}">
        <label class="con-tg"><input type="checkbox" id="conErr" ${errs ? 'checked' : ''}> ${tx('errorsOnly')}</label>
        <label class="con-tg"><input type="checkbox" id="conFol" ${follow ? 'checked' : ''}> ${tx('follow')}</label>
        <button class="btn sm glass" id="conCopy" type="button">${tx('copy')}</button>
        <button class="icon-btn" id="conClose" aria-label="${t('aClose')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <div class="con-out" id="conOut" tabindex="0"></div><div class="con-foot" id="conCount"></div></div>`;
    sh.hidden = false;
    $('#conClose').onclick = close;
    $('#conQ').oninput = e => { q = e.target.value; draw(); };
    $('#conErr').onchange = e => { errs = e.target.checked; draw(); };
    $('#conFol').onchange = e => { follow = e.target.checked; draw(); };
    $('#conOut').onscroll = e => {  // yukarı kaydırınca takip dursun, en alta inince devam etsin
      const o = e.target, end = o.scrollTop + o.clientHeight >= o.scrollHeight - 6;
      if (end !== follow) { follow = end; $('#conFol').checked = end; }
    };
    $('#conCopy').onclick = () => navigator.clipboard.writeText(lines.map(l => `${tm(l[1])}  ${l[3]}`).join('\n')).then(() => UI.toast(tx('copied')));
    draw(); poll();
  }
  function close() { $('#conSheet').hidden = true; clearTimeout(timer); }
  function init() {
    $('#conSheet').onclick = e => { if (e.target.id === 'conSheet') close(); };
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !$('#conSheet').hidden) { e.stopImmediatePropagation(); close(); }
      else if (e.key === '`' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#conSheet').hidden ? open() : close(); }
    }, true);
  }
  return { open, init };
})();

// Tarayıcı "uygulama olarak yükle"yi destekliyorsa (Chrome/Edge) olayı erkenden yakala; Ayarlar'da düğme olur
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
addEventListener('appinstalled', () => { installEvt = null; const r = document.querySelector('#installRow'); if (r) r.remove(); });

const Setup = (() => {
  const $ = s => document.querySelector(s);
  const ON = /^https?:/.test(location.protocol);
  const WEB = !!window.WebApi;  // web sürümü: sunucu rolünü tarayıcı (js/webapi.js) üstlenir
  const L = {
    tr: {
      welcome: 'Hoş geldin', welcomeD: 'Dinleme geçmişini yükle, gerisini allwrap halletsin. Her şey bu bilgisayarda kalır.',
      dataDW: 'Daha önce aldığın bir allwrap yedeğin varsa buradan yükle: veriler yeniden işlenmeden hemen geri gelir.',
      tab_data: 'Veri', tabd_data: 'Takeout yükle, yeniden işle, düzeltmeler, yedek', tab_pl: 'Platformlar', tabd_pl: 'ListenBrainz, YouTube Music, Spotify, API anahtarı', tab_look: 'Görünüm', tabd_look: 'Renk teması, stil, arka plan', tab_dev: 'Cihaz', tabd_dev: 'Telefondan erişim, uygulama olarak yükle',
      themeH: 'Renk teması', themeD: 'Uygulamanın, grafiklerin ve paylaşım görsellerinin renkleri.', themeDW: 'Uygulamanın renkleri. Sonra Ayarlar\'dan istediğin zaman değiştirebilirsin.', styleH: 'Stil', experimental: 'Deneysel', styleD: 'Köşeler, yüzeyler ve yazı tipi. Renk temasıyla birlikte kullanılır. Deneysel: bazı ekranlarda pürüz olabilir.', st_default: 'Varsayılan', st_sharp: 'Keskin', st_minimal: 'Minimal', st_neon: 'Neon', st_retro: 'Retro', st_bubble: 'Kabarcık', st_editorial: 'Dergi', st_chrome: 'Krom', st_aero: 'Aero (Win7)', st_xp: 'XP (Luna)', bgH: 'Arka plan görseli', bgD: 'Bilgisayarından bir görsel seç; sadece bu tarayıcıda saklanır. Her stille çalışır, en iyi Aero ile durur.', bgPick: 'Görsel seç', bgClear: 'Kaldır', bgErr: 'Görsel yüklenemedi (çok büyük olabilir).', th_sunset: 'Gün batımı', th_ocean: 'Okyanus', th_forest: 'Orman', th_violet: 'Mor', th_amber: 'Kehribar', th_mono: 'Siyah beyaz',
      dataH: 'Verilerin', dataD: 'İşlenmiş verinin yedeğini al ya da eski bir yedeğe dön. Geri yükleme yeniden işleme beklemeden hemen uygulanır; önce mevcut hâl otomatik olarak <code>yedekler/</code> klasörüne kaydedilir.',
      bkInputs: 'Takeout dosyalarını da ekle (büyük olabilir)', bkSettings: 'Ayarları da ekle (API anahtarı, ListenBrainz adı, düzeltmeler)',
      bkDl: 'Yedek indir', bkUp: 'Yedekten geri yükle', bkMaking: 'Yedek hazırlanıyor…', bkDone: 'Yedek indirildi', bkRestoring: 'Yedek yükleniyor…',
      bkRestored: 'Yedek geri yüklendi, uygulama yenileniyor…', bkSaved: 'Önceki hâl kaydedildi: yedekler/{f}',
      dangerH: 'Tehlikeli bölge', resetD: 'Uygulamayı ilk kurulduğu hâle döndürür: işlenmiş veri, önbellekler ve yüklenen Takeout dosyaları silinir.',
      resetB: 'Kullanıcı verilerini sil', resetT: 'Tüm verilerin silinsin mi?',
      resetW: 'İşlenmiş veri, önbellekler (kapaklar, eşleştirmeler) ve yüklenen Takeout dosyaları silinecek. Tekrar kullanmak için Takeout\'u yeniden yükleyip işlemen gerekir. Silmeden önce otomatik yedek alınır (<code>yedekler/</code>).',
      resetS: 'Ayarları ve tercihleri de sil (API anahtarı, ListenBrainz adı, düzeltmeler)', resetType: 'Onaylamak için <b>SİL</b> yaz', resetGo: 'Kalıcı olarak sil', cancel: 'Vazgeç',
      resetDone: 'Veriler silindi',
      settings: 'Ayarlar ve veri', s1: 'Takeout dosyalarını yükle', s1d: 'Google\'ın e-postasındaki linkten indirdiğin .zip dosyalarını açmadan, olduğu gibi buraya bırak. Spotify\'dan gelen .zip de olur.',
      t1: 'Dinleme geçmişini al ve yükle', t1d: 'Google, YouTube geçmişini <b>Takeout</b> adlı veri indirme sayfasından verir.', t1b: 'Google Takeout\'u aç',
      t1wait: '<b>Beklerken siteyi kapatabilirsin.</b> Seçimlerin bu tarayıcıda kalır; geri gelince buradan devam edersin.',
      t1sp: 'Spotify da kullanıyorsan (isteğe bağlı)', t1up: 'E-posta geldiyse: dosyayı buraya yükle', optional: 'İsteğe bağlı', wzBk: 'Yedeğin var mı?', wzQ1T: 'Dinleme geçmişini içe aktaralım mı?', wzQ1D: 'Nerede müzik dinliyorsun? Birden fazla seçebilirsin.', wzSkip: 'Şimdilik geç', wzNext: 'Devam', wzBack: 'Geri', wz2T: 'Geçmişini iste ve yükle', wz2D: 'Geçmişin birkaç saat ile birkaç gün içinde e-postayla gelir. Şimdi iste, gelince aşağıya yükle.', wzYtH: 'YouTube Music ve YouTube', wzQ2T: 'Yeni dinlediklerin kendiliğinden eklensin mi?', wzQ2D: 'İsteğe bağlı. Ücretsiz bir ListenBrainz hesabıyla dinlediğin şarkılar dakikalar içinde gelir. Kurmazsan ara sıra yeni geçmiş yüklersin.', wzYes: 'Evet, kuralım', wzNo: 'Şimdilik hayır', wzEndT: 'Son adım', wzEndOk: 'Dosyaların hazır. “Verileri işle”ye bas, istatistiklerin birkaç dakikada açılır.', wzEndWait: 'Dosyan henüz yüklenmedi. E-posta gelince bu sayfayı aç, kaldığın yerden devam edersin.', wzEndNone: 'Geçmiş seçmedin. Örnek veriyle gezebilir ya da istediğin zaman geri dönebilirsin.',  soon: 'Yakında', amSoon: 'Planda var, henüz desteklenmiyor.',
      g1: '<b>Tüm YouTube verileri dahil</b>\'e tıkla; sadece <b>geçmiş</b>, <b>müzik</b> ve <b>oynatma listeleri</b> kalsın.',
      g2: '<b>Birden çok biçim</b>\'e tıkla, <b>geçmiş</b>i <b>JSON</b> yap (unutursan HTML de işlenir).', g3: '<b>Sonraki adım</b>\'a geç. İstersen sıklığı <b>12 ay boyunca her 2 ayda bir</b> yap: yeni geçmiş kendiliğinden gelir.',
      g4: '<b>Dışa aktarma oluştur</b>\'a bas. E-posta <b>birkaç saat, bazen 1–2 gün</b> içinde gelir.',
      g5: 'E-postadaki .zip\'i indirip aşağıya bırak.',
      inst: 'Uygulama olarak yükle', instD: 'Başlat menüsüne ve masaüstüne allwrap kısayolu eklenir, kendi penceresinde açılır. allwrap kapalıyken bile son raporun görünür.', instB: 'Yükle',
      adv: 'Gelişmiş', advNoKey: 'API anahtarı yok, anahtarsız çalışıyor', advKey: 'API anahtarı kayıtlı (••••{k})',
      drop: 'Dosyaları buraya sürükle', browse: 'ya da <u>göz at</u>', dropHere: 'Bırak, yükleyelim',
      s2: 'YouTube API anahtarı', s2d: 'Gerekli değil: anahtarsız da çalışır. Anahtar ilk işlemeyi çok hızlandırır (video bilgileri 50\'şer alınır). <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">Google Cloud</a> → YouTube Data API v3 → Kimlik bilgileri → API anahtarı.',
      plH: 'Bağlı platformlar', plD: 'İsteğe bağlı. Kurarsan yeni dinlediklerin dakikalar içinde eklenir ve “şu an çalıyor” görünür; kurmazsan ara sıra yeni geçmiş yüklersin.',
      lbAccH: 'ListenBrainz hesabı', lbAccD: 'Dinlediklerini kaydeden ücretsiz bir site: müzik uygulaman ona bildirir, allwrap oradan okur.',
      plHow: 'Nasıl bağlanır?', plTakeout: 'Takeout: {n} dosya yüklü', plNoTakeout: 'Geçmiş henüz yüklenmedi (1. adım)',
      needRestart: 'Bu özellik için allwrap\'i kapatıp yeniden aç (sunucu eski sürüm).',
      plLiveLb: 'Canlı takip (ListenBrainz)', plLbN: '{n} dinleme geldi · cihaz ayrıntısı için allwrap\'i yeniden başlat',
      plNoLive: 'Canlı takip bağlı değil', plNeedLb: 'Canlı takip için önce yukarıdan ListenBrainz kullanıcı adını kaydet.',
      plSpHist: 'Geçmiş dosyası: {n} dinleme', plSpNoHist: 'Geçmiş dosyası yüklenmedi', plCount: '{n} dinleme · son: {d}',
      cl_android: 'Android (Pano Scrobbler)', cl_pear: 'Bilgisayar (Pear Desktop)', cl_web: 'Tarayıcı (Web Scrobbler)', cl_spotify: 'Canlı (ListenBrainz ↔ Spotify)', cl_other: 'Diğer uygulamalar',
      spLiveT: '🟢 Canlı takip (tüm cihazlar, iPhone dahil)', spHistT: '📦 Geçmiş dinlemeler (tek seferlik)',
      ago_now: 'az önce', ago_m: '{n} dk önce', ago_h: '{n} sa önce', ago_d: '{n} gün önce',
      ykHow: 'Anahtar nasıl alınır? (ücretsiz, ~5 dk)',
      ykS: ['<a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud Console</a>\'a Google hesabınla gir ve yeni bir proje oluştur (ad önemli değil, ör. “allwrap”). Kart bilgisi istenmez.', '<a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">YouTube Data API v3</a> sayfasında <b>Etkinleştir</b>\'e bas.', 'Sol menüden <b>Kimlik bilgileri</b> → <b>Kimlik bilgisi oluştur</b> → <b>API anahtarı</b>. Çıkan <code>AIza…</code> ile başlayan anahtarı kopyala.', 'İsteğe bağlı ama önerilir: anahtarın yanındaki <b>Düzenle</b> → <b>API kısıtlamaları</b> → sadece YouTube Data API v3. Böylece anahtar başka bir şey için kullanılamaz.', 'Anahtarı aşağıya yapıştırıp <b>Kaydet</b>\'e bas: allwrap hemen dener, çalışırsa kaydeder. Günlük ücretsiz kota bu uygulama için fazlasıyla yeterli.'],
      lbIntro: 'ListenBrainz ücretsiz, açık kaynak bir dinleme kaydı servisi. Müzik uygulaması her şarkıyı ona bildirir (“scrobble”), allwrap da oradan okur. Önce hesabı aç, sonra dinlediğin her cihaz için aşağıdan ilgili rehberi izle.',
      lbAcc: 'ListenBrainz hesabı nasıl açılır? (bir kez)',
      lbAccS: ['<a href="https://listenbrainz.org/login/" target="_blank" rel="noopener">listenbrainz.org</a>\'da ücretsiz bir <b>MetaBrainz hesabı</b> aç ve giriş yap.', '<a href="https://listenbrainz.org/settings/" target="_blank" rel="noopener">Ayarlar</a> sayfasındaki <b>User token</b> (kullanıcı token\'ı) değerini kopyala. Bu, uygulamaların senin adına dinleme göndermesini sağlayan şifre gibi bir anahtar; kimseyle paylaşma.', 'Aşağıdaki rehberlerde “token\'ı yapıştır” denen yere bunu yapıştıracaksın.'],
      lbPlat: [
        ['🌐 Bilgisayar — tarayıcıda YouTube Music', ['<a href="https://web-scrobbler.com/" target="_blank" rel="noopener">Web Scrobbler</a> eklentisini kur (Chrome, Firefox, Edge).', 'Eklenti simgesine tıkla → <b>Ayarlar</b> (dişli) → <b>Hesaplar</b> → <b>ListenBrainz</b> → <b>Giriş yap</b>; token isterse yapıştır.', 'music.youtube.com\'da bir şarkı aç: eklenti simgesinde şarkı adı görünüyorsa çalışıyor. Şarkı yarısına (ya da 4 dk\'ya) gelince ListenBrainz\'e kaydedilir.', 'Spotify\'ın web oynatıcısını (open.spotify.com) da aynı eklenti yakalar, ama Spotify için aşağıdaki “Spotify” yolu daha sağlam.']],
        ['🖥️ Bilgisayar — Pear Desktop uygulaması', ['<a href="https://peardesktop.com/" target="_blank" rel="noopener">Pear Desktop</a> (eski adıyla “YouTube Music Desktop”, th-ch) YouTube Music\'i ayrı pencerede açan ücretsiz uygulama; ListenBrainz desteği hazır gelir.', 'Uygulamada üst menüden <b>Eklentiler</b> (Plugins) → <b>Scrobbler</b>\'ı aç.', 'Aynı menüde Scrobbler ayarlarından <b>ListenBrainz</b>\'i etkinleştir ve token\'ı yapıştır.', 'Bir şarkı çal; birkaç dakika sonra ListenBrainz profilinde görünmeli.']],
        ['🤖 Android — YouTube Music uygulaması', ['<a href="https://github.com/kawaiiDango/pano-scrobbler" target="_blank" rel="noopener">Pano Scrobbler</a>\'ı kur (Play Store\'da ya da GitHub\'da ücretsiz).', 'İlk açılışta <b>bildirim erişimi</b> izni iste­diğinde ver: çalan şarkıyı bu sayede görür.', '<b>Hesap ekle</b> → <b>ListenBrainz</b> → token\'ı yapıştır.', 'Ayarlarda <b>YouTube Music</b>\'in işaretli olduğundan emin ol (scrobble yapılacak uygulamalar).', 'Telefonun <b>pil optimizasyonu</b> Pano Scrobbler\'ı kapatmasın: Ayarlar → Pil → Pano Scrobbler → Kısıtlama yok.']],
        ['🍎 iPhone / iPad', ['<b>Spotify</b>: sorun yok, aşağıdaki “Spotify” yolu iPhone\'da da çalışır (ListenBrainz Spotify\'dan kendisi çeker, telefona bir şey kurman gerekmez).', '<b>YouTube Music</b>: iOS başka uygulamaların çalan şarkısını okumaya izin vermediği için YouTube Music\'i canlı takip etmenin bilinen bir yolu yok. Bu dinlemeler bir sonraki <b>Takeout</b>\'la gelir; Takeout\'u “her 2 ayda bir” seçersen kendiliğinden gelmeye devam eder.']],
        ['🟢 Spotify (tüm cihazlar)', ['ListenBrainz → <a href="https://listenbrainz.org/settings/music-services/details/" target="_blank" rel="noopener">Ayarlar › Müzik servisleri</a> → <b>Spotify</b> → bağla ve izin ver.', 'Bu kadar: telefon, bilgisayar, hoparlör fark etmez, Spotify\'da çaldığın her şey ListenBrainz\'e kendiliğinden gelir.', 'Geçmişteki Spotify dinlemelerini de istiyorsan aşağıdaki 4. adımdaki “Spotify geçmişini nasıl alırım?” rehberine bak.']],
      ],
      spHow: 'Spotify geçmişini nasıl alırım?',
      spHowS: ['<a href="https://www.spotify.com/account/privacy/" target="_blank" rel="noopener">spotify.com/account/privacy</a>\'ya gir.', '<b>Genişletilmiş dinleme geçmişi</b>\'ni işaretle → <b>Veri iste</b>.', 'Gelen onay e-postasındaki bağlantıya tıkla.', 'Birkaç gün içinde (en geç 30) indirme linki gelir: .zip\'i buraya bırak.'],
      lbHow: 'Nasıl yapılır?', lbH1: '<a href="https://listenbrainz.org/login/" target="_blank" rel="noopener">listenbrainz.org</a>\'da ücretsiz bir <b>MetaBrainz hesabı</b> aç ve giriş yap.',
      lbH2: '<b>Spotify</b> kullanıyorsan: ListenBrainz → <a href="https://listenbrainz.org/settings/music-services/details/" target="_blank" rel="noopener">Ayarlar › Müzik servisleri</a> → Spotify\'ı bağla. Dinlemeler kendiliğinden gelir.',
      lbH3: '<b>YouTube Music (telefon)</b>: Android\'de <a href="https://github.com/kawaiiDango/pano-scrobbler" target="_blank" rel="noopener">Pano Scrobbler</a> uygulamasını kur, ListenBrainz\'i seç ve <a href="https://listenbrainz.org/settings/" target="_blank" rel="noopener">kullanıcı token</a>\'ını yapıştır.',
      lbH4: '<b>Bilgisayarda tarayıcıdan</b>: <a href="https://web-scrobbler.com/" target="_blank" rel="noopener">Web Scrobbler</a> eklentisini kur (Chrome/Firefox/Edge) → Hesaplar → ListenBrainz → token\'ı yapıştır.',
      lbH5: 'Profil adresindeki adı (<code>listenbrainz.org/user/<b>AD</b></code>) aşağıya yaz ve kaydet. Yeni dinlemeler birkaç dakikada burada görünür.',
      s3: 'ListenBrainz kullanıcı adı', s3d: 'İsteğe bağlı. Takeout\'tan sonraki dinlemeler ve "şu an çalıyor" için.',
      keyPh: 'AIza…', saved: 'Kayıtlı', keyHint: 'kayıtlı anahtar ••••{k}', save: 'Kaydet', remove: 'Kaldır', checking: 'Kontrol ediliyor…',
      keyOk: 'Anahtar çalışıyor, kaydedildi', keyRm: 'Anahtar kaldırıldı', lbOk: 'Kullanıcı adı kaydedildi',
      process: 'Verileri işle', reprocess: 'Yeniden işle', processing: 'İşleniyor…', needFiles: 'Önce en az bir Takeout dosyası yükle',
      done: 'Hazır', failed: 'Bir şeyler ters gitti', details: 'Ayrıntılar', uploading: 'Yükleniyor', upFail: 'Yüklenemedi',
      remoteOnly: 'Ayarlar ve yükleme sadece allwrap\'in çalıştığı bilgisayardan yapılabilir.',
      bgTitle: 'Veriler işleniyor', bgDone: 'Veriler güncellendi', reloadSoon: 'Yeni veri hazır, sayfa yenileniyor…',
      firstHint: 'İlk işleme biraz sürebilir (video bilgileri, kapaklar). Sayfayı kapatabilirsin, arka planda devam eder.',
      del: 'Sil', open: 'Uygulamayı aç',
      console: 'Konsol', consoleD: 'Sunucunun çıktısı (salt okunur)', follow: 'Sona kaydır', filter: 'Filtrele…', empty: 'Henüz kayıt yok',
      copy: 'Kopyala', copied: 'Kopyalandı', errorsOnly: 'Sadece hatalar',
      phPreview: 'Ön izleme hazırlanıyor', phCovers: 'Kapaklar ve görseller', phFull: 'YouTube videoları ve ayrıntılar', jobDone: 'Veriler güncel', jobFail: 'İşleme yarıda kaldı',
      s4: 'Telefondan erişim', s4d: 'Açıkken aynı Wi-Fi\'deki telefon ve tabletlerden de girebilirsin. Ayarlar yine sadece bu bilgisayardan değişir.',
      lanOn: 'Telefondan şu adresi aç:', lanOff: 'Kapalı: sadece bu bilgisayar.', lanBusy: 'Uygulanıyor…', copyUrl: 'Adresi kopyala',
      needFirst: 'Önce dinleme geçmişini yükle.', waitUpload: 'Yükleme bitince işleyebilirsin.', upDone: 'Yüklendi. Hazır olunca "Verileri işle"ye bas.',
      starting: 'Başlatılıyor…', noListens: 'İşleme bitti ama dosyalarda dinleme bulunamadı. Doğru Takeout\'u mu yükledin? (YouTube ve YouTube Music → geçmiş)',
      failD: 'İşleme hata verdi. Ayrıntılar konsolda.', backSetup: 'Ayarlara dön', keyFirst: 'Anahtar doğrulanamadı. Düzelt ya da alanı boşalt.',
      upTitle: 'Dosyalar yükleniyor', waitT: 'Müziğin hazırlanıyor', waitD: 'Takeout\'un işleniyor. İlk sonuçlar birkaç saniye içinde burada belirecek; kapaklar ve ayrıntılar arkadan gelir. İlerlemeyi soldaki karttan takip edebilirsin.',
      waitDm: 'Takeout\'un işleniyor. İlk sonuçlar birkaç saniye içinde burada belirecek; kapaklar ve ayrıntılar arkadan gelir.',
      startHint: 'Yükleme bitince aşağıdaki "Verileri işle" düğmesine bas.',
      showLog: 'Konsolu aç', previewNote: 'Şimdilik ön izleme: kapaklar ve bazı şarkılar birazdan gelecek.',
    },
    en: {
      welcome: 'Welcome', welcomeD: 'Upload your listening history and allwrap does the rest. Everything stays on this computer.',
      dataDW: 'Have an allwrap backup? Restore it here: your data comes back instantly, no reprocessing.',
      tab_data: 'Data', tabd_data: 'Upload Takeout, reprocess, fixes, backup', tab_pl: 'Platforms', tabd_pl: 'ListenBrainz, YouTube Music, Spotify, API key', tab_look: 'Appearance', tabd_look: 'Colour theme, style, background', tab_dev: 'Device', tabd_dev: 'Phone access, install as app',
      themeH: 'Colour theme', themeD: 'Colours of the app, charts and share images.', themeDW: 'App colours. You can change them in Settings any time.', styleH: 'Style', experimental: 'Experimental', styleD: 'Corners, surfaces and typeface. Works with any colour theme. Experimental: some screens may look rough.', st_default: 'Default', st_sharp: 'Sharp', st_minimal: 'Minimal', st_neon: 'Neon', st_retro: 'Retro', st_bubble: 'Bubble', st_editorial: 'Magazine', st_chrome: 'Chrome', st_aero: 'Aero (Win7)', st_xp: 'XP (Luna)', bgH: 'Background image', bgD: 'Pick an image from your computer; it is stored only in this browser. Works with every style, looks best with Aero.', bgPick: 'Choose image', bgClear: 'Remove', bgErr: 'Could not load the image (it may be too large).', th_sunset: 'Sunset', th_ocean: 'Ocean', th_forest: 'Forest', th_violet: 'Violet', th_amber: 'Amber', th_mono: 'Mono',
      dataH: 'Your data', dataD: 'Back up your processed data or go back to an older backup. Restoring applies instantly without reprocessing; the current state is saved to <code>yedekler/</code> first.',
      bkInputs: 'Include Takeout files (can be large)', bkSettings: 'Include settings (API key, ListenBrainz name, fixes)',
      bkDl: 'Download backup', bkUp: 'Restore from backup', bkMaking: 'Preparing backup…', bkDone: 'Backup downloaded', bkRestoring: 'Uploading backup…',
      bkRestored: 'Backup restored, reloading…', bkSaved: 'Previous state saved: yedekler/{f}',
      dangerH: 'Danger zone', resetD: 'Returns the app to a fresh install: processed data, caches and uploaded Takeout files are deleted.',
      resetB: 'Delete user data', resetT: 'Delete all your data?',
      resetW: 'Processed data, caches (covers, matches) and uploaded Takeout files will be deleted. To use the app again you need to upload and process your Takeout again. A backup is saved automatically first (<code>yedekler/</code>).',
      resetS: 'Also delete settings and preferences (API key, ListenBrainz name, fixes)', resetType: 'Type <b>SİL</b> to confirm', resetGo: 'Delete permanently', cancel: 'Cancel',
      resetDone: 'Data deleted',
      settings: 'Settings & data', s1: 'Upload your Takeout', s1d: 'Drop the .zip files from Google\'s email link here as they are, no need to unzip. The .zip from Spotify works too.',
      t1: 'Get and upload your listening history', t1d: 'Google hands out your YouTube history on its data download page, <b>Takeout</b>.', t1b: 'Open Google Takeout',
      t1wait: '<b>You can close the site while you wait.</b> Your choices stay in this browser; come back and continue here.',
      t1sp: 'If you also use Spotify (optional)', t1up: 'Got the email? Upload the file here', optional: 'Optional', wzBk: 'Have a backup?', wzQ1T: 'Shall we import your listening history?', wzQ1D: 'Where do you listen to music? Pick as many as you like.', wzSkip: 'Skip for now', wzNext: 'Continue', wzBack: 'Back', wz2T: 'Request and upload your history', wz2D: 'Your history arrives by email within a few hours to a few days. Request it now, upload it below when it comes.', wzYtH: 'YouTube Music and YouTube', wzQ2T: 'Add new listens automatically?', wzQ2D: 'Optional. With a free ListenBrainz account, songs you play show up within minutes. Without it, you upload a fresh history now and then.', wzYes: 'Yes, set it up', wzNo: 'Not now', wzEndT: 'Last step', wzEndOk: 'Your files are ready. Press “Process data” and your stats open in a few minutes.', wzEndWait: 'Your file isn\'t uploaded yet. Open this page when the email arrives and pick up where you left off.', wzEndNone: 'You didn\'t pick any history. Explore with sample data, or come back any time.',  soon: 'Coming soon', amSoon: 'Planned, not supported yet.',
      g1: 'Click <b>All YouTube data included</b>; keep only <b>history</b>, <b>music</b> and <b>playlists</b>.',
      g2: 'Click <b>Multiple formats</b> and set <b>history</b> to <b>JSON</b> (HTML works too if you forget).', g3: 'Go to <b>Next step</b>. Optionally set frequency to <b>every 2 months for 1 year</b> so new history arrives on its own.',
      g4: 'Click <b>Create export</b>. The email arrives in <b>a few hours, sometimes 1–2 days</b>.',
      g5: 'Download the .zip from the email and drop it below.',
      inst: 'Install as an app', instD: 'Adds an allwrap shortcut to the Start menu and desktop; it opens in its own window. Your last report shows even when allwrap is closed.', instB: 'Install',
      adv: 'Advanced', advNoKey: 'No API key, running keyless', advKey: 'API key saved (••••{k})',
      drop: 'Drop files here', browse: 'or <u>browse</u>', dropHere: 'Drop to upload',
      s2: 'YouTube API key', s2d: 'Not required: it works without one. A key makes the first run much faster (video info in batches of 50). <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">Google Cloud</a> → YouTube Data API v3 → Credentials → API key.',
      plH: 'Connected platforms', plD: 'Optional. Set it up and new listens are added within minutes, with “now playing”; skip it and you upload a fresh history now and then.',
      lbAccH: 'ListenBrainz account', lbAccD: 'A free site that logs what you play: your music app reports to it, allwrap reads from it.',
      plHow: 'How to connect', plTakeout: 'Takeout: {n} file(s) uploaded', plNoTakeout: 'History not uploaded yet (step 1)',
      needRestart: 'Restart allwrap to use this (the server is an older version).',
      plLiveLb: 'Live tracking (ListenBrainz)', plLbN: '{n} plays received · restart allwrap for per-device details',
      plNoLive: 'Live tracking not connected', plNeedLb: 'Save your ListenBrainz username above first to enable live tracking.',
      plSpHist: 'History file: {n} plays', plSpNoHist: 'No history file uploaded', plCount: '{n} plays · last: {d}',
      cl_android: 'Android (Pano Scrobbler)', cl_pear: 'Computer (Pear Desktop)', cl_web: 'Browser (Web Scrobbler)', cl_spotify: 'Live (ListenBrainz ↔ Spotify)', cl_other: 'Other apps',
      spLiveT: '🟢 Live tracking (all devices, iPhone too)', spHistT: '📦 Past listening (one-off)',
      ago_now: 'just now', ago_m: '{n} min ago', ago_h: '{n} h ago', ago_d: '{n} days ago',
      ykHow: 'How do I get a key? (free, ~5 min)',
      ykS: ['Sign in to <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud Console</a> and create a new project (any name, e.g. “allwrap”). No card needed.', 'On the <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">YouTube Data API v3</a> page, click <b>Enable</b>.', 'Left menu → <b>Credentials</b> → <b>Create credentials</b> → <b>API key</b>. Copy the key starting with <code>AIza…</code>.', 'Optional but recommended: <b>Edit</b> the key → <b>API restrictions</b> → YouTube Data API v3 only, so it can\'t be used for anything else.', 'Paste it below and click <b>Save</b>: allwrap tests it right away and saves it if it works. The free daily quota is more than enough.'],
      lbIntro: 'ListenBrainz is a free, open-source listening log. Your music app reports every song to it (“scrobbling”) and allwrap reads from there. Create the account first, then follow the guide for each device you listen on.',
      lbAcc: 'How to open a ListenBrainz account (once)',
      lbAccS: ['Create a free <b>MetaBrainz account</b> at <a href="https://listenbrainz.org/login/" target="_blank" rel="noopener">listenbrainz.org</a> and sign in.', 'Copy the <b>User token</b> from the <a href="https://listenbrainz.org/settings/" target="_blank" rel="noopener">Settings</a> page. It works like a password that lets apps send listens on your behalf; don\'t share it.', 'Wherever a guide below says “paste the token”, paste this.'],
      lbPlat: [
        ['🌐 Computer — YouTube Music in the browser', ['Install the <a href="https://web-scrobbler.com/" target="_blank" rel="noopener">Web Scrobbler</a> extension (Chrome, Firefox, Edge).', 'Click its icon → <b>Settings</b> (gear) → <b>Accounts</b> → <b>ListenBrainz</b> → <b>Sign in</b>; paste the token if asked.', 'Play a song on music.youtube.com: if the extension icon shows the title, it works. The song is logged once it reaches half (or 4 min).', 'It also catches Spotify\'s web player (open.spotify.com), but the “Spotify” route below is more reliable.']],
        ['🖥️ Computer — Pear Desktop app', ['<a href="https://peardesktop.com/" target="_blank" rel="noopener">Pear Desktop</a> (formerly “YouTube Music Desktop”, th-ch) is a free app that runs YouTube Music in its own window, with ListenBrainz support built in.', 'In the app, open <b>Plugins</b> from the top menu → enable <b>Scrobbler</b>.', 'In the Scrobbler settings, enable <b>ListenBrainz</b> and paste the token.', 'Play a song; it should show up on your ListenBrainz profile in a few minutes.']],
        ['🤖 Android — YouTube Music app', ['Install <a href="https://github.com/kawaiiDango/pano-scrobbler" target="_blank" rel="noopener">Pano Scrobbler</a> (free on Play Store or GitHub).', 'Grant <b>notification access</b> when it asks: that\'s how it sees what\'s playing.', '<b>Add account</b> → <b>ListenBrainz</b> → paste the token.', 'In its settings make sure <b>YouTube Music</b> is ticked among the apps to scrobble.', 'Don\'t let <b>battery optimisation</b> kill it: Settings → Battery → Pano Scrobbler → Unrestricted.']],
        ['🍎 iPhone / iPad', ['<b>Spotify</b>: fine, the “Spotify” route below works on iPhone too (ListenBrainz pulls from Spotify itself; nothing to install on the phone).', '<b>YouTube Music</b>: iOS doesn\'t let apps read what another app is playing, so there\'s no known way to track YouTube Music live. Those plays arrive with your next <b>Takeout</b>; schedule Takeout “every 2 months” and they keep coming automatically.']],
        ['🟢 Spotify (all devices)', ['ListenBrainz → <a href="https://listenbrainz.org/settings/music-services/details/" target="_blank" rel="noopener">Settings › Music services</a> → <b>Spotify</b> → connect and allow.', 'That\'s it: phone, computer or speaker, everything you play on Spotify reaches ListenBrainz on its own.', 'Want your past Spotify listening too? See “How do I get my Spotify history?” in step 4 below.']],
      ],
      spHow: 'How do I get my Spotify history?',
      spHowS: ['Go to <a href="https://www.spotify.com/account/privacy/" target="_blank" rel="noopener">spotify.com/account/privacy</a>.', 'Tick <b>Extended streaming history</b> → <b>Request data</b>.', 'Click the link in the confirmation email.', 'A download link arrives within a few days (30 at most): drop the .zip here.'],
      lbHow: 'How to?', lbH1: 'Create a free <b>MetaBrainz account</b> at <a href="https://listenbrainz.org/login/" target="_blank" rel="noopener">listenbrainz.org</a> and sign in.',
      lbH2: 'Using <b>Spotify</b>? ListenBrainz → <a href="https://listenbrainz.org/settings/music-services/details/" target="_blank" rel="noopener">Settings › Music services</a> → connect Spotify. Listens arrive automatically.',
      lbH3: '<b>YouTube Music (phone)</b>: install <a href="https://github.com/kawaiiDango/pano-scrobbler" target="_blank" rel="noopener">Pano Scrobbler</a> on Android, choose ListenBrainz and paste your <a href="https://listenbrainz.org/settings/" target="_blank" rel="noopener">user token</a>.',
      lbH4: '<b>Browser on a computer</b>: install the <a href="https://web-scrobbler.com/" target="_blank" rel="noopener">Web Scrobbler</a> extension (Chrome/Firefox/Edge) → Accounts → ListenBrainz → paste the token.',
      lbH5: 'Type the name from your profile URL (<code>listenbrainz.org/user/<b>NAME</b></code>) below and save. New listens show up here within minutes.',
      s3: 'ListenBrainz username', s3d: 'Optional. For listens after your Takeout and "now playing".',
      keyPh: 'AIza…', saved: 'Saved', keyHint: 'saved key ••••{k}', save: 'Save', remove: 'Remove', checking: 'Checking…',
      keyOk: 'Key works, saved', keyRm: 'Key removed', lbOk: 'Username saved',
      process: 'Process data', reprocess: 'Process again', processing: 'Processing…', needFiles: 'Upload at least one Takeout file first',
      done: 'Ready', failed: 'Something went wrong', details: 'Details', uploading: 'Uploading', upFail: 'Upload failed',
      remoteOnly: 'Settings and uploads only work on the computer running allwrap.',
      bgTitle: 'Processing data', bgDone: 'Data updated', reloadSoon: 'New data is ready, reloading…',
      firstHint: 'The first run can take a while (video info, covers). You can close the page, it keeps going in the background.',
      del: 'Delete', open: 'Open the app',
      console: 'Console', consoleD: 'Server output (read-only)', follow: 'Follow', filter: 'Filter…', empty: 'Nothing logged yet',
      copy: 'Copy', copied: 'Copied', errorsOnly: 'Errors only',
      phPreview: 'Building a preview', phCovers: 'Covers and artist images', phFull: 'YouTube videos and details', jobDone: 'Data is up to date', jobFail: 'Processing stopped',
      s4: 'Access from phone', s4d: 'When on, phones and tablets on the same Wi-Fi can open it too. Settings still only change from this computer.',
      lanOn: 'Open this address on your phone:', lanOff: 'Off: this computer only.', lanBusy: 'Applying…', copyUrl: 'Copy address',
      needFirst: 'Upload your listening history first.', waitUpload: 'You can process once the upload finishes.', upDone: 'Uploaded. Press "Process data" when you\'re ready.',
      starting: 'Starting…', noListens: 'Processing finished but no listens were found. Is it the right Takeout? (YouTube and YouTube Music → history)',
      failD: 'Processing failed. Details are in the console.', backSetup: 'Back to settings', keyFirst: 'Couldn\'t verify the key. Fix it or clear the field.',
      upTitle: 'Uploading files', waitT: 'Getting your music ready', waitD: 'Your Takeout is being processed. First results show up here in a few seconds; covers and details follow. Track progress in the card on the left.',
      waitDm: 'Your Takeout is being processed. First results show up here in a few seconds; covers and details follow.',
      startHint: 'When the upload finishes, press "Process data" below.',
      showLog: 'Open console', previewNote: 'Preview for now: covers and some songs are on their way.',
    },
  };
  const tx = (k, v) => { let s = (WEB && /^tabd_(pl|dev)$/.test(k) ? WebApi.tx(k) : null) ?? (L[LANG] || L.en)[k] ?? L.tr[k] ?? k; if (v) for (const x in v) s = s.split('{' + x + '}').join(v[x]); return s; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const mb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  const H = { 'X-Allwrap': '1' };
  const post = (url, body) => fetch(url, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status); return j; });

  // mode: 'setup' (veri yok, karşılama ekranı) | 'wait' (veri yok ama işleniyor: ana sayfa düzeni) | 'app'
  let st = null, baseVer = null, uploads = [], timer = 0, full = false, mode = 'app', logOpen = false, notified = false;
  const upActive = () => uploads.some(u => u.state === 'up' || u.state === 'wait');

  // ------------------------------------------------------------ durum yoklama
  async function poll() {
    clearTimeout(timer);
    if (!document.hidden) {
      try {
        const r = await fetch('api/status', { cache: 'no-store' });
        if (r.ok) { st = await r.json(); onStatus(); }
      } catch { /* sunucu kapalı */ }
    }
    const fast = st && (st.running || upActive());
    timer = setTimeout(poll, fast ? 1200 : full ? 4000 : doneAt ? 3000 : 12000);
  }

  // web: Drive kaydı başladı/bitti → kenar kartı sıradaki yoklamayı (12 sn'ye kadar) beklemesin
  document.addEventListener('allwrap:web', () => { if (st) { clearTimeout(timer); timer = setTimeout(poll, 50); } });

  const busy = () => upActive() || !$('#fixSheet').hidden || !$('#story').hidden || !$('#setupSheet').hidden || !$('#conSheet').hidden || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
  function onStatus() {
    if (typeof App !== "undefined") App.lbState(!!(st.settings && st.settings.lbUser));
    if (baseVer === null) baseVer = st.dataVer;
    // yeni veri yazıldı (rapor ya da Shorts sonrası güncelleme) → yenile
    const noData = !S || !S.n;
    if (st.hasData && st.dataVer && (st.dataVer !== baseVer || noData)) {
      if (noData && mode === 'wait' && !upActive()) return WEB ? (baseVer = st.dataVer, App.refreshData()) : reload();  // ilk veri geldi → gerçek ana sayfa (web: işleme sayfada sürüyor, yenileme)
      // veri zaten vardı: sayfayı yenilemeden yerinde güncelle (meşgulse App kendisi bekler)
      if (!noData) { baseVer = st.dataVer; App.refreshData(); }
    }
    // sayfa işleme sürerken açıldıysa karşılama ekranı yerine doğrudan bekleme düzeni
    if (first && mode === 'setup' && st.running && st.inputs) goWait();
    first = false;
    render();
    pill();
  }
  let first = true;
  function reload() { sessionStorage.scrollY = scrollY; location.reload(); }

  // ------------------------------------------------------------ arka plan göstergesi
  let doneAt = 0;
  function pill() {
    renderWait();
    const p = $('#jobPill'), c = $('#jobCard');
    if (!p || !c) return;
    if (upActive()) return upCard(p, c);
    const pct = st.prog ? Math.round(100 * st.prog.done / Math.max(1, st.prog.total)) : null;
    const multi = st.phases && st.phases.length > 1, pi = multi ? st.phases.indexOf(st.phase) + 1 : 0;
    const title = !st.running ? (st.ok ? tx('jobDone') : tx('jobFail')) : multi ? phaseName() : tx('bgTitle');
    // bitti → kart birkaç saniye "güncel" yazıp kaybolur; hata → konsol düğmesiyle kalır
    if (st.running) doneAt = 0; else if (st.ok && !doneAt && st.finished) doneAt = Date.now();
    const recent = st.finished && Date.now() / 1000 - st.finished < 600;
    const showCard = mode !== 'setup' && (st.running || (st.ok === false && recent) || (doneAt && Date.now() - doneAt < 6000));
    c.hidden = !showCard;
    if (!showCard && WEB && mode !== 'setup' && WebApi.banner(c, p)) return;
    p.classList.remove('web-warn');
    if (showCard) {
      c.className = 'live job-card' + (st.running ? '' : st.ok ? ' ok' : ' fail');
      c.innerHTML = `<div class="live-h"><span class="jc-dot"></span><span>${esc(title)}</span>${multi && st.running ? `<em class="jc-ph">${pi}/${st.phases.length}</em>` : ''}</div>`
        + (st.running ? `<div class="jc-step">${esc(stepLabel() || tx('processing'))}</div>
          <div class="jc-bar${pct == null ? ' indet' : ''}"><i style="width:${pct ?? 30}%"></i></div>
          <div class="jc-sub">${st.prog ? `${st.prog.done.toLocaleString()} / ${st.prog.total.toLocaleString()} · ${UI.P(pct)}` : st.phase === 'full' && S && multi ? tx('previewNote') : '&nbsp;'}</div>` : '')
        + (st.ok === false ? `<button class="jc-btn" type="button" data-con>${tx('showLog')}</button>` : '');
      const b = c.querySelector('[data-con]'); if (b) b.onclick = e => { e.stopPropagation(); Con.open(); };
    }
    // telefon: alttaki küçük gösterge (kenar çubuğu görünmüyor)
    const showPill = st.running && mode !== 'setup' && $('#setupSheet').hidden;
    p.hidden = !showPill;
    if (showPill) p.innerHTML = `<span class="jp-spin" aria-hidden="true"></span><span class="jp-t"><b>${esc(title)}</b><small>${esc(stepLabel())}${pct != null ? ` · ${UI.P(pct)}` : ''}</small></span>`
      + `<span class="jp-bar"><i style="width:${pct ?? 0}%"></i></span>`;
  }
  function upCard(p, c) {
    const tot = uploads.reduce((a, u) => a + u.size, 0), got = uploads.reduce((a, u) => a + (u.state === 'ok' ? u.size : u.loaded), 0);
    const cur = uploads.find(u => u.state === 'up') || uploads.find(u => u.state === 'wait');
    const pct = Math.round(100 * got / Math.max(1, tot));
    c.hidden = mode === 'setup'; c.className = 'live job-card';
    c.innerHTML = `<div class="live-h"><span class="jc-dot"></span><span>${tx('upTitle')}</span>${uploads.length > 1 ? `<em class="jc-ph">${uploads.filter(u => u.state === 'ok').length + 1}/${uploads.length}</em>` : ''}</div>
      <div class="jc-step">${esc(cur ? cur.name : '')}</div><div class="jc-bar"><i style="width:${pct}%"></i></div>
      <div class="jc-sub">${mb(got)} / ${mb(tot)} · ${UI.P(pct)}</div>`;
    p.hidden = mode === 'setup' || !$('#setupSheet').hidden;
    p.innerHTML = `<span class="jp-spin" aria-hidden="true"></span><span class="jp-t"><b>${tx('upTitle')}</b><small>${esc(cur ? cur.name : '')} · ${UI.P(pct)}</small></span><span class="jp-bar"><i style="width:${pct}%"></i></span>`;
  }
  const phaseName = () => tx({ preview: 'phPreview', covers: 'phCovers', full: 'phFull' }[st.phase] || 'bgTitle');
  const stepLabel = () => {
    if (st.prog) return st.prog.label;
    return (st.step || '').replace(/^\[[^\]]*\]\s*/, '').replace(/\.\.\.$|…$/, '');
  };

  // ------------------------------------------------------------ ilk kurulum sihirbazı (soru-cevap)
  // 1 içe aktarma sorusu → 2 seçilenlere göre rehber + yükleme → 3 canlı takip sorusu (+ListenBrainz) → 4 işle.
  // Seçimler ve sayfa localStorage'da: Takeout'u bekleyip geri gelen kaldığı yerden devam eder.
  const PLATS = [['ytm', 'YouTube Music'], ['yt', 'YouTube'], ['sp', 'Spotify'], ['am', 'Apple Music']];
  const wzQ1 = () => `<section class="wz-q" id="wzQ1"><h3>${tx('wzQ1T')}</h3><p class="sd">${tx('wzQ1D')}</p>
    <div class="wz-chips">${PLATS.map(([k, name]) => k === 'am'
      ? `<button type="button" class="wz-chip" disabled>${name}<span class="exp-tag">${tx('soon')}</span></button>`
      : `<button type="button" class="wz-chip" data-p="${k}" aria-pressed="false">${name}</button>`).join('')}</div></section>`;
  const wzQ2 = () => `<section class="wz-q" id="wzQ2"><h3>${tx('wzQ2T')}</h3><p class="sd">${tx('wzQ2D')}</p>
    <div class="wz-chips"><button type="button" class="wz-chip" data-live="yes">${tx('wzYes')}</button><button type="button" class="wz-chip" data-live="no">${tx('wzNo')}</button></div></section>`;
  let wzShow = null, wzImport = null;  // wzImport: sihirbazda yükleme adımına dön
  function wizard(box) {
    const w = Object.assign({ step: 1, plats: [], live: null }, JSON.parse(localStorage.getItem('wizard') || '{}'));
    const page = el => el.id === 'wzQ1' || el.matches('.web-priv') || (el.matches('.data-sec') && el.querySelector('#bkUp')) ? 1
      : el.matches('.imp-sec') ? 2 : el.id === 'wzQ2' || el.matches('.plat-sec') ? 3
      : el.id === 'wzEnd' || el.id === 'run' || el.matches('.data-sec') ? 4 : 0;
    [...box.children].forEach(el => { if (!el.matches('.setup-head, #setupRemote, .wz-nav')) el.dataset.wz = page(el); });
    box.classList.add('wiz');
    const yt = () => w.plats.includes('ytm') || w.plats.includes('yt'), sp = () => w.plats.includes('sp');
    function show() {
      if (w.step === 2 && !w.plats.length) w.step = 3;
      box.querySelectorAll('[data-wz]').forEach(el => { el.hidden = +el.dataset.wz !== w.step || (el.matches('.plat-sec') && w.live !== 'yes'); });
      box.querySelector('.setup-head .web-hero, .setup-head > p')?.toggleAttribute('hidden', w.step !== 1);
      box.querySelector('.imp-yt').hidden = !yt(); box.querySelector('.imp-sp').hidden = !sp();
      const any = !w.plats.length;
      box.querySelector('.plat-yt').hidden = !(any || yt()); box.querySelector('.plat-sp').hidden = !(any || sp());
      box.querySelectorAll('[data-p]').forEach(b => { const on = w.plats.includes(b.dataset.p); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      box.querySelectorAll('[data-live]').forEach(b => b.classList.toggle('on', w.live === b.dataset.live));
      const files = (st?.files?.length || 0) + uploads.filter(u => u.state !== 'ok').length;
      box.querySelector('#wzEndD').textContent = files ? tx('wzEndOk') : w.plats.length ? tx('wzEndWait') : tx('wzEndNone');
      box.querySelector('#wzBack').style.visibility = w.step === 1 ? 'hidden' : '';
      const nx = box.querySelector('#wzNext');
      nx.hidden = w.step === 4;
      nx.textContent = w.step === 1 && !w.plats.length ? tx('wzSkip') : w.step === 3 && !w.live ? tx('wzSkip') : tx('wzNext');
      nx.classList.toggle('glass', nx.textContent === tx('wzSkip'));
      box.querySelector('#wzDots').innerHTML = [1, 2, 3, 4].map(i => `<i class="${i === w.step ? 'on' : i < w.step ? 'done' : ''}"></i>`).join('');
      localStorage.setItem('wizard', JSON.stringify(w));
    }
    const go = step => { w.step = step; show(); (box.closest('.sheet') || window).scrollTo(0, 0); };
    wzImport = () => go(w.plats.length ? 2 : 1);
    box.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
      const k = b.dataset.p; w.plats = w.plats.includes(k) ? w.plats.filter(x => x !== k) : [...w.plats, k]; show();
    });
    box.querySelectorAll('[data-live]').forEach(b => b.onclick = () => { w.live = b.dataset.live; show(); if (w.live === 'no') go(4); });
    box.querySelector('#wzNext').onclick = () => go(w.step === 1 && !w.plats.length ? 3 : w.step + 1);
    box.querySelector('#wzBack').onclick = () => go(w.step === 3 && !w.plats.length ? 1 : w.step - 1);
    show();
    return show;
  }

  // ------------------------------------------------------------ panel
  // açılır rehber: başlık + numaralı adımlar (bilen geçer, bilmeyen açıp okur)
  const guideBlock = (title, steps, open) => `<details class="guide-blk"${open ? ' open' : ''}><summary>${title}</summary>
    <ol class="guide">${steps.map(x => `<li><span>${x}</span></li>`).join('')}</ol></details>`;
  function shell(welcome) {
    let k = 0; const n = () => ++k;  // görünen adımların numarası
    return `<div class="setup-head">
        ${welcome ? `<div class="setup-brand">${$('.brand-mark') ? $('.brand-mark').outerHTML.replace(/bmg/g, 'bmg2') : ''}<span>wrap<b>.</b></span></div>` : ''}
        <h1>${welcome ? tx('welcome') : tx('settings')}</h1>
        ${welcome ? (WEB ? WebApi.hero() : `<p>${tx('welcomeD')}</p>`) : ''}
        <button class="btn sm glass con-open" id="conOpen" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 8 4 4-4 4M12 17h7"/></svg>${tx('console')}</button>
        ${welcome ? '' : `<button class="icon-btn" id="setupClose" aria-label="${t('aClose')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`}
      </div>
      <div id="setupRemote" class="setup-note" hidden>${tx('remoteOnly')}</div>
      ${welcome ? wzQ1() : ''}
      <section class="setup-step imp-sec"><div class="sn">${n()}</div><div class="sb">
        <h3>${welcome ? tx('wz2T') : tx('t1')}</h3>${welcome ? `<p class="sd">${tx('wz2D')}</p>` : ''}
        <div class="imp-yt">${welcome ? `<h4 class="up-h">${tx('wzYtH')}</h4>` : ''}<p class="sd">${tx('t1d')}</p>
        <a class="btn sm takeout-btn" href="https://takeout.google.com/settings/takeout/custom/youtube" target="_blank" rel="noopener">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>${tx('t1b')}</a>
        <ol class="guide">${['g1', 'g2', 'g3', 'g4', 'g5'].map(k => `<li><span>${tx(k)}</span></li>`).join('')}</ol></div>
        <div class="imp-sp">${welcome ? `<h4 class="up-h">Spotify</h4><ol class="guide">${tx('spHowS').map(x => `<li><span>${x}</span></li>`).join('')}</ol>` : guideBlock(tx('t1sp'), tx('spHowS'))}</div>
        <p class="setup-wait">${tx('t1wait')}</p>
        <h4 class="up-h">${tx('t1up')}</h4><p class="sd">${tx('s1d')}</p>
        <label class="drop" id="drop"><input type="file" id="fileIn" multiple accept=".zip,.json,.csv,.html" hidden>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>
          <b id="dropT">${tx('drop')}</b><span>${tx('browse')} · .zip .json .csv</span></label>
        <div class="files" id="files"></div>
      </div></section>
      ${welcome ? `<section class="wz-end" id="wzEnd"><h3>${tx('wzEndT')}</h3><p class="sd" id="wzEndD"></p></section>` : ''}
      <section class="setup-run" id="run">
        <div class="run-top"><button class="btn" id="runBtn"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M7 4v16l13-8z"/></svg><span></span></button>
          <div class="run-st"><b id="runStep"></b><small id="runSub"></small></div></div>
        <div class="run-bar" id="runBar" hidden><i></i></div>
        <details id="runLog" hidden><summary>${tx('details')}</summary><pre></pre></details>
      </section>
      ${WEB ? '' : `      <section class="setup-step"><div class="sn">${n()}</div><div class="sb">
        <div class="lan-row"><div><h3>${tx('s4')}</h3><p class="sd">${tx('s4d')}</p></div>
          <label class="switch"><input type="checkbox" id="lanIn" role="switch"><span></span></label></div>
        <div class="lan-url" id="lanUrl"></div>
      </div></section>`}
      ${!welcome && S && S.n ? `<section class="setup-step"><div class="sn">${n()}</div><div class="sb">
        <div class="lan-row"><div><h3>${Fixes.tx('title')}</h3><p class="sd">${Fixes.tx('sub')}</p></div>
          <button class="btn sm glass" type="button" id="fixOpen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>${Fixes.tx('edit')}</button></div>
      </div></section>` : ''}
      ${WEB && !welcome ? `<section class="setup-step web-acc-sec"><div class="sn">${n()}</div><div class="sb"><h3>${WebApi.tx('gH')}</h3><div id="webAcc">${WebApi.accountHtml()}</div></div></section>` : ''}
      ${welcome ? wzQ2() : ''}
      <section class="setup-step plat-sec"><div class="sn">${n()}</div><div class="sb">
        <h3>${tx('plH')} <span class="exp-tag">${tx('optional')}</span></h3><p class="sd">${tx('plD')}</p>
        <div class="plat lb-acc"><div class="plat-h"><b>🎧 ${tx('lbAccH')}</b><span class="plat-st" id="lbSt"></span></div>
          <p class="sd">${tx('lbAccD')}</p>
          <form class="field" id="lbForm" autocomplete="off"><input id="lbIn" type="text" spellcheck="false" placeholder="kullanici_adi">
            <button class="btn sm" type="submit">${tx('save')}</button></form>
          <div class="fmsg" id="lbMsg"></div>
          ${guideBlock(tx('lbAcc'), [...tx('lbAccS'), tx('lbH5')])}</div>
        <div class="plat plat-yt"><div class="plat-h"><b>▶️ YouTube Music</b></div><div class="plat-rows" id="plYT"></div>
          <details class="guide-blk plat-how"><summary>${tx('plHow')}</summary><div class="plat-in">
            ${[0, 1, 2].map(i => guideBlock(tx('lbPlat')[i][0], tx('lbPlat')[i][1])).join('')}
            ${guideBlock(tx('lbPlat')[3][0], [tx('lbPlat')[3][1][1]])}</div></details></div>
        <div class="plat plat-sp"><div class="plat-h"><b>🟢 Spotify</b></div><div class="plat-rows" id="plSP"></div>
          <details class="guide-blk plat-how"><summary>${tx('plHow')}</summary><div class="plat-in">
            ${guideBlock(tx('spLiveT'), tx('lbPlat')[4][1].slice(0, 2))}
            ${guideBlock(tx('spHistT'), tx('spHowS'))}</div></details></div>
        <div class="plat plat-soon"><div class="plat-h"><b>🍎 Apple Music</b><span class="exp-tag">${tx('soon')}</span></div><p class="sd">${tx('amSoon')}</p></div>
      </div></section>
      ${!welcome && installEvt && !matchMedia('(display-mode: standalone)').matches ? `<div class="install-row" id="installRow">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 21h8M12 18v3"/></svg>
        <span><b>${tx('inst')}</b><small>${tx('instD')}</small></span>
        <button class="btn sm" type="button" id="installBtn">${tx('instB')}</button></div>` : ''}
      <details class="adv" id="adv"${WEB ? ' hidden' : ''}><summary><span>${tx('adv')}</span><small id="advSum"></small></summary>
        <div class="adv-in"><h3>${tx('s2')}</h3><p class="sd">${tx('s2d')}</p>
        ${guideBlock(tx('ykHow'), tx('ykS'))}
        <form class="field" id="keyForm" autocomplete="off"><input id="keyIn" type="password" spellcheck="false" placeholder="${tx('keyPh')}">
          <button class="btn sm" type="submit">${tx('save')}</button><button class="btn sm glass" type="button" id="keyRm" hidden>${tx('remove')}</button></form>
        <div class="fmsg" id="keyMsg"></div></div>
      </details>
      <section class="data-sec"><h3>${tx('themeH')}</h3><p class="sd">${tx(welcome ? 'themeDW' : 'themeD')}</p>
        <div class="theme-pick">${UI.THEMES.map(k => `<button type="button" class="${UI.themeName() === k ? 'on' : ''}" onclick="UI.setTheme('${k}'); this.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === this))"><i data-th="${k}"></i>${tx('th_' + k)}</button>`).join('')}</div>
        ${welcome ? '' : `        <h3 class="exp-h">${tx('styleH')} <span class="exp-tag">${tx('experimental')}</span></h3><p class="sd">${tx('styleD')}</p>
        <div class="theme-pick style-pick">${UI.STYLES.map(k => `<button type="button" class="${UI.styleName() === k ? 'on' : ''}" onclick="UI.setStyle('${k}'); this.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === this))"><i data-st="${k}"></i>${tx('st_' + k)}</button>`).join('')}</div>
        <h3 class="exp-h">${tx('bgH')}</h3><p class="sd">${tx('bgD')}</p>
        <div class="data-btns"><label class="btn sm glass"><input type="file" accept="image/*" hidden onchange="this.files[0] && UI.bgFromFile(this.files[0]).catch(() => UI.toast(Setup.tx('bgErr')))">${tx('bgPick')}</label>
          <button class="btn sm glass" type="button" onclick="UI.setBg(null)">${tx('bgClear')}</button></div>`}</section>
      ${welcome ? `<section class="data-sec wz-bk"><p class="sd">${tx('wzBk')} <label class="linkbtn"><input type="file" id="bkUp" accept=".zip" hidden>${tx('bkUp')}</label></p><div class="fmsg" id="bkMsg"></div></section>` : `      <section class="data-sec"><h3>${tx('dataH')}</h3><p class="sd">${tx(welcome ? 'dataDW' : 'dataD')}</p>
        ${welcome ? '' : `<label class="chk"><input type="checkbox" id="bkInputs"> ${tx('bkInputs')}</label>
        <label class="chk"><input type="checkbox" id="bkSettings"> ${tx('bkSettings')}</label>`}
        <div class="data-btns">${welcome ? '' : `<button class="btn sm" type="button" id="bkDl">${tx('bkDl')}</button>`}
          <label class="btn sm glass" id="bkUpL"><input type="file" id="bkUp" accept=".zip" hidden>${tx('bkUp')}</label></div>
        <div class="fmsg" id="bkMsg"></div>
      </section>`}
      ${welcome && WEB ? WebApi.privacy() : ''}
      ${welcome ? '' : `<section class="danger"><h3>${tx('dangerH')}</h3><div class="lan-row"><p class="sd">${tx('resetD')}</p>
        <button class="btn sm danger-btn" type="button" id="resetBtn">${tx('resetB')}</button></div></section>`}
      ${welcome ? `<nav class="wz-nav"><button class="btn sm glass" type="button" id="wzBack">${tx('wzBack')}</button><span class="wz-dots" id="wzDots"></span><button class="btn" type="button" id="wzNext">${tx('wzNext')}</button></nav>` : ''}`;
  }

  // Ayarlar (hoş geldin ekranı değil): önce kategori menüsü, tıklanınca yalnız o bölüm. Bölümler DOM'da kalır
  // (düğme işleyicileri değişmez), sadece gösterilip gizlenir.
  const TABS = [
    ['data', '<path d="M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z"/><path d="M4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'],
    ['pl', '<circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><path d="M9 18V5l12-2v13"/>'],
    ['look', '<circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="10" r="1.4"/><circle cx="12" cy="7.5" r="1.4"/><circle cx="15.5" cy="10" r="1.4"/><path d="M12 21a3 3 0 0 1 0-6h2"/>'],
    ['dev', '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'],
  ];
  function tabsOf(box) {
    const of = el => el.matches('.web-acc-sec') ? 'home' : el.matches('.danger, .setup-run') || el.querySelector('#drop, .takeout-btn, #fixOpen, #bkUp') ? 'data'
      : el.matches('.adv') || el.querySelector('#lbForm') ? 'pl' : el.querySelector('.theme-pick') ? 'look' : 'dev';
    box.querySelectorAll(':scope > .setup-step, :scope > .setup-run, :scope > .adv, :scope > .data-sec, :scope > .danger, :scope > .install-row')
      .forEach(el => el.dataset.tab = of(el));
    const head = box.querySelector('.setup-head');
    head.insertAdjacentHTML('afterend', `<nav class="set-menu">${TABS.map(([k, ic]) => `<button type="button" data-go="${k}">
      <svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg><span><b>${tx('tab_' + k)}</b><small>${tx('tabd_' + k)}</small></span>
      <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>`).join('')}</nav>
      <button type="button" class="set-back" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg><span></span></button>`);
    const acc = box.querySelector(':scope > .web-acc-sec'); if (acc) box.querySelector('.set-menu').after(acc);  // web: Google hesabı + çıkış ilk menüde
    box.querySelector('.set-menu').onclick = e => { const b = e.target.closest('[data-go]'); if (b) tab(b.dataset.go); };
    box.querySelector('.set-back').onclick = () => tab(null);
    tab(null);
  }
  function tab(k) {
    const box = mounted; if (!box || !box.querySelector('.set-menu')) return;
    box.classList.toggle('tabbed', true); box.dataset.tab = k || '';
    box.querySelector('.set-menu').hidden = !!k;
    const back = box.querySelector('.set-back'); back.hidden = !k; back.querySelector('span').textContent = k ? tx('tab_' + k) : '';
    box.querySelectorAll('[data-tab]').forEach(el => el.classList.toggle('tab-off', el.dataset.tab !== (k || 'home')));
    box.closest('.sheet, #setupSheet')?.scrollTo?.(0, 0); box.scrollTop = 0;
  }

  let mounted = null;
  function mount(box, welcome) {
    box.innerHTML = shell(welcome);
    mounted = box;
    if (!welcome) { tabsOf(box); wzShow = wzImport = null; } else { box.classList.remove('tabbed'); wzShow = wizard(box); }
    const drop = box.querySelector('#drop'), fileIn = box.querySelector('#fileIn');
    fileIn.onchange = () => { addFiles(fileIn.files); fileIn.value = ''; };
    let depth = 0;
    drop.ondragenter = e => { e.preventDefault(); depth++; drop.classList.add('over'); box.querySelector('#dropT').textContent = tx('dropHere'); };
    drop.ondragleave = () => { if (--depth <= 0) { depth = 0; drop.classList.remove('over'); box.querySelector('#dropT').textContent = tx('drop'); } };
    drop.ondragover = e => e.preventDefault();
    drop.ondrop = e => { e.preventDefault(); depth = 0; drop.classList.remove('over'); box.querySelector('#dropT').textContent = tx('drop'); addFiles(e.dataTransfer.files); };
    box.querySelector('#keyForm').onsubmit = e => { e.preventDefault(); saveKey(box.querySelector('#keyIn').value.trim()); };
    box.querySelector('#keyRm').onclick = () => saveKey('');
    box.querySelector('#lbForm').onsubmit = e => { e.preventDefault(); saveLb(box.querySelector('#lbIn').value.trim()); };
    box.querySelector('#runBtn').onclick = startBuild;
    box.querySelector('#runSub').onclick = e => { if (e.currentTarget.classList.contains('run-need')) wzImport?.(); };
    { const li = box.querySelector('#lanIn'); if (li) li.onchange = e => setLan(e.target.checked); }
    box.querySelector('#runLog').ontoggle = e => { logOpen = e.target.open; };
    const c = box.querySelector('#setupClose'); if (c) c.onclick = close;
    box.querySelector('#conOpen').onclick = Con.open;
    const ib = box.querySelector('#installBtn');
    if (ib) ib.onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; box.querySelector('#installRow')?.remove(); };
    const fo = box.querySelector('#fixOpen'); if (fo) fo.onclick = () => { close(); Fixes.open(); };
    if (box.querySelector('#bkUp')) dataUi(box);
    if (WEB) { const a = box.querySelector('#webAcc'); if (a) WebApi.wireAccount(a); }
    filledLb = false;
    render();
  }

  // ------------------------------------------------------------ bağlı platformlar (durum)
  function ago(ts) {
    const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
    return m < 2 ? tx('ago_now') : m < 60 ? tx('ago_m', { n: m }) : m < 48 * 60 ? tx('ago_h', { n: Math.round(m / 60) }) : tx('ago_d', { n: Math.round(m / 1440) });
  }
  function renderPlat(b) {
    const yt = b.querySelector('#plYT'), sp = b.querySelector('#plSP');
    if (!yt || !st) return;
    const cl = st.clients || {}, lb = !!(st.settings && st.settings.lbUser);
    const RECENT = 14 * 86400;
    const row = (ok, text, sub) => `<div class="plat-r ${ok ? 'ok' : 'off'}"><i></i><span>${text}${sub ? `<small>${sub}</small>` : ''}</span></div>`;
    const live = k => cl[k] ? row(Date.now() / 1000 - cl[k].last < RECENT, tx('cl_' + k), tx('plCount', { n: cl[k].n.toLocaleString(LANG), d: ago(cl[k].last) })) : '';
    const tk = st.files.length;
    let ytLive = ['android', 'pear', 'web', 'other'].map(live).join('');
    // sunucu cihaz bilgisini vermiyorsa (eski sürüm) ya da ayrıştırılamadıysa: işlenmiş verideki ListenBrainz sayısına bak
    const lbN = (typeof S !== 'undefined' && S && S.D && S.D.meta.lb) || 0;
    if (!ytLive && !st.clients && lb && lbN) ytLive = row(true, tx('plLiveLb'), tx('plLbN', { n: lbN.toLocaleString(LANG) }));
    yt.innerHTML = row(tk > 0, tk ? tx('plTakeout', { n: tk }) : tx('plNoTakeout'))
      + (ytLive || row(false, tx('plNoLive'), lb ? '' : tx('plNeedLb')));
    const spN = (typeof S !== 'undefined' && S && S.D && S.D.meta.spotify) || 0;
    sp.innerHTML = row(spN > 0, spN ? tx('plSpHist', { n: spN.toLocaleString(LANG) }) : tx('plSpNoHist'))
      + (live('spotify') || row(false, tx('plNoLive'), lb ? '' : tx('plNeedLb')));
    const ls = b.querySelector('#lbSt');
    if (ls) { ls.className = 'plat-st ' + (lb ? 'ok' : 'off'); ls.textContent = lb ? st.settings.lbUser : ''; }
  }

  // ------------------------------------------------------------ yedek / geri yükle / sil
  function dataUi(box) {
    const msg = (cls, text) => { const m = box.querySelector('#bkMsg'); m.className = 'fmsg ' + cls; m.innerHTML = text; };
    const dl = box.querySelector('#bkDl');
    if (dl) dl.onclick = async e => {
      const btn = e.currentTarget; btn.disabled = true; msg('', tx('bkMaking'));
      try {
        const r = await fetch('api/backup', { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' },
          body: JSON.stringify({ inputs: box.querySelector('#bkInputs').checked, settings: box.querySelector('#bkSettings').checked }) });
        if (r.status === 404) throw new Error(tx('needRestart'));  // eski sunucu bu özelliği bilmiyor
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
        const blob = await r.blob(), a = document.createElement('a');
        const d = new Date(), pad = n => String(n).padStart(2, '0');
        a.href = URL.createObjectURL(blob);
        a.download = `allwrap-yedek-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.zip`;
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        msg('ok', tx('bkDone') + ` · ${mb(blob.size)}`);
      } catch (err) { msg('err', esc(err.message)); } finally { btn.disabled = false; }
    };
    box.querySelector('#bkUp').onchange = async e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      msg('', tx('bkRestoring'));
      try {
        const r = await fetch('api/restore', { method: 'POST', headers: { ...H, 'Content-Type': 'application/zip' }, body: f });
        const j = await r.json().catch(() => ({}));
        if (r.status === 404) throw new Error(tx('needRestart'));
        if (!r.ok) throw new Error(j.error || r.status);
        msg('ok', tx('bkRestored') + '<br>' + tx('bkSaved', { f: esc(j.saved) }));
        setTimeout(() => { sessionStorage.removeItem('scrollY'); location.reload(); }, 1600);
      } catch (err) { msg('err', esc(err.message)); }
    };
    const rb = box.querySelector('#resetBtn'); if (rb) rb.onclick = () => confirmReset();
  }
  function confirmReset() {
    const w = document.createElement('div');
    w.className = 'sheet reset-sheet'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
    w.innerHTML = `<div class="sheet-box reset-box"><h3>⚠️ ${tx('resetT')}</h3><p class="sd">${tx('resetW')}</p>
      <label class="chk"><input type="checkbox" id="rsSet"> ${tx('resetS')}</label>
      <label class="rs-type"><span>${tx('resetType')}</span><input id="rsIn" type="text" autocomplete="off" spellcheck="false"></label>
      <div class="fmsg" id="rsMsg"></div>
      <div class="data-btns"><button class="btn sm glass" type="button" id="rsNo">${tx('cancel')}</button>
        <button class="btn sm danger-btn" type="button" id="rsGo" disabled>${tx('resetGo')}</button></div></div>`;
    document.body.append(w);
    const inp = w.querySelector('#rsIn'), go = w.querySelector('#rsGo');
    const shut = () => { w.remove(); document.removeEventListener('keydown', esc_); };
    const esc_ = e => { if (e.key === 'Escape') shut(); };
    document.addEventListener('keydown', esc_);
    inp.oninput = () => { go.disabled = inp.value.trim().toLocaleUpperCase('tr') !== 'SİL'; };
    w.querySelector('#rsNo').onclick = shut;
    w.onclick = e => { if (e.target === w) shut(); };
    go.onclick = async () => {
      go.disabled = true;
      try {
        await post('api/reset', { confirm: 'SİL', settings: w.querySelector('#rsSet').checked }).catch(e => { throw /Bilinmeyen|404/.test(e.message) ? new Error(tx('needRestart')) : e; });
        UI.toast(tx('resetDone'));
        setTimeout(() => { sessionStorage.removeItem('scrollY'); location.reload(); }, 800);
      } catch (err) { const m = w.querySelector('#rsMsg'); m.className = 'fmsg err'; m.textContent = err.message; go.disabled = false; }
    };
    setTimeout(() => inp.focus(), 50);
  }

  let filledLb = false;
  function render() {
    const b = mounted; if (!b || !st) return;
    wzShow?.();
    b.querySelector('#setupRemote').hidden = st.local;
    // uzaktan (telefon): sunucuyu değiştiren her şey kilitli; Görünüm bu tarayıcıda saklandığı için açık kalır
    b.querySelectorAll('input, button:not(#setupClose), .drop').forEach(el => el.classList.toggle('locked', !st.local && !el.closest('[data-tab=look], .set-menu, .set-back, .setup-head')));
    b.querySelectorAll('.set-menu [data-go]').forEach(el => el.classList.toggle('remote-off', !st.local && el.dataset.go !== 'look'));
    // dosyalar: sunucudakiler + yüklenenler
    const up = uploads.filter(u => u.state !== 'ok');
    b.querySelector('#files').innerHTML = up.map(u => `<div class="file ${u.state}"><span class="fi">${u.name.endsWith('.zip') ? '🗜️' : '📄'}</span>
        <span class="fn">${esc(u.name)}<small>${u.state === 'err' ? esc(u.err || tx('upFail')) : `${tx('uploading')} · ${mb(u.loaded)} / ${mb(u.size)}`}</small></span>
        <span class="fbar"><i style="width:${Math.round(100 * u.loaded / Math.max(1, u.size))}%"></i></span></div>`).join('')
      + st.files.map(f => `<div class="file"><span class="fi">${f.name.endsWith('.zip') ? '🗜️' : '📄'}</span><span class="fn">${esc(f.name)}<small>${mb(f.size)}</small></span>
        ${st.local ? `<button class="fdel" data-del="${esc(f.name)}" title="${tx('del')}" aria-label="${tx('del')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>` : ''}</div>`).join('');
    b.querySelectorAll('[data-del]').forEach(x => x.onclick = async () => { if (!confirm(x.dataset.del + ' — ' + tx('del') + '?')) return; await post('api/delete', { name: x.dataset.del }).catch(e => UI.toast(e.message)); poll(); });
    // bağlı platformlar
    renderPlat(b);
    // ayarlar
    const s = st.settings, ki = b.querySelector('#keyIn');
    ki.placeholder = s.ytKey ? tx('keyHint', { k: s.ytKeyHint }) : tx('keyPh');
    b.querySelector('#keyRm').hidden = !s.ytKey;
    b.querySelector('#advSum').textContent = s.ytKey ? tx('advKey', { k: s.ytKeyHint }) : tx('advNoKey');
    if (!filledLb) { b.querySelector('#lbIn').value = s.lbUser; filledLb = true; }
    if (!lanBusy && b.querySelector('#lanIn')) {
      b.querySelector('#lanIn').checked = s.lan;
      b.querySelector('#lanUrl').innerHTML = s.lan
        ? `<span>${tx('lanOn')}</span><code>${esc(s.lanUrl)}</code><button class="btn sm glass" type="button" id="lanCopy">${tx('copyUrl')}</button>`
        : `<span>${tx('lanOff')}</span>`;
      const cp = b.querySelector('#lanCopy');
      if (cp) cp.onclick = () => navigator.clipboard.writeText(s.lanUrl).then(() => UI.toast(tx('copied')));
    }
    // çalıştır
    const btn = b.querySelector('#runBtn'), stepEl = b.querySelector('#runStep'), sub = b.querySelector('#runSub');
    btn.disabled = st.running || !st.local || (!st.inputs && !wzImport) || upActive();  // sihirbazda dosyasızken tıklanınca yükleme adımına döner
    btn.querySelector('span').textContent = st.running ? tx('processing') : st.hasData ? tx('reprocess') : tx('process');
    btn.classList.toggle('glass', st.hasData && !st.running && mode === 'app');
    const bar = b.querySelector('#runBar');
    if (st.running) {
      stepEl.textContent = stepLabel() || tx('processing');
      const pct = st.prog ? Math.round(100 * st.prog.done / Math.max(1, st.prog.total)) : null;
      sub.textContent = st.prog ? `${st.prog.done.toLocaleString()} / ${st.prog.total.toLocaleString()} · ${UI.P(pct)}` : (mode === 'setup' ? tx('firstHint') : '');
      bar.hidden = false; bar.classList.toggle('indet', pct == null); bar.querySelector('i').style.width = (pct ?? 30) + '%';
    } else {
      bar.hidden = true;
      stepEl.textContent = !st.inputs ? '' : st.ok === false ? tx('failed') : st.ok ? tx('done') : '';
      sub.classList.toggle('run-need', !st.inputs && !!wzImport);
      if (!st.inputs) { sub.textContent = tx('needFirst'); return; }
      sub.textContent = st.ok === false ? (st.log.filter(l => /error|hata|!|Traceback|bulunamad/i.test(l)).slice(-1)[0] || '') : '';
    }
    const lg = b.querySelector('#runLog');
    lg.hidden = !st.log.length;
    if (logOpen) lg.open = true;
    const pre = lg.querySelector('pre'), atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8;
    pre.textContent = st.log.join('\n');
    if (atEnd) pre.scrollTop = pre.scrollHeight;
  }

  // ------------------------------------------------------------ işlemler
  function addFiles(list) {
    if (st && !st.local) return;
    const ok = [...list].filter(f => /\.(zip|json|csv|html)$/i.test(f.name));
    if (!ok.length) return UI.toast('.zip / .json / .csv / .html');
    ok.forEach(f => uploads.push({ file: f, name: f.name, size: f.size, loaded: 0, state: 'wait' }));
    render(); pill(); next();
  }
  // yazılıp "Kaydet"e basılmamış anahtar / kullanıcı adı: işlemeden önce kaydet (anahtar doğrulanmadan başlama)
  async function saveInputs() {
    if (!mounted) return true;
    const ki = mounted.querySelector('#keyIn'), k = ki.value.trim(), u = mounted.querySelector('#lbIn').value.trim();
    if (k) {
      const m = mounted.querySelector('#keyMsg');
      m.className = 'fmsg'; m.textContent = tx('checking');
      try { await post('api/settings', { ytKey: k }); m.className = 'fmsg ok'; m.textContent = tx('keyOk'); ki.value = ''; }
      catch (e) {
        m.className = 'fmsg err'; m.textContent = e.message;
        mounted.querySelector('#adv').open = true;
        UI.toast(tx('keyFirst')); ki.scrollIntoView({ behavior: 'smooth', block: 'center' }); ki.focus();
        return false;
      }
    }
    if (st && u !== st.settings.lbUser) {
      try { await post('api/settings', { lbUser: u }); } catch (e) { mounted.querySelector('#lbMsg').className = 'fmsg err'; mounted.querySelector('#lbMsg').textContent = e.message; return false; }
    }
    return true;
  }
  let uploading = false;
  function next() {
    if (uploading) return;
    const u = uploads.find(x => x.state === 'wait');
    if (!u) {
      if (uploads.length && uploads.every(x => x.state !== 'wait' && x.state !== 'up')) {
        const any = uploads.some(x => x.state === 'ok');
        uploads = uploads.filter(x => x.state === 'err');
        if (any) {  // kullanıcı ayarlarını bitirip kendisi başlatsın
          UI.toast(tx('upDone'));
          const rb = mounted?.querySelector('#runBtn'); if (rb) rb.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      return;
    }
    uploading = true; u.state = 'up';
    if (WEB) {  // web: dosya bu tarayıcıda açılır (zip'ten sadece json/csv), sunucuya gitmez
      WebApi.upload(u.file, n => { u.loaded = n; render(); if (st) pill(); })
        .then(() => { u.state = 'ok'; }, e => { u.state = 'err'; u.err = e.message; })
        .then(() => { uploading = false; poll().then(next); });
      return;
    }
    const x = new XMLHttpRequest();
    x.open('POST', 'api/upload?name=' + encodeURIComponent(u.name));
    x.setRequestHeader('X-Allwrap', '1');
    x.upload.onprogress = e => { u.loaded = e.loaded; render(); if (st) pill(); };
    x.onload = () => {
      let j = {}; try { j = JSON.parse(x.responseText); } catch { /* */ }
      if (x.status === 200) u.state = 'ok'; else { u.state = 'err'; u.err = j.error; }
      done();
    };
    x.onerror = () => { u.state = 'err'; done(); };
    const done = () => { uploading = false; poll().then(next); };
    x.send(u.file);
    poll();
  }
  async function saveKey(key) {
    const m = mounted.querySelector('#keyMsg');
    m.className = 'fmsg'; m.textContent = tx('checking');
    try {
      await post('api/settings', { ytKey: key });
      m.className = 'fmsg ok'; m.textContent = key ? tx('keyOk') : tx('keyRm');
      mounted.querySelector('#keyIn').value = '';
    } catch (e) { m.className = 'fmsg err'; m.textContent = e.message; }
    poll();
  }
  let lanBusy = false;
  async function setLan(on) {
    lanBusy = true;
    mounted.querySelector('#lanUrl').innerHTML = `<span>${tx('lanBusy')}</span>`;
    try { await post('api/settings', { lan: on }); } catch (e) { UI.toast(e.message); }
    setTimeout(() => { lanBusy = false; poll(); }, 1200);  // sunucu yeniden bağlanırken kısa bekle
  }
  async function saveLb(user) {
    const m = mounted.querySelector('#lbMsg');
    try { await post('api/settings', { lbUser: user }); m.className = 'fmsg ok'; m.textContent = tx('lbOk'); }
    catch (e) { m.className = 'fmsg err'; m.textContent = e.message; }
    poll();
  }
  async function startBuild() {
    if (upActive()) return UI.toast(tx('waitUpload'));
    if (st && !st.inputs) return wzImport ? wzImport() : UI.toast(tx('needFirst'));
    const btn = mounted?.querySelector('#runBtn');
    if (btn) btn.disabled = true;
    const ok = await saveInputs();
    if (btn) btn.disabled = false;
    if (!ok) return;
    try { await post('api/build'); } catch (e) { return UI.toast(e.message); }
    if (st) { st.running = true; st.step = tx('starting'); st.prog = null; st.ok = null; st.log = []; }  // sunucu yanıtını beklemeden göster
    if (mode === 'setup') goWait();  // ana sayfa düzenine geç; ilerleme ortada ve kartta
    else { pill(); render(); }
    poll();
  }

  // ------------------------------------------------------------ bekleme düzeni (veri yok, işleniyor)
  function goWait() {
    if (mode === 'wait') return;
    mode = 'wait'; mounted = null;
    document.body.classList.remove('setup-full');
    document.body.classList.add('waiting');
    $('#view').innerHTML = `<section class="hero wait-hero"><div class="wait-art" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
        <div><div class="eyebrow">allwrap</div><h1>${tx('waitT')}</h1><p class="wait-d">${tx(matchMedia('(max-width: 860px)').matches ? 'waitDm' : 'waitD')}</p><div class="wait-prog" id="waitProg"></div></div></section>
      <div class="kpis">${'<div class="card skel"><i></i><b></b></div>'.repeat(4)}</div>
      <div class="wait-grid">${[0, 1].map(() => `<div class="card skel-list">${'<div class="sk-row"><span></span><div><i></i><i></i></div></div>'.repeat(5)}</div>`).join('')}</div>`;
    wireApp();
    if (st) pill();
  }
  function renderWait() {
    const w = mode === 'wait' && $('#waitProg'); if (!w || !st) return;
    if (upActive()) { w.innerHTML = ''; return; }
    if (st.running) {
      const pct = st.prog ? Math.round(100 * st.prog.done / Math.max(1, st.prog.total)) : null;
      const multi = st.phases && st.phases.length > 1;
      w.innerHTML = `<div class="wp-top"><span class="jp-spin" aria-hidden="true"></span><b>${esc(stepLabel() || tx('starting'))}</b>
          ${multi ? `<em>${phaseName()} · ${st.phases.indexOf(st.phase) + 1}/${st.phases.length}</em>` : ''}</div>
        <div class="run-bar${pct == null ? ' indet' : ''}"><i style="width:${pct ?? 30}%"></i></div>
        <div class="wp-sub">${st.prog ? `${st.prog.done.toLocaleString()} / ${st.prog.total.toLocaleString()} · ${UI.P(pct)}` : '&nbsp;'}</div>
        <pre class="wp-log">${esc(st.log.slice(-3).join('\n'))}</pre>`;
    } else if (st.ok === false || (st.ok && !st.hasData)) {
      w.innerHTML = `<p class="wp-err">${st.ok === false ? tx('failD') : tx('noListens')}</p>
        <div class="wp-act"><button class="btn sm" type="button" data-w="set">${tx('backSetup')}</button><button class="btn sm glass" type="button" data-w="con">${tx('showLog')}</button></div>`;
      w.querySelector('[data-w=set]').onclick = () => { sessionStorage.removeItem('scrollY'); location.reload(); };
      w.querySelector('[data-w=con]').onclick = () => Con.open();
    }
  }
  let wired = false;
  function wireApp() {
    if (wired) return; wired = true;
    $('#setupBtn').onclick = open;
    $('#setupSheet').onclick = e => { if (e.target.id === 'setupSheet') close(); };
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#setupSheet').hidden) close(); });
    $('#jobPill').onclick = open;
    $('#jobCard').onclick = open;
    // sayfa her yerine dosya bırakılırsa ayarları açıp yükle
    addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    addEventListener('drop', e => { if (!e.dataTransfer.files.length || e.target.closest('#drop')) return; e.preventDefault(); if (mode !== 'setup') open(); addFiles(e.dataTransfer.files); });
  }

  // ------------------------------------------------------------ aç/kapa
  function open() {
    const sh = $('#setupSheet');
    sh.hidden = false;
    mount($('#setupBox'), false);
    pill(); poll();
  }
  // canlı karttaki "Bağla": ayarları açıp ListenBrainz rehberine git
  function openLb() {
    open(); tab('pl');
    const h = $('#setupBox').querySelector('#lbHow');
    if (h) { h.open = true; h.closest('.setup-step').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    setTimeout(() => $('#setupBox').querySelector('#lbIn')?.focus({ preventScroll: true }), 400);
  }
  function close() { $('#setupSheet').hidden = true; mounted = null; if (st) pill(); }

  let initDone = false;
  function init() {
    if (initDone) {  // web: veri sayfa açıkken geldi (ilk işleme / örnek veri) → karşılamadan uygulama düzenine
      if (S && S.n && mode !== 'app') { mode = 'app'; mounted = null; document.body.classList.remove('setup-full', 'waiting'); wireApp(); if (st) pill(); poll(); }
      return;
    }
    initDone = true;
    if (!ON) { document.querySelectorAll('.setup-only').forEach(e => e.remove()); return; }
    Con.init();
    Fixes.init();
    full = !S || !S.n;
    if (full) {
      mode = 'setup';
      document.body.classList.add('setup-full');
      mount($('#view'), true);
      if (new URLSearchParams(location.search).has('wait')) goWait();  // test: bekleme düzeni
    } else wireApp();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
    poll();
  }
  return { init, open, openLb, tx, tab };
})();
