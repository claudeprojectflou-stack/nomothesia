/* Δοκιμές του υπολογιστή «Δικαιώματα εργαζομένου».  Τρέχουν με:  node pipeline/rights.test.js
   Κάθε αριθμός εδώ έχει υπολογιστεί ξεχωριστά με το χέρι από τα άρθρα (παραπομπή στο σχόλιο). */
'use strict';
const path = require('path');
const RIGHTS = require('./rights.js');
const R = require('./rules/ergasia.json');

let fails = 0, n = 0;
const fail = m => { fails++; console.log('  ✗ ' + m); };
const ok = (c, m) => { n++; if (!c) fail(m); };
const eq = (a, b, m) => { n++; if (a !== b) fail(`${m}: βγήκε ${JSON.stringify(a)}, περίμενα ${JSON.stringify(b)}`); };
const near = (a, b, m, e = 0.005) => { n++; if (!(Math.abs(a - b) <= e)) fail(`${m}: βγήκε ${a}, περίμενα ${b}`); };
const group = t => console.log('• ' + t);

const BASE = { pay: 'monthly', amount: 1000, week: 5, hired: '2020-01-01', today: '2026-12-18' };
const go = o => RIGHTS.calc(Object.assign({}, BASE, o), R, '2026-12-18');
const sec = (res, k) => res.sections.find(s => s.key === k);
const P = RIGHTS.parse, iso = RIGHTS.iso;

group('ημερομηνίες');
eq(P('2026-02-30'), null, 'μη υπαρκτή 30/2');
eq(P('2026-13-01'), null, 'μήνας 13');
eq(P(''), null, 'κενή ημερομηνία');
eq(iso(P('2026-02-28')), '2026-02-28', 'ισο/parse');
eq(iso(RIGHTS.addYears(P('2024-02-29'), 1)), '2025-02-28', '29/2 + 1 έτος');
for (const [y, d] of [[2024, '2024-05-05'], [2025, '2025-04-20'], [2026, '2026-04-12'], [2027, '2027-05-02'], [2028, '2028-04-16'], [2029, '2029-04-08'], [2030, '2030-04-28']])
  eq(iso(RIGHTS.orthodoxEaster(y)), d, `Πάσχα ${y}`);
{
  const s = RIGHTS.span(P('2020-03-15'), P('2026-12-18'));
  eq(`${s.y}/${s.m}/${s.d}`, '6/9/3', 'span 2020-03-15 → 2026-12-18');
  eq(s.total, (Date.UTC(2026, 11, 18) - Date.UTC(2020, 2, 15)) / 86400000 + 1, 'συνολικές ημέρες με τις δύο άκρες');
  const t = RIGHTS.span(P('2026-01-31'), P('2026-02-28'));
  eq(`${t.y}/${t.m}/${t.d}`, '0/1/0', 'τέλος μήνα 31/1 → 28/2');
  const a = RIGHTS.span(P('2016-12-18'), P('2026-12-18'));
  eq(a.y, 10, 'ακριβώς 10 έτη την επέτειο');
}
eq(RIGHTS.rnd(10.08), 10, 'στρογγύλευση 10,08');
eq(RIGHTS.rnd(6.684), 7, 'στρογγύλευση 6,68');
eq(RIGHTS.rnd(10.5), 10, 'ακριβώς μισή ημέρα προς τα κάτω');
eq(RIGHTS.rnd(10.51), 11, 'πάνω από μισή προς τα πάνω');

