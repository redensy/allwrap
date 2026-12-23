/* Google ile giriş + kullanıcının kendi Drive'ındaki gizli uygulama klasörü (appDataFolder).
   Sunucuya hiçbir şey gitmez: tarayıcı doğrudan Google'la konuşur. Kapsam sadece drive.appdata: uygulama kullanıcının
   diğer Drive dosyalarını göremez, kullanıcı da bu klasörü Drive'da görmez (Ayarlar → Uygulamaları yönet'ten silebilir).
   Dosyalar gzip'li JSON: allwrap-data.json.gz (uygulamanın gösterdiği veri), allwrap-src.json.gz (yeniden işlemek için
   ayrıştırılmış kaynaklar: yeni Takeout gelince Spotify vb. kaybolmasın),
   allwrap-rules.json.gz (sanatçı düzeltmeleri: her değişiklikte hemen, cihazlar arası birleştirilerek). */
(function (root) {
  'use strict';
  const CLIENT_ID = '11869852207-p4dp9dku4l2vog79hddv482j1sn7l9jm.apps.googleusercontent.com';
  const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  const API = 'https://www.googleapis.com/drive/v3/files', UP = 'https://www.googleapis.com/upload/drive/v3/files';
  // belirteç (1 saat geçerli, kapsamı sadece uygulama klasörü) localStorage'da tutulur: sayfa yenilenince/yeniden açılınca
  // Google penceresi tekrar açılmasın. Süresi dolunca sessiz yenileme yok (Google'ın bu akışı her seferinde pencere açar),
  // o yüzden etkileşimsiz istekler pencere açmadan başarısız olur; kullanıcı bir düğmeye basınca yeniden giriş istenir.
  let token = null, expires = 0, client = null;
  try { const s = JSON.parse(localStorage.getItem('driveTok') || 'null'); if (s && s.e > Date.now() + 60000) { token = s.t; expires = s.e; } } catch { /* */ }
  const valid = () => !!token && Date.now() < expires - 60000;

  function loadGis() {
    if (root.google?.accounts?.oauth2) return Promise.resolve();
    return new Promise((ok, bad) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = ok; s.onerror = () => bad(new Error('Google girişi yüklenemedi'));
      document.head.appendChild(s);
    });
  }

  /** Giriş / belirteç yenileme. interactive=false: daha önce izin verildiyse pencere açmadan dener. */
  async function signIn(interactive = true) {
    if (valid()) return token;
    if (!interactive) throw new Error('giriş gerekli');
    await loadGis();
    return new Promise((ok, bad) => {
      client = root.google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID, scope: SCOPE,
        callback: r => {
          if (r.error || !r.access_token) return bad(new Error(r.error || 'giriş iptal'));
          token = r.access_token; expires = Date.now() + (r.expires_in || 3600) * 1000;
          localStorage.setItem('driveOn', '1'); localStorage.setItem('driveTok', JSON.stringify({ t: token, e: expires }));
          ok(token);
        },
        error_callback: e => bad(new Error(e?.type || 'giriş iptal')),
      });
      client.requestAccessToken({ prompt: '' });
    });
  }

  function signOut() {
    if (token && root.google?.accounts?.oauth2) root.google.accounts.oauth2.revoke(token, () => {});
    token = null; expires = 0; localStorage.removeItem('driveOn'); localStorage.removeItem('driveTok');
  }

  async function api(url, opts = {}) {
    const t = await signIn(false).catch(() => signIn(true));  // çağıran önce login() yapar; buraya yalnız iş ortasında süre dolarsa düşer
    const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + t } });
    if (r.status === 401) { token = null; localStorage.removeItem('driveTok'); return api(url, opts); }
    if (!r.ok) throw new Error('Drive ' + r.status);
    return r;
  }

  async function gzip(obj) {
    const s = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'));
    return await new Response(s).blob();
  }
  async function gunzip(blob) {
    const s = blob.stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(s).text());
  }

  async function find(name) {
    const q = encodeURIComponent(`name='${name}' and trashed=false`);
    const r = await api(`${API}?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime,size)&orderBy=modifiedTime desc`);
    return (await r.json()).files?.[0] || null;
  }

  /** → {data, modified} | null */
  async function load(name, onProg) {
    const f = await find(name);
    if (!f) return null;
    const r = await api(`${API}/${f.id}?alt=media`);
    let blob;
    if (onProg && r.body) {  // indirme ilerlemesi (bayt) → onProg(alınan, toplam)
      const total = +f.size || +r.headers.get('Content-Length') || 0, parts = [], rd = r.body.getReader();
      let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProg(got, total); }
      blob = new Blob(parts);
    } else blob = await r.blob();
    return { data: await gunzip(blob), modified: f.modifiedTime };
  }

  async function save(name, obj) {
    const body = await gzip(obj), f = await find(name);
    if (f) {
      await api(`${UP}/${f.id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/gzip' }, body });
      return;
    }
    const meta = new Blob([JSON.stringify({ name, parents: ['appDataFolder'] })], { type: 'application/json' });
    const fd = new FormData();
    fd.append('metadata', meta); fd.append('file', body);
    await api(`${UP}?uploadType=multipart`, { method: 'POST', body: fd });
  }

  async function wipe() {
    const r = await api(`${API}?spaces=appDataFolder&fields=files(id)`);
    for (const f of (await r.json()).files || []) await api(`${API}/${f.id}`, { method: 'DELETE' });
  }

  root.EDrive = { preload: () => loadGis().catch(() => {}), signIn, signOut, signedIn: valid, load, save, wipe, enabled: () => localStorage.getItem('driveOn') === '1' };
})(typeof window !== 'undefined' ? window : globalThis);
