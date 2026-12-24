// A small PDF writer for the text of a law: A4 pages, Greek text with an embedded TrueType font (Liberation Sans,
// the same files pdf.js ships), word wrap, page numbers. No libraries; works without a connection.
//   makePdf({ title, meta: [lines], sections: [{ head, text }], note, fonts: { regular: ArrayBuffer, bold: ArrayBuffer } })
//   -> Promise<Uint8Array>
// For a contract (the «Μισθωτήρια»): center: true puts the title in the middle; a section may also carry center (its heading in
// the middle), space (points left empty above it), keep (points that must be free below, or it starts a new page) and lead
// (points left empty after each of its paragraphs, e.g. room for a signature).

// ---- the few TrueType tables needed: glyph of a character, width of a glyph
function readFont(buf) {
  const v = new DataView(buf), tabs = {};
  for (let i = 0, n = v.getUint16(4); i < n; i++) {
    const o = 12 + i * 16;
    tabs[String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3))] = v.getUint32(o + 8);
  }
  const head = tabs.head, hhea = tabs.hhea, hmtx = tabs.hmtx, cmap = tabs.cmap;
  const upm = v.getUint16(head + 18), nH = v.getUint16(hhea + 34);
  const box = [36, 38, 40, 42].map(k => v.getInt16(head + k) * 1000 / upm);   // xMin yMin xMax yMax
  let sub = 0;
  for (let i = 0, n = v.getUint16(cmap + 2); i < n; i++) {
    const p = v.getUint16(cmap + 4 + i * 8), e = v.getUint16(cmap + 6 + i * 8), o = cmap + v.getUint32(cmap + 8 + i * 8);
    if (v.getUint16(o) === 4 && ((p === 3 && e === 1) || (p === 0 && !sub))) sub = o;
  }
  if (!sub) throw new Error('font without a usable character map');
  const seg = v.getUint16(sub + 6) / 2, endO = sub + 14, startO = endO + seg * 2 + 2, deltaO = startO + seg * 2, rangeO = deltaO + seg * 2;
  const gid = cp => {
    if (cp > 0xffff) return 0;
    for (let i = 0; i < seg; i++) {
      if (cp > v.getUint16(endO + i * 2)) continue;
      const st = v.getUint16(startO + i * 2);
      if (cp < st) return 0;
      const ro = v.getUint16(rangeO + i * 2), d = v.getUint16(deltaO + i * 2);
      if (!ro) return (cp + d) & 0xffff;
      const g = v.getUint16(rangeO + i * 2 + ro + (cp - st) * 2);
      return g ? (g + d) & 0xffff : 0;
    }
    return 0;
  };
  const adv = g => v.getUint16(hmtx + Math.min(g, nH - 1) * 4) * 1000 / upm;
  return {
    buf, gid, adv, box,
    ascent: v.getInt16(hhea + 4) * 1000 / upm, descent: v.getInt16(hhea + 6) * 1000 / upm
  };
}

