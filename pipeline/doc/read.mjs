// Νομοθεσία ανά επάγγελμα: reading documents on the device, for the document analysis of the page.
// PDF (pdf.js, with OCR for scanned pages), Word (.docx and the old .doc), OpenDocument (.odt), RTF, plain text,
// web pages and pictures (OCR with tesseract.js, Greek and English), and the QR codes in pictures, PDF pages and the
// camera (the browser's BarcodeDetector, or jsQR). Nothing is sent anywhere: the libraries and the OCR language
// data come from the site itself (doc/pdf, doc/ocr, doc/qr) and are cached on first use.
// The page loads this module the first time a document is opened: import('doc/read.mjs').

const BASE = new URL('./', import.meta.url);
const url = p => new URL(p, BASE).href;
const LANGS = ['ell', 'eng'];
const OCR_SIDE = 3000;     // longer side of a picture or page given to the OCR (≈ 250 dpi for A4)
const AI_SIDE = 1568;      // longer side of the copies kept for the AI (what Claude reads without resizing)

export const ACCEPT = '.pdf,.docx,.doc,.odt,.rtf,.txt,.text,.md,.csv,.htm,.html,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif,image/*,application/pdf';

const stopErr = () => new DOMException('Σταμάτησε', 'AbortError');
const check = sig => { if (sig && sig.aborted) throw stopErr(); };
const userErr = msg => Object.assign(new Error(msg), { user: msg });

