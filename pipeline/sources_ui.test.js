/* Δοκιμές του κώδικα «Πηγές» της σελίδας (ο πίνακας SRC μέσα στο page.html), χωρίς browser.
   Τρέχουν με:  node pipeline/sources_ui.test.js
   Βγάζουν τον πραγματικό κώδικα από το page.html και τον τρέχουν με ψεύτικο localStorage. */
'use strict';
const fs = require('fs');
const path = require('path');

const page = fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8');
const a = page.indexOf('  const SRC = (() => {');
const endMark = '\n  })();';
const b = page.indexOf(endMark, a);
if (a < 0 || b < 0) { console.log('✗ δεν βρέθηκε ο κώδικας SRC στο page.html'); process.exit(1); }
const code = page.slice(a, b + endMark.length);

const FILE = fs.readFileSync(path.join(__dirname, 'sources.json'), 'utf8');
const REG = JSON.parse(FILE);
const KEEP = ['id', 'title', 'desc', 'url', 'kind', 'scope', 'group', 'index', 'sample'];
const DATA = () => ({
  version: REG.version, about: REG.about, repo: REG.repo, file: REG.file,
  sources: REG.sources.map(s => Object.fromEntries(Object.entries(s).filter(([k]) => KEEP.includes(k)))),
  checked: null, items: {}
});

function make(storage, embedded) {
  const localStorage = { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); }, removeItem: k => { delete storage[k]; } };
  return new Function('SOURCES_DATA', 'EMBEDDED', 'localStorage', code + '\nreturn SRC;')(DATA(), !!embedded, localStorage);
}

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  ✗ ' + m); } };
const eq = (x, y, m) => ok(x === y, `${m}: βγήκε ${JSON.stringify(x)}, περίμενα ${JSON.stringify(y)}`);

console.log('• οι ίδιοι κανόνες με την Python (sources_cases.json)');
{
  const SRC = make({});
  for (const [inp, kind, exp] of JSON.parse(fs.readFileSync(path.join(__dirname, 'sources_cases.json'), 'utf8'))) {
    const r = SRC.check(inp, { kind });
    eq(r.url === undefined ? null : r.url, exp, 'λινκ ' + JSON.stringify(inp).slice(0, 50));
    if (exp === null) ok(typeof r.error === 'string' && r.error.length > 5, 'μήνυμα λάθους για ' + JSON.stringify(inp).slice(0, 40));
  }
}

console.log('• προεπιλογές και αρχείο');
{
  const st = {};
  const SRC = make(st);
  eq(SRC.get('corpus'), REG.sources.find(s => s.id === 'corpus').url, 'corpus');
  eq(SRC.pdfBase(), 'https://ia37rg02wpsa01.blob.core.windows.net/fek/', 'βάση PDF');
  eq(SRC.eli('reg/2016/679'), 'https://eur-lex.europa.eu/eli/reg/2016/679/oj', 'EUR-Lex');
  eq(SRC.rules(0, 'x'), REG.sources.find(s => s.id === 'kepea-1').url, 'ΚΕΠΕΑ 1');
  eq(SRC.rules(5, 'x'), REG.sources.find(s => s.id === 'kepea-6').url, 'ΚΕΠΕΑ 6');
  eq(SRC.rules(-1, 'ΑΛΛΟ'), 'ΑΛΛΟ', 'άγνωστος δείκτης: ό,τι δόθηκε');
  eq(SRC.file(), FILE, 'το αρχείο πηγών όπως είναι, χωρίς αλλαγές, byte προς byte');
  ok(!SRC.any(), 'καμία αλλαγή');
  eq(SRC.list('legislation').length, 3, '3 πηγές νομοθεσίας');
  eq(SRC.list('rules').length, 6, '6 πηγές του υπολογιστή');
  eq(Object.keys(st).length, 0, 'τίποτα στο localStorage');
}

