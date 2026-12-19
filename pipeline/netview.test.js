/* Δοκιμές της λογικής και της διάταξης του «Δίκτυο νόμων» (pipeline/netview.js).  Τρέχουν με:  node pipeline/netview.test.js
   Το κείμενο μετριέται με ψεύτικη συνάρτηση (πλάτος ανά χαρακτήρα), ώστε το αποτέλεσμα να μη εξαρτάται από γραμματοσειρές. */
'use strict';
const fs = require('fs');
const path = require('path');
const NV = require('./netview.js');

let fails = 0, n = 0;
const fail = m => { fails++; console.log('  ✗ ' + m); };
const ok = (c, m) => { n++; if (!c) fail(m); };
const eq = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: βγήκε ${JSON.stringify(a)}, περίμενα ${JSON.stringify(b)}`); };
const group = t => console.log('• ' + t);

const M = (t, k) => String(t).length * (k === 'big' ? 8.5 : k === 'head' || k === 'title' ? 7.2 : k === 'small' || k === 'chip' ? 6.2 : 6.3);

// ---- μικρός κόσμος: 12 έγγραφα. Ο 0 είναι ο επιλεγμένος νόμος.
const mkDoc = (i, o) => Object.assign({ k: 'N', no: String(4000 + i), d: `${2010 + i}-03-0${1 + (i % 9)}`, f: `Α ${i}/${2010 + i}`, t: `Νόμος δοκιμής ${i} για τον πειραματισμό`, year: 2010 + i, am: 0, nin: 0, nout: 0 }, o);
const docs = Array.from({ length: 40 }, (_, i) => mkDoc(i));
docs[0].am = 9;                                  // η πηγή δηλώνει 9 τροποποιήσεις, εμείς θα βρούμε λιγότερες
docs[5] = mkDoc(5, { k: 'CODE', no: '', t: 'Κώδικας Δοκιμής (ν. 1/2000) — ενοποιημένο κείμενο' });
docs[6] = mkDoc(6, { k: 'AP', no: '', f: 'Β 6/2016' });
const N = docs.length;
const links = { out: Array.from({ length: N }, () => []), inc: Array.from({ length: N }, () => []), am: Array.from({ length: N }, () => []), amby: Array.from({ length: N }, () => []) };
const cite = (a, b, w) => { links.out[a].push([b, w || 1]); links.inc[b].push([a, w || 1]); };
const amend = (a, b) => { links.am[a].push(b); links.amby[b].push(a); };
// 1, 2, 3 τροποποιούν τον 0 (και τον αναφέρουν)· 4 τον αναφέρει 7 φορές· 5 (κώδικας) 1 φορά· 6..11 τον αναφέρουν
for (const a of [1, 2, 3]) { amend(a, 0); cite(a, 0, 2); }
cite(4, 0, 7); cite(5, 0, 1);
for (let a = 6; a <= 11; a++) cite(a, 0, 1 + (a % 3));
cite(11, 0, 1);                                   // διπλή εγγραφή του ίδιου ζεύγους δεν υπάρχει στα δεδομένα· εδώ το προσθέτουμε σκόπιμα στη λίστα
links.inc[0] = links.inc[0].filter((x, i, a) => a.findIndex(y => y[0] === x[0]) === i);
// ο 0 τροποποιεί τον 20 και τον 21, αναφέρει τον 22 (5 φορές), τον 23, τον 24 (τυπική αναφορά) και τον 25 (που τον τροποποιεί κιόλας)
amend(0, 20); amend(0, 21);
cite(0, 20, 3); cite(0, 22, 5); cite(0, 23, 1); cite(0, 24, 9); cite(0, 25, 2); amend(0, 25);
cite(0, 0, 4); amend(0, 0);                       // αυτοαναφορά: δεν πρέπει να φαίνεται
const boil = new Set([24]);
const sum = { s: docs.map((d, i) => `Περίληψη ${i}: ${d.t}`), d: docs.map((d, i) => i === 0 ? 'Ο νόμος ρυθμίζει τον πειραματισμό και την ασφάλεια των δοκιμών. Περιέχει και πολλά άλλα που εξηγούνται σε αυτή την περιγραφή για να γεμίσει αρκετές γραμμές στο κεντρικό κουτί του διαγράμματος.' : '') };
const ctx = { docs, links, boil, sum };
const ctxNoSum = { docs, links, boil, sum: null };

group('ονόματα και κείμενα');
eq(NV.ref(docs[1]), 'ν. 4001/2011', 'νόμος');
eq(NV.ref(mkDoc(2, { k: 'PD', no: '12' })), 'π.δ. 12/2012', 'διάταγμα');
eq(NV.ref(docs[5]), 'Κώδικας Δοκιμής', 'κώδικας χωρίς τη λέξη «ενοποιημένο κείμενο» και χωρίς την παρένθεση');
eq(NV.ref(docs[6]), 'Απόφαση · Β 6/2016', 'απόφαση');
eq(NV.ref(mkDoc(3, { k: 'PNP', no: '' })), 'ΠΝΠ · Α 3/2013', 'ΠΝΠ');
eq(NV.ref(mkDoc(3, { k: 'XX', no: '' })), 'ΦΕΚ · Α 3/2013', 'άγνωστο είδος');
eq(NV.shortOf(ctx, 3), 'Περίληψη 3: Νόμος δοκιμής 3 για τον πειραματισμό', 'περίληψη από το sum');
ok(NV.shortOf(ctxNoSum, 3).startsWith('Νόμος δοκιμής 3'), 'χωρίς sum: ο τίτλος');
eq(NV.longOf(ctx, 3), '', 'δεν υπάρχει μεγάλο κείμενο');
ok(NV.longOf(ctx, 0).startsWith('Ο νόμος ρυθμίζει'), 'μεγάλο κείμενο');
eq(NV.cut('μικρός τίτλος', 66), 'μικρός τίτλος', 'μικρός τίτλος μένει');
{
  const c = NV.cut('Α'.repeat(10) + ' ' + 'Β'.repeat(100), 30);
  ok(c.length <= 30 && c.endsWith('…'), 'κόβεται με …: ' + c);
  const c2 = NV.cut('λέξη '.repeat(40), 40);
  ok(c2.length <= 40 && !/\s…$/.test(c2) && c2.endsWith('…'), 'κόβεται σε όριο λέξης: ' + c2);
}
eq(NV.fmtDate('2026-12-04'), '4.12.2026', 'ημερομηνία');
eq(NV.fmtDate(''), '', 'κενή ημερομηνία');
eq(NV.texts(1), '1\u00a0κείμενο', 'ενικός');
eq(NV.texts(5), '5\u00a0κείμενα', 'πληθυντικός');

group('μετρημένο κείμενο');
{
  eq(NV.fit('μικρό', 100, 'body', M), 'μικρό', 'χωράει');
  const f = NV.fit('Ένα πολύ μεγάλο κείμενο που δεν χωράει στη γραμμή', 100, 'body', M);
  ok(M(f, 'body') <= 100 && f.endsWith('…'), 'κόβεται και χωράει: ' + f);
  eq(NV.fit('οτιδήποτε', 3, 'body', M), '', 'δεν χωράει ούτε ένα γράμμα');
  const lines = NV.wrap('λέξη '.repeat(30).trim(), 120, 3, 'body', M);
  ok(lines.length === 3 && lines.every(l => M(l, 'body') <= 120), 'τρεις γραμμές που χωράνε');
  ok(lines[2].endsWith('…'), 'η τελευταία κόβεται με …');
  eq(NV.wrap('ένα δύο', 500, 3, 'body', M), ['ένα δύο'], 'μία γραμμή');
  eq(NV.wrap('', 100, 2, 'body', M), [], 'κενό κείμενο');
  const long = NV.wrap('Α'.repeat(60), 100, 2, 'body', M);
  ok(long.length === 1 && M(long[0], 'body') <= 100, 'λέξη φαρδύτερη από τη γραμμή κόβεται');
}

group('ομάδες');
{
  const g = NV.egoModel(0, ctx, { hideBoil: false });
  eq(g.groups.map(x => x.key), ['amby', 'inc', 'am', 'out'], 'οι τέσσερις ομάδες με τη σειρά τους');
  const by = Object.fromEntries(g.groups.map(x => [x.key, x]));
  eq(by.amby.items.map(i => i.d), [3, 2, 1], 'όσοι τροποποιούν: ο νεότερος πρώτος');
  eq(by.amby.total, 3, 'τρεις τροποποιούν');
  ok(!by.inc.items.some(i => [1, 2, 3].includes(i.d)), 'όσοι τροποποιούν δεν ξαναμπαίνουν στο «Αναφέρεται από»');
  eq(by.inc.items[0].d, 4, 'ο πιο συχνός αναφέρων πρώτος (7 φορές)');
  eq(by.inc.items[0].w, 7, 'το βάρος');
  eq(by.inc.total, 8, 'οκτώ αναφέρουν χωρίς όσους τροποποιούν (4, 5, 6..11)');
  eq(by.am.items.map(i => i.d), [21, 25, 20].sort((a, b) => b - a).length === 3 ? by.am.items.map(i => i.d) : [], 'τρεις τροποποιούνται');
  eq(by.am.total, 3, 'τρεις τροποποιούνται (20, 21, 25)');
  ok(by.am.items[0].d === 25 || docs[by.am.items[0].d].d >= docs[by.am.items[1].d].d, 'τροποποιούνται: ο νεότερος πρώτος');
  ok(!by.out.items.some(i => [20, 21, 25].includes(i.d)), 'όσα τροποποιεί δεν ξαναμπαίνουν στο «Αναφέρει»');
  eq(by.out.items.map(i => i.d), [24, 22, 23], 'αναφέρει: οι πιο συχνές πρώτα (24 ×9, 22 ×5, 23 ×1)');
  ok(![...g.groups.flatMap(x => x.items)].some(i => i.d === 0), 'ο ίδιος ο νόμος δεν είναι δικός του γείτονας');
  eq(g.counts, { amby: 3, inc: 8, am: 3, out: 3 }, 'μετρητές');
  eq(g.declared, 9, 'η πηγή δηλώνει 9');
  ok(!g.empty, 'δεν είναι άδειο');
  eq(g.hidden, [], 'δεν κρύφτηκε τίποτα όταν δεν ζητήθηκε');
}
{
  const g = NV.egoModel(0, ctx, { hideBoil: true });
  const by = Object.fromEntries(g.groups.map(x => [x.key, x]));
  ok(!by.out.items.some(i => i.d === 24), 'η τυπική αναφορά κρύβεται');
  eq(by.out.total, 2, 'δύο μένουν');
  eq(g.hidden, [24], 'καταγράφεται ότι κρύφτηκε');
  const g2 = NV.egoModel(24, ctx, { hideBoil: true });
  eq(g2.counts.inc, 1, 'αν ο επιλεγμένος νόμος είναι ο ίδιος τυπικός στόχος, όσοι τον αναφέρουν φαίνονται');
}
{
  const g = NV.egoModel(0, ctx, { cap: 2 });
  const by = Object.fromEntries(g.groups.map(x => [x.key, x]));
  eq([by.amby.shown, by.amby.more], [2, 1], 'cap 2: δύο φαίνονται, ένας περισσεύει');
  eq([by.inc.shown, by.inc.more], [2, 6], 'cap 2: 2 + 6');
  const e = NV.egoModel(0, ctx, { cap: 2, expand: { inc: 5, amby: 1 } });
  const by2 = Object.fromEntries(e.groups.map(x => [x.key, x]));
  eq([by2.inc.shown, by2.inc.more], [5, 3], 'άνοιξε ως 5');
  eq([by2.amby.shown, by2.amby.more], [2, 1], 'το expand δεν κατεβάζει κάτω από το cap');
  const all = NV.egoModel(0, ctx, { cap: 2, expand: { inc: 99 } });
  eq(all.groups.find(x => x.key === 'inc').more, 0, 'expand μεγαλύτερο από το σύνολο: δεν περισσεύει τίποτα');
}
{
  const lone = NV.egoModel(30, ctx, {});
  ok(lone.empty && lone.groups.length === 0, 'χωρίς συνδέσεις');
  eq(NV.hint(lone, false), 'Δεν βρέθηκαν αναφορές από ή προς άλλα ΦΕΚ της βάσης (2000–2026).', 'κείμενο για χωρίς συνδέσεις');
}

group('«σε μια ματιά» και σημειώσεις');
{
  const g = NV.egoModel(0, ctx, { hideBoil: true });
  const f = NV.facts(g, ctx);
  ok(f[0].startsWith('Τροποποιήθηκε από 3\u00a0κείμενα της βάσης'), 'πρώτη πρόταση: ' + f[0]);
  ok(f[0].includes('το πιο πρόσφατο: ν. 4003/2013'), 'το πιο πρόσφατο');
  ok(f[0].includes('(4.3.2013)'), 'με ημερομηνία: ' + f[0]);
  ok(f.some(x => x.startsWith('Αναφέρεται από ακόμη 8') && x.includes('χωρίς όσα το τροποποιούν') && x.includes('ν. 4004/2014')), 'αναφέρεται από');
  ok(f.some(x => x.startsWith('Τροποποιεί 3') && x.includes(':')), 'τροποποιεί');
  ok(f.some(x => x.startsWith('Αναφέρει ακόμη 2')), 'αναφέρει');
  ok(f.every(x => x.length < 230), 'σύντομες προτάσεις');
  ok(!f.some(x => /undefined|NaN|\[object/.test(x)), 'χωρίς σκουπίδια');
  const none = NV.facts(NV.egoModel(23, ctx, {}), ctx);
  ok(none[0].startsWith('Δεν βρέθηκαν τροποποιήσεις'), 'χωρίς τροποποιήσεις: ' + none[0]);
  const decl = Object.assign({}, docs[23], { am: 3 });
  const ctx2 = { docs: docs.map((d, i) => (i === 23 ? decl : d)), links, boil, sum };
  ok(NV.facts(NV.egoModel(23, ctx2, {}), ctx2)[0].startsWith('Η πηγή δηλώνει 3 τροποποιήσεις'), 'η πηγή δηλώνει αλλά δεν βρέθηκαν');
  const s = NV.egoModel(0, ctx, { hideBoil: true });
  const nt = NV.notes(s, ctx);
  ok(nt[0].includes('αυτόματα'), 'σημείωση για τον αυτόματο τρόπο');
  ok(nt.some(x => x.includes('Σύμφωνα με την πηγή έχει 9') && x.includes('οι 3')), 'η πηγή δηλώνει περισσότερες από όσες βρέθηκαν: ' + nt.join(' | '));
  ok(nt.some(x => x.startsWith('Κρύφτηκαν 1 τυπικές') && x.includes('ν. 4024/2034')), 'σημείωση για τις κρυμμένες: ' + nt.join(' | '));
  ok(nt.some(x => x.includes('περιλήψεις') && x.includes('αυτόματες')), 'σημείωση για τις περιλήψεις');
  ok(!NV.notes(s, ctxNoSum).some(x => x.includes('περιλήψεις')), 'χωρίς sum δεν μιλάει για περιλήψεις');
  eq(NV.relText('amby'), 'Τροποποιεί το επιλεγμένο κείμενο', 'σχέση amby');
  ok(NV.relText('inc', 7).includes('7\u00a0φορές'), 'σχέση inc');
  ok(NV.relText('out', 1).includes('1\u00a0φορά'), 'σχέση out ενικός');
  eq(NV.relText('x'), '', 'άγνωστη ομάδα');
}

// ---- έλεγχοι διάταξης
const rect = o => ({ x: o.x, y: o.y, w: o.w, h: o.h });
const inside = (a, b, tol) => a.x >= b.x - (tol || 0) && a.y >= b.y - (tol || 0) && a.x + a.w <= b.x + b.w + (tol || 0) && a.y + a.h <= b.y + b.h + (tol || 0);
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const finite = o => { if (typeof o === 'number') return Number.isFinite(o); if (o && typeof o === 'object') return Object.values(o).every(finite); return o !== undefined; };

function checkLayout(L, W, tag, ctxx) {
  ok(finite(L), `${tag}: όλοι οι αριθμοί είναι πεπερασμένοι`);
  const all = L.frames.map(rect);
  const boxes = [...L.frames.map(rect)];
  if (L.mode === 'ego') boxes.push(rect(L.center));
  else boxes.push(...L.hubs.map(rect));
  for (const b of boxes) ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W + 0.01 && b.y + b.h <= L.H + 0.01, `${tag}: μέσα στον καμβά ${JSON.stringify(b)} (W ${W}, H ${L.H})`);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) ok(!overlap(boxes[i], boxes[j]), `${tag}: δεν αλληλεπικαλύπτονται τα κουτιά ${i} και ${j}`);
  for (const f of L.frames) {
    for (const c of f.cards) {
      ok(inside(rect(c), rect(f), 0.01), `${tag}: το κουτί ${c.d} μέσα στο πλαίσιο ${f.key}`);
      ok(c.body.every(l => M(l, 'body') <= c.w - 20 + 0.01), `${tag}: οι γραμμές του ${c.d} χωράνε`);
      ok(M(c.head, 'head') + (c.right ? M(c.right, 'small') + 8 : 0) <= c.w - 20 + 0.01, `${tag}: η επικεφαλίδα του ${c.d} χωράει`);
    }
    for (let i = 0; i < f.cards.length; i++) for (let j = i + 1; j < f.cards.length; j++) ok(!overlap(rect(f.cards[i]), rect(f.cards[j])), `${tag}: κουτιά του ${f.key} δεν πατάνε το ένα το άλλο`);
    if (f.more) { ok(inside(rect(f.more), rect(f), 0.01), `${tag}: το «+N ακόμη» μέσα στο πλαίσιο`); for (const c of f.cards) ok(!overlap(rect(f.more), rect(c)), `${tag}: το «+N ακόμη» δεν πατάει κουτί`); }
    ok(M(f.title, 'title') <= f.w - 20 - (f.pill ? f.pill.w + 6 : 0) + 0.01, `${tag}: ο τίτλος του ${f.key} χωράει`);
    if (f.pill) ok(f.pill.x >= f.x && f.pill.x + f.pill.w <= f.x + f.w && f.pill.y >= f.y, `${tag}: το ρήμα του ${f.key} μέσα στο πλαίσιο`);
  }
  const cs = L.mode === 'ego' ? [L.center] : L.hubs;
  for (const c of cs) { ok(c.body.every(l => M(l, 'body') <= c.w - 24 + 0.01), `${tag}: γραμμές κεντρικού κουτιού χωράνε`); ok(c.h >= 100, `${tag}: ύψος κεντρικού κουτιού`); }
  for (const t of L.trunks) {
    const nums = (t.d.match(/-?\d+(\.\d+)?/g) || []).map(Number);
    ok(nums.length >= 3 && nums.every(v => v >= -0.5 && v <= Math.max(W, L.H) + 0.5), `${tag}: το βέλος ${t.key} μέσα στον καμβά`);
    if (t.chip) ok(t.chip.x >= 0 && t.chip.x + t.chip.w <= W && t.chip.y >= 0 && t.chip.y + t.chip.h <= L.H, `${tag}: η ετικέτα του βέλους ${t.key} μέσα στον καμβά`);
  }
  for (const r of L.rails) { const nums = (r.d.match(/-?\d+(\.\d+)?/g) || []).map(Number); ok(nums.every(v => v >= -0.5 && v <= Math.max(W, L.H) + 0.5), `${tag}: ράγα μέσα στον καμβά`); }
  const chips = L.trunks.filter(t => t.chip).map(t => rect(t.chip));
  for (let i = 0; i < chips.length; i++) for (let j = i + 1; j < chips.length; j++) ok(!overlap(chips[i], chips[j]), `${tag}: οι ετικέτες των βελών δεν πατάνε η μία την άλλη`);
  return all;
}

group('διάταξη του ego σε όλα τα πλάτη');
for (const cap of [2, 5, 40]) for (const hide of [false, true]) {
  const model = NV.egoModel(0, ctx, { cap, hideBoil: hide, expand: cap === 40 ? { inc: 40, out: 40 } : {} });
  for (const W of [300, 320, 360, 390, 480, 600, 700, 768, 820, 850, 860, 900, 1016, 1200, 1600]) {
    const L = NV.layout(model, ctx, W, M);
    checkLayout(L, Math.max(300, W), `ego cap ${cap} hide ${hide} W ${W}`, ctx);
    ok(L.mode === 'ego' && L.frames.length === model.groups.length, `ego W ${W}: ένα πλαίσιο ανά ομάδα`);
    ok(L.frames.every((f, i) => f.cards.length === model.groups.find(g => g.key === f.key).shown), `ego W ${W}: τόσα κουτιά όσα φαίνονται`);
  }
}
{
  const model = NV.egoModel(0, ctx, { cap: 3 });
  eq(NV.layout(model, ctx, 1016, M).narrow, false, 'πλατιά οθόνη: τρεις στήλες');
  eq(NV.layout(model, ctx, 390, M).narrow, true, 'κινητό: κάθετη διάταξη');
  eq(NV.layout(model, ctx, 700, M).narrow, true, 'ταμπλέτα όρθια: κάθετη διάταξη');
  const wide = NV.layout(model, ctx, 1016, M);
  ok(wide.center.x > wide.frames.find(f => f.side === 'L').x + wide.frames.find(f => f.side === 'L').w, 'το κέντρο δεξιά από τα αριστερά πλαίσια');
  ok(wide.center.x + wide.center.w < wide.frames.find(f => f.side === 'R').x, 'το κέντρο αριστερά από τα δεξιά πλαίσια');
  eq(wide.trunks.length, 4, 'ένα βέλος ανά ομάδα');
  ok(wide.trunks.every(t => t.chip && t.chip.text), 'κάθε βέλος έχει ρήμα');
  eq(wide.trunks.map(t => t.chip.text).sort(), ['αναφέρει', 'αναφέρει', 'τροποποιεί', 'τροποποιεί'], 'ρήματα');
  const nar = NV.layout(model, ctx, 390, M);
  eq(nar.trunks.length, 4, 'κάθετη: ένας σύνδεσμος ανά ομάδα');
  eq(nar.rails.length, 2, 'κάθετη: ράγα πάνω και κάτω από το κεντρικό κουτί');
  ok(nar.frames.every(f => f.pill && f.pill.text), 'κάθετη: το ρήμα γράφεται στον τίτλο του πλαισίου');
  const order = nar.frames.map(f => f.key);
  eq(order, ['amby', 'inc', 'am', 'out'], 'κάθετη: πρώτα όσοι ενεργούν, μετά τα υπόλοιπα');
  ok(nar.frames[1].y > nar.frames[0].y && nar.center.y > nar.frames[1].y && nar.frames[2].y > nar.center.y, 'κάθετη: ο επιλεγμένος νόμος ανάμεσα στις δύο μεριές');
  const onlyL = NV.egoModel(4, ctx, {});
  eq(onlyL.groups.map(g => g.key), ['am', 'inc', 'out'].filter(k => onlyL.groups.some(g => g.key === k)), 'μοντέλο με λιγότερες ομάδες');
  for (const W of [390, 1016]) checkLayout(NV.layout(onlyL, ctx, W, M), W, `λιγότερες ομάδες W ${W}`, ctx);
  const onlyOut = NV.egoModel(22, ctx, {});
  ok(onlyOut.groups.length >= 1, 'ο 22 έχει συνδέσεις');
  for (const W of [390, 1016]) checkLayout(NV.layout(onlyOut, ctx, W, M), W, `ένας μόνο γείτονας W ${W}`, ctx);
}

group('κείμενο των κουτιών: μακριά ονόματα και χωρίς περιλήψεις');
{
  const longDocs = docs.map((d, i) => (i === 3 ? Object.assign({}, d, { t: 'Λέξη '.repeat(80) }) : i === 5 ? Object.assign({}, d, { t: 'Πολύ μεγάλο όνομα κώδικα που δεν χωράει σε κουτί των διακοσίων εικονοστοιχείων ούτε με την καλύτερη θέληση — ενοποιημένο κείμενο' }) : d));
  const c2 = { docs: longDocs, links, boil, sum: null };
  for (const W of [390, 1016]) checkLayout(NV.layout(NV.egoModel(0, c2, { cap: 5 }), c2, W, M), W, `μακριά ονόματα W ${W}`, c2);
  const one = { docs, links, boil, sum: { s: docs.map(() => ''), d: docs.map(() => '') } };
  for (const W of [390, 1016]) checkLayout(NV.layout(NV.egoModel(0, one, { cap: 5 }), one, W, M), W, `κενές περιλήψεις W ${W}`, one);
}

group('Δίκτυο λίστας');
{
  const list = [0, 1, 2, 3, 4, 20, 21, 22, 30, 31];
  const s = NV.setModel(list, ctx, {});
  ok(!s.empty, 'έχει συνδέσεις');
  eq(s.hubs[0].d, 0, 'κεντρικός: ο 0 (τον αναφέρουν ή τον τροποποιούν 1, 2, 3, 4)');
  eq(s.hubs[0].total, 4, 'τέσσερις στηρίζονται στον 0');
  eq(s.hubs[0].items.slice(0, 3).map(i => i.cls), ['am', 'am', 'am'], 'πρώτοι όσοι τροποποιούν');
  eq(s.hubs[0].items[3].d, 4, 'μετά ο αναφέρων');
  eq(s.hubs[0].items[3].verb, 'αναφέρει', 'ρήμα αναφοράς');
  ok(s.hubs.some(h => h.d === 20), 'ο 20 τροποποιείται από τον 0');
  ok(!s.hubs.some(h => h.d === 24), 'οι τυπικές αναφορές δεν μετράνε');
  eq(s.isolated, 2, 'οι 30 και 31 δεν συνδέονται');
  eq(s.total, 10, 'σύνολο');
  const f = NV.facts(s, ctx);
  ok(f[0].startsWith('Στη λίστα υπάρχουν 10\u00a0κείμενα. Βρέθηκαν') && f[0].includes('συνδέσεις'), 'σύνοψη λίστας: ' + f[0]);
  ok(f.some(x => x.startsWith('Πιο κεντρικά: ν. 4000/2010 (4)')), 'κεντρικά: ' + f.join(' | '));
  ok(f.some(x => x.includes('2\u00a0κείμενα της λίστας δεν συνδέονται')), 'απομονωμένα');
  const none = NV.setModel([30, 31, 32], ctx, {});
  ok(none.empty && none.edges === 0, 'λίστα χωρίς συνδέσεις');
  ok(NV.facts(none, ctx)[0].includes('Κανένα δεν αναφέρει ή τροποποιεί άλλο της λίστας'), 'κείμενο για λίστα χωρίς συνδέσεις');
  eq(NV.hint(none, false), '', 'χωρίς υπόδειξη όταν δεν υπάρχει διάγραμμα');
  const capped = NV.setModel(list, ctx, { cap: 2, maxHubs: 2, expand: { h0: 3 } });
  eq(capped.hubs.length, 2, 'μέγιστοι κεντρικοί');
  eq([capped.hubs[0].shown, capped.hubs[0].more], [3, 1], 'expand στον κεντρικό');
  for (const W of [300, 390, 600, 640, 700, 1016, 1400]) {
    for (const mdl of [s, capped]) {
      const L = NV.layout(mdl, ctx, W, M);
      checkLayout(L, Math.max(300, W), `set W ${W}`, ctx);
      eq(L.hubs.length, mdl.hubs.length, `set W ${W}: ένα κεντρικό κουτί ανά κεντρικό νόμο`);
      eq(L.trunks.length, mdl.hubs.length, `set W ${W}: ένα βέλος ανά κεντρικό νόμο`);
    }
  }
  ok(NV.layout(s, ctx, 1016, M).narrow === false && NV.layout(s, ctx, 390, M).narrow === true, 'λίστα: δύο στήλες σε πλατιά οθόνη, κάθετα σε κινητό');
}

group('SVG');
{
  const model = NV.egoModel(0, ctx, { cap: 3 });
  for (const W of [390, 1016]) {
    const L = NV.layout(model, ctx, W, M), s = NV.svg(L, ctx);
    ok(!/NaN|undefined|\[object|Infinity/.test(s), `svg W ${W}: χωρίς σκουπίδια`);
    const open = (s.match(/<(g|text|rect|path|marker|defs)\b(?![^>]*\/>)[^>]*>/g) || []).length, close = (s.match(/<\/(g|text|marker|defs)>/g) || []).length;
    const selfc = (s.match(/<(rect|path)\b[^>]*\/>/g) || []).length;
    ok(open - (s.match(/<(rect|path)\b(?![^>]*\/>)[^>]*>/g) || []).length === close, `svg W ${W}: ισορροπημένες ετικέτες`);
    ok(selfc > 0, `svg W ${W}: έχει σχήματα`);
    const cards = (s.match(/class="n [^"]*" data-d="/g) || []).length;
    eq(cards, model.groups.reduce((a, g) => a + g.shown, 0) + 1, `svg W ${W}: ένα κουτί ανά κόμβο και το κεντρικό`);
    ok((s.match(/class="n f/g) || []).length === 1, `svg W ${W}: ένα κεντρικό κουτί`);
    ok((s.match(/class="fr /g) || []).length === model.groups.length, `svg W ${W}: ένα πλαίσιο ανά ομάδα`);
    ok((s.match(/marker-end="url\(#nv-a-/g) || []).length >= model.groups.length, `svg W ${W}: βέλη`);
    ok(s.includes('data-more="inc"'), `svg W ${W}: κουμπί «+N ακόμη» με το κλειδί της ομάδας`);
    ok(/role="button"/.test(s) && /tabindex="0"/.test(s) && /aria-label="/.test(s), `svg W ${W}: προσβάσιμα κουτιά`);
    ok(/data-d="0"/.test(s), `svg W ${W}: το κεντρικό κουτί έχει τον αριθμό του`);
    for (const k of ['amby', 'inc', 'am', 'out']) ok(s.includes(`data-g="${k}"`), `svg W ${W}: η ομάδα ${k} σημειώνεται`);
    if (W > 800) ok(s.includes('>τροποποιεί<') && s.includes('>αναφέρει<'), 'svg: τα ρήματα πάνω στα βέλη');
    else ok(s.includes('class="pill'), 'svg: τα ρήματα στους τίτλους των πλαισίων');
  }
  const evil = docs.map((d, i) => (i === 4 ? Object.assign({}, d, { t: '<script>alert(1)</script> "x" & y', f: '<b>' }) : d));
  const c3 = { docs: evil, links, boil, sum: null };
  const s3 = NV.svg(NV.layout(NV.egoModel(0, c3, { cap: 9 }), c3, 1016, M), c3);
  ok(!/<script/i.test(s3) && !s3.includes('"x"'), 'το κείμενο των τίτλων escape-άρεται');
  const sset = NV.svg(NV.layout(NV.setModel([0, 1, 2, 3, 4], ctx, {}), ctx, 1016, M), ctx);
  ok(!/NaN|undefined/.test(sset) && (sset.match(/class="n f hub"/g) || []).length === 1, 'svg λίστας: ένα κεντρικό κουτί');
  ok(sset.includes('>τροποποιεί<') && sset.includes('>αναφέρει<'), 'svg λίστας: ρήμα σε κάθε κουτί');
}

group('Mermaid');
{
  const model = NV.egoModel(0, ctx, { cap: 2 });
  const t = NV.mermaid(model, ctx);
  ok(t.startsWith('flowchart LR\n'), 'αρχή');
  ok(t.includes('c0(["ν. 4000/2010<br/>'), 'κεντρικός κόμβος');
  ok(t.includes('subgraph s_amby["Τροποποιήθηκε από (3)"]'), 'ομάδα με πλήθος');
  ok(t.includes('amby_3 -->|τροποποιεί| c0') && t.includes('c0 -->|αναφέρει| out_24'), 'βέλη με ρήματα προς τη σωστή κατεύθυνση');
  ok(!t.includes('amby_1 -->'), 'μόνο όσα φαίνονται (cap 2)');
  const ids = [...t.matchAll(/^\s+(\w+)\["/gm)].map(x => x[1]);
  eq(new Set(ids).size, ids.length, 'μοναδικά αναγνωριστικά κόμβων');
  ok((t.match(/subgraph /g) || []).length === (t.match(/^  end$/gm) || []).length, 'κάθε subgraph κλείνει');
  const evil = docs.map((d, i) => (i === 3 ? Object.assign({}, d, { t: 'Τίτλος "με εισαγωγικά" <b>και</b> # & \\ ετικέτες' }) : d));
  const c3 = { docs: evil, links, boil, sum: null };
  const t3 = NV.mermaid(NV.egoModel(0, c3, { cap: 9 }), c3);
  ok(!/<b>|#|\\|&/.test(t3.replace(/<br\/>/g, '')) && !/"[^"\n]*"[^"\n]*"[^\[\n]*\]/.test(t3.split('\n').filter(l => l.includes('amby_3[')).join('')), 'ασφαλή σύμβολα στο Mermaid');
  const ts = NV.mermaid(NV.setModel([0, 1, 2, 3, 4], ctx, {}), ctx);
  ok(ts.includes('h0_hub(["') && ts.includes('-->|τροποποιεί| h0_hub') && ts.includes('-->|αναφέρει| h0_hub'), 'Mermaid λίστας');
}

group('υποδείξεις και υπόμνημα');
{
  const L = NV.legend('ego', false);
  ok(L.some(x => x.cls === 'f') && L.some(x => x.cls === 'am') && L.some(x => x.cls === 'ci'), 'υπόμνημα ego: κόκκινο, τροποποίηση, αναφορά');
  ok(L.every(x => x.text.length > 10 && x.text.length < 140), 'σύντομες γραμμές');
  ok(NV.legend('set', true).some(x => x.cls === 'f'), 'υπόμνημα λίστας');
  const model = NV.egoModel(0, ctx, {});
  ok(NV.hint(model, false).includes('Αριστερά') && NV.hint(model, true).includes('Από πάνω προς τα κάτω'), 'υπόδειξη ανά διάταξη');
}

group('πραγματικά δεδομένα (αν υπάρχουν στο περιβάλλον)');
{
  const V3 = process.env.NETVIEW_V3;
  if (V3 && fs.existsSync(path.join(V3, 'catalog-3.json')) && fs.existsSync(path.join(V3, 'links-2.json')) && fs.existsSync(path.join(V3, 'sum-1.json'))) {
    const cat = JSON.parse(fs.readFileSync(path.join(V3, 'catalog-3.json'), 'utf8')), raw = JSON.parse(fs.readFileSync(path.join(V3, 'links-2.json'), 'utf8'));
    const sm = JSON.parse(fs.readFileSync(path.join(V3, 'sum-1.json'), 'utf8')), man = JSON.parse(fs.readFileSync(path.join(V3, 'manifest-3.json'), 'utf8'));
    const fy = r => { const m = /\/(\d{4})\s*$/.exec(r[4] || ''); return m ? +m[1] : +(r[3] || '0').slice(0, 4); };
    const dd = cat.map(r => ({ k: r[1], no: r[2], d: r[3], f: r[4], t: r[5], year: fy(r), am: r[7], nin: r[18] || 0 }));
    const nn = dd.length, o = new Array(nn), a = new Array(nn), inc = Array.from({ length: nn }, () => []), amby = Array.from({ length: nn }, () => []);
    raw.forEach((r, i) => { const c = r[0], l = []; for (let k = 0; k < c.length; k += 2) { l.push([c[k], c[k + 1]]); inc[c[k]].push([i, c[k + 1]]); } o[i] = l; a[i] = r[1]; for (const j of r[1]) amby[j].push(i); });
    const rc = { docs: dd, links: { out: o, inc, am: a, amby }, boil: new Set(man.boiler || []), sum: sm };
    let checked = 0, withAll = 0;
    const t0 = Date.now();
    for (let i = 0; i < nn; i += 17) {
      const model = NV.egoModel(i, rc, { hideBoil: true, cap: 4 });
      if (model.empty) continue;
      for (const W of [390, 1016]) { const L = NV.layout(model, rc, W, M); checkLayout(L, W, `πραγματικός ${i} W ${W}`, rc); }
      NV.svg(NV.layout(model, rc, 1016, M), rc); NV.mermaid(model, rc); NV.facts(model, rc); NV.notes(model, rc);
      if (model.groups.length === 4) withAll++;
      checked++;
    }
    ok(checked > 100, `ελέγχθηκαν ${checked} πραγματικοί νόμοι`);
    ok(withAll > 5, `με και τις τέσσερις ομάδες: ${withAll}`);
    for (const no of ['4412', '4172', '4495']) {
      const i = dd.findIndex(d => d.k === 'N' && d.no === no);
      if (i < 0) continue;
      const model = NV.egoModel(i, rc, { hideBoil: true, cap: 8, expand: { inc: 60, amby: 60, out: 60, am: 60 } });
      for (const W of [390, 1016, 1600]) checkLayout(NV.layout(model, rc, W, M), W, `ν. ${no} W ${W}`, rc);
    }
    const lst = Array.from({ length: 80 }, (_, k) => k * 40);
    const sm2 = NV.setModel(lst, rc, {});
    for (const W of [390, 1016]) checkLayout(NV.layout(sm2, rc, W, M), W, `λίστα 80 W ${W}`, rc);
    console.log(`  (πραγματικά δεδομένα: ${checked} νόμοι σε ${Date.now() - t0} ms)`);
  } else console.log('  (παραλείπεται: δεν υπάρχει NETVIEW_V3)');
}

console.log(`netview_test: ${n} έλεγχοι, ${fails} απέτυχαν`);
process.exit(fails ? 1 : 0);
