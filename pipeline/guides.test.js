/* Δοκιμές της λογικής των «Οδηγών διαδικασιών» (guides.js).  Τρέχουν με:  node pipeline/guides.test.js [odigoi-1.json]
   Οι οδηγοί εδώ είναι ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ: τους έγραψα για τις δοκιμές και δεν είναι πραγματικοί οδηγοί ούτε νόμοι.
   Δεν μπαίνουν στη σελίδα (το make_page.py φορτώνει μόνο το guides.js). Αν δοθεί και το αρχείο odigoi-1.json του build,
   ελέγχεται επιπλέον ότι περνά τον καθαρισμό χωρίς να χάνει οδηγούς ή παραπομπές. */
'use strict';
const G = require('./guides.js');
const fs = require('fs');

let fails = 0, n = 0;
const fail = m => { fails++; console.log('  ✗ ' + m); };
const ok = (c, m) => { n++; if (!c) fail(m); };
const eq = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: βγήκε ${JSON.stringify(a)}, περίμενα ${JSON.stringify(b)}`); };
const group = t => console.log('• ' + t);

const item = (t, d, r) => ({ t, d, r: r || [] });
const RAW = {
  v: 1,
  groups: [{ id: 'a', title: 'Πρώτη ομάδα', desc: 'ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ' }, { id: 'b', title: 'Δεύτερη ομάδα' }, { id: 'kenh', title: 'Κενή' }, { title: 'χωρίς id' }],
  guides: [
    { id: 'one', group: 'a', title: 'Αγωγή δοκιμής', short: 'Σύντομη περιγραφή', lead: 'Εισαγωγή\nεπόμενη γραμμή', profs: ['dikigoroi'], kw: ['δικαστήριο', 'ένσημο'],
      lawyer: 'Χρειάζεσαι δικηγόρο', notes: [item('Σημείωση', 'κείμενο', ['r1'])], steps: [item('Βήμα ένα', 'α\nβ', ['r1', 'r2', 'xx']), item('Βήμα δύο', 'γ', [])],
      limits: [item('Προθεσμία', '30 ημέρες', ['r1'])], cost: [], win: ['κέρδος'], mistakes: ['λάθος'], after: ['μετά'], see: ['two', 'one', 'nope'],
      links: [{ t: 'Καλός', u: 'https://example.org/a' }, { t: 'Κακός', u: 'javascript:alert(1)' }, { t: 'Κακός2', u: 'http://example.org/b' }],
      checked: '2026-12-21', refs: {
        r1: { doc: 'FEK-A-1-2020', art: '72', label: 'ν. 1/2020, άρθρο 72', ok: true, stale: [] },
        r2: { ext: 'https://example.org/x', label: 'Εξωτερική πηγή', ok: true },
        r3: { ext: 'javascript:alert(1)', label: 'Κακή' }, r4: { label: 'χωρίς doc' }, r5: { doc: 'code:AK', art: '', label: 'Κώδικας', eff: 'από 1/3/2027' }
      }, bad: ['r1', 'zzz'], stale: ['r5'] },
    { id: 'two', group: 'b', title: 'Διαταγή δοκιμής', short: 'Άλλη περιγραφή', steps: [item('Μόνο βήμα', 'x')], kw: [], refs: {} },
    { id: 'three', group: 'zzz', title: 'Άγνωστη ομάδα', steps: [item('x', 'y')] },
    { id: 'Bad Id', group: 'a', title: 'Κακό id', steps: [item('x', 'y')] },
    { id: 'nosteps', group: 'a', title: 'Χωρίς βήματα', steps: [] },
    { id: 'one', group: 'a', title: 'Διπλό', steps: [item('x', 'y')] }
  ],
  // με JSON.parse το «__proto__» γίνεται συνηθισμένο κλειδί (σε γραμμή κώδικα θα άλλαζε το πρωτότυπο του αντικειμένου)
  byDoc: JSON.parse('{"FEK-A-1-2020":["one","nope"],"code:AK":["one","two"],"FEK-A-2-2020":["nope"],"__proto__":["one"],"constructor":["two"]}')
};
// κλειδιά παραπομπών που θυμίζουν ιδιότητες του Object: με JSON.parse γίνονται συνηθισμένα κλειδιά και πρέπει να δουλεύουν χωρίς παρενέργειες
RAW.guides[0].refs = Object.assign(JSON.parse('{"__proto__":{"doc":"D","art":"1","label":"x"},"constructor":{"doc":"D","art":"2","label":"y"}}'), RAW.guides[0].refs);
const D = G.clean(RAW);

group('καθαρισμός δεδομένων');
ok(D, 'τα έγκυρα δεδομένα περνούν');
eq([G.clean(null), G.clean(undefined), G.clean('x'), G.clean([]), G.clean(5)], [null, null, null, null, null], 'ό,τι δεν είναι αντικείμενο -> null');
eq(G.clean({ v: 2, groups: [], guides: [], byDoc: {} }), null, 'άλλη έκδοση -> null');
eq(G.clean({ v: 1, groups: [], guides: [] }), null, 'χωρίς byDoc -> null');
eq(D.guides.map(g => g.id), ['one', 'two'], 'μένουν μόνο οι έγκυροι οδηγοί (id, ομάδα, βήματα, χωρίς διπλά)');
eq(D.groups.map(g => g.id), ['a', 'b', 'kenh'], 'ομάδα χωρίς id παραλείπεται');
const one = D.byId.one;
eq(one.steps[0].r, ['r1', 'r2'], 'παραπομπή που δεν υπάρχει στο refs αφαιρείται από το βήμα');
eq(Object.keys(one.refs).sort(), ['__proto__', 'constructor', 'r1', 'r2', 'r5'], 'μένουν μόνο παραπομπές με doc ή https ext (και κλειδιά σαν «constructor» είναι απλά κλειδιά)');
eq(Object.getPrototypeOf(one.refs), null, 'οι παραπομπές δεν έχουν πρωτότυπο');
ok(one.refs.r2.ext && !('doc' in one.refs.r2) && one.refs.r2.ok === true, 'η εξωτερική παραπομπή έχει ext και όχι doc');
eq(one.refs.r5, { doc: 'code:AK', art: '', label: 'Κώδικας', eff: 'από 1/3/2027', ok: true, stale: [] }, 'παραπομπή χωρίς άρθρο και με ημερομηνία ισχύος');
eq(one.links, [{ t: 'Καλός', u: 'https://example.org/a' }], 'μόνο https σύνδεσμοι');
eq(one.see, ['two'], 'το see δεν δείχνει τον ίδιο τον οδηγό ούτε άγνωστους');
eq(one.bad, ['r1'], 'bad: μόνο παραπομπές που υπάρχουν');
eq(one.stale, ['r5'], 'stale: μόνο παραπομπές που υπάρχουν');
eq(D.byDoc['FEK-A-1-2020'], ['one'], 'byDoc χωρίς άγνωστους οδηγούς');
ok(!('FEK-A-2-2020' in D.byDoc), 'byDoc χωρίς κενές λίστες');
eq(D.byDoc['__proto__'], ['one'], 'το κλειδί __proto__ είναι συνηθισμένο κλειδί και δεν αλλάζει τίποτα');
eq(D.byDoc['constructor'], ['two'], 'το κλειδί constructor είναι συνηθισμένο κλειδί');
ok(Object.getPrototypeOf(D.byDoc) === null && Object.getPrototypeOf(D.byId) === null, 'τα byDoc και byId δεν έχουν πρωτότυπο');
ok(({}).polluted === undefined && D.byId.constructor === undefined && D.byId.toString === undefined, 'ένας οδηγός με id «constructor» ή «toString» δεν υπάρχει από μόνος του');

group('αναζήτηση');
const ids = l => l.map(g => g.id);
eq(ids(G.search(D, '', '')), ['one', 'two'], 'χωρίς κείμενο: όλοι με τη σειρά του αρχείου');
eq(ids(G.search(D, 'αγωγη', '')), ['one'], 'χωρίς τόνους και πεζά');
eq(ids(G.search(D, 'ΑΓΩΓΉ', '')), ['one'], 'κεφαλαία με τόνους');
eq(ids(G.search(D, 'δοκιμης', '')), ['one', 'two'], 'στον τίτλο και των δύο');
eq(ids(G.search(D, 'ενσημο', '')), ['one'], 'από τις λέξεις-κλειδιά');
eq(ids(G.search(D, 'ενσημο διαταγη', '')), [], 'όλες οι λέξεις πρέπει να υπάρχουν');
eq(ids(G.search(D, 'δευτερη', '')), ['two'], 'από τον τίτλο της ομάδας');
eq(ids(G.search(D, 'δοκιμης', 'b')), ['two'], 'φίλτρο ομάδας');
eq(ids(G.search(D, 'μονο βημα', '')), ['two'], 'από τους τίτλους των βημάτων');
eq(ids(G.search(D, 'ΔΟΚΙΜΉΣ', '')), ['one', 'two'], 'το τελικό ς και ο τόνος δεν μετράνε');
eq(ids(G.search(D, '   ', '')), ['one', 'two'], 'μόνο κενά = χωρίς κείμενο');
eq(ids(G.search(D, 'επομενη γραμμη', '')), ['one'], 'από την εισαγωγή, με περισσότερες από μία λέξεις');
eq(G.byGroup(D, G.search(D, '', '')).map(x => x.group.id), ['a', 'b'], 'ομαδοποίηση χωρίς κενές ομάδες');

group('παράγραφοι και διαδρομή');
eq(G.pars('α\n\n β \n'), ['α', 'β'], 'κάθε αλλαγή γραμμής νέα παράγραφος');
eq(G.pars(null), [], 'null -> []');
eq(G.routeOf('#odigoi/agogi'), 'agogi', 'διαδρομή οδηγού');
eq(G.routeOf('#odigoi/agogi/'), 'agogi', 'με κάθετο στο τέλος');
eq(G.routeOf('#odigoi'), '', 'μόνο η λίστα');
eq(G.routeOf('#odigoi/<script>'), '', 'άκυρος χαρακτήρας');
eq(G.routeOf('#odigoi/a/b'), '', 'δύο επίπεδα δεν δεκτά');

group('επιλογή άρθρου');
const c = (a, label, len) => ({ a, label, len });
eq(G.pickArt([c(1, 'Άρθρο 5', 10), c(2, 'Άρθρο 50', 99), c(3, 'Άρθρο 5Α', 99)], '5'), 1, 'ακριβές όνομα, όχι 50 ούτε 5Α');
eq(G.pickArt([c(1, 'Άρθρο 5Α', 10), c(2, 'Άρθρο 5', 10)], '5Α'), 1, 'γράμμα στον αριθμό');
eq(G.pickArt([c(1, 'Άρθρο 5 (2/3)', 50), c(2, 'Άρθρο 5 (1/3)', 20), c(3, 'Άρθρο 5 (3/3)', 50)], '5'), 2, 'από τα κομμάτια ανοίγει το πρώτο');
eq(G.pickArt([c(1, 'Άρθρο 72', 30), c(2, 'Άρθρο 72', 4000)], '72'), 2, 'ίδιο όνομα δύο φορές (πίνακας περιεχομένων): το μακρύτερο κείμενο');
eq(G.pickArt([c(1, 'Άρθρο\u00a072', 30)], '72'), 1, 'κενό NBSP στο όνομα');
eq(G.pickArt([c(1, 'Άρθρο 72', 30)], ' 72 '), 1, 'κενά γύρω από το ζητούμενο αγνοούνται');
eq(G.pickArt([c(1, 'Άρθρο 71', 30)], '72'), undefined, 'δεν ανοίγει άλλο άρθρο στη θέση του ζητούμενου');
eq(G.pickArt([], '72'), undefined, 'χωρίς υποψήφιους');
eq(G.pickArt([c(1, 'Άρθρο 72', 30)], ''), undefined, 'χωρίς ζητούμενο');
eq(G.pickArt([c(0, 'Άρθρο 3', 10)], '3'), 0, 'το id 0 είναι έγκυρο');

group('επαγγέλματα και υγεία');
eq(G.profOrder(['x', 'y', 'z'], 'y', ['z', 'q']), ['y', 'z', 'x'], 'τρέχον, μετά του οδηγού, μετά τα υπόλοιπα, χωρίς άγνωστα');
eq(G.profOrder(['x'], 'q', null), ['x'], 'τρέχον που δεν περιέχει τον νόμο αγνοείται');
eq(G.health(one), { bad: 1, stale: 1, ok: false }, 'υγεία οδηγού με προβλήματα');
eq(G.health(D.byId.two), { bad: 0, stale: 0, ok: true }, 'υγεία καθαρού οδηγού');
eq(G.dm('2026-12-21'), '21/12/2026', 'ημερομηνία χωρίς μηδενικά');
eq(G.dm('x'), '', 'άκυρη ημερομηνία');

group('κείμενο για αντιγραφή');
const tx = G.toText(one);
ok(tx.startsWith('Αγωγή δοκιμής\n'), 'ξεκινά με τον τίτλο');
ok(tx.includes('1. Βήμα ένα\nα\nβ\nΝομική βάση: ν. 1/2020, άρθρο 72 · Εξωτερική πηγή — https://example.org/x'), 'βήμα με παραγράφους και νομική βάση');
ok(tx.includes('2. Βήμα δύο'), 'αρίθμηση βημάτων');
ok(tx.includes('ΧΡΕΙΑΖΕΣΑΙ ΔΙΚΗΓΟΡΟ;\nΧρειάζεσαι δικηγόρο'), 'ενότητα για δικηγόρο');
ok(tx.includes('- Καλός: https://example.org/a') && !tx.includes('javascript:'), 'σύνδεσμοι (μόνο https)');
ok(tx.includes(G.DISCLAIMER) && tx.includes('Τελευταίος έλεγχος του οδηγού: 21/12/2026.'), 'σημείωση ότι δεν είναι νομική συμβουλή και ημερομηνία ελέγχου');
ok(!tx.includes('undefined') && !tx.includes('null') && !tx.includes('[object'), 'χωρίς undefined/null');
ok(!tx.includes('ΚΟΣΤΗ ΚΑΙ ΠΑΡΑΒΟΛΑ'), 'ενότητα χωρίς περιεχόμενο (κόστη) δεν γράφεται');
ok(!/ΠΡΙΝ ΞΕΚΙΝΗΣΕΙΣ|ΧΡΕΙΑΖΕΣΑΙ ΔΙΚΗΓΟΡΟ/.test(G.toText(D.byId.two)), 'ο οδηγός χωρίς σημειώσεις και δικηγόρο δεν γράφει αυτές τις ενότητες');
ok(tx.includes('\nΠΡΙΝ ΞΕΚΙΝΗΣΕΙΣ\n') && tx.includes('\nΒΗΜΑΤΑ\n'), 'οι τίτλοι ενοτήτων γράφονται με κεφαλαία χωρίς τόνους (ΒΗΜΑΤΑ, όχι ΒΉΜΑΤΑ)');
ok(!tx.split('\n').some(l => l === l.toUpperCase() && /[ΆΈΉΊΌΎΏ]/.test(l)), 'καμία γραμμή με κεφαλαία δεν κρατά τόνο');
eq(G.toText({ ...D.byId.two, title: 'Χ', win: ['α'] }).includes('\nΤΙ ΚΡΙΝΕΙ ΤΟ ΑΠΟΤΕΛΕΣΜΑ\n'), true, 'ΤΙ ΚΡΙΝΕΙ ΤΟ ΑΠΟΤΕΛΕΣΜΑ χωρίς τόνους');

/* το αρχείο που έφτιαξε το build, αν δόθηκε */
const file = process.argv[2];
if (file) {
  group('πραγματικό αρχείο: ' + file);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const R = G.clean(raw);
  ok(R, 'το αρχείο περνά τον καθαρισμό');
  if (R) {
    eq(R.guides.length, raw.guides.length, 'κανένας οδηγός δεν χάθηκε στον καθαρισμό');
    for (const g of raw.guides) {
      const k = R.byId[g.id];
      if (!k) continue;
      eq(Object.keys(k.refs).length, Object.keys(g.refs || {}).length, `οδηγός ${g.id}: καμία παραπομπή δεν χάθηκε`);
      eq(k.steps.length, g.steps.length, `οδηγός ${g.id}: κανένα βήμα δεν χάθηκε`);
      for (const s of k.steps) for (const id of s.r) ok(k.refs[id], `οδηγός ${g.id}: το βήμα δείχνει άγνωστη παραπομπή ${id}`);
      ok(G.toText(k).length > 500, `οδηγός ${g.id}: το κείμενο για αντιγραφή βγαίνει`);
    }
    eq(Object.keys(R.byDoc).length, Object.keys(raw.byDoc).length, 'byDoc: κανένα κλειδί δεν χάθηκε');
    ok(G.search(R, 'αγωγη', '').length >= 1, 'η αναζήτηση βρίσκει την αγωγή');
  }
}

console.log(fails ? `\n${fails} αποτυχίες από ${n} ελέγχους` : `\nΟΚ: ${n} έλεγχοι`);
process.exit(fails ? 1 : 0);