// ---------------------------------------------------------------- what kind of file
export function sniff(b, name) {
  const n = String(name || '').toLowerCase(), ext = n.includes('.') ? n.slice(n.lastIndexOf('.') + 1) : '';
  const at = (i, ...xs) => xs.every((x, k) => b[i + k] === x);
  for (let i = 0; i < Math.min(1024, b.length - 4); i++) if (at(i, 0x25, 0x50, 0x44, 0x46, 0x2d)) return 'pdf';   // %PDF-
  if (at(0, 0x50, 0x4b, 3, 4)) return 'zip';
  if (at(0, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return 'cfb';
  if (at(0, 0x7b, 0x5c, 0x72, 0x74, 0x66)) return 'rtf';                                              // {\rtf
  if (at(0, 0xff, 0xd8, 0xff) || at(0, 0x89, 0x50, 0x4e, 0x47) || at(0, 0x47, 0x49, 0x46, 0x38) || at(0, 0x42, 0x4d)) return 'img';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'img';                     // RIFF....WEBP
  if (at(4, 0x66, 0x74, 0x79, 0x70)) {                                                                  // ....ftyp
    const brand = String.fromCharCode(...b.slice(8, 12));
    return /^avi[fs]$/.test(brand) ? 'img' : /^(hei[cxms]|hev[cx]|mif1|msf1)$/.test(brand) ? 'heic' : 'other';
  }
  if (at(0, 0x49, 0x49, 0x2a, 0) || at(0, 0x4d, 0x4d, 0, 0x2a)) return 'tiff';
  if (/^html?$/.test(ext)) return 'html';
  if (/^(txt|text|md|csv)$/.test(ext)) return 'txt';
  // no known signature: text if it decodes cleanly and has hardly any control characters
  const head = b.subarray(0, 4096);
  let ctl = 0;
  for (const c of head) if (c < 9 || (c > 13 && c < 32)) ctl++;
  return head.length && ctl / head.length < 0.01 ? 'txt' : 'other';
}

// ---------------------------------------------------------------- text clean-up
// Greek in a PDF without a usable encoding often comes out as windows-1253 bytes read as Latin-1 («ÁÐÏÖÁÓÇ» for
// «ΑΠΟΦΑΣΗ»): turned back when Latin accented letters clearly outnumber Greek ones
export function fixMojibake(s) {
  let lat = 0, all = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xc0 && c <= 0xfe && c !== 0xd7 && c !== 0xf7) { lat++; all++; }
    else if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0x370 && c <= 0x3ff)) all++;
  }
  // in such text nearly every letter is a Latin-1 accented one; in real French or German text only a few are
  if (lat < 12 || lat < all * 0.5) return s;
  const dec = new TextDecoder('windows-1253');
  return s.replace(/[ -ÿ]+/g, run => dec.decode(Uint8Array.from(run, ch => ch.charCodeAt(0))));
}
export function tidy(s) {
  return String(s || '')
    .replace(/\r\n?/g, '\n').replace(/­/g, '').replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl')
    .replace(/[  -   　]/g, ' ').replace(/[​-‍﻿]/g, '')
    // words split at the end of a line: «προ-\nστασία»
    .replace(/(\p{L})-[ \t]*\n[ \t]*(\p{Ll})/gu, '$1$2')
    // letters spaced out one by one: «Α Π Ο Φ Α Σ Η»
    .replace(/(?:(?<![\p{L}\p{N}])\p{Lu} ){4,}\p{Lu}(?![\p{L}\p{N}])/gu, m => m.replace(/ /g, ''))
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const letters = s => (s.match(/\p{L}/gu) || []).length;
// OCR with Greek and English mixes up letters that look the same (Latin «Kal» for «και», «Ap.» for «Αρ.»):
// in a Greek page, Latin letters inside Greek words, and short all-lookalike Latin words between Greek words,
// become Greek. The micro sign of the Greek language data («προστίµου») becomes mu.
const UP = { A: 'Α', B: 'Β', E: 'Ε', Z: 'Ζ', H: 'Η', I: 'Ι', K: 'Κ', M: 'Μ', N: 'Ν', O: 'Ο', P: 'Ρ', T: 'Τ', Y: 'Υ', X: 'Χ' };
const LO = { a: 'α', o: 'ο', i: 'ι', k: 'κ', v: 'ν', u: 'υ', x: 'χ', p: 'ρ', t: 'τ', l: 'ι', e: 'ε', n: 'η', w: 'ω', y: 'γ' };
const KAI = /^(?:[Kk]a[ilt]|KAI)$/;
const isGr = w => /[\u0370-\u03ff\u1f00-\u1fff]/.test(w), isLat = w => /[A-Za-z]/.test(w);
export function deLatin(s) {
  s = s.replace(/\u00b5(?=[\u0370-\u03ff\u1f00-\u1fff])|(?<=[\u0370-\u03ff\u1f00-\u1fff])\u00b5/g, 'μ');
  const gr = (s.match(/[\u0370-\u03ff\u1f00-\u1fff]/g) || []).length, la = (s.match(/[A-Za-z]/g) || []).length;
  if (gr < (gr + la) * 0.6) return s;
  const parts = s.split(/(\p{L}+)/u);   // odd indexes are words
  const word = i => (i >= 1 && i < parts.length ? parts[i] : '');
  for (let i = 1; i < parts.length; i += 2) {
    const w = parts[i];
    if (!isLat(w)) continue;
    const conv = () => w.replace(/[A-Za-z]/g, c => UP[c] || LO[c] || c);
    if (isGr(w)) { parts[i] = conv(); continue; }
    // a Latin word alone: only when short, made of lookalikes, between Greek words and not part of an address
    const before = parts[i - 1] || '', after = parts[i + 1] || '';
    if (/[@/\\:_.]$/.test(before) || /^[@/\\:_]/.test(after) || (/^[.-]$/.test(after) && isLat(word(i + 2))) || (/^-$/.test(before) && isLat(word(i - 2)))) continue;
    if (!isGr(word(i - 2)) && !isGr(word(i + 2))) continue;
    if (KAI.test(w)) { parts[i] = w === 'KAI' ? 'ΚΑΙ' : 'και'; continue; }
    if (w.length <= 4 && [...w].every(c => UP[c] || LO[c])) parts[i] = conv();
  }
  return parts.join('');
}
// a page whose text layer is empty, or made of symbols that are not text, is read again with the OCR
export function poorText(s) {
  const n = letters(s);
  if (n < 25) return true;
  const bad = (s.match(/[-�\u0000-\u0008\u000e-\u001f]/g) || []).length;
  if (bad > n * 0.05) return true;
  // words should have vowels: text drawn with fonts that have no Unicode mapping is mostly consonants and symbols
  const words = s.match(/\p{L}{3,}/gu) || [];
  if (words.length >= 20) {
    const ok = words.filter(w => /[αεηιουωάέήίόύώϊϋΐΰaeiouyAEIOUYΑΕΗΙΟΥΩΆΈΉΊΌΎΏ]/u.test(w)).length;
    if (ok < words.length * 0.6) return true;
  }
  return false;
}

// ---------------------------------------------------------------- images
async function bitmapOf(blob) {
  try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
  catch (e) {
    try { return await createImageBitmap(blob); } catch (e2) { return null; }
  }
}
function canvasFrom(src, maxSide) {
  const w = src.videoWidth || src.width, h = src.videoHeight || src.height, k = Math.min(1, maxSide / Math.max(w, h));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w * k));
  cv.height = Math.max(1, Math.round(h * k));
  const ctx = cv.getContext('2d', { alpha: false });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, cv.width, cv.height);
  return cv;
}
function rotated(cv, deg) {
  const r = document.createElement('canvas');
  const q = deg % 180 !== 0;
  r.width = q ? cv.height : cv.width;
  r.height = q ? cv.width : cv.height;
  const ctx = r.getContext('2d', { alpha: false });
  ctx.translate(r.width / 2, r.height / 2);
  ctx.rotate(deg * Math.PI / 180);
  ctx.drawImage(cv, -cv.width / 2, -cv.height / 2);
  return r;
}
const toBlob = (cv, type, q) => new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('canvas'))), type, q));
// a smaller JPEG copy of a picture or scanned page, for the AI
async function aiCopy(cv) {
  try { return await toBlob(canvasFrom(cv, AI_SIDE), 'image/jpeg', 0.85); } catch (e) { return null; }
}

