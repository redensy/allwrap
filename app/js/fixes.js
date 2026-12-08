/* Sanatçı düzeltmeleri (duzeltmeler.txt) için site arayüzü: ekle / düzenle / sil, sonra verileri yeniden işle.
   Sunucu dosyayı satır satır düzenler; kullanıcının açıklamaları ve gruplaması korunur. */
'use strict';
const Fixes = (() => {
  const $ = s => document.querySelector(s);
  const L = {
    tr: {
      title: 'Sanatçı düzeltmeleri', sub: 'Hayran yüklemeleri, aynı sanatçının farklı yazımları ya da yanlış eşleşmeler. Değişiklikler veriler yeniden işlenince görünür.',
      newRule: 'Yeni kural', editRule: 'Kuralı düzenle', which: 'Hangi sanatçı?', whichPh: 'Listede yanlış görünen ad…',
      act: 'Ne yapılsın?', aMove: 'Başka sanatçıya taşı', aMoveD: 'Adı düzelt ya da iki sanatçıyı birleştir',
      aSplit: 'Birden çok sanatçıya böl', aSplitD: '"Pit10, Sansar Salvo" gibi tek ad altında birleşmiş ikililer',
      aDrop: 'Listeden çıkar', aDropD: 'Şarkılar diğer sanatçılarında kalır',
      target: 'Doğru sanatçı', targets: 'Doğru sanatçılar', targetPh: 'Yaz ve Enter…', note: 'Not (isteğe bağlı)', notePh: 'ör. hayran hesabı',
      add: 'Kuralı ekle', save: 'Kaydet', cancel: 'Vazgeç', rules: 'Kurallar', none: 'Henüz kural yok. Yukarıdan ilk kuralını ekle.',
      removed: 'çıkarılıyor', edit: 'Düzenle', del: 'Sil', delQ: '"{a}" kuralı silinsin mi?', other: 'Diğer',
      pending: 'Değişiklikler henüz uygulanmadı', apply: 'Şimdi uygula', applying: 'İşleniyor, kenardaki karttan takip edebilirsin',
      needSrc: 'Önce sanatçıyı seç', needTgt: 'En az bir doğru sanatçı ekle', needTwo: 'Bölmek için en az iki sanatçı ekle',
      plays: '{n} dinleme', fix: 'Düzelt', remoteOnly: 'Düzeltmeler sadece allwrap\'in çalıştığı bilgisayardan değiştirilebilir.', saved: 'Kaydedildi',
      exists: 'Bu sanatçı için zaten bir kural var; kaydedersen güncellenir.',
    },
    en: {
      title: 'Artist fixes', sub: 'Fan uploads, different spellings of one artist or wrong matches. Changes show up after the data is processed again.',
      newRule: 'New rule', editRule: 'Edit rule', which: 'Which artist?', whichPh: 'The name that shows up wrong…',
      act: 'What should happen?', aMove: 'Move to another artist', aMoveD: 'Fix the name or merge two artists',
      aSplit: 'Split into several artists', aSplitD: 'Duos merged under one name, like "Pit10, Sansar Salvo"',
      aDrop: 'Remove from lists', aDropD: 'Songs stay with their other artists',
      target: 'Correct artist', targets: 'Correct artists', targetPh: 'Type and press Enter…', note: 'Note (optional)', notePh: 'e.g. fan account',
      add: 'Add rule', save: 'Save', cancel: 'Cancel', rules: 'Rules', none: 'No rules yet. Add your first one above.',
      removed: 'removed', edit: 'Edit', del: 'Delete', delQ: 'Delete the rule for "{a}"?', other: 'Other',
      pending: 'Changes not applied yet', apply: 'Apply now', applying: 'Processing, follow along in the side card',
      needSrc: 'Pick the artist first', needTgt: 'Add at least one correct artist', needTwo: 'Add at least two artists to split',
      plays: '{n} plays', fix: 'Fix', remoteOnly: 'Fixes can only be changed on the computer running allwrap.', saved: 'Saved',
      exists: 'There is already a rule for this artist; saving updates it.',
    },
  };
  const tx = (k, v) => { let s = (L[LANG] || L.en)[k] ?? L.tr[k] ?? k; if (v) for (const x in v) s = s.split('{' + x + '}').join(v[x]); return s; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fold = s => String(s || '').toLocaleLowerCase('tr').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^\p{L}\p{N}]+/gu, '');
  const post = body => fetch('api/overrides', { method: 'POST', headers: { 'X-Allwrap': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status); return j; });

  let rules = [], form = null, local = true, dirty = +(sessionStorage.fixDirty || 0);

  // ------------------------------------------------------------ sanatçı önerileri (dinlemeye göre)
  let pool = null;
  document.addEventListener('allwrap:data', () => { pool = null; });
  function artists() {
    if (pool) return pool;
    pool = [];
    if (!S || !S.n) return pool;
    const plays = new Float64Array(S.A.length);
    for (let i = 0; i < S.n; i++) for (const a of S.T[S.evT[i]][1]) plays[a]++;
    S.A.forEach((a, i) => { if (a[0] && !S.hiddenA[i]) pool.push({ id: i, name: a[0], k: fold(a[0]), plays: plays[i] }); });
    pool.sort((a, b) => b.plays - a.plays);
    return pool;
  }
  const byName = name => artists().find(a => a.k === fold(name));
  const face = (name, size = 64) => {
    const a = byName(name);
    return a ? UI.avatar(a.id, size) : `<div class="avatar">${UI.ph(name)}</div>`;
  };
  function suggest(q, skip = []) {
    const f = fold(q); if (!f) return artists().filter(a => !skip.includes(a.k)).slice(0, 6);
    const hit = artists().filter(a => a.k.includes(f) && !skip.includes(a.k));
    hit.sort((a, b) => (b.k.startsWith(f) - a.k.startsWith(f)) || b.plays - a.plays);
    return hit.slice(0, 7);
  }

  // ------------------------------------------------------------ otomatik tamamlamalı alan
  function ac(input, onPick, skip = () => []) {
    const box = document.createElement('div');
    box.className = 'ac'; box.hidden = true;
    input.after(box);
    let items = [], sel = -1;
    const draw = () => {
      items = suggest(input.value, skip());
      const typed = input.value.trim();
      box.hidden = !items.length || document.activeElement !== input;
      box.innerHTML = items.map((a, i) => `<button type="button" class="ac-i${i === sel ? ' on' : ''}" data-i="${i}">${UI.avatar(a.id, 64)}<span><b>${esc(a.name)}</b><small>${tx('plays', { n: UI.num(a.plays) })}</small></span></button>`).join('');
      if (typed && !items.some(a => a.k === fold(typed))) box.hidden = !items.length;
    };
    input.addEventListener('input', () => { sel = -1; draw(); });
    input.addEventListener('focus', draw);
    input.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, -1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter') { e.preventDefault(); const v = sel >= 0 ? items[sel].name : input.value.trim(); if (v) { onPick(v); sel = -1; box.hidden = true; } }
      else if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); box.hidden = true; }
    });
    box.addEventListener('mousedown', e => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); onPick(items[+b.dataset.i].name); box.hidden = true; } });
    return draw;
  }

  // ------------------------------------------------------------ görünüm
  const blank = () => ({ src: '', mode: 'move', to: [], note: '', old: '' });
  function open(prefill) {
    form = blank();
    if (prefill) {
      const r = rules.find(x => x.key === fold(prefill));
      if (r) Object.assign(form, { src: r.src, mode: r.to.length ? (r.to.length > 1 ? 'split' : 'move') : 'drop', to: [...r.to], note: r.note, old: r.src });
      else form.src = prefill;
    }
    const sh = $('#fixSheet');
    sh.hidden = false;
    sh.innerHTML = `<div class="fix-box" role="document">
      <div class="fix-head"><div><h2>${tx('title')}</h2><p>${tx('sub')}</p></div>
        <button class="icon-btn" id="fixClose" aria-label="${t('aClose')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <div class="setup-note" id="fixRemote" hidden>${tx('remoteOnly')}</div>
      <form class="fix-form card" id="fixForm" autocomplete="off"></form>
      <div class="fix-list" id="fixList"></div>
      <div class="fix-pend" id="fixPend" hidden></div></div>`;
    $('#fixClose').onclick = close;
    load().then(() => {  // önceden doldurulan sanatçının zaten kuralı varsa doğrudan düzenleme moduna geç
      const r = prefill && !form.old && rules.find(x => x.key === fold(prefill));
      if (r) { form = { src: r.src, mode: r.to.length ? (r.to.length > 1 ? 'split' : 'move') : 'drop', to: [...r.to], note: r.note, old: r.src }; drawForm(); drawList(); }
    });
    drawForm(); drawList(); drawPend();
  }
  function close() { $('#fixSheet').hidden = true; }

  function drawForm() {
    const f = $('#fixForm'); if (!f) return;
    const edit = !!form.old, srcA = form.src && byName(form.src);
    const modes = [['move', 'aMove', 'M5 12h14M13 6l6 6-6 6'], ['split', 'aSplit', 'M4 12h6M14 6l6 6-6 6M14 18h6'], ['drop', 'aDrop', 'M6 6l12 12M18 6 6 18']];
    const exists = !edit && form.src && rules.some(r => r.key === fold(form.src));
    f.innerHTML = `<h3>${edit ? tx('editRule') : tx('newRule')}</h3>
      <label class="fl">${tx('which')}</label>
      ${form.src ? `<div class="pick">${face(form.src)}<span><b>${esc(form.src)}</b>${srcA ? `<small>${tx('plays', { n: UI.num(srcA.plays) })}</small>` : ''}</span>
          <button type="button" class="fdel" id="fixSrcX" aria-label="${tx('cancel')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`
        : `<div class="ac-wrap"><input id="fixSrc" class="fin" placeholder="${tx('whichPh')}" spellcheck="false"></div>`}
      ${exists ? `<p class="fmsg">${tx('exists')}</p>` : ''}
      <label class="fl">${tx('act')}</label>
      <div class="modes">${modes.map(([m, k, d]) => `<button type="button" class="mode${form.mode === m ? ' on' : ''}" data-m="${m}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><span><b>${tx(k)}</b><small>${tx(k + 'D')}</small></span></button>`).join('')}</div>
      ${form.mode === 'drop' ? '' : `<label class="fl">${form.mode === 'split' ? tx('targets') : tx('target')}</label>
        <div class="chips">${form.to.map((n, i) => `<span class="chip-a">${face(n, 48)}<b>${esc(n)}</b><button type="button" data-x="${i}" aria-label="${tx('del')}">×</button></span>`).join('')}
          ${form.mode === 'move' && form.to.length ? '' : `<div class="ac-wrap grow"><input id="fixTo" class="fin" placeholder="${tx('targetPh')}" spellcheck="false"></div>`}</div>`}
      <label class="fl">${tx('note')}</label>
      <input id="fixNote" class="fin" placeholder="${tx('notePh')}" value="${esc(form.note)}" maxlength="200">
      <div class="fix-prev">${preview()}</div>
      <div class="fix-btns"><button class="btn" type="submit">${edit ? tx('save') : tx('add')}</button>
        ${edit || form.src ? `<button class="btn glass" type="button" id="fixReset">${tx('cancel')}</button>` : ''}</div>`;
    const src = $('#fixSrc');
    if (src) ac(src, v => { form.src = v; drawForm(); const t = $('#fixTo'); if (t) t.focus(); });
    const x = $('#fixSrcX'); if (x) x.onclick = () => { form = blank(); drawForm(); $('#fixSrc').focus(); };
    f.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { form.mode = b.dataset.m; if (form.mode === 'move') form.to = form.to.slice(0, 1); drawForm(); });
    f.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { form.to.splice(+b.dataset.x, 1); drawForm(); });
    const to = $('#fixTo');
    if (to) ac(to, v => { if (!form.to.some(n => fold(n) === fold(v)) && fold(v) !== fold(form.src)) form.to.push(v); drawForm(); const t = $('#fixTo'); if (t) t.focus(); },
      () => [fold(form.src), ...form.to.map(fold)]);
    $('#fixNote').oninput = e => { form.note = e.target.value; };
    const r = $('#fixReset'); if (r) r.onclick = () => { form = blank(); drawForm(); };
    f.onsubmit = e => { e.preventDefault(); submit(); };
    f.classList.toggle('locked', !local);
  }
  function preview() {
    if (!form.src) return '';
    const right = form.mode === 'drop' ? `<span class="pv-drop">${tx('removed')}</span>`
      : form.to.length ? form.to.map(n => `<span class="pv-a">${face(n, 48)}${esc(n)}</span>`).join('<i>+</i>') : '<span class="pv-q">?</span>';
    return `<span class="pv-a">${face(form.src, 48)}${esc(form.src)}</span><svg class="pv-arrow" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>${right}`;
  }
  async function submit() {
    const pend = $('#fixTo')?.value.trim();  // yazılıp Enter'a basılmamış ad
    if (pend && form.mode !== 'drop' && !form.to.some(n => fold(n) === fold(pend))) form.to.push(pend);
    if (!form.src) { const v = $('#fixSrc')?.value.trim(); if (v) form.src = v; }
    if (!form.src) return UI.toast(tx('needSrc'));
    if (form.mode !== 'drop' && !form.to.length) return UI.toast(tx('needTgt'));
    if (form.mode === 'split' && form.to.length < 2) return UI.toast(tx('needTwo'));
    try {
      const j = await post({ op: 'set', src: form.src, to: form.mode === 'drop' ? [] : form.to, note: form.note, old: form.old });
      rules = j.rules; mark(); UI.toast(tx('saved'));
      form = blank(); drawForm(); drawList();
    } catch (e) { UI.toast('⚠️ ' + e.message); }
  }

  function drawList() {
    const l = $('#fixList'); if (!l) return;
    if (!rules.length) { l.innerHTML = `<h3>${tx('rules')}</h3><div class="fix-empty">${tx('none')}</div>`; return; }
    const groups = new Map();
    rules.forEach(r => { const g = r.section || tx('other'); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); });
    l.innerHTML = `<h3>${tx('rules')} <span class="cnt">${rules.length}</span></h3>` + [...groups].map(([g, rs]) => `<div class="fix-g"><div class="fix-gt">${esc(g)}</div>
      ${rs.map(r => `<div class="fix-r${form.old && fold(form.old) === r.key ? ' on' : ''}">
        <span class="pv-a">${face(r.src, 48)}<b>${esc(r.src)}</b></span>
        <svg class="pv-arrow" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
        <span class="fix-to">${r.to.length ? r.to.map(n => `<span class="pv-a">${face(n, 48)}${esc(n)}</span>`).join('<i>+</i>') : `<span class="pv-drop">${tx('removed')}</span>`}
          ${r.note ? `<small class="fix-note">${esc(r.note)}</small>` : ''}</span>
        ${local ? `<span class="fix-act"><button type="button" class="icon-btn sm" data-e="${esc(r.src)}" title="${tx('edit')}" aria-label="${tx('edit')}"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button>
          <button type="button" class="icon-btn sm" data-d="${esc(r.src)}" title="${tx('del')}" aria-label="${tx('del')}"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg></button></span>` : ''}
      </div>`).join('')}</div>`).join('');
    l.querySelectorAll('[data-e]').forEach(b => b.onclick = () => {
      const r = rules.find(x => x.src === b.dataset.e);
      form = { src: r.src, mode: r.to.length ? (r.to.length > 1 ? 'split' : 'move') : 'drop', to: [...r.to], note: r.note, old: r.src };
      drawForm(); drawList(); $('#fixForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    l.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => {
      if (!confirm(tx('delQ', { a: b.dataset.d }))) return;
      try { rules = (await post({ op: 'del', src: b.dataset.d })).rules; mark(); drawList(); } catch (e) { UI.toast('⚠️ ' + e.message); }
    });
  }

  // ------------------------------------------------------------ uygula
  function mark() { dirty++; sessionStorage.fixDirty = dirty; drawPend(); }
  function drawPend() {
    const p = $('#fixPend'); if (!p) return;
    p.hidden = !dirty || !local;
    p.innerHTML = `<span><b>${tx('pending')}</b></span><button class="btn sm" type="button" id="fixApply">${tx('apply')}</button>`;
    $('#fixApply').onclick = async () => {
      try {
        await fetch('api/build', { method: 'POST', headers: { 'X-Allwrap': '1' } }).then(r => { if (!r.ok) throw new Error(r.status); });
        dirty = 0; sessionStorage.fixDirty = 0; UI.toast(tx('applying')); close();
      } catch (e) { UI.toast('⚠️ ' + e.message); }
    };
  }

  async function load() {
    try {
      const [r, s] = await Promise.all([fetch('api/overrides', { cache: 'no-store' }).then(r => r.json()), fetch('api/status', { cache: 'no-store' }).then(r => r.json())]);
      rules = r.rules || []; local = s.local;
      $('#fixRemote').hidden = local;
      drawForm(); drawList(); drawPend();
    } catch { /* sunucu yok */ }
  }

  function init() {
    if (!(/^https?:/.test(location.protocol) && !window.ALLWRAP_WEB)) return;
    $('#fixSheet').onclick = e => { if (e.target.id === 'fixSheet') close(); };
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#fixSheet').hidden && !e.defaultPrevented) close(); });
    const sp = new URLSearchParams(location.search);
    if (sp.has('fix')) setTimeout(() => open(sp.get('fix') || undefined), 50);  // test: düzeltmeler penceresi açık
  }
  return { open, init, tx };
})();
