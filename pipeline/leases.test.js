/* Δοκιμές της λογικής των «Μισθωτηρίων» (leases.js) πάνω στα πραγματικά πρότυπα (rules/misthotiria.json).
   Τρέχουν με:  node pipeline/leases.test.js [φάκελος για να γραφτούν δείγματα .docx και .txt]
   Τα ονόματα, οι ΑΦΜ και οι αριθμοί στις δοκιμές είναι ΔΟΚΙΜΑΣΤΙΚΑ, φτιαγμένα για το τεστ. */
'use strict';
const L = require('./leases.js');
const fs = require('fs');
const path = require('path');

let fails = 0, n = 0;
const fail = m => { fails++; console.log('  ✗ ' + m); };
const ok = (c, m) => { n++; if (!c) fail(m); };
const eq = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: βγήκε ${JSON.stringify(a)}, περίμενα ${JSON.stringify(b)}`); };
const group = t => console.log('• ' + t);

const RAW = JSON.parse(fs.readFileSync(path.join(__dirname, 'rules', 'misthotiria.json'), 'utf8'));
const D = L.clean(RAW);

group('ποσά ολογράφως');
for (const [num, w] of [
  [0, 'μηδέν'], [1, 'ένα'], [3, 'τρία'], [4, 'τέσσερα'], [13, 'δεκατρία'], [14, 'δεκατέσσερα'], [21, 'είκοσι ένα'], [100, 'εκατό'], [101, 'εκατόν ένα'],
  [110, 'εκατόν δέκα'], [200, 'διακόσια'], [350, 'τριακόσια πενήντα'], [999, 'εννιακόσια ενενήντα εννέα'], [1000, 'χίλια'], [1001, 'χίλια ένα'],
  [1250, 'χίλια διακόσια πενήντα'], [2000, 'δύο χιλιάδες'], [3000, 'τρεις χιλιάδες'], [4500, 'τέσσερις χιλιάδες πεντακόσια'], [13000, 'δεκατρείς χιλιάδες'],
  [14000, 'δεκατέσσερις χιλιάδες'], [21000, 'είκοσι μία χιλιάδες'], [100000, 'εκατό χιλιάδες'], [101000, 'εκατόν μία χιλιάδες'], [200000, 'διακόσιες χιλιάδες'],
  [345678, 'τριακόσιες σαράντα πέντε χιλιάδες εξακόσια εβδομήντα οκτώ'], [1000000, 'ένα εκατομμύριο'], [2300000, 'δύο εκατομμύρια τριακόσιες χιλιάδες'],
  [1001001, 'ένα εκατομμύριο χίλια ένα']
]) eq(L.words(num), w, 'ολογράφως ' + num);
eq(L.words(-1), '', 'αρνητικός αριθμός');
eq(L.words(1e9), '', 'πολύ μεγάλος αριθμός');

group('ποσά όπως τα γράφει ο χρήστης');
for (const [s, v] of [['500', 500], ['500,5', 500.5], ['1.250,50', 1250.5], ['1250.5', 1250.5], ['1.250', 1250], ['12.000', 12000], [' 650 € ', 650], ['0,99', 0.99]]) eq(L.parseMoney(s), v, 'ποσό ' + s);
for (const s of ['', 'abc', '12,3,4', '1.2.3', '-5', '5 ευρώ']) ok(Number.isNaN(L.parseMoney(s)), 'δεν είναι ποσό: ' + s);
eq(L.moneyText('500'), '500,00 € (πεντακόσια ευρώ)', 'μίσθωμα 500');
eq(L.moneyText('1.250,50'), '1.250,50 € (χίλια διακόσια πενήντα ευρώ και πενήντα λεπτά)', 'μίσθωμα με λεπτά');
eq(L.moneyText('0,01'), '0,01 € (ένα λεπτό)', 'ένα λεπτό');
eq(L.moneyText('1'), '1,00 € (ένα ευρώ)', 'ένα ευρώ');
eq(L.moneyText('0'), '0,00 € (μηδέν ευρώ)', 'μηδέν');
eq(L.moneyText(''), '', 'κενό ποσό');
eq(L.moneyText('όσο πει ο λογιστής'), 'όσο πει ο λογιστής', 'ό,τι δεν είναι ποσό μένει όπως γράφτηκε');

group('ημερομηνίες');
eq(L.dateEl('2027-01-15'), '15 Ιανουαρίου 2027', 'ημερομηνία με μήνα');
eq(L.dateEl('2027-05-01'), '1 Μαΐου 2027', 'πρώτη του μήνα');
eq(L.dateEl('15/1/2027'), '15/1/2027', 'άλλη μορφή μένει όπως είναι');
eq(L.dateEl(''), '', 'κενή ημερομηνία');
eq(L.endDate('2027-01-01', '3'), '2029-12-31', 'τρία χρόνια από 1/1');
eq(L.endDate('2027-03-15', 4), '2031-03-14', 'τέσσερα χρόνια από 15/3');
eq(L.endDate('2028-02-29', '3'), '2031-02-28', 'από 29 Φεβρουαρίου');
eq(L.endDate('2027-01-01', ''), '', 'χωρίς διάρκεια');
eq(L.endDate('', '3'), '', 'χωρίς έναρξη');
eq(L.endDate('2027-01-01', '2,5'), '', 'μη ακέραια διάρκεια');

group('το αρχείο των προτύπων');
ok(D, 'τα πρότυπα διαβάζονται');
if (!D) { console.log(`\nΑΠΟΤΕΛΕΣΜΑ: ${n} έλεγχοι, ${fails} αποτυχίες`); process.exit(1); }
eq(D.templates.map(t => t.id), ['katoikia', 'epaggelmatiki', 'agrotemachio'], 'τα τρία πρότυπα');
ok(D.disclaimer.length > 100 && /^\d{4}-\d{2}-\d{2}$/.test(D.verified), 'επιφύλαξη και ημερομηνία ελέγχου');
ok(L.clean(null) === null && L.clean({}) === null && L.clean({ templates: [{}], lib: {} }) === null, 'άκυρα δεδομένα δίνουν null');
const VARS = /\{\{([A-Za-z0-9_]+)(?:\|[^{}]*)?\}\}|\[\[([A-Za-z0-9_]+)\|/g;
for (const t of D.templates) {
  const texts = [...t.intro, ...t.clauses.map(c => c.x), ...t.end.map(c => c.x), ...t.options.map(c => c.x)];
  for (const f of Object.values(t.fields)) if (f.type === 'choice') texts.push(...f.opts.map(o => o.x));
  const used = new Set();
  for (const s of texts) for (const m of s.matchAll(VARS)) used.add(m[1] || m[2]);
  for (const id of used) ok(t.fields[id], `${t.id}: το κείμενο χρησιμοποιεί πεδίο που δεν υπάρχει: ${id}`);
  for (const id of Object.keys(t.fields)) ok(used.has(id) || Object.values(t.fields).some(f => f.when && id in f.when), `${t.id}: πεδίο που δεν χρησιμοποιείται πουθενά: ${id}`);
  for (const f of Object.values(t.fields)) if (f.when) for (const k of Object.keys(f.when)) ok(t.fields[k] && t.fields[k].opts.some(o => (o.v || o) === f.when[k]), `${t.id}: η συνθήκη του ${f.id} δείχνει σε υπαρκτή επιλογή`);
  ok(t.notes.length >= 6 && t.notes.every(x => x.r.every(id => D.refs[id])), `${t.id}: σημειώσεις με υπαρκτές παραπομπές`);
  ok(t.after.length >= 3 && t.signs.length === 2 && t.minYears >= 3, `${t.id}: βήματα μετά την υπογραφή, υπογραφές, ελάχιστη διάρκεια`);
  for (const s of texts) ok(!/αυτοδικαίως|λύεται αυτόματα|λύνεται αυτόματα/.test(s), `${t.id}: κανένας όρος αυτόματης λύσης (ΑΚ 598)`);
}

group('κενό πρότυπο: γραμμές για συμπλήρωση με το χέρι');
for (const t of D.templates) {
  const st = L.fresh(t), m = L.build(t, st), txt = L.toText(m);
  ok(!/\{\{|\}\}|\[\[|\]\]|undefined|null|NaN/.test(txt), `${t.id}: κανένα υπόλειμμα προτύπου στο κείμενο`);
  ok(txt.includes(L.BLANK), `${t.id}: τα κενά πεδία γίνονται τελείες`);
  ok(!/ΑΤΑΚ|ΚΑΕΚ|ΔΟΥ/.test(txt), `${t.id}: τα προαιρετικά που λείπουν δεν τυπώνονται`);
  eq(m.clauses.map(c => c.n), m.clauses.map((c, i) => i + 1), `${t.id}: συνεχής αρίθμηση`);
  eq(m.clauses.length, t.clauses.length + t.end.length + t.options.filter(o => o.on).length, `${t.id}: βασικοί όροι και όσοι προαιρετικοί ξεκινούν ανοιχτοί`);
  ok(m.missing.length > 8 && !m.warnings.length, `${t.id}: λείπουν στοιχεία, χωρίς προειδοποιήσεις`);
  ok(txt.startsWith(t.docTitle) && txt.includes('ΟΙ ΣΥΜΒΑΛΛΟΜΕΝΟΙ') && txt.includes('Ο ΕΚΜΙΣΘΩΤΗΣ:') && txt.includes('Ο ΜΙΣΘΩΤΗΣ:'), `${t.id}: τίτλος και υπογραφές`);
}

group('κατοικία συμπληρωμένη');
const K = D.byId.katoikia, ks = L.fresh(K);
Object.assign(ks.v, {
  topos: 'Στα Χανιά', imerominia: '2026-12-28', ek_onoma: 'Δοκιμαστικός Εκμισθωτής', ek_patros: 'Νικολάου', ek_afm: '123456789', ek_doy: 'Χανίων', ek_adt: 'ΑΑ000000',
  ek_dieythynsi: 'Δοκιμής 1, Χανιά', mi_onoma: 'Δοκιμαστική Μισθώτρια', mi_afm: '987654321', mi_adt: 'ΒΒ111111', mi_dieythynsi: 'Παραδείγματος 2, Ρέθυμνο',
  emvado: '78', dieythynsi: 'Υποδείγματος 3, 73100 Χανιά', orofos: 'δεύτερο', atak: '01234567890', enarxi: '2027-01-01', misthoma: '650', iban: 'GR1601101250000000012300695',
  eggyisi: '1.300', pea_ar: '12345/2026', pea_kat: 'Γ'
});
ok(ks.on.pea && K.options[0].id === 'pea', 'το ΠΕΑ είναι προαιρετικός όρος που ξεκινά ανοιχτός');
let m = L.build(K, ks), txt = L.toText(m);
ok(txt.includes('Στα Χανιά, σήμερα 28 Δεκεμβρίου 2026, οι παρακάτω συμβαλλόμενοι:'), 'τόπος και ημερομηνία');
ok(txt.includes('α) Δοκιμαστικός Εκμισθωτής του Νικολάου, κάτοικος Δοκιμής 1, Χανιά, με ΑΦΜ 123456789 (ΔΟΥ Χανίων) και αριθμό ταυτότητας ΑΑ000000, στο εξής «ο εκμισθωτής», και'), 'στοιχεία εκμισθωτή');
ok(txt.includes('β) Δοκιμαστική Μισθώτρια, κάτοικος Παραδείγματος 2, Ρέθυμνο, με ΑΦΜ 987654321 και αριθμό ταυτότητας ΒΒ111111, στο εξής «ο μισθωτής»,'), 'μισθωτής χωρίς πατρώνυμο και ΔΟΥ');
ok(txt.includes('διαμέρισμα επιφάνειας 78 τ.μ., στον δεύτερο όροφο, στη διεύθυνση Υποδείγματος 3, 73100 Χανιά. ΑΤΑΚ: 01234567890.'), 'περιγραφή μισθίου με προαιρετικά');
ok(txt.includes('Η μίσθωση διαρκεί 3 έτη. Αρχίζει στις 1 Ιανουαρίου 2027 και λήγει στις 31 Δεκεμβρίου 2029.'), 'η λήξη υπολογίζεται');
ok(txt.includes('ορίζεται σε 650,00 € (εξακόσια πενήντα ευρώ). Προκαταβάλλεται έως την 5η ημέρα'), 'μίσθωμα ολογράφως και ημέρα πληρωμής');
ok(txt.includes('κατέβαλε στον εκμισθωτή 1.300,00 € (χίλια τριακόσια ευρώ) ως εγγύηση'), 'εγγύηση');
ok(txt.includes('Το μίσθωμα μένει σταθερό'), 'προεπιλεγμένη αναπροσαρμογή');
ok(txt.includes('με αριθμό πρωτοκόλλου 12345/2026, ενεργειακής κατηγορίας Γ.'), 'ΠΕΑ χωρίς ημερομηνία');
ok(!txt.split('ΟΙ ΣΥΜΒΑΛΛΟΜΕΝΟΙ')[0].includes(L.BLANK), 'κανένα κενό πριν από τις υπογραφές όταν συμπληρωθούν τα βασικά: ' + m.missing.join(', '));
eq(m.missing, [], 'δεν λείπει υποχρεωτικό στοιχείο');
eq(m.warnings, [], 'καμία προειδοποίηση');
ks.v.lixi = '2030-06-30';
ok(L.toText(L.build(K, ks)).includes('λήγει στις 30 Ιουνίου 2030'), 'η λήξη που γράφει ο χρήστης υπερισχύει');
ks.v.lixi = '';
ks.v.eti = '1';
m = L.build(K, ks);
ok(L.toText(m).includes('διαρκεί 1 έτος.') && m.warnings.some(w => w.includes('3 χρόνια')), 'ενικός και προειδοποίηση για διάρκεια κάτω από την ελάχιστη');
ks.v.eti = '3';
ks.v.anaprosarmogi = 'pososto';
ok(L.visible(K, K.fields.pososto, ks), 'το ποσοστό φαίνεται όταν επιλεγεί αύξηση με ποσοστό');
ok(L.build(K, ks).missing.includes(K.fields.pososto.label), 'και ζητείται');
ks.v.pososto = '3';
ok(L.toText(L.build(K, ks)).includes('κατά 3% πάνω στο μίσθωμα του προηγούμενου χρόνου'), 'αναπροσαρμογή με ποσοστό');
ks.v.anaprosarmogi = 'dtk';
ok(!L.visible(K, K.fields.pososto, ks) && L.toText(L.build(K, ks)).includes('Δείκτη Τιμών Καταναλωτή'), 'αναπροσαρμογή με ΔΤΚ');
ks.v.iban = 'GR16 0110';
ks.v.mi_afm = '12345';
m = L.build(K, ks);
ok(m.warnings.some(w => w.includes('IBAN')) && m.warnings.some(w => w.includes('ΑΦΜ')), 'προειδοποιήσεις για IBAN και ΑΦΜ');
ks.v.iban = 'gr16 0110 1250 0000 0001 2300 695';
ks.v.mi_afm = '987654321';
eq(L.build(K, ks).warnings, [], 'IBAN με κενά και πεζά γίνεται δεκτό');
ok(L.toText(L.build(K, ks)).includes('IBAN GR16 0110 1250 0000 0001 2300 695.'), 'το IBAN γράφεται κεφαλαία, ανά τέσσερα');

group('προαιρετικοί και δικοί μου όροι');
const base = L.build(K, ks).clauses.length;
ks.on.epipla = true;
ks.v.epipla_lista = 'ψυγείο\nκουζίνα,\n πλυντήριο ';
ks.on.eggyitis = true;
ks.custom = [{ t: ' Στάθμευση ', x: 'Ο μισθωτής σταθμεύει μόνο στη θέση 5.\n\n\nΔεύτερη παράγραφος. ' }, { t: '', x: 'Όρος χωρίς τίτλο.' }, { t: 'Άδειος', x: '   ' }];
m = L.build(K, ks);
eq(m.clauses.length, base + 4, 'δύο προαιρετικοί και δύο δικοί μου (ο άδειος πέφτει)');
eq(m.clauses.map(c => c.kind).join(' ').replace(/(std )+/, 'S ').replace(/(end ?)+$/, 'E'), 'S opt opt opt own own E', 'σειρά: βασικοί, προαιρετικοί (με το ΠΕΑ), δικοί μου, τελικοί');
eq(m.clauses.map(c => c.n), m.clauses.map((c, i) => i + 1), 'η αρίθμηση μένει συνεχής');
const own = m.clauses.filter(c => c.kind === 'own');
eq([own[0].t, own[0].x, own[1].t], ['Στάθμευση', 'Ο μισθωτής σταθμεύει μόνο στη θέση 5.\nΔεύτερη παράγραφος.', 'Ειδικός όρος'], 'καθαρισμός των δικών μου όρων');
ok(m.clauses.find(c => c.t === 'Έπιπλα και συσκευές').x.includes('ψυγείο, κουζίνα, πλυντήριο.'), 'ο κατάλογος γίνεται μία γραμμή');
eq(m.signs, ['Ο ΕΚΜΙΣΘΩΤΗΣ', 'Ο ΜΙΣΘΩΤΗΣ', 'Ο ΕΓΓΥΗΤΗΣ'], 'ο εγγυητής υπογράφει');
ok(m.missing.includes('Ονοματεπώνυμο εγγυητή'), 'ζητούνται τα στοιχεία του εγγυητή');
ok(m.clauses[m.clauses.length - 1].t === 'Αντίτυπα', 'τελευταίος όρος: αντίτυπα');
ok(!L.visible(K, K.fields.eg_onoma, L.fresh(K)), 'τα πεδία ενός προαιρετικού όρου κρύβονται όταν είναι κλειστός');
eq(L.terms([{ t: ' Α\nΒ ', x: ' κείμενο ' }, { t: 'x', x: '' }, null, 5]), [{ t: 'Α Β', x: 'κείμενο' }], 'οι όροι που κρατά ο χρήστης καθαρίζονται');
eq(L.terms('όχι λίστα'), [], 'άκυρη αποθήκη όρων');
ok(L.terms(Array.from({ length: 80 }, (x, i) => ({ t: 't' + i, x: 'x'.repeat(5000) }))).every(c => c.x.length === 4000) && L.terms(Array.from({ length: 80 }, () => ({ x: 'a' }))).length === 60, 'όρια στους αποθηκευμένους όρους');

group('σβήσιμο βασικών όρων');
const ks2 = L.fresh(K), all = L.build(K, ks2).clauses.length;
ks2.off.kanonismos = true; ks2.off.misthio = true; ks2.off.aade = true; ks2.on.pea = false;
m = L.build(K, ks2);
eq(m.clauses.length, all - 3, 'σβήνουν ο κανονισμός, η δήλωση ΑΑΔΕ και το ΠΕΑ· το «Μίσθιο» μένει');
ok(m.clauses[0].t === 'Μίσθιο' && !m.clauses.some(c => /Κανονισμός|ΑΑΔΕ|Ενεργειακής/.test(c.t)), 'οι απαραίτητοι όροι δεν σβήνονται');
eq(m.clauses.map(c => c.n), m.clauses.map((c, i) => i + 1), 'η αρίθμηση ξαναγίνεται συνεχής');
ok(!m.missing.includes('Αριθμός ΠΕΑ'), 'τα στοιχεία ενός σβησμένου όρου δεν ζητούνται');

group('επαγγελματική: εταιρεία και τέλος συναλλαγής');
const E = D.byId.epaggelmatiki, es = L.fresh(E);
ok(L.visible(E, E.fields.mi_onoma, es) && !L.visible(E, E.fields.et_eponymia, es), 'αρχικά φυσικό πρόσωπο');
es.v.mi_eidos = 'etaireia';
ok(!L.visible(E, E.fields.mi_onoma, es) && L.visible(E, E.fields.et_eponymia, es), 'με εταιρεία αλλάζουν τα πεδία');
Object.assign(es.v, { et_eponymia: 'ΔΟΚΙΜΗ ΙΚΕ', et_edra: 'Δοκιμής 5, Χανιά', et_afm: '999999999', et_gemi: '000000000000', et_ekprosopos: 'τον διαχειριστή της Δοκιμαστικό Εκπρόσωπο', drastiriotita: 'κατάστημα ρούχων', misthoma: '1200' });
txt = L.toText(L.build(E, es));
ok(txt.includes('β) η εταιρεία με την επωνυμία «ΔΟΚΙΜΗ ΙΚΕ», με έδρα Δοκιμής 5, Χανιά, ΑΦΜ 999999999 και αριθμό ΓΕΜΗ 000000000000, που εκπροσωπείται νόμιμα από τον διαχειριστή της Δοκιμαστικό Εκπρόσωπο, στο εξής «ο μισθωτής»,'), 'στοιχεία εταιρείας');
ok(txt.includes('(σήμερα 3,60%) βαρύνει τον μισθωτή'), 'τέλος συναλλαγής στον μισθωτή');
es.v.telos = 'fpa';
ok(L.toText(L.build(E, es)).includes('Η μίσθωση έχει υπαχθεί σε ΦΠΑ.'), 'επιλογή ΦΠΑ');
ok(txt.includes('για την εξής δραστηριότητα: κατάστημα ρούχων.') && txt.includes('1.200,00 € (χίλια διακόσια ευρώ)'), 'δραστηριότητα και μίσθωμα');
ok(!L.build(E, es).missing.includes('Ονοματεπώνυμο') || L.build(E, es).missing.filter(x => x === 'Ονοματεπώνυμο').length === 1, 'τα κρυμμένα πεδία του φυσικού προσώπου δεν ζητούνται');

{
  // ποσοστό αύξησης πάνω από το όριο των εμπορικών μισθώσεων: προειδοποίηση μόνο στην επαγγελματική και μόνο όταν ισχύει η επιλογή «ποσοστό»
  const capOf = (t, v) => { const st = L.fresh(t); Object.assign(st.v, v); return L.warnings(t, st).filter(w => w.includes('ανώτατο όριο 3%')).length; };
  eq([capOf(E, { anaprosarmogi: 'pososto', pososto: '5' }), capOf(E, { anaprosarmogi: 'pososto', pososto: '3' }), capOf(E, { anaprosarmogi: 'pososto', pososto: '3,5%' }), capOf(E, { anaprosarmogi: 'stathero', pososto: '5' }), capOf(E, { anaprosarmogi: 'dtk' }), capOf(E, { anaprosarmogi: 'pososto', pososto: '' })], [1, 0, 1, 0, 0, 0], 'όριο 3% στην επαγγελματική');
  eq([capOf(K, { anaprosarmogi: 'pososto', pososto: '8' }), capOf(D.byId.agrotemachio, { anaprosarmogi: 'pososto', pososto: '8' })], [0, 0], 'όχι στην κατοικία και στο αγροτεμάχιο');
}

group('αγροτεμάχιο');
const A = D.byId.agrotemachio, as = L.fresh(A);
Object.assign(as.v, { ag_eidos: 'ελαιώνα', ektasi: '12,5', thesi: 'Κάμπος', dimos: 'Πλατανιά, κοινότητα Βουκολιών', kalliergeia: 'ελαιοκαλλιέργεια', enarxi: '2027-11-01', misthoma_et: '900' });
m = L.build(A, as);
txt = L.toText(m);
ok(txt.includes('εκμισθώνει στον μισθωτή ελαιώνα έκτασης 12,5 στρεμμάτων, στη θέση Κάμπος του Δήμου Πλατανιά, κοινότητα Βουκολιών.'), 'περιγραφή αγροτεμαχίου');
ok(txt.includes('Η μίσθωση διαρκεί 4 έτη. Αρχίζει στις 1 Νοεμβρίου 2027 και λήγει στις 31 Οκτωβρίου 2031.'), 'τετραετής διάρκεια');
ok(txt.includes('Το ετήσιο μίσθωμα ορίζεται σε 900,00 € (εννιακόσια ευρώ). Καταβάλλεται έως τις 31 Οκτωβρίου κάθε έτους,'), 'ετήσιο μίσθωμα και ημερομηνία πληρωμής');
ok(txt.includes('ανανεώνεται για ένα έτος') && txt.includes('ανάλογη μείωση του μισθώματος') && txt.includes('Ενιαία Αίτηση Ενίσχυσης'), 'οι ειδικοί όροι της αγρομίσθωσης');
as.v.eti = '2';
ok(L.build(A, as).warnings.some(w => w.includes('4 χρόνια')), 'προειδοποίηση για λιγότερα από 4 χρόνια');

group('PDF και Word');
const sec = L.sections(m);
ok(sec[0].head === '' && sec[0].text.includes('συμβαλλόμενοι') && sec[sec.length - 1].center && sec[sec.length - 1].text.split('\n').length === 2, 'ενότητες για το PDF');
eq(sec.length, m.clauses.length + 2, 'μία ενότητα ανά όρο');
ok(sec.slice(1, -2).every(x => x.keep === undefined) && sec[sec.length - 2].keep > sec[sec.length - 1].keep && sec[sec.length - 2].keep <= 420, 'ο τελευταίος όρος πηγαίνει μαζί με τις υπογραφές στην επόμενη σελίδα, αν δεν χωρούν');
{
  const pp = L.paragraphs(m), ti = pp.findIndex(x => x.text === 'ΟΙ ΣΥΜΒΑΛΛΟΜΕΝΟΙ');
  ok(ti > 2 && pp[ti - 1].keep === true && pp[ti].keep === true && pp.slice(2, ti - 3).some(x => x.text && !x.keep), 'και στο Word ο τελευταίος όρος δένεται με τις υπογραφές');
}
const paras = L.paragraphs(L.build(K, ks));
ok(paras[0].center && paras[0].bold && paras.some(p => p.cells && p.cells.length === 3), 'παράγραφοι για το Word, με πίνακα υπογραφών');
const zipBytes = L.docx(paras, new Date(2026, 11, 24, 10, 0, 0));
const dv = new DataView(zipBytes.buffer);
eq(dv.getUint32(0, true), 0x04034b50, 'το .docx είναι zip');
const eocd = zipBytes.length - 22;
eq([dv.getUint32(eocd, true), dv.getUint16(eocd + 10, true)], [0x06054b50, 3], 'κατάλογος με τρία αρχεία');
const names = [];
let p = dv.getUint32(eocd + 16, true), docXml = '';
for (let i = 0; i < 3; i++) {
  const nl = dv.getUint16(p + 28, true), size = dv.getUint32(p + 24, true), off = dv.getUint32(p + 42, true), crc = dv.getUint32(p + 16, true);
  const name = Buffer.from(zipBytes.subarray(p + 46, p + 46 + nl)).toString('utf8');
  const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), data = zipBytes.subarray(start, start + size);
  eq(L.crc32(data), crc, 'CRC του ' + name);
  if (name === 'word/document.xml') docXml = Buffer.from(data).toString('utf8');
  names.push(name);
  p += 46 + nl;
}
eq(names, ['[Content_Types].xml', '_rels/.rels', 'word/document.xml'], 'τα αρχεία του .docx');
eq(L.crc32(new TextEncoder().encode('123456789')), 0xcbf43926, 'CRC-32 γνωστής τιμής');
ok(docXml.includes('ΙΔΙΩΤΙΚΟ ΣΥΜΦΩΝΗΤΙΚΟ ΜΙΣΘΩΣΗΣ ΚΑΤΟΙΚΙΑΣ') && docXml.includes('Ο ΕΓΓΥΗΤΗΣ') && docXml.includes('«ο εκμισθωτής»'), 'το κείμενο μέσα στο έγγραφο');
eq((docXml.match(/<w:p>/g) || []).length, (docXml.match(/<\/w:p>/g) || []).length, 'ισορροπημένες παράγραφοι');
ok(L.docx([{ text: 'α < β & γ > δ' }]).length > 300 && Buffer.from(L.docx([{ text: 'α < β & γ' }])).toString('utf8').includes('α &lt; β &amp; γ'), 'ειδικοί χαρακτήρες στο XML');

// η γραμμή για την υπογραφή χωρά σε μία γραμμή του κελιού, όσοι κι αν υπογράφουν
const lineOf = mm => L.paragraphs(mm).find(x => x.cells).cells.map(c => c[c.length - 1].length);
eq(lineOf(L.build(K, L.fresh(K))), [17, 17], 'γραμμή υπογραφής για δύο υπογράφοντες');
eq(lineOf(L.build(K, ks)), [11, 11, 11], 'πιο κοντή γραμμή όταν υπογράφει και εγγυητής');

group('σημειώσεις ανά είδος μίσθωσης');
const noteTitles = t => t.notes.map(x => x.t), noteRefs = t => [...new Set(t.notes.flatMap(x => x.r))];
ok(noteRefs(K).includes('ak593') && !noteRefs(E).includes('ak593'), 'η υπομίσθωση του Αστικού Κώδικα μόνο στην κατοικία');
ok(noteRefs(E).includes('pd34_11') && noteRefs(E).includes('orio3') && noteRefs(E).includes('pd34_7'), 'η επαγγελματική έχει τις σημειώσεις των εμπορικών μισθώσεων');
ok(!noteRefs(K).includes('orio3') && !noteRefs(A).includes('orio3'), 'το όριο 3% αφορά μόνο τις εμπορικές μισθώσεις');
ok(K.notes.some(x => x.t.includes('τράπεζας') && x.d.includes('δεν είναι επιχειρηματική δαπάνη') && x.d.includes('1η Ιουλίου 2027')), 'κατοικία: πληρωμή μέσω τράπεζας');
for (const t of [E, A]) ok(t.notes.some(x => x.t.includes('τράπεζας') && x.d.includes('ρωτήστε τον λογιστή')) && !t.notes.some(x => x.d.includes('χάνει την έκπτωση 5%')), t.id + ': η σημείωση για την τράπεζα δεν υπόσχεται κάτι που δεν ισχύει εκεί');
ok(E.notes.some(x => x.d.includes('35%')) && E.notes.some(x => x.d.includes('3%') && x.d.includes('2026')), 'επαγγελματική: παραχώρηση σε εταιρεία και όριο αναπροσαρμογής');
ok(D.refs.pea.doc === 'FEK-A-92-2020' && D.refs.pea.label.includes('4685/2020'), 'το ΠΕΑ διαβάζεται από το κείμενο που ισχύει σήμερα');
for (const k of Object.keys(RAW.refs)) {
  const r = RAW.refs[k];
  ok(r.ext ? /^https:\/\/[^\s]+$/.test(r.ext) && !r.doc : !!(r.doc && r.art && Array.isArray(r.must) && r.must.length), 'παραπομπή ' + k + ': εξωτερική με https ή νόμος με φράσεις ελέγχου');
  ok([K, E, A].some(t => noteRefs(t).includes(k)), 'η παραπομπή ' + k + ' χρησιμοποιείται');
}
ok(Object.keys(D.refs).every(k => !('must' in D.refs[k]) && !('ack' in D.refs[k]) && !('anchor' in D.refs[k])), 'η σελίδα δεν κουβαλά τα στοιχεία ελέγχου του build');

group('αποτέλεσμα του ελέγχου απέναντι στους νόμους');
eq([D.status.ran, D.status.checked], [false, ''], 'χωρίς αρχείο ελέγχου');
eq([K, E, A].map(t => L.health(t, D.refs)), [{ bad: 0, stale: 0 }, { bad: 0, stale: 0 }, { bad: 0, stale: 0 }], 'τίποτα σημειωμένο όταν δεν έγινε έλεγχος');
const flagged = L.clean(Object.assign({}, RAW, { status: { ran: true, checked: '2026-12-24', bad: ['ak597', 'den-yparxei', 'a1187'], stale: { trapeza: ['ν. 9999/2027 (ΦΕΚ Α 1/2027), Άρθρο 3'], aade: ['κάτι'], ak597: ['παλιό'] } } }));
eq([flagged.status.ran, flagged.status.checked], [true, '2026-12-24'], 'ημερομηνία του ελέγχου');
ok(flagged.refs.ak597.bad && !flagged.refs.ak598.bad, 'η φράση που λείπει σημειώνεται στη σωστή παραπομπή');
eq(flagged.refs.trapeza.stale, ['ν. 9999/2027 (ΦΕΚ Α 1/2027), Άρθρο 3'], 'η νεότερη τροποποίηση περνά στην παραπομπή');
ok(!flagged.refs.a1187.bad && !flagged.refs.aade.stale.length, 'οι εξωτερικές πηγές δεν σημειώνονται ποτέ');
eq([flagged.byId.katoikia, flagged.byId.epaggelmatiki, flagged.byId.agrotemachio].map(t => L.health(t, flagged.refs)), [{ bad: 1, stale: 1 }, { bad: 1, stale: 1 }, { bad: 0, stale: 1 }], 'μέτρημα ανά πρότυπο (μία παραπομπή μετρά μία φορά)');
ok(L.clean(Object.assign({}, RAW, { status: 'άκυρο' })) !== null && L.clean(Object.assign({}, RAW, { status: { bad: 'x', stale: [1] } })).refs.ak597.bad === false, 'χαλασμένο αρχείο ελέγχου δεν ρίχνει τη σελίδα');

group('διαδρομές');
eq(L.routeOf('#misthotiria/katoikia'), 'katoikia', 'πρότυπο από τη διεύθυνση');
eq([L.routeOf('#misthotiria'), L.routeOf('#misthotiria/'), L.routeOf('#misthotiria/<script>'), L.routeOf('')], ['', '', '', ''], 'χωρίς πρότυπο');

const outDir = process.argv[2];
if (outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const [t, st] of [[K, ks], [E, es], [A, as], [K, L.fresh(K)]]) {
    const mm = L.build(t, st), tag = t.id + (st === ks || st === es || st === as ? '' : '-keno');
    fs.writeFileSync(path.join(outDir, tag + '.docx'), L.docx(L.paragraphs(mm)));
    fs.writeFileSync(path.join(outDir, tag + '.txt'), L.toText(mm));
    fs.writeFileSync(path.join(outDir, tag + '.sections.json'), JSON.stringify({ title: mm.title, sections: L.sections(mm) }));
  }
}

console.log(`\nΜισθωτήρια: ${n} έλεγχοι, ${fails ? fails + ' ΑΠΟΤΥΧΙΕΣ' : 'ΟΛΑ ΕΝΤΑΞΕΙ'}`);
process.exit(fails ? 1 : 0);