// ---------------------------------------------------------------- OCR (tesseract.js), one worker, loaded on first use
let OCR = null, ocrLog = null;
const SIMD = (() => {
  try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); }
  catch (e) { return false; }
})();
function ocrWorker() {
  if (!OCR) {
    OCR = (async () => {
      const T = await import(url('ocr/tesseract.esm.min.js'));
      const create = T.createWorker || (T.default && T.default.createWorker);
      const w = await create(LANGS, 1 /* LSTM only */, {
        workerPath: url('ocr/worker.min.js'),
        corePath: url(SIMD ? 'ocr/tesseract-core-simd-lstm.js' : 'ocr/tesseract-core-lstm.js'),
        langPath: url('ocr/lang/').replace(/\/$/, ''),
        gzip: true, cacheMethod: 'none', workerBlobURL: false,
        logger: m => { if (ocrLog) ocrLog(m); },
        errorHandler: () => {}
      });
      // tesseract's own warnings ("Image too small to scale", "Line cannot be recognized") go nowhere, not to the console
      try { await w.setParameters({ debug_file: '/dev/null' }); } catch (e) { /* the warnings stay */ }
      return w;
    })();
    OCR.catch(() => { OCR = null; });
  }
  return OCR;
}
export function ocrLoaded() { return !!OCR; }
// stops the OCR at once (a recognition cannot be interrupted otherwise); the next one starts a new worker
export async function stop() {
  const p = OCR;
  OCR = null;
  if (p) { try { (await p).terminate(); } catch (e) { /* already gone */ } }
}
async function recognize(cv, prog, sig) {
  check(sig);
  prog({ step: 'ocr-load' });
  const w = await ocrWorker();
  check(sig);
  const blob = await toBlob(cv, 'image/jpeg', 0.95);
  // stopping terminates the worker; its pending job would never settle, so the stop itself ends the wait
  let onAbort = null;
  const stopped = new Promise((res, rej) => { onAbort = () => { stop(); rej(stopErr()); }; });
  if (sig) sig.addEventListener('abort', onAbort);
  ocrLog = m => { if (m.status === 'recognizing text') prog({ step: 'ocr', frac: m.progress || 0 }); };
  try {
    const r = await Promise.race([w.recognize(blob), stopped]);
    check(sig);
    return { text: r.data.text || '', conf: Math.round(r.data.confidence || 0) };
  } catch (e) {
    if (sig && sig.aborted) throw stopErr();
    throw e;
  } finally {
    ocrLog = null;
    if (sig) sig.removeEventListener('abort', onAbort);
  }
}
// a picture: read as it is. A page photographed sideways is read badly (and slowly): small copies turned 90°, 270°
// and 180° show which way is up, and the best turn is read again at full size. A landscape picture of what is
// usually a portrait page is checked first; any other only when its first reading is poor.
async function bestTurn(cv, prog, sig) {
  const score = r => letters(r.text) * Math.max(1, r.conf);
  const small = canvasFrom(cv, 1100);
  let base = 0, best = 0, rot = 0;
  try {
    for (const deg of [0, 90, 270, 180]) {
      const r = await recognize(deg ? rotated(small, deg) : small, x => prog(Object.assign({}, x, { step: 'ocr-turn' })), sig);
      if (letters(r.text) >= 120 && r.conf >= 60) return deg;   // reads well this way up: no need to try the rest
      if (!deg) base = score(r);
      else if (score(r) > Math.max(base * 2, best) && letters(r.text) > 40) { best = score(r); rot = deg; }
    }
    return rot;
  } finally {
    small.width = small.height = 0;
  }
}
async function ocrCanvas(cv, prog, sig) {
  if (cv.width > cv.height * 1.15) {
    const rot = await bestTurn(cv, prog, sig);
    const r = await recognize(rot ? rotated(cv, rot) : cv, prog, sig);
    return Object.assign(r, { rot });
  }
  const first = await recognize(cv, prog, sig);
  if (letters(first.text) >= 150 && first.conf >= 60) return Object.assign(first, { rot: 0 });
  const rot = await bestTurn(cv, prog, sig);
  if (!rot) return Object.assign(first, { rot: 0 });
  const again = await recognize(rotated(cv, rot), prog, sig);
  const score = r => letters(r.text) * Math.max(1, r.conf);
  return score(again) > score(first) ? Object.assign(again, { rot }) : Object.assign(first, { rot: 0 });
}

