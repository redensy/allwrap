/* Web sürümü (allwrap sitesi): Takeout tarayıcıda işlenir (js/engine), sonuç bu tarayıcıda (IndexedDB) ve isteğe bağlı
   olarak kullanıcının kendi Google Drive'ında (gizli uygulama klasörü) saklanır. Sunucuya geçmiş gitmez.
   Sadece window.ALLWRAP_WEB varken çalışır (web sunucusunun data.js'i bunu tanımlar); masaüstü sürümünde hiçbir şey yapmaz. */
'use strict';
const Web = (() => {
  const $ = s => document.querySelector(s);
  const L = {
    tr: {
      heroT: 'Müzik geçmişin, her gün.', heroD: 'YouTube Music, YouTube ve Spotify geçmişinden en çok dinlediklerin, alışkanlıkların, hikaye ve paylaşım kartları. Kurulum yok, hesap açmak yok.',
      sample: 'Örnek veriyle gez', sampleD: 'Önce nasıl göründüğüne bak: uydurma bir dinleyicinin iki yılı.',
      own: 'Kendi verinle başla', ownD: 'Google Takeout\'tan YouTube geçmişini indir, zip\'i buraya bırak. Dosya bu tarayıcıda işlenir, hiçbir sunucuya yüklenmez.',
      takeout: 'Google Takeout\'u aç', drop: 'Takeout zip\'ini buraya bırak', browse: 'ya da tıklayıp seç · Spotify zip\'i de olur',
      guide: ['Açılan sayfada "Tüm YouTube verileri dahil"e tıkla → sadece <b>geçmiş</b>, <b>müzik</b> ve <b>oynatma listeleri</b> kalsın.',
        '"Birden çok biçim" → geçmiş için <b>JSON</b> seç.', 'Dışa aktarmayı oluştur; Google birkaç dakika–birkaç saat içinde e-postayla link yollar.',
        'İnen zip\'i buraya bırak (açmana gerek yok).'],
      back: 'Daha önce Google ile kaydettin mi?', backD: 'Verin Drive\'ındaysa giriş yapınca hemen gelir.', google: 'Google ile devam et',
      privacy: 'Dinleme geçmişin bilgisayarından çıkmaz. Sunucuya sadece şarkı kimlikleri gider (kapak ve albüm bilgisi almak için).',
      reading: 'Dosyalar okunuyor', parsing: 'Geçmiş ayrıştırılıyor', st_read: 'Geçmiş okundu', st_videos: 'Video bilgileri', st_tracks: 'Şarkı bilgileri (albüm, kapak)',
      st_artists: 'Sanatçı fotoğrafları', st_done: 'Hazır', working: 'Verin işleniyor', previewNote: 'Ön izleme: kapaklar ve fotoğraflar geliyor.',
      w_videos: 'Video bilgileri', w_ytm: 'Şarkı bilgileri', w_chan: 'Sanatçı fotoğrafları', w_chanweb: 'Kanal görselleri', w_asearch: 'Sanatçı arama',
      w_asong: 'Sanatçı arama', w_shorts: 'Shorts kontrolü', w_spcov: 'Spotify kapakları', w_lbmatch: 'ListenBrainz eşleştirme',
      noHist: 'Bu dosyalarda dinleme geçmişi bulunamadı. Takeout\'ta geçmiş için JSON seçtiğinden emin ol.', badZip: 'Bu dosya okunamadı',
      saveT: 'Verin şu an sadece bu tarayıcıda', saveD: 'Tarayıcı verisi temizlenirse, başka bir tarayıcıdan ya da telefondan girersen göremezsin; zip\'i yeniden yüklemen gerekir. Google ile kaydedersen her cihazda giriş yapınca gelir.',
      saveHow: 'Drive\'ında gizli bir uygulama klasörüne yazılır: başka dosyalarını göremeyiz, sunucumuza bir şey gelmez.',
      saveG: 'Google ile kaydet', saveLater: 'Şimdilik sadece bu tarayıcıda', unsaved: 'Kaydedilmedi', unsavedD: 'Sadece bu tarayıcıda', saveNow: 'Kaydet',
      saved: 'Google Drive\'a kaydedildi', syncing: 'Drive\'a kaydediliyor…', syncFail: 'Drive\'a kaydedilemedi', pulled: 'Drive\'daki daha yeni veri yüklendi',
      noDrive: 'Drive\'ında kayıtlı veri yok. Takeout zip\'ini yükleyerek başla.',
      sampleOn: 'Örnek veri gösteriliyor', sampleOff: 'Kendi verine geç',
      settings: 'Ayarlar', acc: 'Hesap ve kayıt', accOn: 'Google Drive\'a kaydediliyor', accOff: 'Sadece bu tarayıcıda',
      signOut: 'Google bağlantısını kes', addData: 'Yeni veri ekle', addDataD: 'Yeni Takeout ya da Spotify zip\'i: eskisiyle birleştirilir, hiçbir dinleme iki kez sayılmaz.',
      wipeLocal: 'Bu tarayıcıdaki veriyi sil', wipeDrive: 'Drive\'daki kaydı da sil', wipeQ: 'Bu tarayıcıdaki verin silinecek. Emin misin?',
      wipeDQ: 'Drive\'daki kaydın da silinecek; geri alınamaz. Emin misin?', look: 'Görünüm', close: 'Kapat', lastSave: 'Son kayıt', dangerH: 'Veriyi sil',
    },
    en: {
      heroT: 'Your music history, every day.', heroD: 'Top songs, artists, habits, a story mode and share cards from your YouTube Music, YouTube and Spotify history. Nothing to install, no account.',
      sample: 'Explore with sample data', sampleD: 'See how it looks first: two years of a made-up listener.',
      own: 'Start with your data', ownD: 'Download your YouTube history from Google Takeout and drop the zip here. It is processed in this browser and never uploaded to a server.',
      takeout: 'Open Google Takeout', drop: 'Drop your Takeout zip here', browse: 'or click to choose · Spotify zips work too',
      guide: ['On the page that opens click "All YouTube data included" → keep only <b>history</b>, <b>music</b> and <b>playlists</b>.',
        '"Multiple formats" → choose <b>JSON</b> for history.', 'Create the export; Google emails a link within minutes to hours.', 'Drop the downloaded zip here (no need to unzip).'],
      back: 'Saved with Google before?', backD: 'If your data is in your Drive it loads right after signing in.', google: 'Continue with Google',
      privacy: 'Your listening history never leaves your computer. Only song IDs go to the server (to fetch covers and album info).',
      reading: 'Reading files', parsing: 'Parsing history', st_read: 'History read', st_videos: 'Video info', st_tracks: 'Song info (albums, covers)',
      st_artists: 'Artist photos', st_done: 'Ready', working: 'Processing your data', previewNote: 'Preview: covers and photos are on their way.',
      w_videos: 'Video info', w_ytm: 'Song info', w_chan: 'Artist photos', w_chanweb: 'Channel images', w_asearch: 'Artist search',
      w_asong: 'Artist search', w_shorts: 'Shorts check', w_spcov: 'Spotify covers', w_lbmatch: 'ListenBrainz matching',
      noHist: 'No listening history found in these files. Make sure you chose JSON for history in Takeout.', badZip: 'Could not read this file',
      saveT: 'Your data is only in this browser', saveD: 'If browser data is cleared, or you open allwrap on another browser or your phone, it will not be there and you would need to upload the zip again. Save with Google and it appears on every device you sign in on.',
      saveHow: 'It is written to a hidden app folder in your Drive: we cannot see your other files and nothing reaches our server.',
      saveG: 'Save with Google', saveLater: 'Keep it in this browser only', unsaved: 'Not saved', unsavedD: 'Only in this browser', saveNow: 'Save',
      saved: 'Saved to Google Drive', syncing: 'Saving to Drive…', syncFail: 'Could not save to Drive', pulled: 'Loaded newer data from Drive',
      noDrive: 'No saved data in your Drive. Start by uploading your Takeout zip.',
      sampleOn: 'Showing sample data', sampleOff: 'Use my data',
      settings: 'Settings', acc: 'Account & saving', accOn: 'Saving to Google Drive', accOff: 'Only in this browser',
      signOut: 'Disconnect Google', addData: 'Add new data', addDataD: 'A new Takeout or Spotify zip: merged with the old one, no listen is counted twice.',
      wipeLocal: 'Delete data in this browser', wipeDrive: 'Also delete the Drive copy', wipeQ: 'Your data in this browser will be deleted. Sure?',
      wipeDQ: 'Your Drive copy will be deleted too; this cannot be undone. Sure?', look: 'Appearance', close: 'Close', lastSave: 'Last saved', dangerH: 'Delete data',
    },
  };
  const tx = k => (L[LANG] || L.en)[k] ?? L.tr[k] ?? k;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ------------------------------------------------------------ IndexedDB (bu tarayıcı)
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

  // meta: {saved: ms (yerel son değişiklik), drive: ms (Drive'a son yazılan), declined: bool}
  let meta = {}, sample = false, busy = false;
  const saveMeta = () => idb.set('meta', meta);

  /** Sayfa açılırken: bu tarayıcıdaki veriyi yükle (App.init'ten önce) */
  async function boot() {
    EDrive.preload(); // giriş penceresi düğmeye basınca hemen açılsın (tarayıcı gecikmeli açılan pencereyi engelleyebilir)
    try {
      meta = (await idb.get('meta')) || {};
      const d = await idb.get('yts');
      if (d) { window.YTS = d; S = makeS(); }
    } catch (e) { console.warn('IndexedDB', e); }
  }

  // ------------------------------------------------------------ karşılama
  function welcome() {
    document.body.classList.add('setup-full');
    const brand = $('.brand-mark') ? $('.brand-mark').outerHTML.replace(/bmg/g, 'bmg2') : '';
    $('#view').innerHTML = `<div class="web-hero">
        <div class="setup-brand">${brand}<span>wrap<b>.</b></span></div>
        <h1>${tx('heroT')}</h1><p>${tx('heroD')}</p>
        <button class="btn web-sample" id="wSample" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M7 4v16l13-8z"/></svg>${tx('sample')}</button>
        <small class="web-sub">${tx('sampleD')}</small>
      </div>
      <section class="setup-step"><div class="sn">1</div><div class="sb">
        <h3>${tx('own')}</h3><p class="sd">${tx('ownD')}</p>
        <a class="btn sm takeout-btn" href="https://takeout.google.com/settings/takeout/custom/youtube" target="_blank" rel="noopener">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>${tx('takeout')}</a>
        <ol class="guide">${tx('guide').map(x => `<li><span>${x}</span></li>`).join('')}</ol>
        ${dropHtml()}
      </div></section>
      <section class="setup-step"><div class="sn">2</div><div class="sb">
        <h3>${tx('back')}</h3><p class="sd">${tx('backD')}</p>
        <button class="btn sm glass g-btn" id="wGoogle" type="button">${G_ICON}${tx('google')}</button>
        <div class="fmsg" id="wGMsg"></div>
      </div></section>
      <p class="web-priv"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>${tx('privacy')}</p>`;
    $('#wSample').onclick = loadSample;
    $('#wGoogle').onclick = () => pullDrive(true);
    wireDrop($('#view'));
  }
  const G_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" class="g-ic"><path fill="#4285F4" stroke="none" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"/><path fill="#34A853" stroke="none" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1-3.7 1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23z"/><path fill="#FBBC05" stroke="none" d="M5.8 14c-.2-.7-.4-1.3-.4-2s.1-1.4.4-2V7.1H2.1A11 11 0 0 0 1 12c0 1.8.4 3.4 1.1 4.9L5.8 14z"/><path fill="#EA4335" stroke="none" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1L5.8 10c.9-2.6 3.3-4.6 6.2-4.6z"/></svg>';
  const dropHtml = () => `<label class="drop" data-drop><input type="file" multiple accept=".zip,.json,.csv" hidden>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>
      <b>${tx('drop')}</b><span>${tx('browse')}</span></label>`;
  function wireDrop(box) {
    const drop = box.querySelector('[data-drop]'); if (!drop) return;
    const inp = drop.querySelector('input');
    inp.onchange = () => { if (inp.files.length) process([...inp.files]); inp.value = ''; };
    let depth = 0;
    drop.ondragenter = e => { e.preventDefault(); depth++; drop.classList.add('over'); };
    drop.ondragleave = () => { if (--depth <= 0) { depth = 0; drop.classList.remove('over'); } };
    drop.ondragover = e => e.preventDefault();
    drop.ondrop = e => { e.preventDefault(); depth = 0; drop.classList.remove('over'); process([...e.dataTransfer.files]); };
  }

  async function loadSample() {
    try {
      const r = await fetch('sample.json');
      if (!r.ok) throw new Error(r.status);
      sample = true;
      App.setData(await r.json());
      banner();
    } catch (e) { UI.toast('⚠️ ' + e.message); }
  }

  // ------------------------------------------------------------ işleme
  let prog = { title: '', step: '', done: 0, total: 0, preview: false };
  function card() {
    const c = $('#jobCard'), p = $('#jobPill');
    if (!c || !p) return;
    if (!busy) { c.hidden = p.hidden = true; return banner(); }
    const pct = prog.total ? Math.round(100 * prog.done / prog.total) : null;
    c.hidden = false; c.className = 'live job-card';
    c.innerHTML = `<div class="live-h"><span class="jc-dot"></span><span>${esc(tx('working'))}</span></div>
      <div class="jc-step">${esc(prog.step)}</div><div class="jc-bar${pct == null ? ' indet' : ''}"><i style="width:${pct ?? 30}%"></i></div>
      <div class="jc-sub">${prog.total ? `${prog.done.toLocaleString()} / ${prog.total.toLocaleString()} · ${UI.P(pct)}` : prog.preview ? tx('previewNote') : '&nbsp;'}</div>`;
    p.hidden = false;
    p.innerHTML = `<span class="jp-spin" aria-hidden="true"></span><span class="jp-t"><b>${esc(tx('working'))}</b><small>${esc(prog.step)}${pct != null ? ` · ${UI.P(pct)}` : ''}</small></span><span class="jp-bar"><i style="width:${pct ?? 0}%"></i></span>`;
    if (document.body.classList.contains('setup-full')) { // karşılama ekranındayken: ekranın ortasında
      let w = $('#wWait');
      if (!w) { $('#view').innerHTML = `<div class="web-wait" id="wWait"></div>`; w = $('#wWait'); }
      w.innerHTML = c.innerHTML;
    }
  }
  const step = (s, done = 0, total = 0) => { prog.step = s; prog.done = done; prog.total = total; card(); };

  async function readFiles(list) {
    const out = [];
    for (const f of list) {
      if (/\.zip$/i.test(f.name)) {
        try {
          const ents = (await Zip.entries(f)).filter(e => ESources.wanted(e.name));
          for (const e of ents) out.push({ path: f.name + '/' + e.name, text: await Zip.text(f, e) });
        } catch (e) { UI.toast(`⚠️ ${tx('badZip')}: ${f.name}`); }
      } else if (ESources.wanted(f.name)) out.push({ path: f.webkitRelativePath || f.name, text: await f.text() });
    }
    return out;
  }

  async function process(list) {
    if (busy || !list.length) return;
    busy = true; prog = { step: tx('reading'), done: 0, total: 0, preview: false }; card();
    try {
      const files = await readFiles(list);
      step(tx('parsing'));
      await new Promise(r => setTimeout(r, 30));
      let src = ESources.loadAll(files);
      if (!src.watch.length && !src.spotify.length) { busy = false; card(); if (!S || !S.n) welcome(); return UI.toast('⚠️ ' + tx('noHist')); }
      if (!sample) { const old = await idb.get('src'); if (old) src = ESources.merge(old, src); }
      sample = false;
      await idb.set('src', src);
      const svc = ELookup.make('', (t, d, n) => step(tx('w_' + t), d, n));
      const b = new EModel.Builder({
        lookup: svc.lookup, info: await svc.info(), overrides: (await idb.get('overrides')) || {},
        progress: k => step(tx('st_' + k)),
      });
      const copy = JSON.parse(JSON.stringify(src)); // motor kayıtları yerinde işaretler
      const out = await b.build(copy, partial => { prog.preview = true; App.setData(partial); });
      App.setData(out);
      await idb.set('yts', out);
      meta.saved = Date.now(); await saveMeta();
      busy = false; card();
      if (EDrive.enabled()) pushDrive(); else if (!meta.declined) askSave();
    } catch (e) {
      console.error(e); busy = false; card(); UI.toast('⚠️ ' + (e.message || e));
      if (!S || !S.n) welcome();
    }
  }

  // ------------------------------------------------------------ Drive
  async function pushDrive() {
    if (sample) return;
    const c = $('#wSaveSt'); if (c) c.textContent = tx('syncing');
    try {
      await EDrive.signIn(true);
      await EDrive.save('allwrap-data.json.gz', await idb.get('yts'));
      await EDrive.save('allwrap-src.json.gz', { src: await idb.get('src'), overrides: (await idb.get('overrides')) || {}, saved: meta.saved });
      meta.drive = meta.saved; meta.declined = false; await saveMeta();
      UI.toast('☁️ ' + tx('saved'));
    } catch (e) { UI.toast('⚠️ ' + tx('syncFail') + ': ' + e.message); }
    banner(); if (!$('#setupSheet').hidden) settings();
  }

  /** Drive'daki veri buradakinden yeniyse indir. interactive: kullanıcı düğmeye bastı (giriş penceresi açılabilir) */
  async function pullDrive(interactive) {
    const msg = $('#wGMsg');
    try {
      await EDrive.signIn(interactive);
      const extra = await EDrive.load('allwrap-src.json.gz');
      if (!extra) { if (interactive && msg) { msg.className = 'fmsg'; msg.textContent = tx('noDrive'); } return; }
      if (meta.saved && extra.data.saved <= meta.saved) return; // buradaki zaten güncel
      const d = await EDrive.load('allwrap-data.json.gz');
      if (!d) return;
      await idb.set('yts', d.data); await idb.set('src', extra.data.src); await idb.set('overrides', extra.data.overrides || {});
      meta.saved = meta.drive = extra.data.saved; await saveMeta();
      sample = false;
      App.setData(d.data);
      if (!interactive) UI.toast('☁️ ' + tx('pulled'));
      banner();
    } catch (e) {
      if (interactive && msg) { msg.className = 'fmsg err'; msg.textContent = e.message; }
    }
  }

  // ------------------------------------------------------------ "kaydedilmedi" uyarısı
  function askSave() {
    const sh = $('#setupSheet'), box = $('#setupBox');
    box.innerHTML = `<div class="web-save">
      <div class="ws-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg></div>
      <h2>${tx('saveT')}</h2><p>${tx('saveD')}</p><p class="sd">${tx('saveHow')}</p>
      <div class="ws-btns"><button class="btn g-btn" id="wsG" type="button">${G_ICON}${tx('saveG')}</button>
        <button class="btn sm glass" id="wsNo" type="button">${tx('saveLater')}</button></div></div>`;
    sh.hidden = false;
    $('#wsG').onclick = () => { sh.hidden = true; pushDrive(); };
    $('#wsNo').onclick = async () => { sh.hidden = true; meta.declined = true; await saveMeta(); banner(); };
  }

  /** Kenar çubuğu / telefon altı: örnek veri ya da kaydedilmemiş veri her zaman görünür */
  function banner() {
    const c = $('#jobCard'), p = $('#jobPill');
    if (!c || busy) return;
    const unsaved = !sample && S && S.n && !(EDrive.enabled() && meta.drive && meta.drive >= (meta.saved || 0));
    if (!sample && !unsaved) { c.hidden = p.hidden = true; return; }
    c.hidden = false; c.className = 'live job-card web-warn' + (sample ? ' sample' : '');
    c.innerHTML = sample
      ? `<div class="live-h"><span class="jc-dot"></span><span>${tx('sampleOn')}</span></div><button class="jc-btn" type="button" data-w="own">${tx('sampleOff')}</button>`
      : `<div class="live-h"><span class="jc-dot"></span><span>${tx('unsaved')}</span></div><div class="jc-step" id="wSaveSt">${tx('unsavedD')}</div><button class="jc-btn" type="button" data-w="save">${G_ICON}${tx('saveNow')}</button>`;
    p.hidden = false; p.className = 'job-pill web-warn';
    p.innerHTML = `<span class="jp-t"><b>${sample ? tx('sampleOn') : tx('unsaved')}</b><small>${sample ? tx('sampleOff') : tx('unsavedD')}</small></span>`;
    const act = () => sample ? ownData() : pushDrive();
    c.querySelector('[data-w]').onclick = act; p.onclick = act;
  }
  function ownData() { sample = false; window.YTS = null; S = null; location.hash = ''; location.reload(); }

  // ------------------------------------------------------------ ayarlar
  function settings() {
    const sh = $('#setupSheet'), box = $('#setupBox'), on = EDrive.enabled() && meta.drive;
    const when = meta.drive ? new Date(meta.drive).toLocaleString(LANG) : '';
    box.innerHTML = `<div class="setup-head"><h1>${tx('settings')}</h1>
        <button class="icon-btn" id="setupClose" aria-label="${tx('close')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <section class="data-sec"><h3>${tx('acc')}</h3>
        <div class="web-acc ${on ? 'on' : ''}"><b>${on ? '☁️ ' + tx('accOn') : '⚠️ ' + tx('accOff')}</b>${on ? `<small>${tx('lastSave')}: ${esc(when)}</small>` : `<small>${tx('saveD')}</small>`}</div>
        <div class="data-btns">${on ? `<button class="btn sm glass" id="wOut" type="button">${tx('signOut')}</button>` : `<button class="btn sm g-btn" id="wSave" type="button">${G_ICON}${tx('saveG')}</button>`}</div></section>
      <section class="data-sec"><h3>${tx('addData')}</h3><p class="sd">${tx('addDataD')}</p>${dropHtml()}</section>
      <section class="data-sec"><h3>${tx('look')}</h3>
        <div class="theme-pick">${UI.THEMES.map(k => `<button type="button" class="${UI.themeName() === k ? 'on' : ''}" data-th-k="${k}"><i data-th="${k}"></i>${Setup.tx('th_' + k)}</button>`).join('')}</div>
        <div class="theme-pick style-pick">${UI.STYLES.map(k => `<button type="button" class="${UI.styleName() === k ? 'on' : ''}" data-st-k="${k}"><i data-st="${k}"></i>${Setup.tx('st_' + k)}</button>`).join('')}</div></section>
      <section class="danger"><h3>${tx('dangerH')}</h3><div class="data-btns">
        <button class="btn sm danger-btn" type="button" id="wWipe">${tx('wipeLocal')}</button>
        ${on ? `<button class="btn sm danger-btn" type="button" id="wWipeD">${tx('wipeDrive')}</button>` : ''}</div></section>`;
    sh.hidden = false;
    box.querySelector('#setupClose').onclick = () => { sh.hidden = true; };
    const o = box.querySelector('#wOut'); if (o) o.onclick = () => { EDrive.signOut(); meta.drive = 0; saveMeta(); settings(); banner(); };
    const s = box.querySelector('#wSave'); if (s) s.onclick = () => pushDrive();
    box.querySelectorAll('[data-th-k]').forEach(b => b.onclick = () => { UI.setTheme(b.dataset.thK); settings(); });
    box.querySelectorAll('[data-st-k]').forEach(b => b.onclick = () => { UI.setStyle(b.dataset.stK); settings(); });
    box.querySelector('#wWipe').onclick = async () => {
      if (!confirm(tx('wipeQ'))) return;
      for (const k of ['yts', 'src', 'meta', 'overrides']) await idb.del(k);
      location.hash = ''; location.reload();
    };
    const wd = box.querySelector('#wWipeD');
    if (wd) wd.onclick = async () => { if (!confirm(tx('wipeDQ'))) return; try { await EDrive.wipe(); EDrive.signOut(); meta.drive = 0; await saveMeta(); settings(); banner(); } catch (e) { UI.toast('⚠️ ' + e.message); } };
    wireDrop(box);
    box.querySelector('[data-drop]').addEventListener('change', () => { sh.hidden = true; }, true);
    box.querySelector('[data-drop]').addEventListener('drop', () => { sh.hidden = true; }, true);
  }

  /** Uygulama açıldıktan sonra (veri var) */
  function init() {
    const b = $('#setupBtn'); if (b) b.onclick = settings;
    $('#setupSheet').onclick = e => { if (e.target.id === 'setupSheet') e.target.hidden = true; };
    document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#setupSheet').hidden = true; });
    banner();
    if (EDrive.enabled() && !sample) pullDrive(false); // başka cihazda daha yeni kaydedildiyse getir (izin önceden verildiyse sessizce)
  }

  return { boot, welcome, init, process, tx };
})();