group('κανονική άδεια (άρθρο 221)');
{
  const L = (o) => go(o).data.leave.ent;
  eq(L({ hired: '2026-07-01' }), 10, 'πρόσληψη 1/7, πενθήμερο: 20×184/365 = 10,08 → 10');
  eq(L({ hired: '2026-07-01', week: 6 }), 12, 'πρόσληψη 1/7, εξαήμερο: 24×184/365 = 12,10 → 12');
  eq(L({ hired: '2026-09-01' }), 7, 'πρόσληψη 1/9, πενθήμερο: 20×122/365 = 6,68 → 7');
  eq(L({ hired: '2026-09-01', week: 6 }), 8, 'πρόσληψη 1/9, εξαήμερο: 24×122/365 = 8,02 → 8');
  eq(L({ hired: '2025-06-01' }), 21, '2ο ημερολογιακό έτος, πενθήμερο: 20+1');
  eq(L({ hired: '2025-06-01', week: 6 }), 25, '2ο ημερολογιακό έτος, εξαήμερο: 24+1');
  eq(L({ hired: '2024-03-01' }), 22, '3ο έτος, πενθήμερο: 22 (ανώτατο)');
  eq(L({ hired: '2024-03-01', week: 6 }), 26, '3ο έτος, εξαήμερο: 26 (ανώτατο)');
  eq(L({ hired: '2014-01-01' }), 25, 'ΕΓΣΣΕ: 10+ έτη στον ίδιο εργοδότη, πενθήμερο');
  eq(L({ hired: '2014-01-01', week: 6 }), 30, 'ΕΓΣΣΕ: 10+ έτη, εξαήμερο');
  eq(L({ hired: '2018-01-01', prior: 4 }), 25, 'ΕΓΣΣΕ: 8 + 4 = 12 έτη σε οποιονδήποτε εργοδότη');
  eq(L({ hired: '2018-01-01', prior: 3 }), 22, '8 + 3 = 11 έτη: δεν φτάνει');
  eq(L({ hired: '2012-01-01', prior: 11 }), 26, 'ΕΓΣΣΕ: 14 + 11 = 25 έτη, πενθήμερο');
  eq(L({ hired: '2012-01-01', prior: 11, week: 6 }), 31, 'ΕΓΣΣΕ: 25 έτη, εξαήμερο');
  const r = go({ hired: '2020-01-01', leaveTaken: 7 });
  eq(r.data.leave.rem, 15, 'υπόλοιπο 22 − 7');
  ok(sec(r, 'leave').warnings.length === 0, 'χωρίς προειδοποίηση όταν οι ημέρες δεν ξεπερνούν το δικαίωμα');
  ok(go({ leaveTaken: 40 }).sections[0].warnings.length === 1, 'προειδοποίηση όταν οι ημέρες ξεπερνούν το δικαίωμα');
}

group('επίδομα αδείας (άρθρο 223)');
{
  eq(go({}).data.allowance.due, 500, 'μηναίος 1000, 22 ημέρες → ανώτατο ½ μισθού');
  eq(go({ hired: '2026-07-01' }).data.allowance.due, 400, '10 ημέρες × 1000/25 = 400');
  eq(go({ pay: 'daily', amount: 50 }).data.allowance.due, 650, 'ημερομίσθιο 50: 13 ημερομίσθια');
  eq(go({ pay: 'daily', amount: 50, hired: '2026-07-01' }).data.allowance.due, 500, 'ημερομίσθιο 50, 10 ημέρες → 500');
  const r = go({ recvAllowance: 300 });
  eq(r.data.allowance.diff, 200, 'διαφορά 500 − 300');
  eq(sec(r, 'allowance').tone, 'due', 'οφείλεται διαφορά');
  eq(sec(go({ recvAllowance: 500 }), 'allowance').tone, 'ok', 'πληρώθηκε όλο');
}