// ---------------------------------------------------------------- QR codes
let QRL = null, BD;
function qrLib() {
  if (!QRL) {
    QRL = new Promise((res, rej) => {
      if (self.jsQR) { res(self.jsQR); return; }
      const sc = document.createElement('script');
      sc.src = url('qr/jsQR.js');
      sc.onload = () => (self.jsQR ? res(self.jsQR) : rej(new Error('jsQR')));
      sc.onerror = () => rej(new Error('jsQR'));
      document.head.appendChild(sc);
    });
    QRL.catch(() => { QRL = null; });
  }
  return QRL;
}
async function detector() {
  if (BD !== undefined) return BD;
  BD = null;
  try { if (self.BarcodeDetector && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) BD = new BarcodeDetector({ formats: ['qr_code'] }); }
  catch (e) { BD = null; }
  return BD;
}
// the QR codes of a picture, a canvas or a playing video: their texts. fast: for the camera, a few times a second
export async function findQR(src, maxSide, fast) {
  const d = await detector();
  if (d) { try { return (await d.detect(src)).map(x => x.rawValue).filter(Boolean); } catch (e) { /* jsQR below */ } }
  const jsQR = await qrLib();
  const cv = canvasFrom(src, maxSide || 1600);
  try {
    const img = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height);
    const r = jsQR(img.data, cv.width, cv.height, { inversionAttempts: fast ? 'dontInvert' : 'attemptBoth' });
    return r && r.data ? [r.data] : [];
  } finally {
    cv.width = cv.height = 0;
  }
}
const qrOf = cv => findQR(cv, 2000).catch(() => []);

// ---------------------------------------------------------------- PDF (pdf.js)
let PDF = null;
function pdfLib() {
  if (!PDF) {
    PDF = import(url('pdf/pdf.min.mjs')).then(m => { m.GlobalWorkerOptions.workerSrc = url('pdf/pdf.worker.min.mjs'); return m; });
    PDF.catch(() => { PDF = null; });
  }
  return PDF;
}
// the text items of a page, in reading order as pdf.js gives them, with spaces and line breaks where the gaps are
function pageText(items) {
  let out = '', lastY = null, lastX = 0, lastH = 0;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const t = it.transform || [1, 0, 0, 1, 0, 0], h = Math.hypot(t[2], t[3]) || it.height || 10, x = t[4], y = t[5];
    if (lastY !== null && it.str) {
      if (Math.abs(y - lastY) > Math.max(lastH, h) * 0.55) { if (!out.endsWith('\n')) out += '\n'; }
      else if (x - lastX > h * 0.2 && !/\s$/.test(out) && !/^\s/.test(it.str)) out += ' ';
    }
    out += it.str;
    if (it.hasEOL) out += '\n';
    if (it.str) { lastY = y; lastX = x + (it.width || 0); lastH = h; }
  }
  return out;
}
async function readPdf(buf, o) {
  const pdfjs = await pdfLib();
  check(o.signal);
  const task = pdfjs.getDocument({ data: buf, wasmUrl: url('pdf/wasm/'), useSystemFonts: true, enableXfa: false, stopAtErrors: false });
  let pdf;
  try { pdf = await task.promise; }
  catch (e) {
    if (e && e.name === 'PasswordException') throw userErr('Το PDF είναι κλειδωμένο με κωδικό· άνοιξέ το, αποθήκευσέ το χωρίς κωδικό και δοκίμασε ξανά.');
    throw userErr('Το PDF δεν ανοίγει (' + (e && e.message || 'άγνωστο σφάλμα') + ').');
  }
  const pages = [], n = pdf.numPages, max = Math.min(n, o.maxPages || 300), notes = [];
  let ocrDone = 0, ocrSkipped = 0;
  try {
    for (let i = 1; i <= max; i++) {
      check(o.signal);
      o.progress({ step: 'pdf', page: i, pages: max });
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent({ includeMarkedContent: false });
      let text = tidy(fixMojibake(pageText(tc.items)));
      const p = { n: i, text, how: 'text' };
      let seen = false;
      if (o.forceOcr || poorText(text)) {
        if (ocrDone < (o.maxOcr || 12)) {
          const v1 = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: Math.min(5, OCR_SIDE / Math.max(v1.width, v1.height)) });
          const cv = document.createElement('canvas');
          cv.width = Math.round(vp.width);
          cv.height = Math.round(vp.height);
          await page.render({ canvas: cv, viewport: vp, background: '#fff' }).promise;
          check(o.signal);
          if (i <= 2) { p.qr = await qrOf(cv); seen = true; }
          const r = await ocrCanvas(cv, x => o.progress(Object.assign({ page: i, pages: max }, x)), o.signal);
          const t2 = tidy(deLatin(r.text));
          if (letters(t2) > letters(text) || o.forceOcr) Object.assign(p, { text: t2, how: 'ocr', conf: r.conf });
          if (o.keepImages) p.image = await aiCopy(r.rot ? rotated(cv, r.rot) : cv);
          ocrDone++;
          cv.width = cv.height = 0;
        } else ocrSkipped++;
      }
      if (i <= 2 && !seen && o.qr !== false) {
        const v1 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: Math.min(3, 1800 / Math.max(v1.width, v1.height)) });
        const cv = document.createElement('canvas');
        cv.width = Math.round(vp.width);
        cv.height = Math.round(vp.height);
        try { await page.render({ canvas: cv, viewport: vp, background: '#fff' }).promise; p.qr = await qrOf(cv); } catch (e) { /* no QR then */ }
        cv.width = cv.height = 0;
      }
      pages.push(p);
      page.cleanup();
    }
  } finally {
    task.destroy();
  }
  if (n > max) notes.push(`Διάβασα τις πρώτες ${max} από τις ${n} σελίδες.`);
  if (ocrSkipped) notes.push(`${ocrSkipped} σελίδες χωρίς κείμενο δεν πέρασαν από OCR (διαβάζω έως ${o.maxOcr || 12} με OCR σε κάθε αρχείο).`);
  return { pages, total: n, notes };
}

