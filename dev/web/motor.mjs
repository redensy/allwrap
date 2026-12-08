// karsilastir.py için: tarayıcı motorunu node'da çalıştırır. Bilgi servisi yerine cache/ klasöründeki önbellek kullanılır.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const [, , filesPath, cacheDir, overrides] = process.argv;
const root = path.resolve(import.meta.dirname, '../../app/js/engine');
for (const f of ['util.js', 'sources.js', 'model.js', 'lookup.js']) vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
const load = n => { try { return JSON.parse(fs.readFileSync(path.join(cacheDir, n), 'utf8')); } catch { return {}; } };
const T = { videos: load('yt_videos.json'), ytm: load('ytm_tracks.json'), chan: load('channels.json'), chanweb: load('channels_web.json'),
  asearch: load('artist_search.json'), spcov: load('spotify_covers.json'), shorts: load('shorts.json'), lbmatch: load('listenbrainz_match.json') };
const { fold } = globalThis.EU;
async function lookup(table, keys) {
  const out = {};
  for (const k of keys) {
    if (table === 'asearch') { const f = fold(k); if (f in T.asearch) out[f] = T.asearch[f]; }
    else if (table === 'asong') { const f = 's|' + fold(k[0]); if (f in T.asearch) out[f] = T.asearch[f]; }
    else if (table === 'lbmatch') { const f = fold(k[0]) + '|' + fold(k[1]); if (f in T.lbmatch) out[f] = T.lbmatch[f]; }
    else if (k in T[table]) out[k] = T[table][k];
  }
  return out;
}
const files = JSON.parse(fs.readFileSync(filesPath, 'utf8'));
const src = globalThis.ESources.loadAll(files);
// SERVIS=http://127.0.0.1:8800 verilirse önbellek dosyaları yerine gerçek bilgi servisi kullanılır
const svc = process.env.SERVIS ? globalThis.ELookup.make(process.env.SERVIS, (t, d, n) => process.stderr.write(`  ${t}: ${d}/${n}\n`)) : null;
const b = new globalThis.EModel.Builder({ lookup: svc ? svc.lookup : lookup, info: svc ? await svc.info() : { key: true }, allYtm: svc || process.env.ORNEK ? null : T.ytm, overrides: globalThis.EU.parseOverrides(overrides) });
process.stdout.write(JSON.stringify(await b.build(src)));