group('δώρο Πάσχα (άρθρα 142–145)');
{
  const e = o => go(Object.assign({ allowanceAdd: false }, o)).data.easter;
  near(e({ hired: '2026-02-25' }).total, 270.83, '65 ημέρες: 1000/30 × 65/8');
  near(go({ hired: '2026-02-25' }).data.easter.total, 282.12, '+4,1666% για επίδομα άδειας');
  near(e({ pay: 'daily', amount: 30, hired: '2026-02-25' }).total, 243.75, 'ημερομίσθιο 30 × 65/8');
  near(e({}).total, 500, 'πλήρες δώρο = μισός μισθός');
  near(e({ unpaidEaster: 10 }).total, 458.33, 'αφαίρεση 10 ημερών άδειας άνευ αποδοχών: 110 ημέρες');
  eq(e({ hired: '2026-07-01' }).state, 'none', 'προσλήφθηκε μετά τις 30/4: δεν δικαιούται');
  eq(e({ hired: '2026-07-01' }).total, 0, 'μηδέν ποσό');
  const run = go({ allowanceAdd: false, today: '2026-03-15' }).data.easter;
  eq(run.state, 'running', 'σε εξέλιξη τον Μάρτιο');
  near(run.total, 308.33, '74 ημέρες έως 15/3: 33,33 × 74/8');
  near(run.projected, 500, 'αν συνεχίσει ως 30/4: 500');
  eq(run.payDate, '2026-04-08', 'Μεγάλη Τετάρτη 2026 (Πάσχα 12/4)');
  eq(go({ today: '2027-02-01' }).data.easter.payDate, '2027-04-28', 'Μεγάλη Τετάρτη 2027 (Πάσχα 2/5)... πληρώνεται το αργότερο 30/4');
  eq(go({ recvEaster: 400, allowanceAdd: false }).data.easter.diff, 100, 'οφείλονται 100');
}

group('δώρο Χριστουγέννων');
{
  const x = o => go(Object.assign({ allowanceAdd: false }, o)).data.xmas;
  near(x({ hired: '2026-07-01', today: '2026-12-31' }).total, 774.74, '184 ημέρες: 80 × 184/19');
  const run = x({ hired: '2026-07-01' });
  eq(run.state, 'running', 'τρέχουσα περίοδος 18/12');
  near(run.total, 720, '171 ημέρες έως 18/12: 80 × 171/19 = 720');
  near(run.projected, 774.74, 'αν συνεχίσει έως 31/12');
  near(x({ today: '2026-12-31' }).total, 1000, 'πλήρες δώρο = ένας μισθός');
  near(x({ pay: 'daily', amount: 30, today: '2026-12-31' }).total, 750, 'ημερομίσθιο: 25 ημερομίσθια');
  near(x({ pay: 'daily', amount: 30, hired: '2026-07-01', today: '2026-12-31' }).total, 60 * 184 / 19, 'ημερομίσθιο: 2 ανά 19 ημέρες');
  eq(x({ today: '2026-12-18' }).payDate, '2026-12-21', 'πληρωμή έως 21/12');
  eq(go({ today: '2026-03-01' }).data.xmas.state, 'future', 'πριν από την περίοδο');
}

group('ασθένεια (άρθρα 10–11, 349)');
{
  const s = go({ sickDays: 5, efkaDaily: 30 }).data.sick;
  eq(s.waitPay, 60, '3 ημέρες × 40 × ½');
  eq(s.fromFund, 2, 'από την 4η ημέρα ΕΦΚΑ');
  eq(s.top, 20, '(40 − 30) × 2');
  const f = go({ hired: '2026-06-01', sickDays: 20, efkaDaily: 20 }).data.sick;
  eq(f.top, 20 * 9.5, 'πρώτο έτος: όριο 12,5 ημέρες μείον 3 αναμονής = 9,5 ημέρες × (40−20)');
  const m = (h) => go({ hired: h }).data.sick.shortMonths;
  eq(m('2022-12-18'), 1, 'ακριβώς 4 έτη → 1 μήνας');
  eq(m('2022-12-17'), 3, '4 έτη και 1 ημέρα → 3 μήνες');
  eq(m('2016-12-18'), 3, 'ακριβώς 10 έτη → 3 μήνες');
  eq(m('2016-12-17'), 4, '10 έτη + 1 ημέρα → 4 μήνες');
  eq(m('2011-12-18'), 4, 'ακριβώς 15 έτη → 4 μήνες');
  eq(m('2011-12-17'), 6, '15 έτη + 1 ημέρα → 6 μήνες');
  eq(go({ pay: 'daily', amount: 50, sickDays: 2 }).data.sick.waitPay, 50, 'ημερομίσθιο 50 × 2 × ½');
}