// ---------------------------------------------------------------- ZIP (for .docx and .odt): central directory + deflate
async function inflate(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
function zipEntries(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), list = new Map();
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw userErr('Το αρχείο είναι κατεστραμμένο (δεν βρέθηκε ο κατάλογος του ZIP).');
  let p = dv.getUint32(e + 16, true);
  const cnt = dv.getUint16(e + 10, true);
  for (let k = 0; k < cnt && p + 46 <= b.length && dv.getUint32(p, true) === 0x02014b50; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true);
    const xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nlen));
    list.set(name, { method, csize, off });
    p += 46 + nlen + xlen + clen;
  }
  return {
    has: n => list.has(n),
    names: () => [...list.keys()],
    async get(n) {
      const f = list.get(n);
      if (!f) return null;
      const o = f.off, data = o + 30 + dv.getUint16(o + 26, true) + dv.getUint16(o + 28, true);
      const raw = b.subarray(data, data + f.csize);
      if (f.method === 0) return raw;
      if (f.method === 8) return inflate(raw);
      throw userErr('Το αρχείο χρησιμοποιεί συμπίεση που δεν υποστηρίζεται.');
    }
  };
}
const xml = async (z, n) => { const b = await z.get(n); return b ? new DOMParser().parseFromString(new TextDecoder().decode(b), 'application/xml') : null; };
// Word XML: paragraphs, tabs, line breaks, table cells; text boxes come where they are anchored
function wordText(doc) {
  if (!doc) return '';
  const out = [];
  const walk = n => {
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      const t = c.localName;
      if (t === 't') out.push(c.textContent);
      else if (t === 'tab') out.push('\t');
      else if (t === 'br' || t === 'cr') out.push('\n');
      else if (t === 'noBreakHyphen') out.push('-');
      else if (t === 'instrText' || t === 'del' || t === 'rPr' || t === 'pPr' || t === 'sectPr') continue;
      else {
        walk(c);
        if (t === 'p') out.push('\n');
        else if (t === 'tc') out.push('\t');
        else if (t === 'tr') out.push('\n');
      }
    }
  };
  walk(doc.documentElement);
  return out.join('').replace(/\t+\n/g, '\n');
}
async function readDocx(z) {
  const parts = [];
  const hdr = z.names().filter(n => /^word\/header\d*\.xml$/.test(n)).sort();
  for (const n of hdr) parts.push(wordText(await xml(z, n)));
  parts.push(wordText(await xml(z, 'word/document.xml')));
  for (const n of ['word/footnotes.xml', 'word/endnotes.xml']) if (z.has(n)) parts.push(wordText(await xml(z, n)));
  return tidy(parts.filter(Boolean).join('\n\n'));
}
function odfText(doc) {
  if (!doc) return '';
  const out = [];
  const walk = n => {
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { out.push(c.data); continue; }
      if (c.nodeType !== 1) continue;
      const t = c.localName;
      if (t === 's') out.push(' '.repeat(+(c.getAttribute('text:c') || 1)));
      else if (t === 'tab') out.push('\t');
      else if (t === 'line-break') out.push('\n');
      else if (t === 'note-citation' || t === 'tracked-changes') continue;
      else {
        walk(c);
        if (t === 'p' || t === 'h') out.push('\n');
        else if (t === 'table-cell') out.push('\t');
        else if (t === 'table-row') out.push('\n');
      }
    }
  };
  const body = doc.getElementsByTagNameNS('*', 'body')[0] || doc.documentElement;
  walk(body);
  return tidy(out.join(''));
}

