/* Υπολογιστής «Δικαιώματα εργαζομένου»: καθαρός κώδικας, χωρίς DOM (τρέχει στη σελίδα και στο Node για τα τεστ).
   Οι κανόνες (ποσά, πίνακες, παραπομπές στα άρθρα) είναι δεδομένα στο pipeline/rules/ergasia.json· εδώ είναι μόνο οι τύποι.
   Ημερομηνίες: χρονοσφραγίδες UTC μεσάνυχτα. Όλα τα ποσά είναι μικτά (πριν από εισφορές και φόρο). */
const RIGHTS = (function () {
  'use strict';
  const DAY = 86400000;

  // ---------- ημερομηνίες
  const parse = s => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t);
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t : null;
  };
  const ymd = t => { const d = new Date(t); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; };
  const iso = t => { const [y, m, d] = ymd(t); return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
  const dmy = t => { const [y, m, d] = ymd(t); return `${d}/${m}/${y}`; };
  const mk = (y, m, d) => Date.UTC(y, m - 1, d);
  const diff = (a, b) => Math.round((b - a) / DAY);
  const addDays = (t, n) => t + n * DAY;
  const addYears = (t, n) => { const [y, m, d] = ymd(t); const r = mk(y + n, m, d); return ymd(r)[1] === m ? r : mk(y + n, m, 28); };
  const addMonths = (t, n) => {
    const [y, m, d] = ymd(t), k = y * 12 + (m - 1) + n, yy = Math.floor(k / 12), mm = k % 12 + 1;
    return mk(yy, mm, Math.min(d, new Date(Date.UTC(yy, mm, 0)).getUTCDate()));
  };
  const isLeap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const yearDays = y => (isLeap(y) ? 366 : 365);
  // συμπληρωμένα έτη, μήνες και ημέρες από την a ως την b (a <= b) και συνολικές ημέρες (με τις δύο άκρες)
  function span(a, b) {
    let y = 0;
    while (addYears(a, y + 1) <= b) y++;
    const a1 = addYears(a, y);
    let m = 0;
    while (addMonths(a1, m + 1) <= b) m++;
    return { y, m, d: diff(addMonths(a1, m), b), total: diff(a, b) + 1 };
  }
  // Πάσχα των Ορθοδόξων (αλγόριθμος του Meeus στο Ιουλιανό ημερολόγιο, +13 ημέρες για το 1900–2099)
  function orthodoxEaster(y) {
    const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
    return addDays(mk(y, Math.floor((d + e + 114) / 31), (d + e + 114) % 31 + 1), 13);
  }

  // ---------- αριθμοί και κείμενο
  const nfmt = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 2 });
  const efmt = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
  const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
  const N = x => nfmt.format(r2(x));
  const E = x => efmt.format(r2(x));
  const pl = (n, one, many) => `${N(n)}\u00a0${n === 1 ? one : many}`;
  const rnd = x => { const f = x - Math.floor(x); return f > 0.5 + 1e-9 ? Math.ceil(x) : Math.floor(x); };   // κλάσμα πάνω από μισή ημέρα → ολόκληρη
  const pick = (tbl, v) => { for (const r of tbl) if (v >= r.from && (r.to == null || v < r.to)) return r; return null; };
  const svText = s => [s.y ? pl(s.y, 'έτος', 'έτη') : '', s.m ? pl(s.m, 'μήνας', 'μήνες') : '', s.d || (!s.y && !s.m) ? pl(s.d, 'ημέρα', 'ημέρες') : ''].filter(Boolean).join(', ');
  const minAt = (R, t) => { let r = null; for (const x of R.minWage.table) if (parse(x.from) <= t) r = x; return r; };
  // ποιες πηγές (θέση στο R.sources) ταιριάζουν σε κάθε ενότητα
  const SRC_FOR = { leave: [1, 2], allowance: [2], xmas: [3], easter: [4], sick: [5], minwage: [0], term: [0], surcharges: [0] };

  // ---------- είσοδος
  function normalize(inp, todayIso) {
    const err = [], warn = [];
    const num = v => {
      if (v === '' || v == null) return null;
      if (typeof v === 'number') return isFinite(v) && v >= 0 ? v : null;
      let s = String(v).trim().replace(/[\s\u00a0€]/g, '');
      if (!s) return null;
      if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');              // 1.100,50 → 1100.50
      else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');             // 1.100 → 1100
      const x = Number(s);
      return isFinite(x) && x >= 0 ? x : null;
    };
    const o = {
      pay: inp.pay === 'daily' ? 'daily' : 'monthly',
      week: +inp.week === 6 ? 6 : 5,
      amount: num(inp.amount),
      hired: parse(inp.hired),
      today: parse(inp.today || todayIso),
      prior: num(inp.prior) || 0,
      leaveTaken: num(inp.leaveTaken) || 0,
      carried: num(inp.carried) || 0,
      sickDays: num(inp.sickDays) || 0,
      efkaDaily: num(inp.efkaDaily),
      trienYears: num(inp.trienYears),
      allowanceAdd: inp.allowanceAdd !== false,
      recv: { easter: num(inp.recvEaster), xmas: num(inp.recvXmas), allowance: num(inp.recvAllowance) },
      unpaid: { easter: num(inp.unpaidEaster) || 0, xmas: num(inp.unpaidXmas) || 0 },
      efkaSick: { easter: num(inp.efkaSickEaster) || 0, xmas: num(inp.efkaSickXmas) || 0 },
      errors: err, warnings: warn
    };
    if (!(o.amount > 0)) err.push(o.pay === 'daily' ? 'Γράψε το ημερομίσθιο.' : 'Γράψε τον μηνιαίο μισθό.');
    else if (o.pay === 'monthly' && o.amount < 100) warn.push('Ο μισθός φαίνεται πολύ μικρός για μηνιαίο· αν αμείβεσαι με ημερομίσθιο, διάλεξε «Ημερομίσθιο».');
    else if (o.pay === 'daily' && o.amount > 400) warn.push('Το ημερομίσθιο φαίνεται πολύ μεγάλο· αν αμείβεσαι με μηνιαίο μισθό, διάλεξε «Μηνιαίος μισθός».');
    if (o.hired == null) err.push('Βάλε την ημερομηνία πρόσληψης.');
    if (o.today == null) err.push('Η ημερομηνία υπολογισμού δεν είναι έγκυρη.');
    if (o.hired != null && o.today != null && o.hired > o.today) err.push('Η ημερομηνία πρόσληψης είναι μετά την ημερομηνία υπολογισμού.');
    return o;
  }
  const dayRate = (o, R) => (o.pay === 'monthly' ? o.amount / R.bonus.monthlyDivisor : o.amount);   // ημερήσια αποδοχή: μισθός/25 ή το ημερομίσθιο

  // ---------- κανονική άδεια
  function leaveSec(o, R) {
    const L = R.leave, w = String(o.week), Y = ymd(o.today)[0], hy = ymd(o.hired)[0], base = L.base[w];
    const ex = [];
    let ent;
    if (hy === Y) {
      const dEmp = diff(o.hired, mk(Y, 12, 31)) + 1, dY = yearDays(Y), raw = base * dEmp / dY;
      ent = rnd(raw);
      ex.push(`Προσλήφθηκες μέσα στο ${Y}, οπότε η άδεια είναι αναλογία της βασικής (${pl(base, 'εργάσιμη ημέρα', 'εργάσιμες ημέρες')} στο ${o.week}ήμερο): ${base} × ${dEmp}/${dY} ημέρες του έτους = ${N(raw)} → ${ent} (κλάσμα πάνω από μισή ημέρα στρογγυλεύεται προς τα πάνω).`);
    } else {
      const k = Y - hy;
      ent = Math.min(L.cap[w], base + k);
      ex.push(`Το ${Y} είναι το ${k + 1}ο ημερολογιακό σου έτος στην επιχείρηση: βασική άδεια ${base} + 1 ημέρα για κάθε έτος μετά το πρώτο, έως ${L.cap[w]} = ${ent} εργάσιμες ημέρες (${o.week}ήμερο).`);
      const yS = span(o.hired, mk(Y, 12, 31)).y, yA = yS + o.prior;
      let e2 = 0, why = '';
      if (yA >= L.egsse.longAnyYears) { e2 = L.egsse.longDays[w]; why = `${L.egsse.longAnyYears} έτη εργασίας συνολικά`; }
      else if (yS >= L.egsse.sameEmployerYears) { e2 = L.egsse.days[w]; why = `${L.egsse.sameEmployerYears} έτη στον ίδιο εργοδότη`; }
      else if (yA >= L.egsse.anyEmployerYears) { e2 = L.egsse.days[w]; why = `${L.egsse.anyEmployerYears} έτη εργασίας σε οποιονδήποτε εργοδότη`; }
      if (e2 > ent) {
        ent = e2;
        ex.push(`Η Εθνική Γενική Συλλογική Σύμβαση (ΕΓΣΣΕ 2008–2009, άρθρο 3) δίνει περισσότερες ημέρες μετά από ${why}: ${ent} ημέρες. Τα έτη μετρούν μέχρι τις 31/12/${Y} (υπηρεσία εδώ ${yS} έτη${o.prior ? ` και ${N(o.prior)} έτη σε άλλους εργοδότες` : ''}).`);
      }
    }
    const rem = ent - o.leaveTaken;
    const notes = [
      'Οι επίσημες αργίες και οι ημέρες ασθένειας δεν μετράνε ως ημέρες άδειας (άρθρο 221 παρ. 3).',
      `Η άδεια δίνεται κανονικά συνεχόμενη. Σε δόσεις δίνεται μόνο με γραπτό αίτημα και αποδοχή του εργοδότη, και μία δόση πρέπει να έχει τουλάχιστον ${o.week === 6 ? 6 : 5} εργάσιμες ημέρες (ν. 5239/2025, άρθρο 10).`,
      'Ο εργοδότης πρέπει να σου δώσει την άδεια που ζήτησες το πολύ μέσα σε δύο μήνες από το αίτημα, και τουλάχιστον οι μισοί εργαζόμενοι κάθε επιχείρησης παίρνουν άδεια από 1 Μαΐου ως 30 Σεπτεμβρίου (άρθρο 224).',
      'Δεν μπορείς να παραιτηθείς από την άδεια (ούτε με αποζημίωση)· αν ο εργοδότης αρνηθεί να τη δώσει, μετά τη λήξη του έτους και αφού το διαπιστώσει όργανο του Υπουργείου Εργασίας, οφείλει τις αποδοχές των ημερών προσαυξημένες κατά 100% (άρθρο 226 παρ. 1).',
      'Αν η συλλογική σύμβαση ή ο κανονισμός της επιχείρησής σου δίνει περισσότερες ημέρες, ισχύει η πιο ευνοϊκή (άρθρο 221 παρ. 5).'
    ];
    const warns = [];
    if (o.leaveTaken > ent) warns.push(`Έχεις δηλώσει ${N(o.leaveTaken)} ημέρες, περισσότερες από όσες αναλογούν για το ${Y}. Αν μέσα είναι ημέρες από άδεια προηγούμενου έτους, αφαίρεσέ τες.`);
    const sec = {
      key: 'leave', title: `Κανονική άδεια ${Y}`, tone: rem > 0 ? 'info' : 'ok',
      headline: `Δικαιούσαι ${pl(ent, 'ημέρα', 'ημέρες')} για το ${Y}· έχεις πάρει ${N(o.leaveTaken)}, σου μένουν ${N(Math.max(0, rem))}.`,
      rows: [[`Δικαιούσαι για το ${Y}`, pl(ent, 'εργάσιμη ημέρα', 'εργάσιμες ημέρες')], ['Έχεις πάρει', pl(o.leaveTaken, 'ημέρα', 'ημέρες')], ['Σου μένουν', pl(Math.max(0, rem), 'ημέρα', 'ημέρες')]],
      explain: ex, notes, warnings: warns, refs: ['k221', 'k222', 'n5239_10', 'k224', 'k226']
    };
    return { sec, data: { year: Y, ent, taken: o.leaveTaken, rem: Math.max(0, rem), base } };
  }

  // ---------- επίδομα άδειας
  function allowanceSec(o, R, leave) {
    const A = R.leave.allowance, S = o.amount, ent = leave.ent;
    const monthly = o.pay === 'monthly';
    const due = monthly ? Math.min(S * A.capFraction, ent * S / A.monthlyDivisor) : Math.min(A.capDailyWages, ent) * S;
    const recv = o.recv.allowance;
    const diffV = recv == null ? null : due - recv;
    const ex = monthly
      ? [`Το επίδομα ισούται με τις αποδοχές των ημερών της άδειας (${N(ent)} ημέρες × ${E(S)}/${A.monthlyDivisor} = ${E(ent * S / A.monthlyDivisor)}), με ανώτατο όριο τις αποδοχές ενός δεκαπενθημέρου (το μισό του μισθού = ${E(S * A.capFraction)}).`]
      : [`Το επίδομα ισούται με τις αποδοχές των ημερών της άδειας (${N(ent)} ημέρες × ${E(S)}), με ανώτατο όριο ${A.capDailyWages} ημερομίσθια (${E(A.capDailyWages * S)}).`];
    const rows = [['Επίδομα αδείας που αναλογεί', E(due)]];
    if (recv != null) rows.push(['Έχεις πάρει', E(recv)], [diffV > 0.005 ? 'Σου οφείλονται' : 'Διαφορά', E(diffV)]);
    const tone = diffV != null && diffV > 1 ? 'due' : diffV != null ? 'ok' : 'info';
    return {
      sec: {
        key: 'allowance', title: 'Επίδομα αδείας', tone,
        headline: recv == null ? `Σου αναλογεί επίδομα αδείας ${E(due)}.` : diffV > 1 ? `Σου αναλογούν ${E(due)}, έχεις πάρει ${E(recv)}: σου οφείλονται ${E(diffV)}.` : `Σου αναλογούν ${E(due)} και τα έχεις πάρει.`,
        rows, explain: ex,
        notes: ['Το επίδομα καταβάλλεται μαζί με τις αποδοχές της άδειας, στην αρχή της (άρθρα 222 παρ. 4 και 223).', 'Σε λύση της σύμβασης πριν πάρεις την άδεια, το επίδομα καταβάλλεται αναλογικά (άρθρο 226).'],
        refs: ['k223', 'k222', 'k226']
      },
      data: { due, recv, diff: diffV }
    };
  }

  // ---------- δώρο Πάσχα / Χριστουγέννων
  function bonusSec(o, R, kind) {
    const B = R.bonus, K = B[kind], Y = ymd(o.today)[0], S = o.amount, monthly = o.pay === 'monthly';
    const [fm, fd] = K.from.split('-').map(Number), [tm, td] = K.to.split('-').map(Number);
    const pS = mk(Y, fm, fd), pE = mk(Y, tm, td), pDays = diff(pS, pE) + 1;
    const full = monthly ? S * K.full.monthly : S * K.full.daily;
    const unit = monthly ? S * K.unit.monthly : S * K.unit.daily;     // ποσό για κάθε 19ήμερο (Χριστούγεννα) ή 8ήμερο (Πάσχα)
    const value = d => Math.min(full, unit * d / K.unit.days);
    const name = kind === 'xmas' ? 'Δώρο Χριστουγέννων' : 'Δώρο Πάσχα';
    const eph = kind === 'easter' ? addDays(orthodoxEaster(Y), -4) : null;                       // Μεγάλη Τετάρτη
    const payDate = kind === 'easter' ? Math.min(eph, mk(Y, 4, 30)) : mk(Y, 12, 21);
    const payTxt = kind === 'easter'
      ? `Μεγάλη Τετάρτη (${dmy(eph)}) και το αργότερο έως 30/4`
      : 'έως 21 Δεκεμβρίου και το αργότερο έως 31/12';
    const ded = o.unpaid[kind] + o.efkaSick[kind];
    const empStart = Math.max(o.hired, pS);
    const refs = ['k142', 'k143', 'k144', 'k145'];
    const sec = { key: kind, title: `${name} ${Y}`, refs, notes: [], explain: [], rows: [] };
    const data = { kind, year: Y, from: iso(pS), to: iso(pE), payDate: iso(payDate), full: r2(full) };
    if (o.hired > pE) {
      sec.rows.push(['Περίοδος', `${dmy(pS)}–${dmy(pE)}`], ['Δώρο', E(0)]);
      sec.explain.push(`Το δώρο υπολογίζεται για τον χρόνο που εργάστηκες μέσα στην περίοδο ${dmy(pS)}–${dmy(pE)}. Προσλήφθηκες στις ${dmy(o.hired)}, μετά τη λήξη της, οπότε για το ${Y} δεν αναλογεί.`);
      Object.assign(sec, { tone: 'info', headline: `Προσλήφθηκες μετά τη λήξη της περιόδου (${dmy(pS)}–${dmy(pE)}), άρα δεν αναλογεί δώρο για το ${Y}.` });
      Object.assign(data, { due: 0, total: 0, state: 'none', diff: null });
      return { sec, data };
    }
    const dFullRaw = diff(empStart, pE) + 1, dFull = Math.max(0, dFullRaw - ded);
    const accEnd = Math.min(o.today, pE);
    const dAccRaw = accEnd >= empStart ? diff(empStart, accEnd) + 1 : 0, dAcc = Math.max(0, dAccRaw - ded);
    const done = o.today >= pE;
    const d = done ? dFull : dAcc;
    const due = value(d), projected = value(dFull);
    const add = o.allowanceAdd ? due * B.allowanceShare : 0;
    const total = due + add;                                                         // δεδουλευμένο έως την ημερομηνία υπολογισμού
    const projTotal = projected * (o.allowanceAdd ? 1 + B.allowanceShare : 1);       // αν συνεχίσει ως το τέλος της περιόδου
    const state = done ? 'done' : o.today < pS ? 'future' : 'running';
    const payable = state === 'done' ? total : projTotal;                            // ό,τι πρέπει να έχει πληρωθεί την ημέρα πληρωμής
    const recv = o.recv[kind];
    const comparable = recv != null && state !== 'future' && (state === 'done' || o.today >= payDate);
    const diffV = comparable ? payable - recv : null;
    const unitTxt = `${K.unit.days}ήμερο`;
    sec.explain.push(
      `Περίοδος υπολογισμού: ${dmy(pS)}–${dmy(pE)} (${pl(pDays, 'ημέρα', 'ημέρες')}). ${kind === 'xmas' ? 'Ολόκληρο το δώρο είναι ένας μηνιαίος μισθός ή 25 ημερομίσθια' : 'Ολόκληρο το δώρο είναι μισός μηνιαίος μισθός ή 15 ημερομίσθια'} (${E(full)} για σένα).`,
      `Αν δεν δούλεψες όλη την περίοδο, παίρνεις ${monthly ? `${E(unit)} (${kind === 'xmas' ? '2/25 του μισθού' : '1/15 του μισού μισθού'})` : `${N(K.unit.daily)} ${K.unit.daily === 1 ? 'ημερομίσθιο' : 'ημερομίσθια'} (${E(unit)})`} για κάθε ${unitTxt} εργασίας και ανάλογο κλάσμα για το υπόλοιπο (άρθρο 143 παρ. 3).`
    );
    if (state === 'future') {
      sec.explain.push(`Η περίοδος αρχίζει στις ${dmy(pS)}. Αν εργαστείς έως το τέλος της, θα σου αναλογούν ${E(projected)}${o.allowanceAdd ? `, και ${E(projected * B.allowanceShare)} για την αναλογία του επιδόματος αδείας` : ''}.`);
    } else {
      const raw = unit * d / K.unit.days;
      sec.explain.push(`Εργάστηκες ${pl(d, 'ημέρα', 'ημέρες')} μέσα στην περίοδο${state === 'running' ? ` (έως ${dmy(o.today)})` : ''}${ded ? ` (αφαιρέθηκαν ${N(ded)} ημέρες άδειας χωρίς αποδοχές, αδικαιολόγητης απουσίας ή ασθένειας με επίδομα ΕΦΚΑ)` : ''}: ${E(unit)} × ${N(d)}/${K.unit.days} = ${E(raw)}${raw > full + 0.005 ? `, με ανώτατο όριο ${E(full)}` : ''} → ${E(due)}.`);
      if (state === 'running') sec.explain.push(`Αν συνεχίσεις να εργάζεσαι έως ${dmy(pE)}, θα έχεις εργαστεί ${pl(dFull, 'ημέρα', 'ημέρες')} στην περίοδο και το δώρο θα είναι ${E(projected)}.`);
    }
    if (o.allowanceAdd) sec.explain.push(`Στις τακτικές αποδοχές για τα δώρα μετράει και το επίδομα αδείας (άρθρο 145 παρ. 2γ). Προστίθεται η αναλογία του, ${N(B.allowanceShare * 100)}% (το 1/24) επί του δώρου${state === 'future' ? '' : ` → ${E(add)}`}. Αν δεν θέλεις να μετρήσει, ξετσέκαρε την επιλογή στις Προχωρημένες ρυθμίσεις.`);
    sec.notes.push(
      kind === 'xmas' ? 'Υπολογίζεται με τις αποδοχές που πληρώνονται την 10η Δεκεμβρίου (άρθρο 145).' : 'Υπολογίζεται με τις αποδοχές που πληρώνονται την 15η ημέρα πριν από το Πάσχα (άρθρο 145).',
      'Δεν μετράνε οι ημέρες άδειας χωρίς αποδοχές και οι αδικαιολόγητες απουσίες. Μετράει η υποχρεωτική άδεια μητρότητας (άρθρο 143 παρ. 4). Για ασθένεια αφαιρούνται μόνο οι ημέρες που πληρώθηκες επίδομα από τον ΕΦΚΑ και το υπόλοιπο δώρο το παίρνεις από τον ΕΦΚΑ (άρθρο 144 παρ. 5).',
      'Αν είσαι εποχικός ή με σύμβαση ορισμένου χρόνου ή έργου, ισχύει άλλος τύπος: ένα ημερομίσθιο για κάθε 8 ημερομίσθια (Χριστούγεννα) και δύο για κάθε 13 (Πάσχα) (άρθρο 143 παρ. 5).',
      'Αν η συλλογική σύμβαση ή η σύμβασή σου δίνει περισσότερα, ισχύουν εκείνα.'
    );
    sec.rows.push(['Περίοδος', `${dmy(pS)}–${dmy(pE)}`]);
    if (state !== 'future') sec.rows.push([state === 'running' ? `Ημέρες εργασίας έως ${dmy(o.today)}` : 'Ημέρες εργασίας στην περίοδο', pl(d, 'ημέρα', 'ημέρες')]);
    if (state === 'done') {
      sec.rows.push(['Δώρο', E(due)]);
      if (o.allowanceAdd) sec.rows.push(['+ αναλογία επιδόματος αδείας', E(add)], ['Σύνολο', E(total)]);
    } else {
      if (state === 'running') sec.rows.push([`Δεδουλευμένο έως ${dmy(o.today)}`, E(total)]);
      sec.rows.push([`Αν εργαστείς έως ${dmy(pE)}`, E(projTotal)]);
    }
    sec.rows.push(['Καταβάλλεται', payTxt]);
    if (recv != null) sec.rows.push(['Έχεις πάρει', E(recv)]);
    if (comparable) sec.rows.push([diffV > 0.005 ? 'Σου οφείλονται' : 'Διαφορά', E(diffV)]);
    if (state === 'future') { sec.tone = 'info'; sec.headline = `Η περίοδος του ${name.toLowerCase()} αρχίζει στις ${dmy(pS)}. Αν εργαστείς έως το τέλος της, θα σου αναλογούν ${E(projTotal)}.`; }
    else if (diffV != null && diffV > 1) { sec.tone = 'due'; sec.headline = `Σου αναλογούν ${E(payable)}, έχεις πάρει ${E(recv)}: σου οφείλονται ${E(diffV)}.`; }
    else if (diffV != null) { sec.tone = 'ok'; sec.headline = `Σου αναλογούν ${E(payable)} και τα έχεις πάρει.`; }
    else if (state === 'done') { sec.tone = 'info'; sec.headline = `Σου αναλογούν ${E(total)} (πληρώνεται ${payTxt}).`; }
    else { sec.tone = 'info'; sec.headline = `Αν εργαστείς έως ${dmy(pE)}, σου αναλογούν ${E(projTotal)} (πληρώνεται ${payTxt}). Έως σήμερα έχεις δεδουλέψει ${E(total)}.`; }
    Object.assign(data, { due: r2(due), add: r2(add), total: r2(total), projected: r2(projected), projTotal: r2(projTotal), payable: r2(payable), days: d, state, recv, diff: diffV == null ? null : r2(diffV) });
    return { sec, data };
  }

  // ---------- ασθένεια
  function sickSec(o, R) {
    const Kc = R.sick, S = o.amount, rate = o.pay === 'monthly' ? S / Kc.dayDivisor : S;
    const sv = span(o.hired, o.today);
    const wait = Math.min(o.sickDays, Kc.waitDays), waitPay = wait * rate * Kc.waitPayFraction;
    const fromFund = Math.max(0, o.sickDays - Kc.waitDays);
    const afterYear = addYears(o.hired, 1) <= o.today;
    const limit = (afterYear ? 1 : 0.5) * Kc.topUpMonthDays;
    const topDays = Math.max(0, Math.min(fromFund, limit - wait));
    const top = o.efkaDaily != null && fromFund > 0 ? Math.max(0, rate - o.efkaDaily) * topDays : null;
    const yrs = sv.y + (sv.m || sv.d ? 0.0001 : 0);                       // «μέχρι 4 έτη» = ως τα 4 συμπληρωμένα
    const shortRow = Kc.short.find(r => r.upToYears == null || yrs <= r.upToYears);
    const rows = [];
    if (o.sickDays > 0) {
      rows.push([`Ημέρες 1–${Kc.waitDays} (αναμονή)`, `${pl(wait, 'ημέρα', 'ημέρες')}: ο εργοδότης πληρώνει το μισό της ημερήσιας αποδοχής = ${E(waitPay)}`]);
      if (fromFund > 0) rows.push([`Από την ${Kc.waitDays + 1}η ημέρα`, `${pl(fromFund, 'ημέρα', 'ημέρες')}: επίδομα ασθένειας από τον ΕΦΚΑ${o.efkaDaily != null ? `, ${E(o.efkaDaily)} την ημέρα = ${E(o.efkaDaily * fromFund)}` : ''}`]);
      if (top != null) rows.push(['Διαφορά αποδοχών που οφείλει ο εργοδότης (άρθρο 10)', `${E(top)} (για ${pl(topDays, 'ημέρα', 'ημέρες')})`]);
    }
    rows.push(['Ασθένεια «βραχείας διάρκειας» (άρθρο 349)', `έως ${pl(shortRow.months, 'μήνας', 'μήνες')} με την υπηρεσία σου`]);
    const ex = [
      `Ημερήσια αποδοχή: ${o.pay === 'monthly' ? `${E(S)} ÷ ${Kc.dayDivisor} = ${E(rate)}` : E(rate)}.`,
      `Για τις πρώτες ${Kc.waitDays} ημέρες ασθένειας ο ΕΦΚΑ δεν πληρώνει επίδομα και ο εργοδότης πληρώνει το μισό της ημερήσιας αποδοχής. Από την ${Kc.waitDays + 1}η ημέρα πληρώνει ο ΕΦΚΑ το 50% της ημερήσιας ασφαλιστικής αποδοχής της κλάσης σου (+10% για κάθε προστατευόμενο μέλος, έως 70%).`
    ];
    if (top != null) ex.push(`Ο εργοδότης πρέπει να πληρώσει τη διαφορά ανάμεσα στις αποδοχές σου και στο επίδομα του ΕΦΚΑ για έως ${afterYear ? 'έναν μήνα' : 'μισό μήνα (πρώτο έτος)'} (${N(limit)} ημέρες, με τις ${Kc.waitDays} πρώτες) (άρθρα 10–11 του Κώδικα, που αντιστοιχούν στα άρθρα 657–658 του Αστικού Κώδικα): (${E(rate)} − ${E(o.efkaDaily)}) × ${N(topDays)} ημέρες = ${E(top)}.`);
    const notes = [
      'Για επίδομα από τον ΕΦΚΑ χρειάζεσαι ιατρική γνωμάτευση και 120 ημέρες ασφάλισης στο προηγούμενο ημερολογιακό έτος ή στους 15 τελευταίους μήνες.',
      'Αν λείψεις για ασθένεια βραχείας διάρκειας, ο εργοδότης δεν μπορεί να το θεωρήσει παραίτηση (άρθρο 349): έως 1 μήνας για υπηρεσία έως 4 έτη, 3 μήνες για 4–10 έτη, 4 μήνες για 10–15 έτη και 6 μήνες για πάνω από 15 έτη.',
      'Οι ημέρες ασθένειας δεν αφαιρούνται από την κανονική άδεια (άρθρο 221 παρ. 3)· για τα δώρα αφαιρούνται μόνο οι ημέρες που έλαβες επίδομα από τον ΕΦΚΑ.'
    ];
    const sec = {
      key: 'sick', title: 'Ασθένεια (αναρρωτική)', tone: 'info',
      headline: o.sickDays > 0 ? `${pl(o.sickDays, 'ημέρα ασθένειας', 'ημέρες ασθένειας')}: ο εργοδότης οφείλει ${E(waitPay)} για τις πρώτες ${pl(wait, 'ημέρα', 'ημέρες')}.` : 'Δεν έβαλες ημέρες ασθένειας. Δες τι ισχύει.',
      rows, explain: ex, notes, refs: ['k10', 'k11', 'k349']
    };
    return { sec, data: { days: o.sickDays, wait, waitPay: r2(waitPay), fromFund, top: top == null ? null : r2(top), shortMonths: shortRow.months, rate: r2(rate) } };
  }

  // ---------- κατώτατος μισθός (και τριετίες)
  function minSec(o, R) {
    const mw = minAt(R, o.today), tr = R.minWage.triennia, monthly = o.pay === 'monthly';
    const sec = { key: 'minwage', title: 'Κατώτατος μισθός', refs: ['k141', 'k141a', 'k402'], notes: [], explain: [], rows: [] };
    if (!mw) {
      Object.assign(sec, { tone: 'info', headline: `Δεν έχω τον κατώτατο μισθό για την ${dmy(o.today)} (ο πίνακας αρχίζει από ${dmy(parse(R.minWage.table[0].from))}).` });
      return { sec, data: { known: false } };
    }
    const T3 = tr[monthly ? 'employee' : 'worker'];
    let yrs, auto = false;
    if (o.trienYears != null) yrs = o.trienYears;
    else { const from = Math.max(o.hired, parse(tr.countFrom)); yrs = from <= o.today ? span(from, o.today).y : 0; auto = true; }
    const nTri = Math.min(T3.max, Math.floor(yrs / 3));
    const base = monthly ? mw.monthly : mw.daily;
    const min = base * (1 + T3.pct * nTri);
    const gap = min - o.amount;
    sec.explain.push(
      `Από ${dmy(parse(mw.from))} ο νομοθετημένος κατώτατος ${monthly ? 'μισθός είναι ' + E(mw.monthly) + ' (υπάλληλοι)' : 'ημερομίσθιο είναι ' + E(mw.daily) + ' (εργατοτεχνίτες)'}, ${R.minWage.source}.`,
      nTri > 0
        ? `Τριετίες: ${N(yrs)} έτη προϋπηρεσίας${auto ? ' (από τη στιγμή που προσλήφθηκες, μετρώντας από 1/1/2024)' : ''} = ${nTri} ${nTri === 1 ? 'τριετία' : 'τριετίες'} × ${N(T3.pct * 100)}% (έως ${T3.max}) → κατώτατο με τριετίες ${E(min)}.`
        : `Δεν συμπληρώνεις ακόμη τριετία προϋπηρεσίας (μετράει ο χρόνος από 1/1/2024 και πριν από 14/2/2012), άρα ισχύει το βασικό ποσό.`
    );
    sec.notes.push(
      'Ισχύει για πλήρη απασχόληση· σε μερική απασχόληση το κατώτατο υπολογίζεται αναλογικά.',
      `Οι τριετίες (άρθρο 402 παρ. 5–10) αφορούν όσους αμείβονται με τον κατώτατο: ${monthly ? '10% για κάθε τριετία έως 3 τριετίες (30%)' : '5% για κάθε τριετία έως 6 τριετίες (30%)'}. Από 1/1/2027 αναστέλλονται αυτόματα αν η ανεργία (μέσος όρος τεσσάρων τριμήνων) ξεπεράσει το 10%.`,
      'Ο κατώτατος αναπροσαρμόζεται κάθε χρόνο από 1η Απριλίου με υπουργική απόφαση (Β΄ ΦΕΚ), που δεν υπάρχει στη βάση αυτής της σελίδας.'
    );
    sec.rows.push(['Νόμιμο κατώτατο (πλήρης απασχόληση)', E(base) + (nTri ? ` + ${nTri} τριετ. = ${E(min)}` : '')], [monthly ? 'Ο μισθός σου' : 'Το ημερομίσθιό σου', E(o.amount)]);
    if (gap > 0.005) { sec.rows.push(['Διαφορά', `−${E(gap)}`]); sec.tone = 'due'; sec.headline = `${monthly ? 'Ο μισθός σου' : 'Το ημερομίσθιό σου'} είναι ${E(gap)} κάτω από το νόμιμο κατώτατο (αν δουλεύεις πλήρες ωράριο).`; }
    else { sec.tone = 'ok'; sec.headline = `${monthly ? 'Ο μισθός σου' : 'Το ημερομίσθιό σου'} είναι πάνω από το νόμιμο κατώτατο (${E(min)}).`; }
    return { sec, data: { known: true, base, nTri, min: r2(min), gap: r2(gap), from: mw.from } };
  }

  // ---------- αν λήξει η σύμβαση σήμερα
  function termSec(o, R, leave, allow, ea, xm) {
    const Sv = R.severance, S = o.amount, monthly = o.pay === 'monthly', T = o.today, Y = ymd(T)[0], hy = ymd(o.hired)[0];
    const sv = span(o.hired, T), yrs = sv.y;
    const rate = dayRate(o, R);
    const sec = { key: 'term', title: 'Αν λήξει η σύμβαση σήμερα', refs: ['k331', 'k333', 'k334', 'k336', 'k338', 'k226'], notes: [], explain: [], rows: [] };
    const data = { years: yrs };
    // δεδουλευμένα που οφείλονται σε κάθε περίπτωση (και σε παραίτηση)
    const A = R.leave.allowance, dY = yearDays(Y);
    const alFor = days => (monthly ? Math.min(S * A.capFraction, days * S / A.monthlyDivisor) : Math.min(A.capDailyWages, days) * S);
    let accrued, unusedDays, alOwed, leaveTxt;
    if (yrs < 1) {
      // άρθρο 226 παρ. 3: λύση πριν συμπληρωθεί δωδεκάμηνο → 2 ημερομίσθια για κάθε μήνα απασχόλησης
      const s1 = span(o.hired, addDays(T, 1)), months = s1.y * 12 + s1.m + s1.d / 30;
      accrued = 2 * months;
      unusedDays = Math.max(0, accrued - o.leaveTaken);
      alOwed = Math.max(0, alFor(unusedDays) - (o.recv.allowance || 0));
      leaveTxt = `Επειδή η σχέση λύνεται πριν συμπληρώσεις 12 μήνες, η άδεια είναι 2 ημερομίσθια για κάθε μήνα εργασίας (άρθρο 226 παρ. 3): ${N(months)} μήνες × 2 = ${N(accrued)} ημέρες${o.leaveTaken ? `, μείον ${N(o.leaveTaken)} που πήρες` : ''} → ${N(unusedDays)} × ${E(rate)} = ${E(unusedDays * rate)}.`;
    } else {
      accrued = rnd(leave.ent * (diff(mk(Y, 1, 1), T) + 1) / dY);
      unusedDays = Math.max(0, accrued + o.carried - o.leaveTaken);
      const recvAl = o.recv.allowance != null ? o.recv.allowance : alFor(Math.min(o.leaveTaken, accrued));
      alOwed = Math.max(0, alFor(accrued) - recvAl);
      leaveTxt = `Άδεια του ${Y} μέχρι σήμερα: ${leave.ent} ημέρες × ${N(diff(mk(Y, 1, 1), T) + 1)}/${dY} ημέρες του έτους = ${N(accrued)}${o.carried ? `, συν ${N(o.carried)} από προηγούμενα έτη` : ''}, μείον ${N(o.leaveTaken)} που πήρες → ${N(unusedDays)} ημέρες × ${E(rate)} = ${E(unusedDays * rate)} (άρθρο 226 παρ. 4).${o.recv.allowance == null && o.leaveTaken ? ' Το επίδομα αδείας των ημερών που έχεις πάρει θεωρείται πληρωμένο.' : ''}`;
    }
    const unusedPay = unusedDays * rate;
    const cur = (T >= mk(Y, 5, 1)) ? xm : ea;                               // η περίοδος δώρου μέσα στην οποία βρίσκεται η ημερομηνία
    const curDue = cur.data.state === 'none' ? 0 : (cur.data.state === 'future' ? 0 : cur.data.total);
    const curOwed = Math.max(0, curDue - (cur.data.recv == null ? 0 : cur.data.recv));
    const other = cur === xm ? ea : xm;
    const otherOwed = other.data.diff != null && other.data.diff > 0 ? other.data.diff : 0;
    const accrual = unusedPay + alOwed + curOwed + otherOwed;
    sec.explain.push(
      `Υπηρεσία στον εργοδότη: ${svText(sv)}.`,
      `Ημερήσια αποδοχή για τα δεδουλευμένα: ${monthly ? `${E(S)} ÷ ${R.bonus.monthlyDivisor} = ${E(rate)}` : E(rate)}.`,
      leaveTxt
    );
    sec.rows.push(['Υπηρεσία', svText(sv)]);
    if (yrs < 1) {
      sec.explain.push('Στους πρώτους 12 μήνες η σύμβαση αορίστου χρόνου λύνεται χωρίς προειδοποίηση και χωρίς αποζημίωση απόλυσης, εκτός αν συμφωνήθηκε άλλο (άρθρο 336).');
      Object.assign(data, { notice: 0, sevNo: 0, sevWith: 0, extra: 0, accrual: r2(accrual), total: r2(accrual) });
      sec.rows.push(['Αποζημίωση απόλυσης', 'δεν οφείλεται (πρώτοι 12 μήνες)']);
    } else {
      const noticeRow = pick(Sv.notice, yrs), tbl = pick(Sv.table, yrs);
      const mw = minAt(R, T);
      const monthlyBase = monthly ? S : S * Sv.dailyMonthDays;
      const cap = mw ? Sv.baseCapDays * mw.daily * Sv.baseCapMonthDays : null;
      const bse = cap != null ? Math.min(monthlyBase, cap) : monthlyBase;
      const reg = tbl.months * bse;
      // πρόσθετη αποζημίωση για όσους είχαν πάνω από 17 έτη στον ίδιο εργοδότη στις 12/11/2012
      let extraMonths = 0, extra = 0;
      const d12 = parse(Sv.extra2012.date);
      if (o.hired <= d12) {
        const y12 = span(o.hired, d12).y;
        if (y12 >= Sv.extra2012.fromYears) { extraMonths = Math.min(Sv.extra2012.maxMonths, y12 - Sv.extra2012.fromYears + 1); extra = extraMonths * Math.min(monthlyBase, Sv.extra2012.payCap); }
      }
      const noNotice = reg + extra, withNotice = noNotice * Sv.withNoticeFraction;
      sec.explain.push(
        `Βάση υπολογισμού: ${monthly ? 'τακτικές αποδοχές τελευταίου μήνα' : `${Sv.dailyMonthDays} ημερομίσθια (άρθρο 338 παρ. 3) = ${E(monthlyBase)}`}${cap != null && monthlyBase > cap ? `, με ανώτατο όριο ${E(cap)} (οκταπλάσιο του κατώτατου ημερομισθίου × 30)` : ''}: ${E(bse)}.`,
        `Με ${pl(yrs, 'συμπληρωμένο έτος', 'συμπληρωμένα έτη')} αποζημίωση χωρίς προειδοποίηση είναι ${pl(tbl.months, 'μήνας', 'μήνες')} αποδοχών: ${tbl.months} × ${E(bse)} = ${E(reg)} (άρθρο 333).`
      );
      if (extra) sec.explain.push(`Επειδή είχες ${span(o.hired, d12).y} έτη υπηρεσίας στις 12/11/2012, οφείλεται και πρόσθετη αποζημίωση ${pl(extraMonths, 'μήνα', 'μηνών')} (με ανώτατο όριο αποδοχών ${E(Sv.extra2012.payCap)}) = ${E(extra)} (άρθρο 333 παρ. 3).`);
      sec.rows.push(['Προειδοποίηση που πρέπει να δοθεί', pl(noticeRow.months, 'μήνας', 'μήνες')], ['Αποζημίωση χωρίς προειδοποίηση', E(noNotice)], [`Αποζημίωση με προειδοποίηση (το μισό)`, E(withNotice)]);
      Object.assign(data, { notice: noticeRow.months, sevNo: r2(noNotice), sevWith: r2(withNotice), extra: r2(extra), months: tbl.months, base: r2(bse) });
      data.accrual = r2(accrual); data.total = r2(noNotice + accrual);
    }
    sec.rows.push(['Άδεια που δεν έχεις πάρει', E(unusedPay) + ` (${pl(unusedDays, 'ημέρα', 'ημέρες')})`]);
    if (alOwed > 0.005) sec.rows.push(['Επίδομα αδείας που απομένει', E(alOwed)]);
    if (curOwed > 0.005) sec.rows.push([`Δώρο ${cur === xm ? 'Χριστουγέννων' : 'Πάσχα'} δεδουλευμένο`, E(curOwed)]);
    if (otherOwed > 0.005) sec.rows.push([`Διαφορά δώρου ${other === xm ? 'Χριστουγέννων' : 'Πάσχα'} που ήδη οφείλεται`, E(otherOwed)]);
    sec.rows.push(['Σύνολο δεδουλευμένων', E(accrual)]);
    if (yrs >= 1) sec.rows.push(['Σύνολο αν απολυθείς χωρίς προειδοποίηση', E(data.total)]);
    sec.notes.push(
      'Οι υπολογισμοί αφορούν σύμβαση αορίστου χρόνου και απόλυση από τον εργοδότη. Αν παραιτηθείς, δεν δικαιούσαι αποζημίωση απόλυσης, αλλά παίρνεις τα δεδουλευμένα (άδεια, επίδομα αδείας, δώρα).',
      'Ο μισθός των ημερών που δούλεψες τον τρέχοντα μήνα πληρώνεται επιπλέον. Ποσά πάνω από όσα υπολογίζονται εδώ μπορεί να οφείλονται αν έχουν συμφωνηθεί με σύμβαση ή έθιμο.',
      'Σε ΔΕΚΟ, τράπεζες, δημόσιο τομέα και ειδικές περιπτώσεις (συνταξιοδότηση) ισχύουν ειδικά όρια και ποσοστά (άρθρα 335, 337, 339).',
      'Η απόλυση πρέπει να γίνει γραπτά και με καταβολή της αποζημίωσης· ειδικές κατηγορίες (εγκυμοσύνη, γονική άδεια, συνδικαλιστές) προστατεύονται από την απόλυση.'
    );
    sec.tone = 'info';
    sec.headline = yrs < 1 ? `Έχεις ${svText(sv)} υπηρεσία: δεν οφείλεται αποζημίωση απόλυσης. Σου οφείλονται τα δεδουλευμένα: ${E(accrual)}.` :
      `Αποζημίωση ${E(data.sevNo)} (χωρίς προειδοποίηση) ή ${E(data.sevWith)} με προειδοποίηση ${data.notice} ${data.notice === 1 ? 'μήνα' : 'μηνών'}, και ${E(accrual)} δεδουλευμένα.`;
    return { sec, data };
  }

  function surchargeSec(R) {
    return {
      key: 'surcharges', title: 'Προσαυξήσεις αμοιβής', tone: 'info', headline: 'Πόσο πρέπει να πληρώνονται οι ώρες εκτός κανονικού ωραρίου.',
      rows: R.surcharges.map(s => [s.label, s.value]),
      explain: ['Οι προσαυξήσεις υπολογίζονται πάνω στο ωρομίσθιο (ή, για Κυριακές, νυχτερινά και αργίες, στις νόμιμες αποδοχές).'],
      notes: ['Το νόμιμο ωράριο είναι έως 8 ώρες την ημέρα και 40 την εβδομάδα. Η νόμιμη υπερωρία πληρώνεται με +40% για έως 4 ώρες την ημέρα (πριν από το ν. 5239/2025 ήταν 3) και έως 150 ώρες τον χρόνο.'],
      refs: [...new Set(R.surcharges.flatMap(s => s.refs))]
    };
  }

  // ---------- όλα μαζί
  function calc(inp, R, todayIso) {
    const o = normalize(inp || {}, todayIso);
    if (o.errors.length) return { ok: false, errors: o.errors };
    const sv = span(o.hired, o.today);
    const leave = leaveSec(o, R), allow = allowanceSec(o, R, leave.data), ea = bonusSec(o, R, 'easter'), xm = bonusSec(o, R, 'xmas');
    const sick = sickSec(o, R), mw = minSec(o, R), term = termSec(o, R, leave.data, allow.data, ea, xm);
    const sections = [leave.sec, allow.sec, ea.sec, xm.sec, sick.sec, mw.sec, term.sec, surchargeSec(R)];
    for (const s of sections) s.src = (SRC_FOR[s.key] || []).map(i => R.sources[i]).filter(Boolean);
    const summary = [];
    for (const s of sections) if (s.tone === 'due') summary.push({ key: s.key, tone: 'due', text: `${s.title}: ${s.headline}` });
    summary.push({ key: 'leave', tone: 'info', text: leave.sec.headline });
    if (ea.data.state !== 'none' && ea.sec.tone !== 'due') summary.push({ key: 'easter', tone: ea.sec.tone, text: `${ea.sec.title}: ${ea.sec.headline}` });
    if (xm.data.state !== 'none' && xm.sec.tone !== 'due') summary.push({ key: 'xmas', tone: xm.sec.tone, text: `${xm.sec.title}: ${xm.sec.headline}` });
    return {
      ok: true, errors: [], warnings: o.warnings, today: iso(o.today),
      service: { y: sv.y, m: sv.m, d: sv.d, total: sv.total, text: svText(sv) },
      sections, summary,
      data: { leave: leave.data, allowance: allow.data, easter: ea.data, xmas: xm.data, sick: sick.data, minwage: mw.data, term: term.data }
    };
  }

  // ---------- πόσο φρέσκοι είναι οι κανόνες (χωρίς δίκτυο: από τις ημερομηνίες τους)
  function health(R, todayIso) {
    const T = parse(todayIso), out = [];
    if (T == null) return out;
    const last = R.minWage.table[R.minWage.table.length - 1], lf = parse(last.from);
    const nextApril = mk(ymd(lf)[0] + 1, 4, 1);
    if (T >= nextApril) out.push({ kind: 'minwage', text: `Ο κατώτατος μισθός αναπροσαρμόζεται κάθε 1η Απριλίου. Ο πίνακας εδώ φτάνει ως ${dmy(lf)} (${E(last.monthly)}), οπότε μπορεί να υπάρχει νεότερος.` });
    const age = diff(parse(R.verified), T);
    if (age > R.staleAfterDays) out.push({ kind: 'age', text: `Οι κανόνες ελέγχθηκαν τελευταία φορά στις ${dmy(parse(R.verified))} (πριν από ${age} ημέρες).` });
    return out;
  }

  return { calc, health, parse, iso, dmy, span, addYears, orthodoxEaster, rnd, pick, minAt, normalize, N, E };   // N και E: αριθμός και ποσό στα ελληνικά
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RIGHTS;