group('κατώτατος μισθός (άρθρα 141, 141Α, 402)');
{
  const m = o => go(o).data.minwage;
  eq(m({}).base, 920, 'από 1/4/2026: 920 €');
  eq(m({ pay: 'daily', amount: 41.09 }).base, 41.09, 'ημερομίσθιο 41,09 €');
  eq(m({ today: '2025-12-18' }).base, 880, 'από 1/4/2025: 880 €');
  eq(m({ today: '2025-03-01' }).known, false, 'πριν από τον πίνακα: άγνωστο');
  eq(m({}).nTri, 0, '2 έτη από 1/1/2024: καμία τριετία');
  eq(m({ trienYears: 3 }).min, 1012, '1 τριετία: 920 × 1,10');
  eq(m({ trienYears: 9 }).min, 1196, '3 τριετίες: 920 × 1,30');
  eq(m({ trienYears: 12 }).min, 1196, 'μέγιστο 3 τριετίες');
  eq(m({ pay: 'daily', amount: 41.09, trienYears: 3 }).min, 43.14, 'εργατοτεχνίτης: +5% (43,1445)');
  eq(m({ amount: 800 }).gap, 120, 'διαφορά 920 − 800');
  eq(sec(go({ amount: 800 }), 'minwage').tone, 'due', 'κάτω από το κατώτατο');
  eq(sec(go({ amount: 1500 }), 'minwage').tone, 'ok', 'πάνω από το κατώτατο');
  eq(m({ hired: '2020-01-01', today: '2030-12-18' }).nTri, 2, 'από 1/1/2024 ως 18/12/2030: 6 έτη → 2 τριετίες');
}

group('αν λήξει η σύμβαση (άρθρα 226, 331–338)');
{
  const t = o => go(o).data.term;
  const a = t({ amount: 2000, hired: '2016-06-01' });
  eq(a.years, 10, '10 συμπληρωμένα έτη');
  eq(a.months, 6, '10 έτη → 6 μηνών αποδοχές');
  eq(a.sevNo, 12000, '6 × 2000');
  eq(a.sevWith, 6000, 'με προειδοποίηση το μισό');
  eq(a.notice, 4, '10+ έτη → 4 μήνες προειδοποίηση');
  eq(t({ pay: 'daily', amount: 80, hired: '2016-06-01' }).sevNo, 10560, 'ημερομίσθιο: 6 × 22 × 80');
  near(t({ amount: 20000, hired: '2016-06-01' }).sevNo, 59169.6, 'ανώτατη βάση 8 × 41,09 × 30 = 9.861,60');
  eq(t({ amount: 2000, hired: '2026-01-01' }).sevNo, 0, 'πρώτοι 12 μήνες: καμία αποζημίωση');
  eq(t({ amount: 2000, hired: '2025-06-01' }).notice, 1, '1 έτος → 1 μήνας');
  eq(t({ amount: 2000, hired: '2025-06-01' }).months, 2, '1 έτος → 2 μισθοί');
  eq(t({ amount: 2000, hired: '2022-01-01' }).months, 3, '4 έτη → 3 μισθοί');
  eq(t({ amount: 2000, hired: '2022-01-01' }).notice, 2, '4 έτη → 2 μήνες');
  eq(t({ amount: 2000, hired: '2000-01-01' }).months, 12, '26 έτη → 12 μισθοί');
  const x = t({ amount: 2500, hired: '1994-01-01' });
  eq(x.extra, 4000, 'πρόσθετη: 18 έτη το 2012 → 2 μήνες × 2000');
  eq(x.sevNo, 34000, '12 × 2500 + 4000');
  eq(x.sevWith, 17000, 'το μισό');
  // λύση πριν τον 12ο μήνα: 2 ημερομίσθια τον μήνα (άρθρο 226 παρ. 3)
  const y = go({ hired: '2026-06-01' });
  const ty = y.sections.find(s => s.key === 'term');
  ok(ty.explain.some(l => l.includes('2 ημερομίσθια')), 'εξήγηση παρ. 3');
  // 13,2 ημέρες × 40 = 528 · επίδομα αδείας min(500, 528) = 500 · δώρο Χριστουγέννων έως 18/12: 80 × 201/19 με +1/24
  near(y.data.term.accrual, 528 + 500 + 80 * 201 / 19 * (1 + 0.0416666667), '13,2 ημέρες × 40 + επίδομα 500 (ανώτατο) + δώρο Χριστουγέννων');
}