// ---------------------------------------------------------------- old Word (.doc): compound file + piece table
function cfb(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const ss = 1 << dv.getUint16(30, true), mss = 1 << dv.getUint16(32, true);
  const sec = s => (s + 1) * ss;   // the header takes the first sector
  const fat = [];
  const difat = [];
  for (let i = 0; i < 109; i++) difat.push(dv.getInt32(76 + i * 4, true));
  let ds = dv.getInt32(68, true);
  for (let guard = 0; ds >= 0 && guard < 1e5; guard++) {
    const o = sec(ds);
    for (let i = 0; i < ss / 4 - 1; i++) difat.push(dv.getInt32(o + i * 4, true));
    ds = dv.getInt32(o + ss - 4, true);
  }
  for (const s of difat) {
    if (s < 0) continue;
    const o = sec(s);
    if (o + ss > b.length) break;
    for (let i = 0; i < ss / 4; i++) fat.push(dv.getInt32(o + i * 4, true));
  }
  const chain = (start, table) => { const out = []; for (let s = start, g = 0; s >= 0 && g < 1e6; g++) { out.push(s); s = table[s]; if (s === undefined) break; } return out; };
  const readChain = (start, size) => {
    const out = new Uint8Array(size);
    let o = 0;
    for (const s of chain(start, fat)) { const p = sec(s); const n = Math.min(ss, size - o); if (n <= 0) break; out.set(b.subarray(p, p + n), o); o += n; }
    return out;
  };
  const dirStart = dv.getInt32(48, true);
  const dir = readChain(dirStart, chain(dirStart, fat).length * ss);
  const ddv = new DataView(dir.buffer);
  const ents = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nl = ddv.getUint16(o + 64, true);
    const name = nl > 2 ? new TextDecoder('utf-16le').decode(dir.subarray(o, o + nl - 2)) : '';
    ents.push({ name, type: dir[o + 66], start: ddv.getInt32(o + 116, true), size: ddv.getUint32(o + 120, true) });
  }
  const root = ents[0];
  const cutoff = dv.getUint32(56, true);
  let mini = null, minifat = null;
  const stream = name => {
    const e = ents.find(x => x.name === name && x.type === 2);
    if (!e) return null;
    if (e.size >= cutoff) return readChain(e.start, e.size);
    if (!mini) {
      mini = readChain(root.start, root.size);
      const mfStart = dv.getInt32(60, true), mf = mfStart >= 0 ? readChain(mfStart, chain(mfStart, fat).length * ss) : new Uint8Array(0);
      const mdv = new DataView(mf.buffer);
      minifat = [];
      for (let i = 0; i + 4 <= mf.length; i += 4) minifat.push(mdv.getInt32(i, true));
    }
    const out = new Uint8Array(e.size);
    let o = 0;
    for (const s of chain(e.start, minifat)) { const n = Math.min(mss, e.size - o); if (n <= 0) break; out.set(mini.subarray(s * mss, s * mss + n), o); o += n; }
    return out;
  };
  return { stream, names: ents.map(e => e.name) };
}
// characters 0x80–0x9f of a "compressed" (8-bit) piece follow windows-1252; the rest are Latin-1
const CP1252 = new TextDecoder('windows-1252');
function readDoc(b) {
  let f;
  try { f = cfb(b); } catch (e) { throw userErr('Το αρχείο .doc δεν διαβάζεται (κατεστραμμένο;).'); }
  const wd = f.stream('WordDocument');
  if (!wd) {
    if (f.names.includes('Workbook') || f.names.includes('Book')) throw userErr('Είναι λογιστικό φύλλο Excel, όχι έγγραφο Word.');
    if (f.names.includes('PowerPoint Document')) throw userErr('Είναι παρουσίαση PowerPoint, όχι έγγραφο Word.');
    throw userErr('Το αρχείο δεν είναι έγγραφο Word.');
  }
  const dv = new DataView(wd.buffer);
  if (dv.getUint16(0, true) !== 0xa5ec) throw userErr('Το αρχείο .doc δεν διαβάζεται (άγνωστη μορφή).');
  const flags = dv.getUint16(10, true);
  if (flags & 0x0100) throw userErr('Το έγγραφο Word είναι κλειδωμένο με κωδικό· άνοιξέ το, αποθήκευσέ το χωρίς κωδικό και δοκίμασε ξανά.');
  const table = f.stream(flags & 0x0200 ? '1Table' : '0Table');
  // FibRgFcLcb97 starts after FibBase, fibRgW and fibRgLw; fcClx/lcbClx is its 34th pair
  const csw = dv.getUint16(32, true), rgLw = 34 + csw * 2, cslw = dv.getUint16(rgLw, true);
  const blob = rgLw + 2 + cslw * 4 + 2;
  const fcClx = dv.getUint32(blob + 33 * 8, true), lcbClx = dv.getUint32(blob + 33 * 8 + 4, true);
  let out = '';
  if (table && lcbClx && fcClx + lcbClx <= table.length) {
    const t = new DataView(table.buffer);
    let p = fcClx;
    while (p < fcClx + lcbClx && table[p] === 1) p += 3 + t.getUint16(p + 1, true);   // Prc: formatting, skipped
    if (table[p] === 2) {
      const lcb = t.getUint32(p + 1, true), base = p + 5, n = (lcb - 4) / 12;
      const parts = [];
      for (let i = 0; i < n; i++) {
        const cp0 = t.getUint32(base + i * 4, true), cp1 = t.getUint32(base + (i + 1) * 4, true);
        const fc = t.getUint32(base + (n + 1) * 4 + i * 8 + 2, true), len = cp1 - cp0;
        if (len <= 0 || len > 1e7) continue;
        if (fc & 0x40000000) { const o = (fc & 0x3fffffff) >>> 1; parts.push(CP1252.decode(wd.subarray(o, o + len))); }
        else parts.push(new TextDecoder('utf-16le').decode(wd.subarray(fc, fc + len * 2)));
      }
      out = parts.join('');
    }
  }
  if (!out) {
    // no piece table: the text of simple documents is one run right after the header
    const ccp = dv.getInt32(rgLw + 2 + 3 * 4, true), fcMin = dv.getUint32(24, true);
    if (ccp > 0 && fcMin < wd.length) out = new TextDecoder('utf-16le').decode(wd.subarray(fcMin, fcMin + ccp * 2));
  }
  // fields: keep what they show (between 0x14 and 0x15), drop their codes (between 0x13 and 0x14)
  out = out.replace(/\x13[^\x13\x14\x15]*\x14([^\x13\x15]*)\x15/g, '$1').replace(/\x13[^\x13\x14\x15]*\x15/g, '');
  out = out.replace(/\x07\r?/g, '\t').replace(/[\r\x0b\x0c]/g, '\n').replace(/\x1e/g, '-').replace(/[\x00-\x08\x0e-\x1f]/g, '');
  return tidy(out);
}

