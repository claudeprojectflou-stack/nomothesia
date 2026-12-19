/* Δοκιμές της λογικής του «ΕΣΠΑ και επιδοτήσεις» (pipeline/espa.js).  Τρέχουν με:  node pipeline/espa.test.js
   Οι ημερομηνίες είναι σταθερές (NOW), ώστε το αποτέλεσμα να μη εξαρτάται από το πότε τρέχει η δοκιμή. */
'use strict';
const fs = require('fs');
const path = require('path');
const E = require('./espa.js');

let fails = 0, n = 0;
const fail = m => { fails++; console.log('  ✗ ' + m); };
const ok = (c, m) => { n++; if (!c) fail(m); };
const eq = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: βγήκε ${JSON.stringify(a)}, περίμενα ${JSON.stringify(b)}`); };
const group = t => console.log('• ' + t);

const NOW = '2026-12-19T12:00';
const mk = (o) => Object.assign({ id: 'x-1', title: 'Πρόσκληση δοκιμής', kind: 'call', url: 'https://opske.gr/el/call/x', cats: ['epix'], provider: 'ΟΠΣΚΕ', summary: '' }, o);

group('ημερομηνίες');
ok(E.validDate('2026-12-19'), 'ημερομηνία');
ok(E.validDate('2026-12-19T15:00'), 'ημερομηνία και ώρα');
ok(!E.validDate('2026-02-30'), 'δεν υπάρχει 30/2');
ok(!E.validDate('2026-12-19T25:00'), 'ώρα 25');
ok(!E.validDate('2026-12-19T15:00:00'), 'με δευτερόλεπτα δεν είναι η μορφή μας');
ok(!E.validDate('<script>'), 'κείμενο');
ok(!E.validDate(20261219), 'αριθμός');
eq(E.athens(new Date('2026-12-19T12:00:00Z')), '2026-12-19T14:00', 'χειμερινή ώρα (UTC+2)');
eq(E.athens(new Date('2026-07-01T12:00:00Z')), '2026-07-01T15:00', 'θερινή ώρα (UTC+3)');
eq(E.athens(new Date('2026-12-19T22:30:00Z')), '2026-12-20T00:30', 'περνά τα μεσάνυχτα της Ελλάδας');
eq(E.dmy('2027-01-14T13:00'), '14/01/2027 13:00', 'dmy με ώρα');
eq(E.dmy('2027-01-14'), '14/01/2027', 'dmy χωρίς ώρα');
eq(E.dmy('2027-01-14T00:00'), '14/01/2027', 'dmy μεσάνυχτα δεν δείχνει ώρα');
eq(E.dmy('xx'), '', 'dmy σκουπίδια');
eq(E.checkedText('2026-12-19T16:06Z'), '19/12/2026 18:06', 'ώρα ελέγχου στην Ελλάδα');
eq(E.checkedText('κάτι'), '', 'ώρα ελέγχου άκυρη');
eq(E.dayDiff('2026-12-19', '2027-01-14'), 26, 'ημέρες ως τη λήξη');
eq(E.dayDiff('2026-12-31', '2027-01-01'), 1, 'αλλαγή έτους');

group('κατάσταση (όπως στο espa/core.py)');
const st = (o, now) => E.statusOf(mk(o), now || NOW);
eq(st({ opens: '2026-12-22T13:00', closes: '2027-02-04T15:00' }), 'soon', 'ανοίγει σε λίγες ημέρες');
eq(st({ opens: '2026-12-11T08:00', closes: '2026-12-21T15:00' }), 'open', 'ανοιχτή');
eq(st({ opens: '2026-11-01', closes: '2026-12-18' }), 'closed', 'έληξε χθες');
eq(st({ opens: '2026-11-24T13:00' }), 'rolling', 'άνοιξε χωρίς λήξη');
eq(st({ hint: 'open' }), 'rolling', 'ενεργή χωρίς ημερομηνίες');
eq(st({ kind: 'program', hint: 'seasonal' }), 'seasonal', 'περιοδικό');
eq(st({ kind: 'benefit' }), 'ongoing', 'επίδομα χωρίς ημερομηνίες');
eq(st({}), 'unknown', 'πρόσκληση χωρίς τίποτα');
eq(st({ kind: 'news', date: '2026-12-01' }), 'news', 'ανακοίνωση');
eq(st({ opens: '2026-12-01', closes: '2026-12-19' }, '2026-12-19T23:00'), 'open', 'την ημέρα της λήξης ανοιχτή ως το τέλος της');
eq(st({ opens: '2026-12-01', closes: '2026-12-19' }, '2026-12-20T00:01'), 'closed', 'την επόμενη κλειστή');
eq(st({ opens: '2026-12-01T09:00', closes: '2026-12-19T15:00' }, '2026-12-19T15:01'), 'closed', 'με ώρα λήξης');
eq(st({ opens: '2026-12-01T09:00', closes: '2026-12-19T15:00' }, '2026-12-19T15:00'), 'open', 'στο λεπτό της λήξης ακόμη ανοιχτή');

group('ταξινόμηση');
{
  const a = mk({ id: 'a-1', opens: '2026-12-01', closes: '2027-01-31' }), b = mk({ id: 'b-1', opens: '2026-12-01', closes: '2026-12-21' });
  const c = mk({ id: 'c-1', kind: 'program', hint: 'ongoing' }), d = mk({ id: 'd-1', opens: '2027-01-05' }), r = mk({ id: 'r-1', opens: '2025-01-10' });
  const s = mk({ id: 's-1', kind: 'program', hint: 'seasonal' }), z = mk({ id: 'z-1', opens: '2026-10-01', closes: '2026-12-01' }), nw = mk({ id: 'n-1', kind: 'news', date: '2026-12-10' });
  const ordered = [c, nw, z, r, d, a, s, b].sort((x, y) => E.compare(x, y, NOW));
  eq(ordered.map(x => x.id), ['b-1', 'a-1', 'd-1', 'r-1', 's-1', 'c-1', 'z-1', 'n-1'], 'ανοιχτά κατά προθεσμία, σύντομα, χωρίς λήξη, περιοδικά, διαρκή, έληξαν, νέα');
}

group('φράση «πότε»');
const wt = (o, now) => E.whenText(mk(o), now || NOW);
eq(wt({ opens: '2026-12-01', closes: '2026-12-19' }), 'Λήγει σήμερα', 'σήμερα');
eq(wt({ opens: '2026-12-01', closes: '2026-12-19T15:00' }), 'Λήγει σήμερα στις 15:00', 'σήμερα με ώρα');
eq(wt({ opens: '2026-12-01', closes: '2026-12-20' }), 'Λήγει αύριο', 'αύριο');
eq(wt({ opens: '2026-12-01', closes: '2026-12-24' }), 'Λήγει σε 5 ημέρες', 'σε 5 ημέρες');
eq(wt({ opens: '2026-12-01', closes: '2027-06-30' }), 'Λήγει 30/06/2027', 'μακριά: ημερομηνία');
eq(wt({ opens: '2026-12-20T13:00', closes: '2027-02-01' }), 'Ανοίγει αύριο', 'ανοίγει αύριο');
eq(wt({ opens: '2027-01-14T13:00', closes: '2027-02-25' }), 'Ανοίγει σε 26 ημέρες', 'ανοίγει σε 26 ημέρες');
eq(wt({ opens: '2024-01-09T13:00' }), 'Από 09/01/2024', 'χωρίς λήξη');
eq(wt({ opens: '2026-11-01', closes: '2026-12-18' }), 'Έληξε 18/12/2026', 'έληξε');
eq(wt({ kind: 'news', date: '2026-12-01' }), '01/12/2026', 'ανακοίνωση');
ok(E.urgent(mk({ opens: '2026-12-01', closes: '2026-12-24' }), NOW), 'επείγον σε 5 ημέρες');
ok(!E.urgent(mk({ opens: '2026-12-01', closes: '2027-01-24' }), NOW), 'όχι επείγον σε 36 ημέρες');

group('αναζήτηση και φίλτρα');
{
  const items = [
    mk({ id: 'a-1', title: 'Ψηφιακός Μετασχηματισμός ΜμΕ', opens: '2026-11-01', closes: '2027-01-31', cats: ['epix'], summary: 'Επιχορήγηση για ψηφιακά εργαλεία' }),
    mk({ id: 'b-1', title: 'Πρόγραμμα για ανέργους 30+', opens: '2026-11-24T13:00', cats: ['anergoi'], provider: 'ΔΥΠΑ' }),
    mk({ id: 'c-1', title: 'Επίδομα παιδιού Α21', kind: 'benefit', cats: ['epidomata'], hint: 'ongoing' }),
    mk({ id: 'd-1', title: 'Έληξε παλιά', opens: '2026-01-01', closes: '2026-02-01', cats: ['epix'] }),
    mk({ id: 'e-1', title: 'Ανακοίνωση για το επίδομα', kind: 'news', date: '2026-12-10', cats: ['epidomata'] }),
    mk({ id: 'f-1', title: 'Νέα πρόσκληση LEADER', opens: '2027-02-01', cats: ['agrotes', 'epix'] })
  ];
  const ids = f => E.filter(items, f, NOW, new Set(['d-1'])).map(i => i.id);
  eq(ids({}), ['a-1', 'f-1', 'b-1', 'c-1', 'e-1'], 'Όλα: χωρίς όσα έληξαν');
  eq(ids({ view: 'open' }), ['a-1', 'b-1'], 'ανοιχτά = ανοιχτά και χωρίς λήξη');
  eq(ids({ view: 'soon' }), ['f-1'], 'σύντομα');
  eq(ids({ view: 'progs' }), ['c-1'], 'μόνιμα προγράμματα και επιδόματα');
  eq(ids({ view: 'news' }), ['e-1'], 'νέα');
  eq(ids({ view: 'closed' }), ['d-1'], 'έληξαν');
  eq(ids({ view: 'star' }), ['d-1'], 'όσα ακολουθείς, ό,τι κατάσταση κι αν έχουν');
  eq(ids({ cat: 'epix' }), ['a-1', 'f-1'], 'κατηγορία');
  eq(ids({ cat: 'agrotes', view: 'all' }), ['f-1'], 'δεύτερη κατηγορία μετράει');
  eq(ids({ q: 'ανεργους' }), ['b-1'], 'αναζήτηση χωρίς τόνους και με άλλη πτώση');
  eq(ids({ q: 'ΨΗΦΙΑΚΟΣ  μετασχηματισμος' }), ['a-1'], 'πολλές λέξεις, κεφαλαία, τελικό σίγμα');
  eq(ids({ q: 'δυπα' }), ['b-1'], 'βρίσκει και τον φορέα');
  eq(ids({ q: 'επιδοματα' }), ['c-1', 'e-1'], 'βρίσκει και στο όνομα της κατηγορίας');
  eq(ids({ q: 'δεν υπάρχει αυτό' }), [], 'τίποτα');
  const c = E.counts(items, {}, NOW, new Set(['d-1']));
  eq([c.all, c.open, c.soon, c.progs, c.news, c.closed, c.star], [5, 2, 1, 1, 1, 1, 1], 'μετρητές κουμπιών');
  const cc = E.catCounts(items, NOW);
  eq([cc[''], cc.epix, cc.anergoi, cc.epidomata, cc.agrotes, cc.neoi], [4, 2, 1, 1, 1, 0], 'μετρητές κατηγοριών (όχι έληξαν, όχι νέα)');
  const sm = E.summary(items, NOW);
  eq([sm.open, sm.soon], [1, 1], 'περίληψη για την κάρτα');
}

group('ποσά και νόμοι');
eq(E.eur(150000000), '150 εκ. €', 'εκατομμύρια');
eq(E.eur(2500000), '2,5 εκ. €', 'δεκαδικό');
eq(E.eur(34000), '34.000 €', 'χιλιάδες');
eq(E.eur(0), '', 'μηδέν');
eq(E.eur('x'), '', 'κείμενο');
eq(E.lawLabel({ no: 4887, y: 2022 }), 'ν. 4887/2022', 'ετικέτα νόμου');

group('σύνδεσμοι');
for (const good of ['https://opske.gr/el/call/x', 'https://www.aade.gr/mythermansi', 'https://www.espa.gr/el/Pages/Proclamations.aspx', 'https://21-27.antagonistikotita.gr/x/', 'https://mitos.gov.gr/index.php/%CE%94']) ok(E.safeUrl(good) !== '', 'δεκτός ' + good);
for (const bad of ['http://opske.gr/x', 'https://evil.example/x', 'javascript:alert(1)', 'https://opske.gr.evil.com/x', 'https://user:pw@opske.gr/x', 'https://opske.gr:8443/x', 'ftp://opske.gr/x', 'data:text/html,x', '//opske.gr/x', '', null, undefined, 5, 'https://xn--opske-9ya.gr/', 'https://opske.gr@evil.com/']) eq(E.safeUrl(bad), '', 'απορρίπτεται ' + String(bad));
eq(E.safeUrl('https://' + 'a'.repeat(700) + '.gov.gr/'), '', 'υπερβολικά μακρύς');

group('σύνδεση με το Python (οι ίδιοι κανόνες)');
{
  const py = fs.readFileSync(path.join(__dirname, '..', 'espa', 'core.py'), 'utf8');
  const hosts = /HOST_SUFFIXES\s*=\s*\(([\s\S]*?)\)/.exec(py)[1].match(/"([^"]+)"/g).map(s => s.slice(1, -1));
  eq([...E.HOSTS].sort(), hosts.sort(), 'οι ίδιοι ιστότοποι με το HOST_SUFFIXES');
  const cats = /CATS\s*=\s*\[([\s\S]*?)\n\]/.exec(py)[1].match(/\("([a-z]+)",\s*"([^"]+)"\)/g).map(s => /\("([a-z]+)",\s*"([^"]+)"\)/.exec(s).slice(1, 3));
  eq(E.CATS.map(c => [c.key, c.label]), cats, 'οι ίδιες κατηγορίες με το CATS');
  const kinds = /KINDS\s*=\s*\{([^}]*)\}/.exec(py)[1].match(/"([a-z]+)":\s*"([^"]+)"/g).map(s => /"([a-z]+)":\s*"([^"]+)"/.exec(s).slice(1, 3));
  eq(Object.entries(E.KINDS), kinds, 'τα ίδια είδη');
  const hints = /HINTS\s*=\s*\(([^)]*)\)/.exec(py)[1].match(/"([a-z]+)"/g).map(s => s.slice(1, -1));
  const clientHints = ['open', 'soon', 'ongoing', 'seasonal', 'closed'];
  eq(hints, clientHints, 'οι ίδιες ενδείξεις');
}

group('δεδομένα από το δίκτυο (sanitize)');
{
  const good = () => ({ v: 1, checked: '2026-12-19T16:06Z', today: '2026-12-19', sources: [{ id: 'opske', name: 'ΟΠΣΚΕ', ok: true, items: 3 }], items: [
    { id: 'opske-1', title: 'Πρόσκληση 1', kind: 'call', url: 'https://opske.gr/el/call/1', cats: ['epix', 'anergoi'], provider: 'ΟΠΣΚΕ', summary: 'Περίληψη', opens: '2026-12-01T13:00', closes: '2027-01-14T15:00', budget: 40000000, regions: ['Κρήτη'], docs: [{ t: 'Πρόσκληση', u: 'https://opske.gr/a.pdf' }], law: [{ no: 4887, y: 2022 }] }
  ] });
  const S = E.sanitize(good(), { v: 1, events: [{ id: 'new:opske-1', t: 'new', ts: '2026-12-19', item: 'opske-1', title: 'Πρόσκληση 1', kind: 'call', cats: ['epix'], url: 'https://opske.gr/el/call/1', d: 'Λήξη: 14/01/2027' }] });
  ok(S && S.items.length === 1 && S.events.length === 1, 'τα σωστά δεδομένα περνούν');
  eq(S.items[0].law, [{ no: 4887, y: 2022 }], 'νόμος περνά');
  eq(S.sources[0].ok, true, 'πηγές περνούν');
  eq(E.sanitize(null), null, 'null');
  eq(E.sanitize({ v: 2, items: [] }), null, 'άλλη έκδοση μορφής');
  eq(E.sanitize({ v: 1, items: [] }), null, 'χωρίς στοιχεία');
  eq(E.sanitize({ v: 1, items: 'x' }), null, 'στοιχεία όχι λίστα');
  // εχθρικά στοιχεία
  const bad = good();
  bad.items.push(
    { id: 'Evil Id', title: 'x', kind: 'call', url: 'https://opske.gr/x', cats: ['epix'] },
    { id: 'evil-2', title: 'x', kind: 'call', url: 'javascript:alert(1)', cats: ['epix'] },
    { id: 'evil-3', title: 'x', kind: 'call', url: 'https://evil.example/x', cats: ['epix'] },
    { id: 'evil-4', title: '', kind: 'call', url: 'https://opske.gr/x', cats: ['epix'] },
    { id: 'evil-5', title: 'x', kind: 'hack', url: 'https://opske.gr/x', cats: ['epix'] },
    { id: 'evil-6', title: '<img src=x onerror=alert(1)>', kind: 'call', url: 'https://opske.gr/x', cats: ['nope', 'epix', '__proto__'], summary: 'α'.repeat(5000), opens: '2026-13-45', closes: 'αύριο', budget: -5, docs: [{ t: 'ok', u: 'https://evil.example/a' }, { t: 'ok', u: 'https://opske.gr/b' }], law: [{ no: 'x', y: 1 }, { no: 5, y: 2022 }], regions: new Array(50).fill('Χ') },
    { id: 'opske-1', title: 'Διπλότυπο', kind: 'call', url: 'https://opske.gr/y', cats: ['epix'] },
    null, 5, 'x', []);
  const B = E.sanitize(bad, { v: 1, events: [{ id: 'bad id', t: 'new', ts: '2026-12-19', item: 'opske-1', title: 'x', url: 'https://opske.gr/x' }, { id: 'new:a', t: 'hack', ts: '2026-12-19', item: 'opske-1', title: 'x', url: 'https://opske.gr/x' }, { id: 'new:b', t: 'new', ts: 'xx', item: 'opske-1', title: 'x', url: 'https://opske.gr/x' }, { id: 'new:c', t: 'new', ts: '2026-12-19', item: 'opske-1', title: 'x', url: 'javascript:1' }, null] });
  eq(B.items.map(i => i.id), ['opske-1', 'evil-6'], 'μόνο τα έγκυρα στοιχεία μένουν, χωρίς διπλότυπα');
  const e6 = B.items[1];
  eq(e6.cats, ['epix'], 'άγνωστες κατηγορίες φεύγουν');
  ok(e6.summary.length <= 400, 'περίληψη κομμένη');
  ok(!('opens' in e6) && !('closes' in e6), 'άκυρες ημερομηνίες φεύγουν');
  ok(!('budget' in e6), 'αρνητικός προϋπολογισμός φεύγει');
  eq(e6.docs, [{ t: 'ok', u: 'https://opske.gr/b' }], 'ξένος σύνδεσμος εγγράφου φεύγει');
  ok(!('law' in e6), 'άκυροι νόμοι φεύγουν');
  ok(e6.regions.length <= 8, 'περιοχές περιορισμένες');
  eq(e6.title, '<img src=x onerror=alert(1)>', 'το κείμενο μένει κείμενο (η σελίδα το γράφει ως κείμενο, όχι ως HTML)');
  eq(B.events.length, 0, 'άκυρα γεγονότα φεύγουν');
  // αντιφατικές ημερομηνίες
  const odd = good();
  odd.items[0].opens = '2026-10-16T14:00'; odd.items[0].closes = '2026-05-14T18:00';
  const O = E.sanitize(odd, null);
  ok(!('opens' in O.items[0]) && !('closes' in O.items[0]) && /δεν συμφωνούν/.test(O.items[0].note), 'αντιφατικές ημερομηνίες δεν εμπιστεύονται');
  // πολλά στοιχεία
  const many = good();
  for (let i = 0; i < 900; i++) many.items.push({ id: 'm-' + i, title: 'Στοιχείο ' + i, kind: 'call', url: 'https://opske.gr/' + i, cats: ['epix'] });
  ok(E.sanitize(many, null).items.length <= 600, 'ανώτατο όριο στοιχείων');
  // νεότερη έκδοση
  const A = { checked: '2026-12-19T05:17Z' }, Bn = { checked: '2026-12-19T13:17Z' };
  eq(E.newer(A, Bn), Bn, 'η νεότερη κερδίζει');
  eq(E.newer(Bn, A), Bn, 'και ανάποδα');
  eq(E.newer(null, A), A, 'από το τίποτα');
  ok(E.stale({ checked: '2026-12-10T05:17Z' }, NOW), 'παλιά δεδομένα');
  ok(!E.stale({ checked: '2026-12-18T05:17Z' }, NOW), 'χθεσινά δεδομένα');
  ok(E.stale({}, NOW), 'δεδομένα χωρίς ώρα ελέγχου');
}

group('προτιμήσεις και ειδοποιήσεις');
{
  const items = [
    mk({ id: 'o-a', title: 'Ανοιχτή σε 5 ημέρες', opens: '2026-12-01', closes: '2026-12-24', cats: ['epix'] }),
    mk({ id: 'o-b', title: 'Ανοιχτή σε 20 ημέρες', opens: '2026-12-01', closes: '2027-01-08', cats: ['epix'] }),
    mk({ id: 'o-c', title: 'Ανοιχτή αύριο λήγει', opens: '2026-12-01', closes: '2026-12-20T15:00', cats: ['agrotes'] }),
    mk({ id: 'o-d', title: 'Ανοίγει αύριο', opens: '2026-12-20T13:00', closes: '2027-02-01', cats: ['anergoi'] }),
    mk({ id: 'o-e', title: 'Ανοίγει σε 10 ημέρες', opens: '2026-12-29T13:00', closes: '2027-02-01', cats: ['anergoi'] }),
    mk({ id: 'n-a', title: 'Νέα για επιδόματα', kind: 'news', date: '2026-12-18', cats: ['epidomata'] }),
    mk({ id: 'o-f', title: 'Έληξε χθες', opens: '2026-11-01', closes: '2026-12-18', cats: ['epix'] })
  ];
  const ev = [
    { id: 'new:o-a', t: 'new', ts: '2026-12-10', item: 'o-a', title: 'Ανοιχτή σε 5 ημέρες', url: 'https://opske.gr/x', d: 'Λήξη: 24/12/2026', kind: 'call', cats: ['epix'] },
    { id: 'ext:o-b:2027-01-08', t: 'ext', ts: '2026-12-18', item: 'o-b', title: 'Ανοιχτή σε 20 ημέρες', url: 'https://opske.gr/x', d: 'Νέα προθεσμία: 08/01/2027', kind: 'call', cats: ['epix'] },
    { id: 'new:o-c', t: 'new', ts: '2026-12-17', item: 'o-c', title: 'Ανοιχτή αύριο λήγει', url: 'https://opske.gr/x', d: '', kind: 'call', cats: ['agrotes'] },
    { id: 'news:n-a', t: 'news', ts: '2026-12-18', item: 'n-a', title: 'Νέα για επιδόματα', url: 'https://opske.gr/x', d: '2026-12-18', kind: 'news', cats: ['epidomata'] },
    { id: 'new:o-f', t: 'new', ts: '2026-12-01', item: 'o-f', title: 'Έληξε χθες', url: 'https://opske.gr/x', d: '', kind: 'call', cats: ['epix'] }
  ];
  const data = { items, events: ev };

  const p0 = E.prefs(null);
  ok(E.empty(p0), 'καινούργιες προτιμήσεις είναι άδειες');
  eq(E.notes(data, p0, NOW), [], 'χωρίς ό,τι ακολουθείς δεν υπάρχουν ειδοποιήσεις');
  const dirty = E.prefs({ cats: ['epix', 'nope', 'epix', '__proto__'], starred: ['o-a', 'Bad Id', 5], seen: ['a', 5, 'b'], shown: 'x', os: 'yes' });
  eq(dirty, { v: 1, cats: ['epix'], starred: ['o-a'], seen: ['a', 'b'], shown: [], os: false }, 'προτιμήσεις καθαρίζονται');

  // όταν ακολουθείς μια κατηγορία, τα παλιά γεγονότα της δεν σου φαίνονται «νέα»
  const p1 = E.follow(p0, data, { cat: 'epix' });
  eq(p1.cats, ['epix'], 'ακολουθεί την κατηγορία');
  eq(E.unseen(E.notes(data, p1, NOW), p1).map(n => n.type), ['remind', 'remind'].slice(0, E.unseen(E.notes(data, p1, NOW), p1).length), 'μόνο υπενθυμίσεις, κανένα παλιό γεγονός');
  ok(!E.notes(data, p1, NOW).some(n => n.id === 'new:o-f'), 'γεγονός για κάτι που έληξε δεν εμφανίζεται');
  const notes1 = E.notes(data, p1, NOW);
  eq(notes1.map(n => n.id), ['rem:o-a:2026-12-24:7', 'rem:o-b:2027-01-08:7'].slice(0, 1).concat(notes1.slice(1).map(n => n.id)), 'η πρώτη ειδοποίηση είναι η υπενθύμιση της προθεσμίας σε 5 ημέρες');
  eq(notes1.filter(n => n.type === 'remind').map(n => n.item), ['o-a'], 'υπενθύμιση μόνο για ό,τι λήγει σε ≤ 7 ημέρες (όχι σε 20)');
  eq(notes1[0].head, 'Λήγει σε 5 ημέρες', 'κείμενο υπενθύμισης');
  eq(notes1.filter(n => n.type !== 'remind').map(n => n.id), ['ext:o-b:2027-01-08', 'new:o-a'], 'γεγονότα, τα πιο πρόσφατα πρώτα');
  eq(E.unseen(notes1, p1).map(n => n.id), ['rem:o-a:2026-12-24:7'], 'ένα μόνο ξεχωρίζει ως νέο: η υπενθύμιση (τα παλιά γεγονότα μπήκαν στα «είδα»)');

  // νέο γεγονός μετά την επιλογή: φαίνεται ως νέο
  const later = { items, events: ev.concat([{ id: 'new:o-z', t: 'new', ts: '2026-12-19', item: 'o-b', title: 'Άλλη', url: 'https://opske.gr/x', d: '', kind: 'call', cats: ['epix'] }]) };
  eq(E.unseen(E.notes(later, p1, NOW), p1).map(n => n.id).sort(), ['new:o-z', 'rem:o-a:2026-12-24:7'].sort(), 'το νέο γεγονός φαίνεται ως νέο');

  // «είδα όλα»
  const p2 = E.markSeen(p1, E.notes(later, p1, NOW));
  eq(E.unseen(E.notes(later, p2, NOW), p2), [], 'μετά το «είδα όλα» δεν μένει τίποτα');
  // η υπενθύμιση ξαναβγαίνει όταν πλησιάζει η προθεσμία (άλλο στάδιο)
  const near = '2026-12-22T12:00';
  eq(E.unseen(E.notes(later, p2, near), p2).map(n => n.id), ['rem:o-a:2026-12-24:3'], 'στις 3 ημέρες ξαναθυμίζει');
  eq(E.unseen(E.notes(later, p2, '2026-12-23T12:00'), p2).map(n => n.id), ['rem:o-a:2026-12-24:1'], 'στη μία ημέρα ξαναθυμίζει');
  eq(E.unseen(E.notes(later, p2, '2026-12-24T09:00'), p2).map(n => n.id), ['rem:o-a:2026-12-24:0'], 'την τελευταία ημέρα ξαναθυμίζει');
  eq(E.notes(later, p2, '2026-12-25T09:00').filter(n => n.item === 'o-a' && n.type === 'remind'), [], 'μετά τη λήξη δεν υπάρχει υπενθύμιση');

  // ακολουθώ και δεύτερη κατηγορία: «αύριο λήγει» (agrotes) και «ανοίγει αύριο» (anergoi)
  const p3 = E.follow(E.follow(p2, later, { cat: 'agrotes' }), later, { cat: 'anergoi' });
  const n3 = E.notes(later, p3, NOW);
  eq(n3.filter(n => n.type === 'remind').map(n => n.id), ['rem:o-c:2026-12-20T15:00:1', 'rem:o-a:2026-12-24:7'], 'υπενθυμίσεις: πρώτα η πιο κοντινή προθεσμία');
  eq(n3.filter(n => n.type === 'opens').map(n => [n.id, n.head]), [['opn:o-d:2026-12-20T13:00:1', 'Ανοίγει αύριο']], 'ανοίγει αύριο');
  ok(!n3.some(n => n.item === 'o-e'), 'ανοίγει σε 10 ημέρες: καμία ειδοποίηση ακόμη');

  // αστέρι σε στοιχείο εκτός κατηγοριών που ακολουθείς
  const p4 = E.follow(E.prefs({ cats: ['stegasi'] }), later, { star: 'o-c' });
  eq(E.unseen(E.notes(later, p4, NOW), p4).map(n => n.id), ['rem:o-c:2026-12-20T15:00:1'], 'με αστέρι ειδοποιείσαι για ένα στοιχείο, όποια κατηγορία κι αν έχει');
  eq(E.notes(later, E.unfollow(p4, { star: 'o-c' }), NOW), [], 'χωρίς το αστέρι τίποτα');
  eq(E.unfollow(p1, { cat: 'epix' }).cats, [], 'παύση κατηγορίας');

  // ειδοποιήσεις συστήματος: μόνο όσα δεν έχουν ξαναδειχτεί
  const p5 = E.follow(E.prefs(null), later, { cat: 'epix' });
  const f1 = E.fresh(E.notes(later, p5, NOW), p5);
  eq(f1.map(n => n.id), ['rem:o-a:2026-12-24:7'], 'νέα για ειδοποίηση συστήματος');
  const p6 = E.markShown(p5, f1);
  eq(E.fresh(E.notes(later, p6, NOW), p6), [], 'δεν ξαναδείχνεται');
  eq(E.unseen(E.notes(later, p6, NOW), p6).length, 1, 'παραμένει ως «μη διαβασμένη» στο κουδούνι');

  // όριο μεγέθους
  let big = E.prefs(null);
  for (let i = 0; i < 1000; i++) big = E.markSeen(big, [{ id: 'x:' + i }]);
  ok(big.seen.length <= 800, 'η λίστα με όσα είδες έχει όριο');
  eq(big.seen[big.seen.length - 1], 'x:999', 'κρατά τα πιο πρόσφατα');
}

group('υπενθύμιση ημερολογίου (.ics)');
{
  const it = mk({ id: 'opske-9', title: 'AI SKILLS, με ; και \\ και\nEND:VEVENT\nBEGIN:VEVENT', provider: 'Πρόγραμμα «Ανταγωνιστικότητα»', summary: 'Περίληψη, με κόμμα', opens: '2027-01-14T13:00', closes: '2027-02-25T15:00' });
  const text = E.ics(it, NOW, '20261219T160000Z');
  ok(text.startsWith('BEGIN:VCALENDAR\r\n') && text.endsWith('END:VCALENDAR\r\n'), 'αρχή και τέλος ημερολογίου');
  ok(!/[^\r]\n/.test(text), 'όλες οι αλλαγές γραμμής είναι CRLF');
  for (const line of text.split('\r\n')) ok(new TextEncoder().encode(line).length <= 75, 'γραμμή έως 75 byte: ' + line.slice(0, 30));
  const unfolded = text.replace(/\r\n /g, '');
  eq((unfolded.match(/^BEGIN:VEVENT$/gm) || []).length, 2, 'δύο γεγονότα: άνοιγμα και λήξη');
  eq((unfolded.match(/^END:VEVENT$/gm) || []).length, 2, 'και δύο κλείνουν· ο τίτλος δεν μπόρεσε να βάλει δικές του γραμμές');
  ok(/^DTSTART;VALUE=DATE:20270225$/m.test(unfolded) && /^DTEND;VALUE=DATE:20270226$/m.test(unfolded), 'ολοήμερο γεγονός την ημέρα λήξης');
  ok(/^DTSTART;VALUE=DATE:20270114$/m.test(unfolded), 'ολοήμερο γεγονός την ημέρα ανοίγματος');
  ok(/^TRIGGER:-P7D$/m.test(unfolded) && /^TRIGGER:-P1D$/m.test(unfolded) && /^TRIGGER:PT8H$/m.test(unfolded), 'υπενθυμίσεις 7 ημέρες, 1 ημέρα και το πρωί');
  ok(/SUMMARY:Λήγει η προθεσμία: AI SKILLS\\, με \\; και \\\\ και END:VEVENT BEGIN:VEVENT/.test(unfolded), 'ο τίτλος γράφεται ως απλό κείμενο με escape');
  ok(/^UID:espa-opske-9-closes@nomothesia$/m.test(unfolded), 'σταθερό UID');
  ok(/URL:https:\/\/opske\.gr\/el\/call\/x/.test(unfolded), 'ο επίσημος σύνδεσμος');
  eq(E.ics(mk({ opens: '2026-01-01', closes: '2026-02-01' }), NOW, 'S'), '', 'τίποτα για ό,τι έληξε');
  eq(E.ics(mk({}), NOW, 'S'), '', 'τίποτα χωρίς ημερομηνίες');
  const onlyClose = E.ics(mk({ opens: '2026-11-01', closes: '2027-01-08' }), NOW, 'S');
  eq((onlyClose.match(/BEGIN:VEVENT/g) || []).length, 1, 'μία υπενθύμιση όταν η πρόσκληση είναι ήδη ανοιχτή');
}

console.log(fails ? `\n${fails} αποτυχίες από ${n} ελέγχους` : `\nΟλα καλά: ${n} έλεγχοι`);
process.exit(fails ? 1 : 0);