group('λάθη εισόδου και προειδοποιήσεις');
{
  ok(go({ amount: '' }).ok === false, 'χωρίς ποσό: λάθος');
  ok(go({ hired: '' }).ok === false, 'χωρίς ημερομηνία πρόσληψης: λάθος');
  ok(go({ hired: '2027-01-01' }).ok === false, 'πρόσληψη στο μέλλον: λάθος');
  ok(go({ amount: 50 }).warnings.length === 1, 'μισθός 50: προειδοποίηση');
  ok(go({ pay: 'daily', amount: 900 }).warnings.length === 1, 'ημερομίσθιο 900: προειδοποίηση');
  const amt = v => RIGHTS.normalize(Object.assign({}, BASE, { amount: v }), '2026-12-18').amount;
  eq(amt('1.100,50'), 1100.5, 'ελληνική μορφή 1.100,50');
  eq(amt('1.100'), 1100, 'τελεία χιλιάδων');
  eq(amt('1100,5'), 1100.5, 'κόμμα ως υποδιαστολή');
  eq(amt('12.5'), 12.5, 'τελεία ως υποδιαστολή');
  eq(amt('€ 900'), 900, 'με σύμβολο ευρώ');
  eq(amt('1.000.000'), 1000000, 'δύο τελείες χιλιάδων');
  eq(amt('abc'), null, 'κείμενο δεν είναι αριθμός');
  eq(amt('-5'), null, 'αρνητικός');
}

group('ακεραιότητα αποτελέσματος');
{
  const docs = new Set(R.baseline.map(b => b.doc));
  for (const o of [{}, { pay: 'daily', amount: 45 }, { week: 6, hired: '2026-09-01' }, { hired: '2026-12-18' }, { today: '2026-02-10', hired: '2021-05-05' }, { hired: '1990-03-03', prior: 3 }, { sickDays: 30, efkaDaily: 25, recvEaster: 100, recvXmas: 100, recvAllowance: 100, carried: 4, leaveTaken: 12, trienYears: 7 }]) {
    const r = go(o);
    ok(r.ok, 'ok ' + JSON.stringify(o));
    const s = JSON.stringify(r);
    ok(!/NaN|undefined|Infinity|null\u00a0/.test(s), 'χωρίς NaN/undefined: ' + JSON.stringify(o));
    for (const sc of r.sections) {
      ok(sc.title && sc.headline && Array.isArray(sc.rows) && sc.rows.length > 0, 'πλήρης ενότητα ' + sc.key);
      for (const rf of sc.refs || []) {
        ok(!!R.refs[rf], `υπαρκτή παραπομπή ${rf} στην ενότητα ${sc.key}`);
        ok(docs.has(R.refs[rf].doc), `το ΦΕΚ της παραπομπής ${rf} είναι στη βάση`);
      }
      ok(Array.isArray(sc.src), 'πηγές ' + sc.key);
    }
  }
  const r = go({ amount: 800, recvAllowance: 100 });
  ok(r.summary[0].tone === 'due', 'η σύνοψη ξεκινά με ό,τι οφείλεται');
}

group('ενημερότητα κανόνων');
{
  eq(RIGHTS.health(R, '2026-12-18').length, 0, 'σήμερα όλα φρέσκα');
  const a = RIGHTS.health(R, '2027-04-02');
  ok(a.some(h => h.kind === 'minwage'), 'μετά την 1/4/2027: πρέπει να ελεγχθεί ο κατώτατος');
  ok(RIGHTS.health(R, '2027-07-01').some(h => h.kind === 'age'), 'μετά από 190 ημέρες: παλιός έλεγχος');
  eq(RIGHTS.health(R, '2027-03-31').length, 0, 'ως 31/3/2027 μόνο ο κατώτατος δεν έχει λήξει');
}

console.log(fails ? `\nΑΠΟΤΥΧΙΑ: ${fails} από ${n} έλεγχοι` : `\nΟΚ: ${n} έλεγχοι`);
process.exit(fails ? 1 : 0);