// ---------------------------------------------------------------- RTF
function readRtf(b) {
  const s = new TextDecoder('latin1').decode(b);
  let cp = /\\ansicpg(\d+)/.exec(s);
  cp = cp ? +cp[1] : (/\\fcharset161/.test(s) ? 1253 : 1252);
  let dec;
  try { dec = new TextDecoder('windows-' + cp); } catch (e) { dec = new TextDecoder('windows-1253'); }
  const SKIP = /^(fonttbl|colortbl|stylesheet|info|pict|object|themedata|colorschememapping|latentstyles|datastore|xmlnstbl|listtable|listoverridetable|rsidtbl|generator|header|footer|headerl|headerr|footerl|footerr|fldinst|bkmkstart|bkmkend)$/;
  const out = [], stack = [];
  let skip = false, uc = 1, pend = [], i = 0, toSkip = 0;
  const flush = () => { if (pend.length) { out.push(dec.decode(Uint8Array.from(pend))); pend = []; } };
  while (i < s.length) {
    const c = s[i];
    if (c === '{') { stack.push({ skip, uc }); i++; if (s.startsWith('\\*', i)) { skip = true; } continue; }
    if (c === '}') { flush(); const st = stack.pop(); if (st) ({ skip, uc } = st); i++; continue; }
    if (c === '\\') {
      const m = /^\\(?:([a-zA-Z]+)(-?\d+)? ?|'([0-9a-fA-F]{2})|(.))/s.exec(s.slice(i, i + 40));
      if (!m) { i++; continue; }
      i += m[0].length;
      if (m[3]) { if (toSkip > 0) { toSkip--; continue; } if (!skip) pend.push(parseInt(m[3], 16)); continue; }
      flush();
      if (m[4]) { if (!skip && (m[4] === '\\' || m[4] === '{' || m[4] === '}')) out.push(m[4]); else if (!skip && m[4] === '~') out.push(' '); continue; }
      const w = m[1], n = m[2] === undefined ? null : +m[2];
      if (SKIP.test(w)) { skip = true; continue; }
      if (skip) continue;
      if (w === 'par' || w === 'line' || w === 'row' || w === 'sect' || w === 'page') out.push('\n');
      else if (w === 'tab' || w === 'cell') out.push('\t');
      else if (w === 'uc') uc = n || 0;
      else if (w === 'u') { out.push(String.fromCharCode(n < 0 ? n + 65536 : n)); toSkip = uc; }
      else if (w === 'emdash') out.push('—');
      else if (w === 'endash') out.push('–');
      else if (w === 'lquote' || w === 'rquote') out.push('’');
      else if (w === 'ldblquote' || w === 'rdblquote') out.push('"');
      continue;
    }
    if (c === '\r' || c === '\n') { i++; continue; }
    if (toSkip > 0) { toSkip--; i++; continue; }
    if (!skip) { flush(); out.push(c); }
    i++;
  }
  flush();
  return tidy(out.join(''));
}

// ---------------------------------------------------------------- plain text and web pages
function readTxt(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1253').decode(b); }
}
function readHtml(b) {
  const d = new DOMParser().parseFromString(readTxt(b), 'text/html');
  for (const x of d.querySelectorAll('script,style,noscript,template')) x.remove();
  for (const x of d.querySelectorAll('br')) x.replaceWith('\n');
  for (const x of d.querySelectorAll('p,div,li,tr,h1,h2,h3,h4,h5,h6,section,article,header,footer')) x.append('\n');
  return tidy(d.body ? d.body.textContent : d.documentElement.textContent);
}

// ---------------------------------------------------------------- one file
// opt: { progress(info), signal, keepImages, forceOcr, maxPages, maxOcr }
// result: { name, kind, pages: [{ n, text, how: 'text'|'ocr', conf?, image? }], total, notes }
export async function read(file, opt) {
  const o = Object.assign({ progress: () => {}, keepImages: true }, opt || {});
  const report = o.progress;
  const prog = o.progress = x => report(Object.assign({ file: file.name }, x));
  check(o.signal);
  prog({ step: 'open' });
  const b = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(b, file.name);
  const one = (text, how) => ({ name: file.name, kind, pages: [{ n: 1, text, how: how || 'text' }], total: 1, notes: [] });
  if (kind === 'pdf') return Object.assign({ name: file.name, kind }, await readPdf(b, o));
  if (kind === 'zip') {
    const z = zipEntries(b);
    if (z.has('word/document.xml')) return Object.assign(one(await readDocx(z)), { kind: 'docx' });
    if (z.has('content.xml')) return Object.assign(one(odfText(await xml(z, 'content.xml'))), { kind: 'odt' });
    if (z.has('xl/workbook.xml')) throw userErr('Είναι λογιστικό φύλλο Excel· άνοιξέ το και αποθήκευσέ το ως PDF για ανάλυση.');
    if (z.has('ppt/presentation.xml')) throw userErr('Είναι παρουσίαση PowerPoint· αποθήκευσέ την ως PDF για ανάλυση.');
    throw userErr('Το αρχείο ZIP δεν είναι έγγραφο Word ή OpenDocument.');
  }
  if (kind === 'cfb') return Object.assign(one(readDoc(b)), { kind: 'doc' });
  if (kind === 'rtf') return one(readRtf(b));
  if (kind === 'txt') return one(tidy(readTxt(b)));
  if (kind === 'html') return one(readHtml(b));
  if (kind === 'heic') throw userErr('Οι φωτογραφίες HEIC (iPhone) δεν διαβάζονται εδώ· στείλ’ την ως JPG (στο iPhone: Ρυθμίσεις › Κάμερα › Μορφές › Πιο συμβατή) ή τράβηξέ την από εδώ με την κάμερα.');
  if (kind === 'tiff') throw userErr('Οι εικόνες TIFF δεν διαβάζονται εδώ· αποθήκευσέ την ως PDF, JPG ή PNG.');
  if (kind === 'img') {
    const bm = await bitmapOf(new Blob([b], { type: file.type || 'image/jpeg' }));
    if (!bm) throw userErr('Η εικόνα δεν ανοίγει (άγνωστη ή κατεστραμμένη μορφή).');
    const cv = canvasFrom(bm, OCR_SIDE);
    if (bm.close) bm.close();
    const qr = await qrOf(cv);
    const r = await ocrCanvas(cv, prog, o.signal);
    const p = { n: 1, text: tidy(deLatin(r.text)), how: 'ocr', conf: r.conf, qr };
    if (o.keepImages) p.image = await aiCopy(r.rot ? rotated(cv, r.rot) : cv);
    cv.width = cv.height = 0;
    return { name: file.name, kind, pages: [p], total: 1, notes: [] };
  }
  throw userErr('Αυτό το είδος αρχείου δεν διαβάζεται. Δοκίμασε PDF, Word (.docx, .doc), .odt, .rtf, .txt ή φωτογραφία (JPG, PNG).');
}
