/* Tarayıcıda zip okuma: Takeout zip'leri videolarla GB'larca olabilir, bu yüzden dosya bütün okunmaz;
   merkezi dizin sondan okunur ve sadece istenen girdiler (json/csv) File.slice ile açılır. ZIP64 destekli. */
(function (root) {
  'use strict';
  const dec = new TextDecoder('utf-8');

  async function bytes(file, start, end) {
    return new Uint8Array(await file.slice(start, end).arrayBuffer());
  }

  async function entries(file) {
    const size = file.size;
    const tailLen = Math.min(size, 65557 + 20);
    const tail = await bytes(file, size - tailLen, size);
    const dv = new DataView(tail.buffer);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('zip değil');
    let count = dv.getUint16(eocd + 10, true), cdSize = dv.getUint32(eocd + 12, true), cdOff = dv.getUint32(eocd + 16, true);
    if (cdOff === 0xffffffff || count === 0xffff) { // ZIP64
      const loc = eocd - 20;
      if (loc >= 0 && dv.getUint32(loc, true) === 0x07064b50) {
        const z64off = Number(dv.getBigUint64(loc + 8, true));
        const z = new DataView((await bytes(file, z64off, z64off + 56)).buffer);
        count = Number(z.getBigUint64(32, true)); cdSize = Number(z.getBigUint64(40, true)); cdOff = Number(z.getBigUint64(48, true));
      }
    }
    const cd = await bytes(file, cdOff, cdOff + cdSize);
    const c = new DataView(cd.buffer);
    const out = [];
    let p = 0;
    for (let n = 0; n < count && p + 46 <= cd.length; n++) {
      if (c.getUint32(p, true) !== 0x02014b50) break;
      const method = c.getUint16(p + 10, true);
      let csize = c.getUint32(p + 20, true), usize = c.getUint32(p + 24, true);
      const nlen = c.getUint16(p + 28, true), xlen = c.getUint16(p + 30, true), clen = c.getUint16(p + 32, true);
      let off = c.getUint32(p + 42, true);
      const name = dec.decode(cd.subarray(p + 46, p + 46 + nlen)).normalize('NFC');
      let x = p + 46 + nlen;
      const xend = x + xlen;
      while (x + 4 <= xend) { // ZIP64 ek alanı
        const id = c.getUint16(x, true), len = c.getUint16(x + 2, true);
        if (id === 1) {
          let q = x + 4;
          if (usize === 0xffffffff) { usize = Number(c.getBigUint64(q, true)); q += 8; }
          if (csize === 0xffffffff) { csize = Number(c.getBigUint64(q, true)); q += 8; }
          if (off === 0xffffffff) { off = Number(c.getBigUint64(q, true)); }
        }
        x += 4 + len;
      }
      if (!name.endsWith('/')) out.push({ name, method, csize, usize, off });
      p = xend + clen;
    }
    return out;
  }

  async function text(file, e) {
    const h = new DataView((await bytes(file, e.off, e.off + 30)).buffer);
    const start = e.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    const blob = file.slice(start, start + e.csize);
    if (e.method === 0) return dec.decode(await blob.arrayBuffer());
    if (e.method !== 8) throw new Error('desteklenmeyen sıkıştırma: ' + e.name);
    const stream = blob.stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(stream).text();
  }

  root.Zip = { entries, text };
})(typeof window !== 'undefined' ? window : globalThis);