console.log('• αλλαγή, αποθήκευση, επαναφορά');
{
  const st = {};
  let SRC = make(st);
  let r = SRC.set('fek_pdf', 'http://fek.example.gr/x');
  ok(r.error && !SRC.isOv('fek_pdf'), 'http απορρίπτεται');
  r = SRC.set('fek_pdf', '  https://fek.example.gr/storage  ');
  eq(r.url, 'https://fek.example.gr/storage/', 'η βάση παίρνει / στο τέλος');
  eq(SRC.pdfBase(), 'https://fek.example.gr/storage/', 'ισχύει αμέσως');
  ok(SRC.isOv('fek_pdf') && SRC.any(), 'σημειώνεται ως αλλαγμένο');
  eq(JSON.parse(st['nomothesia-sources']).o.fek_pdf, 'https://fek.example.gr/storage/', 'αποθηκεύεται');
  eq(SRC.eli('dir/2019/1152'), 'https://eur-lex.europa.eu/eli/dir/2019/1152/oj', 'οι άλλες πηγές δεν αλλάζουν');
  SRC.set('kepea-2', 'https://example.org/adeia');
  eq(SRC.rules(1, 'x'), 'https://example.org/adeia', 'το λινκ ΚΕΠΕΑ αλλάζει στον υπολογιστή');
  eq(SRC.rules(0, 'x'), REG.sources.find(s => s.id === 'kepea-1').url, '…όχι τα άλλα');
  // το αρχείο που θα ανέβει στο GitHub έχει τα νέα λινκ και τίποτα άλλο διαφορετικό
  const out = JSON.parse(SRC.file());
  eq(out.sources.find(s => s.id === 'fek_pdf').url, 'https://fek.example.gr/storage/', 'στο αρχείο: νέο λινκ');
  eq(out.sources.find(s => s.id === 'kepea-2').url, 'https://example.org/adeia', 'στο αρχείο: νέο λινκ ΚΕΠΕΑ');
  eq(out.sources.length, REG.sources.length, 'στο αρχείο: ίδιος αριθμός πηγών');
  eq(JSON.stringify(out.sources.filter(s => !['fek_pdf', 'kepea-2'].includes(s.id))), JSON.stringify(REG.sources.filter(s => !['fek_pdf', 'kepea-2'].includes(s.id))), 'στο αρχείο: οι υπόλοιπες πηγές αυτούσιες');
  eq(out.about, REG.about, 'στο αρχείο: το κείμενο «about»');
  ok(SRC.file().endsWith('}\n'), 'τελειώνει με αλλαγή γραμμής');
  // νέα φόρτωση της σελίδας: οι αλλαγές μένουν
  SRC = make(st);
  eq(SRC.pdfBase(), 'https://fek.example.gr/storage/', 'μετά το ξανάνοιγμα: ισχύει ακόμα');
  SRC.reset('fek_pdf');
  eq(SRC.pdfBase(), 'https://ia37rg02wpsa01.blob.core.windows.net/fek/', 'επαναφορά ενός');
  ok(SRC.isOv('kepea-2'), '…το άλλο μένει');
  // το ίδιο λινκ με το αρχικό δεν μετράει ως αλλαγή
  SRC.set('kepea-2', REG.sources.find(s => s.id === 'kepea-2').url);
  ok(!SRC.isOv('kepea-2'), 'το αρχικό λινκ δεν είναι «αλλαγμένο»');
  eq(Object.keys(st).length, 0, 'τίποτα δεν μένει στο localStorage όταν όλα είναι αρχικά');
  r = SRC.set('nosuch', 'https://example.org/');
  ok(r.error, 'άγνωστη πηγή');
  SRC.set('corpus', 'https://github.com/other/repo');
  SRC.set('eurlex', 'https://eur-lex.example.eu/eli');
  eq(SRC.eli('reg/1/2'), 'https://eur-lex.example.eu/eli/reg/1/2/oj', 'EUR-Lex από άλλη βάση');
  SRC.resetAll();
  ok(!SRC.any() && Object.keys(st).length === 0, 'επαναφορά όλων');
}

console.log('• χαλασμένα ή επικίνδυνα δεδομένα στο localStorage');
{
  for (const bad of ['{', 'null', '[]', '{"v":2,"o":{"fek_pdf":"https://x.gr/"}}', '{"v":1,"o":5}', '{"v":1,"o":{"fek_pdf":"javascript:alert(1)"}}', '{"v":1,"o":{"fek_pdf":"http://x.gr/"}}',
    '{"v":1,"o":{"nosuch":"https://x.gr/"}}', '{"v":1,"o":{"fek_pdf":5}}']) {
    const SRC = make({ 'nomothesia-sources': bad });
    eq(SRC.pdfBase(), 'https://ia37rg02wpsa01.blob.core.windows.net/fek/', 'αγνοείται: ' + bad.slice(0, 50));
  }
  const SRC = make({ 'nomothesia-sources': '{"v":1,"o":{"fek_pdf":"https://ok.example.gr/f","kepea-1":"http://bad"}}' });
  eq(SRC.pdfBase(), 'https://ok.example.gr/f/', 'το σωστό περνά και παίρνει /');
  eq(SRC.rules(0, 'x'), REG.sources.find(s => s.id === 'kepea-1').url, 'το κακό αγνοείται');
  // μέσα σε άλλη σελίδα (iframe): οι αλλαγές της συσκευής δεν ισχύουν
  const E = make({ 'nomothesia-sources': '{"v":1,"o":{"fek_pdf":"https://ok.example.gr/f/"}}' }, true);
  eq(E.pdfBase(), 'https://ia37rg02wpsa01.blob.core.windows.net/fek/', 'ενσωματωμένη σελίδα: προεπιλογές');
}

console.log('\nπηγές στη σελίδα: ' + n + ' έλεγχοι, ' + (fails ? fails + ' ΑΠΟΤΥΧΙΕΣ' : 'ΟΛΑ ΕΝΤΑΞΕΙ'));
process.exit(fails ? 1 : 0);
