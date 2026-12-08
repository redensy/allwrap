/* core/util.py'nin tarayıcı karşılığı: eşleştirme anahtarları ve başlık temizleme. Python ile birebir aynı sonucu
   vermeli (dev/web/karsilastir.py ile denetlenir); birini değiştirirsen ötekini de değiştir. */
(function (root) {
  'use strict';
  const TR = { 'ı': 'i', 'İ': 'i', 'I': 'i', 'ß': 'ss', 'ø': 'o', 'æ': 'ae', 'đ': 'd', 'ł': 'l' };
  const TR_RE = /[ıİIßøæđł]/g;

  function fold(s) {
    s = (s || '').replace(TR_RE, c => TR[c]).toLowerCase();
    s = s.normalize('NFKD').replace(/\p{M}/gu, '');
    s = s.replace(/&/g, ' and ');
    return s.replace(/[^\p{L}\p{N}]+/gu, '');
  }

  const NOISE = new RegExp('official|offical|video|klip|clip|audio|lyric|lyrics|sözleri|sozleri|visuali[sz]er|' +
    'music video|mv|hd|4k|hq|resmi|prod|teaser|stüdyo|studio|remaster|kalite|quality|ses kalitesi|full album|tam albüm', 'iu');
  const KEEP = /remix|live|canlı|akustik|acoustic|version|versiyon|slowed|sped|instrumental|mix|edit|cover/iu;
  // Python re.I Türkçe İ/ı'yı i/I ile eşleştirir, JS /i eşleştirmez: iki biçimi de dene
  const ci = (re, s) => re.test(s) || re.test(s.replace(/[İı]/g, 'i')) || re.test(s.replace(/[İI]/g, 'ı'));
  const BRACKET = /[([{][^)\]}]*[)\]}]/gu;

  function cleanDisplayTitle(t) {
    t = t.replace(BRACKET, m => {
      const inner = m.slice(1, -1);
      if (ci(KEEP, inner) && !ci(/official|resmi/iu, inner)) return m;
      return ci(NOISE, inner) ? '' : m;
    });
    t = t.replace(/\s*[|｜/]\s*(official|resmi).*$/iu, '');
    t = t.replace(/\s+(official\s+(music\s+)?video|video\s+klip|official\s+audio)\s*$/iu, '');
    return pyStrip(t.replace(/\s{2,}/gu, ' '), ' -–—|');
  }

  function titleKey(t) {
    t = t.replace(BRACKET, m => {
      const inner = m.slice(1, -1);
      return ci(KEEP, inner) && !ci(NOISE, inner) ? ' ' + inner + ' ' : ' ';
    });
    t = t.split(/\s(?:feat\.?|ft\.?|featuring)\s/iu)[0];
    return fold(t);
  }

  const SPLIT_ARTISTS = /\s*(?:,|&|\+|\sx\s|\sX\s|\svs\.?\s|\sfeat\.?\s|\sft\.?\s|\sfeaturing\s|\sv\.?\s|\swith\s)\s*/iu;
  const splitArtists = s => (s || '').split(SPLIT_ARTISTS).map(a => a && a.trim()).filter(Boolean);

  function cleanChannel(name) {
    let n = (name || '').replace(/\s*-\s*Topic$/u, '').trim();
    n = n.replace(/\s*-\s*Konu$/u, '').trim();
    n = n.replace(/VEVO$/u, '').trim();
    n = n.replace(/\s+(Official|Resmi|Official Channel|Music)$/iu, '').trim();
    return n || (name || '').trim();
  }

  function pyStrip(s, chars) {
    let a = 0, b = s.length;
    while (a < b && chars.includes(s[a])) a++;
    while (b > a && chars.includes(s[b - 1])) b--;
    return s.slice(a, b);
  }

  /** duzeltmeler metni → {fold(yanlış ad): [doğru adlar]} (boş liste = çıkar) */
  function parseOverrides(text) {
    const out = {};
    for (let line of (text || '').split(/\r?\n/)) {
      line = line.trim();
      if (line.startsWith('# ') || line === '#') continue;
      line = line.split(/\s+#\s/)[0];
      const i = line.indexOf('=>');
      if (i < 0) continue;
      const src = line.slice(0, i).trim(), dst = line.slice(i + 2).trim();
      if (fold(src)) out[fold(src)] = (dst === '-' || dst === '') ? [] : dst.split('+').map(d => d.trim()).filter(Boolean);
    }
    return out;
  }

  /** Counter benzeri: ilk eklenen önce (Python most_common eşitlikte ekleme sırasını korur) */
  class Counter extends Map {
    add(k, n = 1) { this.set(k, (this.get(k) || 0) + n); }
    top() { let bk, bv = -Infinity; for (const [k, v] of this) if (v > bv) { bk = k; bv = v; } return bk; }
    mostCommon(n) { return [...this].sort((a, b) => b[1] - a[1]).slice(0, n ?? Infinity); }
    total() { let s = 0; for (const v of this.values()) s += v; return s; }
  }

  root.EU = { fold, cleanDisplayTitle, titleKey, splitArtists, cleanChannel, parseOverrides, Counter, pyStrip };
})(typeof window !== 'undefined' ? window : globalThis);
