/* Web sürümü: run.sh sunucusunun tarayıcı içindeki karşılığı. Arayüz masaüstündekiyle aynı kalır; `api/...`, `now`,
   `data.js` istekleri buraya düşer ve tarayıcıda yanıtlanır:
   - girdiler (Takeout/Spotify zip'lerinden json/csv), ayarlar, düzeltmeler, işlenmiş veri → IndexedDB (bu tarayıcı)
   - işleme → js/engine (Python işleyicinin birebir karşılığı); şarkı/kapak bilgisi allwrap bilgi servisinden (sadece kimlikler)
   - ListenBrainz → tarayıcıdan doğrudan
   - isteğe bağlı: Google ile giriş → kullanıcının Drive'ındaki gizli uygulama klasörüne kayıt (cihazlar arası)
   Sadece web sunucusu (web/server.py) data.js'te window.ALLWRAP_WEB'i tanımladığında devreye girer. */
'use strict';
window.WebApi = !window.ALLWRAP_WEB ? undefined : (() => {
  const L = {
    tr: {
      heroT: 'Müzik geçmişin, her gün.', heroD: 'YouTube Music, YouTube ve Spotify geçmişinden en çok dinlediklerin, alışkanlıkların, hikaye ve paylaşım kartları. Kurulum yok, kayıt zorunlu değil.',
      how: 'Nasıl çalışır?', sample: 'Örnek veriyle gez', sampleD: 'Önce nasıl göründüğüne bak: uydurma bir dinleyicinin iki yılı.',
      back: 'Daha önce Google ile kaydettin mi?', google: 'Google ile devam et',
      privacy: 'Dinleme geçmişin bilgisayarından çıkmaz: dosyalar bu tarayıcıda işlenir. Kapak ve albüm bilgisi için sunucuya sadece şarkı ve kanal kimlikleri ile sanatçı ve şarkı adları gider; ne zaman dinlediğin gitmez.',
      gH: 'Google hesabı ve kayıt', gOn: 'Google Drive\'a kaydediliyor', gOff: 'Sadece bu tarayıcıda',
      gOnD: 'Her cihazda Google ile giriş yapınca verin gelir. Son kayıt: {t}',
      gOffD: 'Tarayıcı verisi temizlenirse, başka bir tarayıcıdan ya da telefondan girersen verin orada olmaz. Google ile kaydedersen her cihazda giriş yapınca gelir.',
      gHow: 'Drive\'ında gizli bir uygulama klasörüne yazılır: başka dosyalarını göremeyiz, sunucumuza bir şey gelmez.',
      gSave: 'Google ile kaydet', gOut: 'Google bağlantısını kes', gSync: 'Şimdi eşitle', gWipe: 'Drive\'daki kaydı sil',
      gWipeQ: 'Drive\'daki kaydın silinecek (bu tarayıcıdaki veri kalır). Emin misin?',
      saveT: 'Verin şu an sadece bu tarayıcıda', saveLater: 'Şimdilik sadece bu tarayıcıda',
      unsaved: 'Kaydedilmedi', unsavedD: 'Sadece bu tarayıcıda', unsavedG: 'Google\'a kaydedilmeyi bekliyor', unsavedGD: 'Kaydetmek için dokun', saveNow: 'Kaydet',
      saved: 'Google Drive\'a kaydedildi', syncing: 'Drive\'a kaydediliyor…', syncFail: 'Drive\'a kaydedilemedi', pulled: 'Drive\'daki daha yeni veri yüklendi',
      noDrive: 'Drive\'ında kayıtlı veri yok. Takeout dosyanı yükleyerek başla.',
      sampleOn: 'Örnek veri gösteriliyor', sampleOff: 'Kendi verine geç',
      read: 'Dosyalar okunuyor', parse: 'Geçmiş ayrıştırılıyor', lb: 'ListenBrainz okunuyor',
      w_videos: 'Video bilgileri', w_ytm: 'Şarkı bilgileri', w_chan: 'Sanatçı fotoğrafları', w_chanweb: 'Kanal görselleri', w_asearch: 'Sanatçı arama',
      w_asong: 'Sanatçı arama', w_shorts: 'Shorts kontrolü', w_spcov: 'Spotify kapakları', w_lbmatch: 'ListenBrainz eşleştirme',
      st_read: 'Geçmiş okundu', st_videos: 'Video bilgileri', st_tracks: 'Şarkı bilgileri', st_artists: 'Sanatçı fotoğrafları', st_done: 'Hazır',
      noHist: 'Bu dosyalarda dinleme geçmişi bulunamadı. Takeout\'ta YouTube ve YouTube Music → geçmiş seçili olmalı (JSON önerilir, HTML de olur).',
      tabd_pl: 'ListenBrainz, YouTube Music, Spotify', tabd_dev: 'Uygulama olarak yükle',
      noInput: 'Önce bir Takeout dosyası ekle.', badZip: 'Bu zip okunamadı', notBackup: 'Bu bir allwrap yedeği değil',
      noAccess: 'Giriş yapamıyor musun?', askAccess: 'Erişim iste',
      loginFail: 'Google girişi tamamlanmadı', loginFailD: 'allwrap şu an deneme aşamasında: Google ile giriş sadece eklenen hesaplara açık. "Erişim engellendi" gördüysen e-posta adresini bırak, eklenince haber verilmez ama birkaç gün içinde giriş yapabilirsin. Google olmadan her şey bu tarayıcıda çalışmaya devam eder.',
      fbT: 'İletişim', fbD: 'Hata, öneri ya da erişim isteği: mesajın sadece geliştiriciye ulaşır.', fbBtn: 'İletişim / geri bildirim',
      fbKind: 'Konu', k_bug: 'Hata', k_idea: 'Öneri', k_access: 'Google erişimi iste', k_other: 'Diğer',
      fbMsg: 'Mesajın', fbMsgP: 'Ne oldu, ne görmek istersin?', fbMsgA: 'İstersen bir not ekle',
      fbMail: 'E-posta (isteğe bağlı)', fbMailA: 'Google hesabının e-postası', fbMailP: 'ornek@gmail.com',
      fbPriv: 'Kaydedilen: mesajın, konu ve yazdıysan e-postan. IP adresin ya da dinleme verin gönderilmez.',
      fbSend: 'Gönder', fbSending: 'Gönderiliyor…', fbCancel: 'Vazgeç', fbOk: 'Mesajın ulaştı, teşekkürler!', fbOkA: 'İsteğin ulaştı. Hesabın eklenince Google ile giriş yapabilirsin.',
      out: 'Çıkış yap', outT: 'Çıkış yapılsın mı?',
      outG: 'Verin Google Drive\'ında kalır; bu tarayıcıdan silinir. Tekrar Google ile giriş yapınca geri gelir.',
      outL: 'Google ile kaydetmedin: verin sadece bu tarayıcıda ve çıkış yapınca KALICI OLARAK silinir (yüklediğin dosyalar, ayarlar, düzeltmeler). Saklamak istiyorsan önce Google ile kaydet.',
      outYes: 'Çıkış yap', outDel: 'Sil ve çıkış yap', outSyncFail: 'Drive\'a son hâl kaydedilemedi, çıkış yapılmadı',
      bLogin: 'Google\'a bağlanılıyor', bLoginD: 'Açılan Google penceresinde hesabını seç.', bPull: 'Verin Google Drive\'dan getiriliyor',
      bFind: 'Kayıt aranıyor…', bDl: 'İndiriliyor… {a} / {b} MB', bDl0: 'İndiriliyor… {a} MB', bPrep: 'Hazırlanıyor…', bPush: 'Google Drive\'a kaydediliyor',
      bPushD: 'Verin sıkıştırılıp yükleniyor, birkaç saniye sürebilir.', bWipe: 'Drive\'daki kayıt siliniyor', bOut: 'Çıkış yapılıyor', bOutD: 'Son değişiklikler kaydediliyor…',
      bSample: 'Örnek veri yükleniyor', upToDate: 'Verin zaten güncel', wiped: 'Drive\'daki kayıt silindi', pullOk: 'Verin Google Drive\'dan yüklendi',
      fbErrMail: 'Geçerli bir e-posta yaz.', fbErrMsg: 'Bir mesaj yaz.', fbErrLimit: 'Bugün için çok mesaj gönderildi, yarın tekrar dene.', fbErr: 'Gönderilemedi',
    },
    en: {
      heroT: 'Your music history, every day.', heroD: 'Top songs, artists, habits, a story mode and share cards from your YouTube Music, YouTube and Spotify history. Nothing to install, no sign-up required.',
      how: 'How does it work?', sample: 'Explore with sample data', sampleD: 'See how it looks first: two years of a made-up listener.',
      back: 'Saved with Google before?', google: 'Continue with Google',
      privacy: 'Your listening history never leaves your computer: files are processed in this browser. To fetch covers and album info, only song and channel IDs plus artist and song names go to the server, never when you listened.',
      gH: 'Google account & saving', gOn: 'Saving to Google Drive', gOff: 'Only in this browser',
      gOnD: 'Sign in with Google on any device and your data is there. Last saved: {t}',
      gOffD: 'If browser data is cleared, or you open allwrap on another browser or your phone, your data will not be there. Save with Google and it appears on every device you sign in on.',
      gHow: 'It is written to a hidden app folder in your Drive: we cannot see your other files and nothing reaches our server.',
      gSave: 'Save with Google', gOut: 'Disconnect Google', gSync: 'Sync now', gWipe: 'Delete the Drive copy',
      gWipeQ: 'Your Drive copy will be deleted (data in this browser stays). Sure?',
      saveT: 'Your data is only in this browser', saveLater: 'Keep it in this browser only',
      unsaved: 'Not saved', unsavedD: 'Only in this browser', unsavedG: 'Waiting to save to Google', unsavedGD: 'Tap to save', saveNow: 'Save',
      saved: 'Saved to Google Drive', syncing: 'Saving to Drive…', syncFail: 'Could not save to Drive', pulled: 'Loaded newer data from Drive',
      noDrive: 'No saved data in your Drive. Start by uploading your Takeout file.',
      sampleOn: 'Showing sample data', sampleOff: 'Use my data',
      read: 'Reading files', parse: 'Parsing history', lb: 'Reading ListenBrainz',
      w_videos: 'Video info', w_ytm: 'Song info', w_chan: 'Artist photos', w_chanweb: 'Channel images', w_asearch: 'Artist search',
      w_asong: 'Artist search', w_shorts: 'Shorts check', w_spcov: 'Spotify covers', w_lbmatch: 'ListenBrainz matching',
      st_read: 'History read', st_videos: 'Video info', st_tracks: 'Song info', st_artists: 'Artist photos', st_done: 'Ready',
      noHist: 'No listening history found in these files. Make sure YouTube and YouTube Music → history is selected in Takeout (JSON recommended, HTML works too).',
      tabd_pl: 'ListenBrainz, YouTube Music, Spotify', tabd_dev: 'Install as an app',
      noInput: 'Add a Takeout file first.', badZip: 'Could not read this zip', notBackup: 'This is not an allwrap backup',
      noAccess: 'Can\'t sign in?', askAccess: 'Request access',
      loginFail: 'Google sign-in did not finish', loginFailD: 'allwrap is in testing right now: Google sign-in only works for added accounts. If you saw "Access blocked", leave your email; you will not get a notice, but you can sign in within a few days. Without Google everything keeps working in this browser.',
      fbT: 'Contact', fbD: 'Bug, idea or access request: your message only reaches the developer.', fbBtn: 'Contact / feedback',
      fbKind: 'Topic', k_bug: 'Bug', k_idea: 'Idea', k_access: 'Request Google access', k_other: 'Other',
      fbMsg: 'Your message', fbMsgP: 'What happened, what would you like to see?', fbMsgA: 'Add a note if you like',
      fbMail: 'Email (optional)', fbMailA: 'Your Google account email', fbMailP: 'you@gmail.com',
      fbPriv: 'Stored: your message, the topic and your email if you give one. Your IP address and listening data are not sent.',
      fbSend: 'Send', fbSending: 'Sending…', fbCancel: 'Cancel', fbOk: 'Message received, thanks!', fbOkA: 'Request received. Once your account is added you can sign in with Google.',
      out: 'Sign out', outT: 'Sign out?',
      outG: 'Your data stays in your Google Drive and is removed from this browser. Sign in with Google again to get it back.',
      outL: 'You have not saved with Google: your data is only in this browser and will be PERMANENTLY deleted when you sign out (uploaded files, settings, fixes). To keep it, save with Google first.',
      outYes: 'Sign out', outDel: 'Delete and sign out', outSyncFail: 'Could not save the latest state to Drive, not signed out',
      bLogin: 'Connecting to Google', bLoginD: 'Pick your account in the Google window.', bPull: 'Getting your data from Google Drive',
      bFind: 'Looking for your save…', bDl: 'Downloading… {a} / {b} MB', bDl0: 'Downloading… {a} MB', bPrep: 'Preparing…', bPush: 'Saving to Google Drive',
      bPushD: 'Your data is being compressed and uploaded, this can take a few seconds.', bWipe: 'Deleting the Drive copy', bOut: 'Signing out', bOutD: 'Saving the latest changes…',
      bSample: 'Loading sample data', upToDate: 'Your data is already up to date', wiped: 'Drive copy deleted', pullOk: 'Your data was loaded from Google Drive',
      fbErrMail: 'Enter a valid email.', fbErrMsg: 'Write a message.', fbErrLimit: 'Too many messages today, try again tomorrow.', fbErr: 'Could not send',
    },
  };
  const lang = () => (typeof LANG !== 'undefined' ? LANG : 'tr');
  const tx = (k, v) => { let s = (L[lang()] || L.en)[k] ?? L.tr[k] ?? k; if (v) for (const x in v) s = s.split('{' + x + '}').join(v[x]); return s; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const realFetch = window.fetch.bind(window);

  // ------------------------------------------------------------ IndexedDB
  const idb = (() => {
    let p;
    const open = () => p || (p = new Promise((ok, bad) => {
      const r = indexedDB.open('allwrap', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
    }));
    const tr = async (mode, f) => { const db = await open(); return new Promise((ok, bad) => { const t = db.transaction('kv', mode); const r = f(t.objectStore('kv')); t.oncomplete = () => ok(r && r.result); t.onerror = () => bad(t.error); }); };
    return { get: k => tr('readonly', s => s.get(k)), set: (k, v) => tr('readwrite', s => s.put(v, k)), del: k => tr('readwrite', s => s.delete(k)) };
  })();

  // ------------------------------------------------------------ durum
  // inputs: [{name, size, files:[{path, text}]}] — yüklenen her dosyanın işe yarayan json/csv içeriği
  let yts = null, inputs = [], settings = { lbUser: '' }, rules = [], rulesDel = {}, meta = {}, sample = false;  // rulesDel: silinen kural anahtarı → silinme zamanı
  let lbCache = { user: '', listens: [] };
  const job = { running: false, ok: null, step: '', prog: null, phase: 'full', phases: ['full'], lines: [], started: 0, finished: 0 };
  let dataVer = 0;
  const con = []; let conId = 0;
  function log(text, stream = 'out') {
    con.push([++conId, Date.now() / 1000, stream, text]); if (con.length > 2000) con.splice(0, con.length - 2000);
    if (job.running) { job.lines.push(text); if (job.lines.length > 200) job.lines.splice(0, job.lines.length - 200); }
  }

  async function boot() {
    EDrive.preload();
    try {
      [yts, inputs, settings, rules, meta, lbCache, rulesDel] = await Promise.all(['yts', 'inputs', 'settings', 'rules', 'meta', 'lb', 'rulesDel'].map(k => idb.get(k)));
      inputs = inputs || []; settings = settings || { lbUser: '' }; rules = rules || []; rulesDel = rulesDel || {}; meta = meta || {}; lbCache = lbCache || { user: '', listens: [] };
    } catch (e) { console.warn('IndexedDB', e); inputs = []; }
    if (yts && meta.rulesSig === undefined) meta.rulesSig = rulesSig(rules);
    if (yts) { window.YTS = yts; S = makeS(); dataVer = meta.saved || 1; }
    log('allwrap (web) hazır · ' + (yts ? `${(yts.ev.length / 4).toLocaleString()} dinleme` : 'veri yok'));
    setInterval(lbTick, 20 * 60 * 1000);
    if (yts && settings.lbUser) setTimeout(lbTick, 4000);
    // işaretten önce kaydedilmiş eski yarım veri: çok sanatçı var ama hiçbirinin fotoğrafı yok → yarım say
    if (yts && meta.partial === undefined && !sample && inputs.length && (yts.artists || []).length >= 20 && !yts.artists.some(a => a && a[1])) meta.partial = true;
    // giriş süresi dolduysa Google penceresi açılır (kullanıcı tercihi: elle "Eşitle"ye basmaktansa)
    if (yts && EDrive.enabled() && !meta.partial) setTimeout(() => pullDrive(false, false, true), 1500);
    if (meta.partial && inputs.length) { log('  Önceki işleme yarım kalmış (sanatçı fotoğrafları eksik): kaldığı yerden sürüyor'); setTimeout(build, 1200); }
  }

  function status() {
    const files = sample ? [] : inputs.map(i => ({ name: i.name, size: i.size }));
    return { running: job.running, ok: job.ok, step: job.step, prog: job.prog, phase: job.phase, phases: job.phases, log: job.lines.slice(-60),
      started: job.started, finished: job.finished, hasData: !!yts, dataVer, files, inputs: inputs.length > 0, clients: clients(), local: true,
      settings: { ytKey: false, ytKeyHint: '', lbUser: settings.lbUser || '', lan: false, lanUrl: '' }, web: true };
  }

  function clients() {
    const out = {};
    for (const l of lbCache.listens || []) {
      const svc = l[5] || '';
      const k = svc.includes('spotify') ? 'spotify' : svc.includes('pano') ? 'android' : (svc.includes('desktop app') || svc.includes('pear')) ? 'pear' : svc.includes('web scrobbler') ? 'web' : 'other';
      const c = out[k] || (out[k] = { n: 0, last: 0 });
      c.n++; c.last = Math.max(c.last, l[0] || 0);
    }
    return out;
  }

  // ------------------------------------------------------------ yükleme (dosya → işe yarayan içerik)
  async function upload(file, onprog) {
    const files = [];
    if (/\.zip$/i.test(file.name)) {
      let ents;
      try { ents = (await Zip.entries(file)).filter(e => ESources.wanted(e.name)); } catch { throw new Error(tx('badZip')); }
      let done = 0;
      const total = ents.reduce((a, e) => a + e.csize, 0) || 1;
      for (const e of ents) { files.push(ESources.convert({ path: file.name + '/' + e.name, text: await Zip.text(file, e) })); done += e.csize; onprog && onprog(Math.round(file.size * done / total)); }
    } else files.push(ESources.convert({ path: file.name, text: await file.text() }));
    onprog && onprog(file.size);
    if (sample) { sample = false; yts = null; }
    inputs = inputs.filter(i => i.name !== file.name).concat({ name: file.name, size: file.size, files });
    await idb.set('inputs', inputs);
    log(`  ⇪ Yüklendi: ${file.name} (${(file.size / 1e6).toFixed(1)} MB, ${files.length} dosya)`);
  }

  // ------------------------------------------------------------ ListenBrainz (tarayıcıdan doğrudan)
  async function fetchListens(user) {
    if (lbCache.user !== user) lbCache = { user, listens: [] };
    const listens = lbCache.listens;
    const newest = listens.reduce((m, l) => Math.max(m, l[0]), 0);
    let maxTs = Math.floor(Date.now() / 1000) + 60; const got = [];
    try {
      for (;;) {
        const r = await realFetch(`https://api.listenbrainz.org/1/user/${encodeURIComponent(user)}/listens?count=1000&max_ts=${maxTs}&min_ts=${newest}`);
        if (!r.ok) throw new Error('ListenBrainz ' + r.status);
        const batch = ((await r.json()).payload || {}).listens || [];
        for (const it of batch) {
          const md = it.track_metadata || {}, ai = md.additional_info || {};
          const svc = ['music_service', 'origin_url', 'media_player', 'submission_client', 'music_service_name'].map(k => String(ai[k] || '')).join(' ').toLowerCase();
          got.push([+it.listened_at, md.artist_name || '', md.track_name || '', md.release_name || '', +(ai.duration_ms || (ai.duration || 0) * 1000) || 0, svc]);
        }
        if (batch.length < 1000) break;
        maxTs = Math.min(...batch.map(x => +x.listened_at));
        await new Promise(r => setTimeout(r, 500));
      }
    } catch (e) { log(`  ! ListenBrainz'e ulaşılamadı (${e.message}); önceki dinlemelerle devam.`, 'err'); }
    if (got.length) {
      const seen = new Set(listens.map(l => l[0] + '|' + l[2]));
      for (const g of got) if (!seen.has(g[0] + '|' + g[2])) listens.push(g);
      listens.sort((a, b) => a[0] - b[0]);
      await idb.set('lb', lbCache);
      log(`  ListenBrainz: ${got.length.toLocaleString()} yeni dinleme`);
    }
    return got.length;
  }
  async function lbTick() {
    if (!settings.lbUser || job.running || !inputs.length || sample || document.hidden) return;
    if (await fetchListens(settings.lbUser)) build();
  }

  // ------------------------------------------------------------ işleme
  function overridesMap() {
    const out = {};
    for (const r of rules) { const k = EU.fold(r.src); if (k) out[k] = r.to || []; }
    return out;
  }
  async function build() {
    if (job.running) return;
    Object.assign(job, { running: true, ok: null, step: tx('read'), prog: null, lines: [], started: Date.now() / 1000, finished: 0 });
    const step = (s, done, total) => { job.step = s; job.prog = total ? { label: s, done, total } : null; };
    try {
      log('[1/5] Takeout okunuyor...');
      const files = inputs.flatMap(i => i.files);
      step(tx('parse'));
      await new Promise(r => setTimeout(r, 30));
      const src = ESources.loadAll(files);
      log(`  ${src.watch.length.toLocaleString()} izleme kaydı · Arama: ${src.searches.length.toLocaleString()} · Çalma listesi: ${src.playlists.length} · Spotify: ${src.spotify.length.toLocaleString()} dinleme`);
      if (!src.watch.length && !src.spotify.length) throw new Error(tx('noHist'));
      let listens = null;
      if (settings.lbUser) { step(tx('lb')); log('  ListenBrainz okunuyor...'); await fetchListens(settings.lbUser); listens = lbCache.listens; }
      const svc = ELookup.make('', (t, d, n) => step(tx('w_' + t), d, n));
      const info = await svc.info();
      const overrides = overridesMap(), sig = rulesSig(rules); meta.rulesRemote = 0;
      const b = new EModel.Builder({
        lookup: svc.lookup, info, overrides, listens,
        progress: k => { step(tx('st_' + k)); if (k !== 'done') log({ read: '[2/5] Video bilgileri...', videos: '[2/5] Video bilgileri (süre, kategori)...', tracks: '[3/5] Şarkı bilgileri (albüm, kapak, sanatçılar)...', artists: '[4/5] Sanatçı görselleri...' }[k] || ''); },
      });
      const publish = async (d, final) => {
        yts = d; dataVer = Date.now(); meta.rulesSig = sig; await idb.set('yts', d);
        // ara sonuç (sanatçı fotoğrafları yok) işaretlenir: sekme kapanırsa sonraki açılışta işleme kendiliğinden sürer
        if (final) { meta.saved = dataVer; meta.partial = false; } else meta.partial = true;
        await idb.set('meta', meta);
      };
      const out = await b.build(src, d => { log('[+] Ara sonuç yazılıyor (kapaklar, albümler)...'); return publish(d, false); });
      log('[5/5] Rapor verisi yazılıyor...');
      await publish(out, true);
      log(`  ✓ ${(out.ev.length / 4).toLocaleString()} müzik dinlemesi, ${(out.yt.ev.length / 5).toLocaleString()} YouTube izlemesi`);
      job.ok = true;
    } catch (e) {
      console.error(e); job.ok = false; log('! ' + (e.message || e), 'err');
    } finally {
      job.running = false; job.finished = Date.now() / 1000; job.prog = null;
    }
    if (job.ok) {
      if (EDrive.enabled() && (meta.drive || meta.gWant)) pushDrive(false, true);  // giriş süresi dolmuşsa kenar kartı "Kaydet" der
      else if (!meta.declined) setTimeout(askSave, 1200);
    }
  }

  // ------------------------------------------------------------ düzeltmeler
  const badName = x => !x || x.length > 120 || /[\n\r]/.test(x) || x.includes('=>') || ` ${x} `.includes(' # ') || x.includes('+');
  /** Kuralların sıradan bağımsız özeti: gösterilen veri hangi kurallarla işlendi? */
  const rulesSig = rs => JSON.stringify(rs.map(r => [EU.fold(r.src), r.to || []]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
  /** Başka cihazın kurallarını kural kural birleştirir: aynı sanatçıda son değişiklik (ya da silme) kazanır. */
  function mergeRules(rs, del) {
    const at = new Map(rules.map(r => [EU.fold(r.src), r]));
    for (const r of rs || []) { const k = EU.fold(r.src), o = at.get(k); if (!o || (r.t || 0) > (o.t || 0)) at.set(k, r); }
    for (const k in del || {}) rulesDel[k] = Math.max(rulesDel[k] || 0, del[k]);
    rules = [...at].filter(([k, r]) => !(rulesDel[k] >= (r.t || 0))).map(([, r]) => r);
  }
  /** Kurallar yerelde değişti: çıkanlara silinme zamanı yaz, Drive'a gönderilmeyi beklesin. */
  async function rulesChanged(before) {
    const keys = new Set(rules.map(r => EU.fold(r.src)));
    for (const r of before) { const k = EU.fold(r.src); if (!keys.has(k)) rulesDel[k] = Date.now(); }
    for (const k of keys) delete rulesDel[k];
    ruleSeq++; meta.rulesDirty = 1;
    await idb.set('rules', rules); await idb.set('rulesDel', rulesDel); await idb.set('meta', meta);
  }
  async function setRule(b) {
    const before = rules;
    if (b.op === 'del') { rules = rules.filter(r => EU.fold(r.src) !== EU.fold(b.src || '')); }
    else {
      const src = String(b.src || '').trim(), to = (Array.isArray(b.to) ? b.to : []).map(x => String(x).trim()).filter(Boolean);
      const note = String(b.note || '').trim().replace(/\n/g, ' ').slice(0, 200);
      if (badName(src) || to.some(badName) || (to.length === 1 && EU.fold(to[0]) === EU.fold(src))) throw new Error('Geçersiz ad (=>, + ve # kullanılamaz; ad kendisine yönlendirilemez).');
      const keys = new Set([EU.fold(src), EU.fold(b.old || '')].filter(Boolean));
      const i = rules.findIndex(r => keys.has(EU.fold(r.src)));
      const rule = { src, to, note, section: 'Siteden eklenenler', key: EU.fold(src), t: Date.now() };
      rules = rules.filter((r, n) => n === i || !keys.has(EU.fold(r.src)));
      if (i >= 0) rules[rules.findIndex(r => keys.has(EU.fold(r.src)))] = rule; else rules.push(rule);
    }
    await rulesChanged(before);
    queueRules();
    return rules;
  }

  // ------------------------------------------------------------ yedek (zip: allwrap-web-backup.json)
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zipOne(name, data) {
    const n = new TextEncoder().encode(name), crc = crc32(data), sz = data.length;
    const loc = new DataView(new ArrayBuffer(30)), cen = new DataView(new ArrayBuffer(46)), end = new DataView(new ArrayBuffer(22));
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x800, true); loc.setUint32(14, crc, true); loc.setUint32(18, sz, true); loc.setUint32(22, sz, true); loc.setUint16(26, n.length, true);
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x800, true); cen.setUint32(16, crc, true); cen.setUint32(20, sz, true); cen.setUint32(24, sz, true); cen.setUint16(28, n.length, true);
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, 1, true); end.setUint16(10, 1, true); end.setUint32(12, 46 + n.length, true); end.setUint32(16, 30 + n.length + sz, true);
    return new Blob([loc, n, data, cen, n, end], { type: 'application/zip' });
  }
  async function backup(b) {
    const body = { app: 'allwrap', web: 1, t: Date.now(), yts, rules, settings: b.settings ? settings : null, inputs: b.inputs ? inputs : null, lb: lbCache };
    const gz = new Uint8Array(await new Response(new Blob([JSON.stringify(body)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    return zipOne('allwrap-web-backup.json.gz', gz);
  }
  async function restore(file) {
    const ent = (await Zip.entries(file)).find(e => e.name === 'allwrap-web-backup.json.gz');
    if (!ent) throw new Error(tx('notBackup'));
    const h = new DataView(await file.slice(ent.off, ent.off + 30).arrayBuffer());
    const start = ent.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    const d = JSON.parse(await new Response(file.slice(start, start + ent.csize).stream().pipeThrough(new DecompressionStream('gzip'))).text());
    if (d.app !== 'allwrap') throw new Error(tx('notBackup'));
    const before = rules;
    yts = d.yts || null; rules = (d.rules || []).map(r => ({ ...r, t: Date.now() })); if (d.settings) settings = d.settings; if (d.inputs) inputs = d.inputs; lbCache = d.lb || lbCache;
    meta.saved = Date.now(); meta.rulesSig = rulesSig(rules);
    await rulesChanged(before);
    for (const [k, v] of [['yts', yts], ['rules', rules], ['settings', settings], ['inputs', inputs], ['lb', lbCache], ['meta', meta]]) await idb.set(k, v);
  }
  async function reset(all) {
    for (const k of ['yts', 'inputs', 'lb', 'meta', ...(all ? ['settings', 'rules', 'rulesDel'] : [])]) await idb.del(k);
  }

  // ------------------------------------------------------------ Drive
  /** Google girişi. Test modunda listede olmayan hesap Google'ın kendi "Erişim engellendi" sayfasını görür; uygulamaya
      sadece "pencere kapandı/iptal" döner, ayırt edilemez → etkileşimli girişte her başarısızlıkta erişim isteme önerilir. */
  async function login(interactive, auto) {
    try { return await EDrive.signIn(interactive || auto); }
    catch (e) { e.login = true; if (interactive) loginFailed(); throw e; }
  }
  function loginFailed() {
    const w = sheet(`<div class="ws-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg></div>
      <h2>${tx('loginFail')}</h2><p>${tx('loginFailD')}</p>
      <div class="ws-btns"><button class="btn" data-s="a" type="button">${tx('askAccess')}</button>
        <button class="btn sm glass" data-s="x" type="button">${tx('fbCancel')}</button></div>`);
    w.querySelector('[data-s=a]').onclick = () => { w.remove(); feedback('access'); };
  }
  /** Kapatılamayan "işlem sürüyor" kutusu: başlık + adım + (varsa) ilerleme çubuğu. Uzun ya da görünmez işlemler için. */
  function busyBox(title, sub = '') {
    const w = document.createElement('div');
    w.className = 'sheet reset-sheet busy-sheet'; w.setAttribute('role', 'alertdialog'); w.setAttribute('aria-busy', 'true'); w.setAttribute('aria-live', 'polite');
    w.innerHTML = `<div class="sheet-box reset-box web-save busy-box"><span class="jp-spin busy-spin"></span><h2></h2><p class="busy-sub"></p><div class="busy-bar" hidden><i></i></div></div>`;
    const h = w.querySelector('h2'), p = w.querySelector('.busy-sub'), bar = w.querySelector('.busy-bar'), fill = bar.querySelector('i');
    const set = (t, st, frac) => {
      if (t != null) h.textContent = t;
      if (st != null) p.textContent = st;
      bar.hidden = frac == null; if (frac != null) fill.style.width = Math.round(Math.min(1, frac) * 100) + '%';
    };
    set(title, sub);
    document.body.append(w);
    return { set, close: () => w.remove() };
  }
  const MB = n => (n / 1048576).toLocaleString(lang(), { maximumFractionDigits: 1, minimumFractionDigits: 1 });

  /* Sanatçı düzeltmeleri ayrı, küçük bir dosyada: kural eklenince/silinince hemen gider (yeniden işlemeyi ve büyük veri
     yüklemesini beklemez), önce Drive'dakiyle birleştirilir ki iki cihazda yapılan değişiklikler birbirini ezmesin. */
  const RULES = 'allwrap-rules.json.gz';
  let ruleSeq = 0, ruleTimer = 0, ruleBusy = false, ruleNoPopup = false, ruleChain = Promise.resolve();
  const rulesOnce = () => (ruleChain = ruleChain.catch(() => {}).then(async () => {
    const f = await EDrive.load(RULES), seq = ruleSeq, old = rulesSig(rules);
    const state = () => JSON.stringify([rules, rulesDel]);
    if (f) mergeRules(f.data.rules, f.data.del);
    if (rulesSig(rules) !== old) meta.rulesRemote = 1;
    await idb.set('rules', rules); await idb.set('rulesDel', rulesDel);
    if (!f || JSON.stringify([f.data.rules, f.data.del]) !== state()) await EDrive.save(RULES, { rules, del: rulesDel });
    if (seq === ruleSeq) meta.rulesDirty = 0;
    await idb.set('meta', meta);
  }));
  /** Başka cihazdan gelen kural gösterilen veriye henüz işlenmediyse yeniden işle (sürüyorsa bitince tekrar bakılır). */
  function applyRemoteRules() {
    if (meta.rulesRemote && rulesSig(rules) !== meta.rulesSig && inputs.length && !job.running && !sample) { log('  Düzeltmeler başka cihazda değişmiş: yeniden işleniyor'); build(); }
  }
  async function syncRules() {
    if (sample || !EDrive.enabled() || !(meta.drive || meta.gWant)) return;
    if (!EDrive.signedIn() && ruleNoPopup) return;  // pencere bir kez kapatıldıysa her kuralda yeniden açma; "Kaydet" kartı bekler
    ruleBusy = true; refreshUi();
    try { await login(false, true); ruleNoPopup = false; await rulesOnce(); log('  ☁ Düzeltmeler Drive ile eşitlendi'); }
    catch (e) { if (e.login) ruleNoPopup = true; log('  ! Drive (düzeltmeler): ' + e.message, 'err'); }
    ruleBusy = false; refreshUi();
    applyRemoteRules();
  }
  function queueRules() { clearTimeout(ruleTimer); ruleTimer = setTimeout(syncRules, 600); }

  let pushing = false;  // Drive'a yükleme sürüyor: kenar kartı uyarı değil "kaydediliyor" der
  async function pushDrive(interactive = true, auto = false) {
    if (sample || !yts) return;
    pushing = true; refreshUi();
    let box = interactive ? busyBox(tx('bLogin'), tx('bLoginD')) : null;
    try {
      await login(interactive, auto);
      box?.set(tx('bPush'), tx('bPushD'));
      await rulesOnce();
      await EDrive.save('allwrap-data.json.gz', yts);
      await EDrive.save('allwrap-inputs.json.gz', { inputs, rules, rulesDel, rulesSig: meta.rulesSig, settings, lb: lbCache, saved: meta.saved || Date.now() });
      meta.drive = meta.saved || Date.now(); meta.declined = false; meta.gWant = 0; await idb.set('meta', meta);
      box?.close(); box = null;
      if (interactive) UI.toast('☁️ ' + tx('saved'));
      log('  ☁ Google Drive\'a kaydedildi');
    } catch (e) { box?.close(); if (!e.login) UI.toast('⚠️ ' + tx('syncFail') + ': ' + e.message); log('  ! Drive: ' + e.message, 'err'); }
    pushing = false; refreshUi();
    applyRemoteRules();
  }
  /** Drive'daki kayıt daha yeniyse onu yükler. quietSame: zaten güncelse bildirim yok (eşitle → hemen ardından kaydeder) */
  async function pullDrive(interactive, quietSame, auto) {
    let box = interactive ? busyBox(tx('bLogin'), tx('bLoginD')) : null;
    try {
      await login(interactive, auto);
      box?.set(tx('bPull'), tx('bFind'));
      const extra = await EDrive.load('allwrap-inputs.json.gz');
      if (!extra) { meta.gWant = 1; await idb.set('meta', meta); box?.close(); if (interactive && !quietSame) UI.toast(tx('noDrive')); return false; }
      if (meta.saved && extra.data.saved <= meta.saved && yts) {
        meta.drive = meta.drive || extra.data.saved; box?.close();
        if (interactive && !quietSame) UI.toast('☁️ ' + tx('upToDate'));
        await syncRules();
        return true;
      }
      const d = await EDrive.load('allwrap-data.json.gz', (a, b) => box?.set(null, b ? tx('bDl', { a: MB(a), b: MB(b) }) : tx('bDl0', { a: MB(a) }), b ? a / b : null));
      if (!d) { box?.close(); return false; }
      box?.set(null, tx('bPrep'), null);
      await new Promise(r => setTimeout(r, 30));  // "Hazırlanıyor" ekrana çıksın (aşağısı ana iş parçacığını bir süre tutar)
      yts = d.data; inputs = extra.data.inputs || []; settings = extra.data.settings || settings; lbCache = extra.data.lb || lbCache;
      if (!extra.data.rulesDel) rules = rules.filter(r => r.t);  // eski kayıt silinenleri bilmez: zamansız yerel kuralların yerine geçer
      mergeRules(extra.data.rules, extra.data.rulesDel);
      meta.rulesSig = extra.data.rulesSig ?? rulesSig(extra.data.rules || []);
      meta.rulesRemote = rulesSig(rules) !== meta.rulesSig ? 1 : 0;
      meta.saved = meta.drive = extra.data.saved; sample = false;
      for (const [k, v] of [['yts', yts], ['inputs', inputs], ['rules', rules], ['rulesDel', rulesDel], ['settings', settings], ['lb', lbCache], ['meta', meta]]) await idb.set(k, v);
      dataVer = Date.now();
      if (!App.setData(yts)) { location.reload(); return true; }
      box?.close();
      UI.toast('☁️ ' + (interactive ? tx('pullOk') : tx('pulled')));
      refreshUi();
      await syncRules();
      return true;
    } catch (e) { box?.close(); if (interactive && !e.login) UI.toast('⚠️ ' + e.message); return false; }
  }

  // ------------------------------------------------------------ fetch: arayüzün sunucu istekleri buraya
  const J = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
  const bodyJson = async init => { try { return JSON.parse(init && typeof init.body === 'string' ? init.body : '{}'); } catch { return {}; } };
  let nowC = { t: 0, v: {} };
  async function nowPlaying() {
    const u = settings.lbUser;
    if (!u) return {};
    if (Date.now() - nowC.t < 5000) return nowC.v;
    nowC.t = Date.now();
    try {
      const r = await realFetch(`https://api.listenbrainz.org/1/user/${encodeURIComponent(u)}/playing-now`);
      const ls = ((await r.json()).payload || {}).listens || [];
      let v = {};
      if (ls.length) {
        const md = ls[0].track_metadata || {}, ai = md.additional_info || {};
        const m = /[?&]v=([A-Za-z0-9_-]{11})/.exec(ai.origin_url || '');
        v = { artist: md.artist_name || '', track: md.track_name || '', album: md.release_name || '', vid: m ? m[1] : '', dur: +(ai.duration || (ai.duration_ms || 0) / 1000) || 0 };
      }
      nowC.v = v;
    } catch { nowC.t = Date.now() - 3000; }
    return nowC.v;
  }

  async function handle(path, q, init) {
    const method = (init && init.method || 'GET').toUpperCase();
    if (path === 'data.js') return new Response('window.ALLWRAP_WEB=1;window.YTS=' + JSON.stringify(yts) + ';', { headers: { 'Content-Type': 'text/javascript' } });
    if (path === 'data-ver.json') return J({ v: yts ? yts.meta.generated : '', t: dataVer });
    if (path === 'now') return J(await nowPlaying());
    if (path === 'api/status') return J(status());
    if (path === 'api/log') { const n = +(q.get('since') || 0); return J({ lines: con.filter(l => l[0] > n), last: conId }); }
    if (path === 'api/overrides' && method === 'GET') return J({ rules });
    if (method !== 'POST') return null;
    try {
      if (path === 'api/settings') {
        const b = await bodyJson(init);
        if ('lbUser' in b) {
          const u = String(b.lbUser || '').trim();
          if (u && !/^[\w.\-]{1,64}$/.test(u)) return J({ error: 'Geçersiz ListenBrainz kullanıcı adı' }, 400);
          settings.lbUser = u; nowC.t = 0; await idb.set('settings', settings);
        }
        return J({ ok: true });
      }
      if (path === 'api/delete') {
        const b = await bodyJson(init);
        inputs = inputs.filter(i => i.name !== b.name); await idb.set('inputs', inputs);
        return J({ ok: true });
      }
      if (path === 'api/overrides') return J({ ok: true, rules: await setRule(await bodyJson(init)) });
      if (path === 'api/build') {
        if (!inputs.length) return J({ error: tx('noInput') }, 400);
        build();
        return J({ ok: true });
      }
      if (path === 'api/backup') return new Response(await backup(await bodyJson(init)), { headers: { 'Content-Type': 'application/zip' } });
      if (path === 'api/restore') { await restore(init.body); return J({ ok: true, saved: '—' }); }
      if (path === 'api/reset') { const b = await bodyJson(init); await reset(!!b.settings); return J({ ok: true, saved: '—' }); }
    } catch (e) { return J({ error: e.message || String(e) }, 400); }
    return null;
  }
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    const u = new URL(url, location.href);
    if (u.origin === location.origin) {
      const path = u.pathname.replace(/^\//, '');
      if (!['api/suggest', 'api/lookup', 'api/info', 'api/feedback'].includes(path)) {
        const r = await handle(path, u.searchParams, init);
        if (r) return r;
      }
    }
    return realFetch(input, init);
  };

  // ------------------------------------------------------------ arayüz parçaları (Setup kullanır)
  const G_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" class="g-ic"><path fill="#4285F4" stroke="none" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"/><path fill="#34A853" stroke="none" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1-3.7 1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23z"/><path fill="#FBBC05" stroke="none" d="M5.8 14c-.2-.7-.4-1.3-.4-2s.1-1.4.4-2V7.1H2.1A11 11 0 0 0 1 12c0 1.8.4 3.4 1.1 4.9L5.8 14z"/><path fill="#EA4335" stroke="none" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1L5.8 10c.9-2.6 3.3-4.6 6.2-4.6z"/></svg>';
  const driveOn = () => EDrive.enabled() && !!meta.drive;
  const unsaved = () => !sample && !!yts && !(driveOn() && meta.drive >= (meta.saved || 0) && !meta.rulesDirty);

  /** Karşılama ekranının üstü: tanıtım + örnek veri */
  function hero() {
    return `<div class="web-hero"><h2>${tx('heroT')}</h2><p>${tx('heroD')}</p>
      <div class="web-hero-b"><button class="btn web-sample" type="button" onclick="WebApi.loadSample()"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M7 4v16l13-8z"/></svg>${tx('sample')}</button>
      <button class="btn glass g-btn web-sample" type="button" onclick="WebApi.pullDrive(true)">${G_ICON}${tx('google')}</button></div>
      <small class="web-sub">${tx('sampleD')} · ${tx('back')}</small>
      <small class="web-sub web-access"><a class="linkbtn" href="/${lang() === 'tr' ? 'tr' : 'en'}/">${tx('how')}</a></small>
      <small class="web-sub web-access">${tx('noAccess')} <button class="linkbtn" type="button" onclick="WebApi.feedback('access')">${tx('askAccess')}</button></small></div>`;
  }
  const privacy = () => `<p class="web-priv"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>${tx('privacy')}</p>`;

  /** Ayarlar → Veri: Google hesabı bölümü (masaüstündeki "Telefondan erişim"in yerinde) */
  function accountHtml() {
    const on = driveOn(), when = meta.drive ? new Date(meta.drive).toLocaleString(lang()) : '';
    return `<div class="web-acc ${on ? 'on' : ''}"><b>${on ? '☁️ ' + tx('gOn') : '⚠️ ' + tx('gOff')}</b><small>${on ? tx('gOnD', { t: esc(when) }) : tx('gOffD')}</small></div>
      <p class="sd">${tx('gHow')}</p>
      <div class="data-btns">${on ? `<button class="btn sm glass" type="button" data-g="sync">${tx('gSync')}</button><button class="btn sm glass" type="button" data-g="out">${tx('gOut')}</button><button class="btn sm danger-btn" type="button" data-g="wipe">${tx('gWipe')}</button>`
        : `<button class="btn sm g-btn" type="button" data-g="save">${G_ICON}${tx('gSave')}</button>`}</div>
      ${on ? '' : `<small class="web-sub web-access">${tx('noAccess')} <button class="linkbtn" type="button" data-g="access">${tx('askAccess')}</button></small>`}
      <div class="data-btns"><button class="btn sm glass" type="button" data-g="fb">${tx('fbBtn')}</button>${yts && !sample ? `<button class="btn sm ${on ? 'glass' : 'danger-btn'}" type="button" data-g="logout">${tx('out')}</button>` : ''}</div>`;
  }
  function wireAccount(box) {
    box.querySelectorAll('[data-g]').forEach(b => b.onclick = async () => {
      const k = b.dataset.g;
      if (k === 'logout') return logout();
      if (k === 'access' || k === 'fb') return feedback(k === 'access' ? 'access' : 'bug');
      if (k === 'save' || k === 'sync') { await pullDrive(true, true); return pushDrive(true); }
      if (k === 'out') { EDrive.signOut(); meta.drive = 0; meta.gWant = 0; await idb.set('meta', meta); }
      if (k === 'wipe') { if (!confirm(tx('gWipeQ'))) return; const bx = busyBox(tx('bWipe')); try { await EDrive.wipe(); EDrive.signOut(); meta.drive = 0; await idb.set('meta', meta); UI.toast('✓ ' + tx('wiped')); } catch (e) { UI.toast('⚠️ ' + e.message); } bx.close(); }
      refreshUi();
    });
  }
  function refreshUi() {
    const a = document.querySelector('#webAcc'); if (a) { a.innerHTML = accountHtml(); wireAccount(a); }
    document.dispatchEvent(new Event('allwrap:web'));
  }

  function sheet(html) {
    const w = document.createElement('div');
    w.className = 'sheet reset-sheet'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
    w.innerHTML = `<div class="sheet-box reset-box web-save">${html}</div>`;
    document.body.append(w);
    const esc_ = e => { if (e.key === 'Escape') w.remove(); };
    document.addEventListener('keydown', esc_);
    w.remove = () => { document.removeEventListener('keydown', esc_); Element.prototype.remove.call(w); };
    w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-s=x]')) w.remove(); });
    return w;
  }

  /** Çıkış: Google'a kaydedildiyse Drive'daki kopya kalır, bu tarayıcı temizlenir; kaydedilmediyse uyarıp siler.
      İki durumda da sayfa kurulum ekranından açılır. Dil ve görünüm tercihleri (localStorage) kalır. */
  function logout() {
    const g = driveOn();
    const w = sheet(`<div class="ws-ic"${g ? '' : ' style="background:rgba(255,90,90,.14);color:#ff6b6b"'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/></svg></div>
      <h2>${tx('outT')}</h2><p>${g ? tx('outG') : tx('outL')}</p>
      <div class="ws-btns">${g ? '' : `<button class="btn g-btn" data-s="g" type="button">${G_ICON}${tx('gSave')}</button>`}
        <button class="btn sm ${g ? '' : 'danger-btn'}" data-s="y" type="button">${g ? tx('outYes') : tx('outDel')}</button>
        <button class="btn sm glass" data-s="x" type="button">${tx('fbCancel')}</button></div>`);
    const gb = w.querySelector('[data-s=g]'); if (gb) gb.onclick = () => { w.remove(); pushDrive(true); };
    w.querySelector('[data-s=y]').onclick = async e => {
      e.target.disabled = true; w.remove();
      const bx = busyBox(tx('bOut'), g && unsaved() ? tx('bOutD') : '');
      if (g && unsaved()) {  // son değişiklikler Drive'a gitmeden silme
        await pushDrive(false);
        if (unsaved()) { bx.close(); return UI.toast('⚠️ ' + tx('outSyncFail')); }
      }
      EDrive.signOut();
      await reset(true);
      for (const k of ['state', 'sugSkip', 'miniCards', 'wizard']) localStorage.removeItem(k);
      location.hash = ''; location.reload();
    };
  }

  /** İletişim / geri bildirim formu → sunucuda dosyaya (web/feedback.py ile takip edilir) */
  function feedback(kind = 'bug') {
    const w = sheet(`<h2>${tx('fbT')}</h2><p class="sd">${tx('fbD')}</p>
      <form class="fb-form" novalidate>
        <label>${tx('fbKind')}<select name="kind">${['bug', 'idea', 'access', 'other'].map(k => `<option value="${k}"${k === kind ? ' selected' : ''}>${tx('k_' + k)}</option>`).join('')}</select></label>
        <label><span data-l="msg"></span><textarea name="msg" rows="5" maxlength="4000"></textarea></label>
        <label><span data-l="mail"></span><input name="email" type="email" maxlength="254" autocomplete="email" placeholder="${tx('fbMailP')}"></label>
        <small class="fb-priv">${tx('fbPriv')}</small><b class="fb-err" role="alert"></b>
        <div class="ws-btns"><button class="btn" type="submit">${tx('fbSend')}</button><button class="btn sm glass" data-s="x" type="button">${tx('fbCancel')}</button></div>
      </form>`);
    const f = w.querySelector('form'), err = w.querySelector('.fb-err');
    const sync = () => {
      const a = f.kind.value === 'access';
      w.querySelector('[data-l=msg]').textContent = a ? tx('fbMsgA') : tx('fbMsg');
      w.querySelector('[data-l=mail]').textContent = a ? tx('fbMailA') : tx('fbMail');
      f.msg.placeholder = a ? '' : tx('fbMsgP'); f.email.required = a;
    };
    f.kind.onchange = sync; sync();
    (kind === 'access' ? f.email : f.msg).focus();
    f.onsubmit = async e => {
      e.preventDefault(); err.textContent = '';
      const body = { kind: f.kind.value, msg: f.msg.value.trim(), email: f.email.value.trim(), lang: lang() };
      if ((body.kind === 'access' || body.email) && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(body.email)) { err.textContent = tx('fbErrMail'); return f.email.focus(); }
      if (body.kind !== 'access' && !body.msg) { err.textContent = tx('fbErrMsg'); return f.msg.focus(); }
      const b = f.querySelector('[type=submit]'); b.disabled = true; b.textContent = tx('fbSending');
      try {
        const r = await realFetch('api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error === 'limit' ? tx('fbErrLimit') : j.error === 'email' ? tx('fbErrMail') : tx('fbErr') + ' (' + r.status + ')');
        w.remove(); UI.toast('✓ ' + (body.kind === 'access' ? tx('fbOkA') : tx('fbOk')));
      } catch (e2) { err.textContent = e2.message.startsWith(tx('fbErr')) || e2.message === tx('fbErrLimit') || e2.message === tx('fbErrMail') ? e2.message : tx('fbErr') + ': ' + e2.message; b.disabled = false; b.textContent = tx('fbSend'); }
    };
  }

  /** İşleme bitince bir kez: kayıt yeri açıkça sorulur */
  function askSave() {
    if (!unsaved() || meta.declined) return;
    const w = document.createElement('div');
    w.className = 'sheet reset-sheet'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
    w.innerHTML = `<div class="sheet-box reset-box web-save">
      <div class="ws-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg></div>
      <h2>${tx('saveT')}</h2><p>${tx('gOffD')}</p><p class="sd">${tx('gHow')}</p>
      <div class="ws-btns"><button class="btn g-btn" data-s="g" type="button">${G_ICON}${tx('gSave')}</button>
        <button class="btn sm glass" data-s="no" type="button">${tx('saveLater')}</button></div>
      <small class="web-sub web-access">${tx('noAccess')} <button class="linkbtn" type="button" data-s="acc">${tx('askAccess')}</button></small></div>`;
    document.body.append(w);
    w.querySelector('[data-s=g]').onclick = () => { w.remove(); pushDrive(true); };
    w.querySelector('[data-s=acc]').onclick = () => feedback('access');
    w.querySelector('[data-s=no]').onclick = async () => { w.remove(); meta.declined = true; await idb.set('meta', meta); refreshUi(); };
  }

  /** İş yokken kenar kartı / telefon hapı: örnek veri ya da kaydedilmemiş veri her zaman görünür. true: gösterildi */
  function banner(c, p) {
    if (!sample && !unsaved()) return false;
    const g = EDrive.enabled() && (meta.drive || meta.gWant), uT = tx(g ? 'unsavedG' : 'unsaved'), uD = tx(g ? 'unsavedGD' : 'unsavedD');
    if (!sample && (pushing || ruleBusy)) {
      c.hidden = false; c.className = 'live job-card';
      c.innerHTML = `<div class="live-h"><span class="jc-dot"></span><span>${tx('syncing')}</span></div>`;
      p.hidden = false; p.classList.remove('web-warn'); p.onclick = null;
      p.innerHTML = `<span class="jp-spin" aria-hidden="true"></span><span class="jp-t"><b>${tx('syncing')}</b></span>`;
      return true;
    }
    c.hidden = false; c.className = 'live job-card web-warn' + (sample ? ' sample' : '');
    c.innerHTML = sample
      ? `<div class="live-h"><span class="jc-dot"></span><span>${tx('sampleOn')}</span></div><button class="jc-btn" type="button" data-w>${tx('sampleOff')}</button>`
      : `<div class="live-h"><span class="jc-dot"></span><span>${uT}</span></div><div class="jc-step" id="wSaveSt">${uD}</div><button class="jc-btn" type="button" data-w>${G_ICON}${tx('saveNow')}</button>`;
    p.hidden = false; p.classList.add('web-warn');
    p.innerHTML = `<span class="jp-t"><b>${sample ? tx('sampleOn') : uT}</b><small>${sample ? tx('sampleOff') : uD}</small></span>`;
    const act = e => { e.stopPropagation(); sample ? ownData() : pushDrive(true); };
    c.querySelector('[data-w]').onclick = act; p.onclick = act;
    return true;
  }

  async function loadSample() {
    try {
      var bx = busyBox(tx('bSample'));
      const r = await realFetch('sample.json');
      if (!r.ok) throw new Error(r.status);
      sample = true; yts = await r.json(); dataVer = Date.now();
      App.setData(yts); bx.close();
    } catch (e) { bx?.close(); UI.toast('⚠️ ' + e.message); }
  }
  function ownData() { sample = false; location.hash = ''; location.reload(); }

  return { boot, busy: () => job.running, upload, tx, hero, privacy, accountHtml, wireAccount, banner, loadSample, pullDrive, feedback, logout, isSample: () => sample };
})();
