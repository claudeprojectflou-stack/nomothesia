/* Δοκιμή του pdfw.mjs (PDF από το κείμενο ενός νόμου): φτιάχνει ένα PDF και το διαβάζει πίσω με το pdf.js.
   Τρέχει με: node pipeline/pdfw.test.mjs   (θέλει pipeline/ai/node_modules) */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePdf } from './doc/pdfw.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const fdir = path.join(here, 'ai/node_modules/pdfjs-dist/standard_fonts');
const ab = f => { const b = fs.readFileSync(path.join(fdir, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } };
const long = 'Άρθρο με πολύ κείμενο: η παρούσα διάταξη εφαρμόζεται «αναλόγως» σε κάθε περίπτωση· ποσό 1.250,50 € (§ 3). '.repeat(120);
const sections = [{ head: 'Άρθρο 1 — Σκοπός', text: 'Σκοπός του παρόντος είναι η ρύθμιση.\nΔεύτερη παράγραφος με ΐ ΰ Ώ και https://example.gr/' + 'x'.repeat(200) }, { head: 'Άρθρο 2', text: long }];
const pdf = await makePdf({ title: 'Νόμος 4808/2021 — Για την Προστασία της Εργασίας', meta: ['ΦΕΚ Α 101/2021 · 19.6.2021'], note: 'Ανεπίσημο αντίγραφο.', sections, fonts: { regular: ab('LiberationSans-Regular.ttf'), bold: ab('LiberationSans-Bold.ttf') } });
ok(Buffer.from(pdf.slice(0, 8)).toString('latin1').startsWith('%PDF-1.7'), 'κεφαλίδα PDF');
const out = process.argv[2];
if (out) fs.writeFileSync(out, pdf);
const pdfjs = await import('./ai/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: false, verbosity: 0 }).promise;
ok(doc.numPages >= 3, 'πολλές σελίδες: ' + doc.numPages);
let text = '', nums = 0;
for (let i = 1; i <= doc.numPages; i++) {
  const it = (await (await doc.getPage(i)).getTextContent()).items.map(x => x.str).filter(x => x.trim());
  if (it[it.length - 1] === `${i} / ${doc.numPages}`) { nums++; it.pop(); }   // ο αριθμός σελίδας δεν είναι μέρος του κειμένου
  text += it.join(' ') + '\n';
}
const flat = s => s.replace(/\s+/g, '');
ok(text.includes('Νόμος 4808/2021'), 'ο τίτλος διαβάζεται');
ok(flat(text).includes(flat('Σκοπός του παρόντος είναι η ρύθμιση.')), 'ελληνικό κείμενο διαβάζεται πίσω');
ok(flat(text).includes(flat('«αναλόγως» σε κάθε περίπτωση· ποσό 1.250,50 € (§ 3)')), 'σημεία στίξης και σύμβολα');
ok(flat(text).includes(flat(long)), 'ολόκληρο το μακρύ άρθρο, χωρίς χαμένες λέξεις');
ok(flat(text).includes('x'.repeat(200)), 'η πολύ μακριά λέξη κόβεται χωρίς να χαθεί');
ok(nums === doc.numPages, 'αρίθμηση σε κάθε σελίδα');
ok((await doc.getMetadata()).info.Title.startsWith('Νόμος 4808/2021'), 'τίτλος εγγράφου');
console.log(`PDF από κείμενο: ${n} έλεγχοι, ${bad ? bad + ' ΑΠΟΤΥΧΙΕΣ' : 'ΟΛΑ ΕΝΤΑΞΕΙ'} (${pdf.length} bytes, ${doc.numPages} σελίδες)`);
process.exit(bad ? 1 : 0);