async function deflate(bytes) {
  const cs = new CompressionStream('deflate');
  const w = cs.writable.getWriter();
  w.write(bytes); w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

const hex4 = n => n.toString(16).padStart(4, '0');
const enc = new TextEncoder();
// characters the font may lack, written with ones it has
const SWAP = { '\u00a0': ' ', '\u2009': ' ', '\u202f': ' ', '\u2011': '-', '\u2010': '-', '\u00ad': '', '\t': '    ', '\u2022': '·' };

export async function makePdf({ title = '', meta = [], sections = [], note = '', fonts, center = false }) {
  const F = { r: readFont(fonts.regular), b: readFont(fonts.bold) };
  const used = { r: new Map(), b: new Map() };           // glyph -> character, for the widths and for copying text out
  const glyphs = (f, s) => {
    const out = [];
    for (let ch of s) {
      if (ch in SWAP) ch = SWAP[ch];
      for (const c of ch) {
        let g = F[f].gid(c.codePointAt(0));
        let u = c;
        if (!g) { g = F[f].gid(63); u = '?'; }
        if (!used[f].has(g)) used[f].set(g, u);
        out.push(g);
      }
    }
    return out;
  };
  const width = (f, gs, size) => gs.reduce((w, g) => w + F[f].adv(g), 0) * size / 1000;

  // ---- layout: A4 in points
  const PW = 595.28, PH = 841.89, MX = 56, MT = 60, MB = 62, W = PW - 2 * MX;
  const pages = [[]];
  let y = PH - MT;
  const newPage = () => { pages.push([]); y = PH - MT; };
  const line = (f, size, gs, x, lead) => {
    if (y - lead < MB) newPage();
    y -= lead;
    pages[pages.length - 1].push(`BT /F${f === 'b' ? 2 : 1} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td <${gs.map(hex4).join('')}> Tj ET`);
  };
  const para = (f, size, text, lead, gapAfter = 0, mid = false) => {
    const sp = glyphs(f, ' '), spW = width(f, sp, size);
    let cur = [], curW = 0;
    const flush = () => { if (cur.length) line(f, size, cur, mid ? MX + Math.max(0, (W - curW) / 2) : MX, lead); cur = []; curW = 0; };
    for (const word of String(text).split(/[ \u00a0]+/)) {
      if (!word) continue;
      let gs = glyphs(f, word), w = width(f, gs, size);
      while (w > W) {                                        // a word longer than the line (a long link, say) is cut
        let k = 1, ww = 0;
        while (k < gs.length && ww + F[f].adv(gs[k - 1]) * size / 1000 <= W - curW - (cur.length ? spW : 0)) { ww += F[f].adv(gs[k - 1]) * size / 1000; k++; }
        if (k <= 1 && cur.length) { flush(); continue; }
        cur = cur.concat(cur.length ? sp : [], gs.slice(0, Math.max(1, k - 1)));
        flush();
        gs = gs.slice(Math.max(1, k - 1)); w = width(f, gs, size);
      }
      if (cur.length && curW + spW + w > W) flush();
      if (cur.length) { cur = cur.concat(sp); curW += spW; }
      cur = cur.concat(gs); curW += w;
    }
    flush();
    y -= gapAfter;
  };

  if (title) para('b', center ? 14 : 16, title, center ? 19 : 21, center ? 10 : 6, center);
  for (const m of meta) if (m) para('r', 10, m, 14);
  if (note) { y -= 4; para('r', 9, note, 12.5); }
  y -= 12;
  for (const s of sections) {
    if (s.space) y -= s.space;
    if (s.head) {
      if (y - (s.keep || 60) < MB) newPage();                // a heading is not left alone at the foot of a page
      y -= 6;
      para('b', 11.5, s.head, 16, 3, !!s.center);
    }
    for (const p of String(s.text || '').split(/\n+/)) if (p.trim()) para('r', 10.5, p.trim(), 15, 4 + (s.lead || 0));
  }

  // ---- objects
  const objs = [];                                           // each: Uint8Array body (without "n 0 obj")
  const add = body => { objs.push(typeof body === 'string' ? enc.encode(body) : body); return objs.length; };
  const stream = async (dict, bytes, compress = true) => {
    const data = compress ? await deflate(bytes) : bytes;
    const headS = `<< ${dict}${compress ? ' /Filter /FlateDecode' : ''} /Length ${data.length} >>\nstream\n`;
    const out = new Uint8Array(headS.length + data.length + 10);
    out.set(enc.encode(headS)); out.set(data, headS.length); out.set(enc.encode('\nendstream'), headS.length + data.length);
    return add(out);
  };
  const fontObj = async (f, name) => {
    const file = await stream(`/Length1 ${F[f].buf.byteLength}`, new Uint8Array(F[f].buf));
    const gl = [...used[f].keys()].sort((a, b) => a - b);
    const desc = add(`<< /Type /FontDescriptor /FontName /${name} /Flags 4 /FontBBox [${F[f].box.map(n => Math.round(n)).join(' ')}] /ItalicAngle 0 /Ascent ${Math.round(F[f].ascent)} /Descent ${Math.round(F[f].descent)} /CapHeight 729 /StemV ${f === 'b' ? 140 : 80} /FontFile2 ${file} 0 R >>`);
    const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /DW 600 /W [${gl.map(g => `${g} [${Math.round(F[f].adv(g))}]`).join(' ')}] /CIDToGIDMap /Identity >>`);
    const rows = gl.map(g => `<${hex4(g)}> <${[...used[f].get(g)].map(c => { const cp = c.codePointAt(0); return cp > 0xffff ? hex4(0xd800 + ((cp - 0x10000) >> 10)) + hex4(0xdc00 + ((cp - 0x10000) & 0x3ff)) : hex4(cp); }).join('')}>`);
    let cm = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n';
    for (let i = 0; i < rows.length; i += 100) cm += `${Math.min(100, rows.length - i)} beginbfchar\n${rows.slice(i, i + 100).join('\n')}\nendbfchar\n`;
    cm += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
    const tou = await stream('', enc.encode(cm));
    return add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${tou} 0 R >>`);
  };

  // page numbers, once the count is known
  const total = pages.length;
  pages.forEach((p, i) => {
    const gs = glyphs('r', `${i + 1} / ${total}`);
    p.push(`BT /F1 9 Tf ${(PW / 2 - width('r', gs, 9) / 2).toFixed(2)} 34 Td <${gs.map(hex4).join('')}> Tj ET`);
  });
  const f1 = await fontObj('r', 'LiberationSans'), f2 = await fontObj('b', 'LiberationSans-Bold');
  const pagesId = objs.length + 1 + pages.length * 2;        // the Pages object comes after every page and its content
  const kids = [];
  for (const p of pages) {
    const c = await stream('', enc.encode(p.join('\n')));
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`));
  }
  const pid = add(`<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`);
  if (pid !== pagesId) throw new Error('page tree out of place');
  const cat = add(`<< /Type /Catalog /Pages ${pid} 0 R /Lang (el) >>`);
  const utf16 = s => 'feff' + [...String(s)].map(c => { const cp = c.codePointAt(0); return cp > 0xffff ? hex4(0xd800 + ((cp - 0x10000) >> 10)) + hex4(0xdc00 + ((cp - 0x10000) & 0x3ff)) : hex4(cp); }).join('');
  const info = add(`<< /Title <${utf16(title)}> /Producer <${utf16('Νομοθεσία ανά επάγγελμα')}> >>`);

  // ---- file
  const chunks = [enc.encode('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n')], offs = [];
  let pos = chunks[0].length;
  objs.forEach((b, i) => {
    const h = enc.encode(`${i + 1} 0 obj\n`), t = enc.encode('\nendobj\n');
    offs.push(pos); chunks.push(h, b, t); pos += h.length + b.length + t.length;
  });
  let x = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offs) x += String(o).padStart(10, '0') + ' 00000 n \n';
  x += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R /Info ${info} 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
  chunks.push(enc.encode(x));
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
