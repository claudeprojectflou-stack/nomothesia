// contract.js — Έλεγχος σύμβασης εργασίας: καθαρή λογική, χωρίς DOM, δοκιμάζεται με node.
// Παίρνει το κείμενο μιας σύμβασης, βρίσκει στοιχεία και όρους και τα συγκρίνει με τους
// κανόνες του rules/symvaseis.json. Τίποτα δεν στέλνεται πουθενά και τίποτα δεν αποθηκεύεται.
const CONTRACT = (function () {
  'use strict';

  /* ---------- κανονικοποίηση με χάρτη θέσεων ---------- */
  // Μικρά γράμματα, χωρίς τόνους, σ στη θέση του ς. Κάθε χαρακτήρας του αποτελέσματος
  // θυμάται πού βρισκόταν στο αρχικό κείμενο, ώστε το εύρημα να δείχνει το αρχικό κείμενο.
  const MARKS = /\p{M}/gu;
  const NC = Object.create(null);
  function normChar(ch) {
    let n = NC[ch];
    if (n === undefined) {
      const cp = ch.codePointAt(0);
      if (cp === 0xAD || (cp >= 0x200B && cp <= 0x200D) || cp === 0xFEFF) n = '';
      else n = ch.normalize('NFD').replace(MARKS, '').toLowerCase().replace(/ς/g, 'σ');
      NC[ch] = n;
    }
    return n;
  }
  function normMap(s) {
    const map = [];
    const parts = [];
    for (let i = 0; i < s.length;) {
      const ch = String.fromCodePoint(s.codePointAt(i));
      const n = normChar(ch);
      for (let k = 0; k < n.length; k++) map.push(i);
      parts.push(n);
      i += ch.length;
    }
    map.push(s.length);
    return { norm: parts.join(''), map: map };
  }
  let LAST = null;
  function prep(text) {
    text = String(text == null ? '' : text);
    if (LAST && LAST.text === text) return LAST;
    const nm = normMap(text);
    LAST = { text: text, norm: nm.norm, map: nm.map };
    return LAST;
  }
  function clear() { LAST = null; }

  /* ---------- όρια πρότασης και απόσπασμα για την ένδειξη ---------- */
  const ABBR = /^(?:αρ|παρ|σελ|περ|βλ|π\.χ|κ\.λπ|κ\.ο\.κ|δηλ|τηλ|υπ|εδ|κεφ|αρθρ|ν|π\.δ|κυα|χλμ)$/;
  function shortTok(norm, p) {
    let q = p;
    while (q > 0 && !/\s/.test(norm[q - 1])) q--;
    const tok = norm.slice(q, p);
    return tok.length <= 2 || /^\d+$/.test(tok) || ABBR.test(tok);
  }
  function isEnd(norm, k) {
    const c = norm[k];
    if (c === '\n') return true;
    if (c !== '.' && c !== ';' && c !== '·' && c !== '!' && c !== '?') return false;
    if (k + 1 < norm.length && !/\s/.test(norm[k + 1])) return false;
    return c !== '.' || !shortTok(norm, k);
  }
  function clauseBounds(norm, a, b) {
    let s = a;
    while (s > 0 && a - s < 170 && !isEnd(norm, s - 1)) s--;
    const cutL = s > 0 && !isEnd(norm, s - 1);
    if (cutL) while (s < a && !/\s/.test(norm[s - 1])) s++;
    let e = b;
    while (e < norm.length && e - b < 230 && !isEnd(norm, e)) e++;
    const cutR = e < norm.length && !isEnd(norm, e);
    if (cutR) while (e > b && !/\s/.test(norm[e])) e--;
    else if (e < norm.length && norm[e] !== '\n') e++;
    return { s: s, e: e, cutL: cutL, cutR: cutR };
  }
  function clauseText(P, a, b) {
    const c = clauseBounds(P.norm, a, b);
    return P.norm.slice(c.s, c.e);
  }
  // Το απόσπασμα επιστρέφεται ως τρία κομμάτια ακατέργαστου κειμένου: πριν, ένδειξη, μετά.
  // Η οθόνη τα περνά από escape και τονίζει μόνο το μεσαίο.
  const WCH = /[α-ωa-z0-9]/;
  function snippet(P, a, b) {
    while (a > 0 && a < P.norm.length && WCH.test(P.norm[a - 1]) && WCH.test(P.norm[a])) a--;
    while (b > 0 && b < P.norm.length && WCH.test(P.norm[b]) && WCH.test(P.norm[b - 1])) b++;
    const c = clauseBounds(P.norm, a, b);
    const m = P.map, t = P.text;
    let pre = t.slice(m[c.s], m[a]).replace(/\s+/g, ' ').replace(/^\s+/, '');
    const hit = t.slice(m[a], m[b]).replace(/\s+/g, ' ');
    let post = t.slice(m[b], m[c.e]).replace(/\s+/g, ' ').replace(/\s+$/, '');
    if (c.cutL) pre = '…' + pre;
    if (c.cutR) post = post + '…';
    return { pre: pre, hit: hit, post: post };
  }

  /* ---------- αναζήτηση ---------- */
  function first(P, rx) {
    rx.lastIndex = 0;
    const m = rx.exec(P.norm);
    return m ? { a: m.index, b: m.index + m[0].length, m: m } : null;
  }
  function earliest(P, list) {
    let best = null;
    for (let i = 0; i < list.length; i++) {
      const r = first(P, list[i]);
      if (r && (!best || r.a < best.a)) best = r;
    }
    return best;
  }
  function all(P, rx) {
    const out = [];
    rx.lastIndex = 0;
    let m;
    while ((m = rx.exec(P.norm))) {
      out.push({ a: m.index, b: m.index + m[0].length, m: m });
      if (m[0].length === 0) rx.lastIndex++;
      if (out.length > 200) break;
    }
    return out;
  }
  const NEG = /(?:^|[\s,(])(?:δεν|μη|μην|ουτε|χωρισ|ανευ|απαγορευεται|απαγορευονται)(?=[\s,.)]|$)/;
  // όπως το NEG, αλλά χωρίς το «χωρίς» και το «άνευ», που είναι μέρος των όρων που ψάχνουμε
  const NEG2 = /(?:^|[\s,(])(?:δεν|μη|μην|ουτε|απαγορευεται|απαγορευονται)(?=[\s,.)]|$)/;
  function negBefore(P, a, n) {
    const c = clauseBounds(P.norm, a, a);
    return NEG.test(P.norm.slice(Math.max(c.s, a - (n || 60)), a));
  }

  /* ---------- αριθμοί: λέξεις και ψηφία ---------- */
  const UNITS = Object.assign(Object.create(null), { ενα: 1, ενοσ: 1, μια: 1, μιασ: 1, δυο: 2, τρια: 3, τρεισ: 3, τριων: 3, τεσσερα: 4, τεσσερισ: 4, τεσσαρισ: 4, τεσσαρων: 4, τεσσερων: 4, πεντε: 5, εξι: 6, επτα: 7, εφτα: 7, οκτω: 8, εννεα: 9, εννια: 9 });
  const TENS = Object.assign(Object.create(null), { δεκα: 10, ενδεκα: 11, δωδεκα: 12, εικοσι: 20, τριαντα: 30, σαραντα: 40, πενηντα: 50, εξηντα: 60, εβδομηντα: 70, ογδοντα: 80, ενενηντα: 90 });
  const byLen = function (o) { return Object.keys(o).sort(function (x, y) { return y.length - x.length; }).join('|'); };
  // Πρότυπο για αριθμό μέσα σε κανονική έκφραση: ψηφία, λέξη, ή λέξη με ψηφία σε παρένθεση.
  const NUMSRC = '(\\d{1,3}(?:[.,]\\d{1,2})?(?:\\s*\\(\\s*\\d{1,3}\\s*\\))?|(?:' + byLen(TENS) + ')(?:\\s*(?:' + byLen(UNITS) + '))?(?:\\s*\\(\\s*\\d{1,3}\\s*\\))?|(?:' + byLen(UNITS) + ')(?:\\s*\\(\\s*\\d{1,3}\\s*\\))?)';
  function wordNum(s) {
    const w = s.trim().split(/\s+/);
    let total = 0;
    for (let i = 0; i < w.length; i++) {
      const x = w[i];
      if (x in TENS) { total += TENS[x]; continue; }
      if (x in UNITS) { total += UNITS[x]; continue; }
      let ok = false;
      for (const k in TENS) {
        if (x.indexOf(k) === 0 && (x.slice(k.length) in UNITS)) { total += TENS[k] + UNITS[x.slice(k.length)]; ok = true; break; }
      }
      if (!ok) return null;
    }
    return w[0] === '' ? null : total;
  }
  function numVal(s) {
    s = String(s).trim();
    let m = /\(\s*(\d{1,3}(?:[.,]\d+)?)\s*\)/.exec(s);
    if (m) return parseFloat(m[1].replace(',', '.'));
    m = /^(\d{1,3}(?:[.,]\d{1,2})?)$/.exec(s);
    if (m) return parseFloat(m[1].replace(',', '.'));
    return wordNum(s.replace(/\(.*$/, ''));
  }
  function parseMoney(s) {
    s = String(s).replace(/\s+/g, '').replace(/[.,]+$/, '');
    if (!/^\d[\d.,]*$/.test(s)) return NaN;
    const hasDot = s.indexOf('.') >= 0, hasCom = s.indexOf(',') >= 0;
    if (hasDot && hasCom) {
      const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
      const th = dec === '.' ? ',' : '.';
      return parseFloat(s.split(th).join('').replace(dec, '.'));
    }
    if (hasDot || hasCom) {
      const parts = s.split(hasDot ? '.' : ',');
      if (parts.length > 2) return parseFloat(parts.join(''));
      if (parts[1].length === 3 && parts[0].length <= 3) return parseFloat(parts.join(''));
      return parseFloat(parts[0] + '.' + parts[1]);
    }
    return parseFloat(s);
  }
  function fmtNum(x, dec) {
    const p = Number(x).toFixed(dec).split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return p.join(',');
  }
  function fmtMoney(x) { return fmtNum(x, 2) + ' €'; }
  function fmtMonths(m) {
    if (m < 1) return Math.round(m * 30) + ' ημερών';
    const r = Math.round(m * 10) / 10;
    return (r === 1 ? '1 μηνός' : fmtNum(r, r % 1 ? 1 : 0) + ' μηνών');
  }

  /* ---------- ημερομηνίες ---------- */
  const MONTHS = ['ιανουαρ', 'φεβρουαρ', 'μαρτ', 'απριλ', 'μαι', 'ιουν', 'ιουλ', 'αυγουστ', 'σεπτεμβρ', 'οκτωβρ', 'νοεμβρ', 'δεκεμβρ'];
  const DATE_RE = new RegExp('(\\d{1,2})\\s*[/.\\-]\\s*(\\d{1,2})\\s*[/.\\-]\\s*(\\d{4}|\\d{2})(?!\\d)|(\\d{1,2})\\s*(?:η|ησ|ο|ου)?\\s+(' + MONTHS.join('|') + ')[α-ω]*\\.?\\s*(\\d{4})', 'g');
  function mkDate(d, m, y) {
    d = +d; m = +m; y = +y;
    if (y < 100) y += 2000;
    if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const t = new Date(Date.UTC(y, m - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
    return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }
  function scanDates(P) {
    const out = [];
    DATE_RE.lastIndex = 0;
    let m;
    while ((m = DATE_RE.exec(P.norm))) {
      const v = m[1] ? mkDate(m[1], m[2], m[3]) : mkDate(m[4], MONTHS.indexOf(m[5]) + 1, m[6]);
      if (v) out.push({ a: m.index, b: m.index + m[0].length, iso: v });
      if (out.length > 60) break;
    }
    return out;
  }
  function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }
  function monthsBetween(a, b) {
    if (!a || !b) return null;
    const d = daysBetween(a, b);
    return d < 0 ? null : Math.round((d + 1) / 30.4375 * 10) / 10;
  }
  function fill(tpl, vars) {
    return String(tpl).replace(/\{(\w+)\}/g, function (_, k) {
      if (!Object.prototype.hasOwnProperty.call(vars, k)) throw new Error('Λείπει η τιμή {' + k + '}');
      return String(vars[k]);
    });
  }

  /* ---------- τα στοιχεία της σύμβασης (το «μοντέλο» που συμπληρώνει και διορθώνει ο χρήστης) ---------- */
  function emptyFacts() {
    return {
      kind: '', sector: 'private', workTime: '',
      telework: false, platform: false, agency: false, apprentice: false, intern: false, service: false, seasonal: false,
      payType: '', payAmount: null, payBasis: '',
      weeklyHours: null, dailyHours: null, daysPerWeek: null,
      start: '', end: '', termMonths: null,
      probationMonths: null, probationMention: false, leaveDays: null,
      succN: null, succMonths: null, succObjective: false, succClose: false,
      svcPersonal: false, svcExclusive: false, svcMonths: null,
      crit: [false, false, false, false, false, false, false],
      appAge: null, appMonths: null, epaMonths: null, epaGap: false
    };
  }

  /* ---------- μοτίβα εύρεσης στοιχείων (κανονικοποιημένη μορφή) ---------- */
  const RX = {
    fixed: [/ορισμενου\s+χρονου/g, /ορισμενησ\s+διαρκειασ/g],
    indef: [/αοριστου\s+χρονου/g, /αοριστησ\s+διαρκειασ/g],
    pub: /(?:ιδοχ|ιδαχ|δημοσιου\s+τομεα|δημοσιασ\s+υπηρεσιασ|δημοσιου\s+φορεα|νομικου\s+προσωπου\s+δημοσιου\s+δικαιου|οργανισμου\s+τοπικησ\s+αυτοδιοικησησ)/g,
    rotation: /εκ\s+περιτροπησ/g,
    variable: [/μεταβλητ[α-ω]*\s+ωραριο/g, /κατα\s+αναγκη/g, /μηδενικ[α-ω]*\s+ωρ/g, /on[\s-]*call/g, /κατα\s+κλησ[α-ω]*/g],
    part: /μερικ(?:η|ησ|ου)\s+(?:απασχολησ|ωραριο)/g,
    full: /πληρ(?:ουσ|ησ|η)\s+απασχολησ/g,
    telework: [/τηλεργ[α-ω]*/g, /εξ\s+αποστασεωσ/g, /απο\s+το\s+σπιτι/g, /remote\s+work/g],
    platform: [/ψηφιακ[α-ω]*\s+πλατφορμ/g],
    agency: [/επιχειρησ[α-ω]*\s+προσωρινησ\s+απασχολησησ/g, /εμμεσ[α-ω]*\s+εργοδοτ/g, /(?:^|[^α-ωa-z0-9])επα(?![α-ωa-z0-9])/g],
    apprentice: [/μαθητει[α-ω]*/g, /μαθητευομεν[α-ω]*/g],
    intern: [/πρακτικ(?:η|ησ)\s+ασκησ/g],
    service: [/συμβασ(?:η|εωσ|ησ)\s+εργου/g, /ανεξαρτητ[α-ω]*\s+(?:υπηρεσι|παροχη|εργασι)/g, /ελευθερ[α-ω]*\s+επαγγελματ/g, /συμβασ(?:η|ησ)\s+παροχησ\s+υπηρεσιων/g],
    seasonal: [/εποχιακ[α-ω]*/g]
  };
  const CRIT = [
    /δεν\s+(?:επιτρεπεται|δικαιουται)[^.;\n]{0,50}?(?:υπεργολαβ|αντικαταστατ|τριτο\s+προσωπο|τριτουσ\s+να)/g,
    /υποχρεουται\s+να\s+(?:αποδεχεται|αναλαμβανει|εκτελει)[^.;\n]{0,60}?(?:παραγγελι|εργασιεσ|αναθεσεισ|κλησεισ)/g,
    /(?:ελαχιστο|ελαχιστοσ|τουλαχιστον)\s+(?:αριθμοσ\s+)?(?:παραγγελι|εργασι|αναθεσ|διανομ)[α-ω]*/g,
    /δεν\s+(?:επιτρεπεται|δικαιουται)[^.;\n]{0,60}?(?:αλλεσ\s+πλατφορμεσ|ανταγωνιστικ|συνεργαζεται\s+με\s+αλλ)/g,
    /(?:πειθαρχικ[α-ω]*|κυρωσ[α-ω]*|απενεργοποιηση\s+λογαριασμου|αποκλεισμο[α-ω]*\s+απο\s+την\s+πλατφορμα)/g,
    /(?:ανωτατ[α-ω]*|μεγιστ[α-ω]*)\s+(?:αριθμοσ\s+)?(?:παραγγελι|εργασι|αναθεσ)[α-ω]*/g,
    /(?:χρονικ[α-ω]*\s+πλαισι|ζωνη\s+ωρων|βαρδι[α-ω]*|slot)/g
  ];
  // το ποσό περιορίζεται σε 14 ψηφία/διαχωριστικά: αλλιώς μια πολύ μεγάλη σειρά ψηφίων θα έκανε τον έλεγχο τετραγωνικό
  const MONEY = /€\s*(\d[\d.,]{0,13})|(\d[\d.,]{0,13})\s*(?:€|ευρω|euro|eur(?![α-ωa-z]))/g;
  const PAY_BAD = /ποινικ|προκαταβολ|εγγυη|δωρο|δωρα|επιδομα|προσαυξ|αποζημιωσ|εισφορ|φορο|ζημι|προστιμ|χιλιομετρ|ασφαλιστρ|ενοικι|δοση|δοσεισ|εξοδα|δαπαν/;
  const PAY_WORD = /μισθ|αποδοχ|αμοιβ|ημερομισθ|ωρομισθ|πληρων|καταβαλλ|καταβολ/;
  const PAY_HOUR = /ωρομισθι|ανα\s+ωρα|την\s+ωρα|\/\s*ωρα|ωριαι/;
  const PAY_DAY = /ημερομισθι|ανα\s+ημερα|την\s+ημερα|ημερησι|\/\s*ημερα|καθε\s+ημερα/;
  const PAY_MON = /μηνιαι|ανα\s+μηνα|τον\s+μηνα|το\s+μηνα|\/\s*μηνα|μηνιατικ|μισθο(?:σ|υ|ν)?(?![α-ω])/;
  const W1 = new RegExp(NUMSRC + '\\s*ωρ[α-ω]*\\s+(?:την\\s+|τησ\\s+|ανα\\s+|καθε\\s+)?εβδομαδ', 'g');
  const LINK = '(?:(?:θα\\s+)?(?:ειναι|οριζεται|οριζονται|καθοριζεται|καθοριζονται|ανερχεται|ανερχονται|διαμορφωνεται|ισχυει|συμφωνειται)\\s+)?(?:(?:σε|στισ|στα|ισα|ισο|ισησ|ισ\\s+με|εωσ|μεχρι|τουλαχιστον|συνολικα|περιπου)\\s+)*';
  const W2 = new RegExp('εβδομαδια[α-ω]*\\s+(?:(?:απασχολησ|εργασι|ωραριο|διαρκεια)[α-ω]*\\s+)*' + LINK + NUMSRC + '\\s*ωρ', 'g');
  const W3 = /(\d{1,2})\s*-?\s*ωρ(?:ο|ου|η|ησ)(?![α-ω])/g;
  const D1 = new RegExp(NUMSRC + '\\s*ωρ[α-ω]*\\s+(?:την\\s+|τη\\s+|ανα\\s+|καθε\\s+)?(?:ημερα|ημερησιωσ|καθημερινα)', 'g');
  const D2 = new RegExp('(?:ημερησι|καθημερινα)[α-ω]*\\s+(?:(?:απασχολησ|εργασι|ωραριο|διαρκεια)[α-ω]*\\s+)*' + LINK + NUMSRC + '\\s*ωρ', 'g');
  const DW1 = new RegExp(NUMSRC + '\\s*ημερ[α-ω]*\\s+(?:την\\s+|τη\\s+|ανα\\s+|καθε\\s+)εβδομαδ', 'g');
  const PROBK = /δοκιμαστικ[α-ω]*\s+(?:περιοδ|διαστημα)[α-ω]*|περιοδ[α-ω]*\s+δοκιμησ|δοκιμαστικ[α-ω]*/g;
  const PDUR = new RegExp(NUMSRC + '\\s*(μην|ημερ|εβδομαδ|ετ)[α-ω]*', 'g');
  const PDUR_BEFORE = new RegExp(NUMSRC + '\\s*(μην|ημερ|εβδομαδ|ετ)[α-ω]*\\s+(?:ωσ\\s+)?$');
  const PNONE = /δεν\s+(?:προβλεπεται|υπαρχει|ισχυει|τιθεται|εφαρμοζεται|συμφωνειται)|χωρισ\s+δοκιμαστικ|καμια\s+δοκιμαστικ/;
  const LV = /αδεια[α-ω]*/g;
  const LV_NUM = new RegExp(NUMSRC + '\\s*(?:εργασιμ[α-ω]*\\s+)?ημερ', 'g');
  const LV_BAD = /αναρρωτ|ασθενει|μητρ|πατρ|γονικ|εκπαιδευτικ|γαμου|πενθ(?!ημερ)|κυησ|ειδικ|ανευ\s+αποδοχ|χωρισ\s+αποδοχ|υπερωρι|αιμοδοσι|εκλογ|ημερολογιακ/;
  const TERM = new RegExp('(?:διαρκεια|διαρκειασ|διαστημα|διαστηματοσ)\\s+(?:(?:ισ|τησ|ενοσ|συνολικη|συνολικησ)\\s+)*' + NUMSRC + '\\s*(μην|ετ)[α-ω]*', 'g');
  const TERM_BAD = /δοκιμαστικ|προειδοποι|ειδοποι|αδεια|πειθαρχ|ανανεω/;
  const START_RX = /(?:απο|εναρξη(?:\s+(?:ισχυοσ|εργασιασ|απασχολησησ|συμβασησ|υπηρεσιασ))?|ξεκιναει?|αρχιζει|προσληψη|προσλαμβανεται|ανελαβε|ισχυει\s+απο)\s*(?:τισ\s+|τη\s+|την\s+|τον\s+|το\s+|τησ\s+)?(?:ημερομηνια\s+)?[:\-–]?\s*$/;
  const END_RX = /(?:εωσ|μεχρι|λιγει|ληξη(?:\s+τησ\s+συμβασησ)?|ληξησ|τερματιζεται|λυεται)\s*(?:και\s+)?(?:τισ\s+|τη\s+|την\s+|τον\s+|το\s+|στισ\s+)?(?:ημερομηνια\s+)?[:\-–]?\s*$/;

  const WD = ['δευτερα', 'τριτη', 'τεταρτη', 'πεμπτη', 'παρασκευη', 'σαββατο', 'κυριακη'];
  const WDAYS = /(δευτερα|τριτη|τεταρτη|πεμπτη|παρασκευη|σαββατο|κυριακη)(?:\s+(?:εωσ|εως|μεχρι)\s+|\s*[-–]\s*)(δευτερα|τριτη|τεταρτη|πεμπτη|παρασκευη|σαββατο|κυριακη)/g;
  function wdCount(m) {
    const n = WD.indexOf(m[2]) - WD.indexOf(m[1]) + 1;
    return n >= 1 && n <= 7 ? n : 0;
  }
  function firstNum(P, rx, group) {
    rx.lastIndex = 0;
    let m;
    while ((m = rx.exec(P.norm))) {
      const v = numVal(m[group || 1]);
      if (v != null) return { a: m.index, b: m.index + m[0].length, v: v, m: m };
      if (m[0].length === 0) rx.lastIndex++;
    }
    return null;
  }
  function findPay(P) {
    MONEY.lastIndex = 0;
    let m, n = 0;
    while ((m = MONEY.exec(P.norm)) && n++ < 80) {
      const a = m.index, b = a + m[0].length;
      const amount = parseMoney(m[1] || m[2]);
      if (!(amount > 0)) continue;
      const tight = P.norm.slice(Math.max(0, a - 45), Math.min(P.norm.length, b + 30));
      if (PAY_BAD.test(tight)) continue;
      const wide = clauseText(P, a, b);
      if (!PAY_WORD.test(wide)) continue;
      let type = '';
      if (PAY_HOUR.test(tight)) type = 'hourly';
      else if (PAY_DAY.test(tight)) type = 'daily';
      else if (PAY_MON.test(wide)) type = 'monthly';
      if (!type) continue;
      const lim = { monthly: [150, 25000], daily: [5, 1500], hourly: [1, 200] }[type];
      if (amount < lim[0] || amount > lim[1]) continue;
      const near = P.norm.slice(Math.max(0, a - 60), Math.min(P.norm.length, b + 50));
      return { a: a, b: b, amount: amount, type: type, basis: /μικτ/.test(near) ? 'gross' : (/καθαρ/.test(near) ? 'net' : '') };
    }
    return null;
  }
  function findProbation(P) {
    let mention = null;
    const hits = all(P, PROBK);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      const c = clauseBounds(P.norm, h.a, h.b);
      if (PNONE.test(P.norm.slice(c.s, c.e)) || negBefore(P, h.a, 40)) continue;
      if (!mention) mention = { a: h.a, b: h.b, months: null };
      PDUR.lastIndex = 0;
      const d = PDUR.exec(P.norm.slice(h.b, c.e));
      let v = null, unit = '', a = h.a, b = h.b;
      if (d) { v = numVal(d[1]); unit = d[2]; b = h.b + d.index + d[0].length; }
      else {
        const bf = P.norm.slice(c.s, h.a), d2 = PDUR_BEFORE.exec(bf);
        if (d2) { v = numVal(d2[1]); unit = d2[2]; a = c.s + d2.index; }
      }
      if (v == null) continue;
      const months = unit === 'μην' ? v : unit === 'ημερ' ? v / 30 : unit === 'εβδομαδ' ? v * 7 / 30 : v * 12;
      return { a: a, b: b, months: Math.round(months * 100) / 100 };
    }
    return mention;
  }
  function findLeave(P) {
    const hits = all(P, LV);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      const c = clauseBounds(P.norm, h.a, h.b);
      const clause = P.norm.slice(c.s, c.e);
      if (LV_BAD.test(clause)) continue;
      LV_NUM.lastIndex = 0;
      const m = LV_NUM.exec(clause);
      if (!m) continue;
      const v = numVal(m[1]);
      if (v == null || v < 5 || v > 40) continue;
      const x = c.s + m.index;
      return { a: Math.min(x, h.a), b: Math.max(x + m[0].length, h.b), days: v };
    }
    return null;
  }
  function findTerm(P) {
    const hits = all(P, TERM);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (TERM_BAD.test(clauseText(P, h.a, h.b))) continue;
      const v = numVal(h.m[1]);
      if (v == null) continue;
      return { a: h.a, b: h.b, months: h.m[2] === 'μην' ? v : v * 12 };
    }
    return null;
  }
  function findDates(P) {
    const ds = scanDates(P);
    let start = null, end = null;
    for (let i = 0; i < ds.length; i++) {
      const before = P.norm.slice(Math.max(0, ds[i].a - 45), ds[i].a);
      if (!end && END_RX.test(before)) end = ds[i];
      else if (!start && START_RX.test(before)) start = ds[i];
    }
    return { start: start, end: end };
  }

  /* ---------- «μοιάζει με σύμβαση εργασίας;» ---------- */
  const KEYS = [/εργοδοτ/, /εργαζομεν|μισθωτ/, /μισθ(?:ο|οσ|ου|ων)(?![α-ω])|αποδοχ|αμοιβ|ημερομισθ|ωρομισθ/, /συμβασ/, /ωραριο|ωρεσ\s+εργασιασ|απασχολησ/, /αδεια/, /καταγγ(?:ελ|ειλ)|παραιτηση|προειδοποι/, /δοκιμαστικ/, /εργασι/, /παρεχων|αναδοχ|εντολεασ|αναθεσ|συνεργατ|παροχη\s+υπηρεσιων/];
  const CORE = /εργοδοτ|εργαζομεν|μισθωτ|συμβασ[α-ω]*\s+εργασιασ|συμβασ[α-ω]*\s+εργου|παροχ[α-ω]*\s+υπηρεσιων|συνεργατ/;
  function looksLikeContract(P) {
    let n = 0;
    for (let i = 0; i < KEYS.length; i++) if (KEYS[i].test(P.norm)) n++;
    return { ok: n >= 3 && P.norm.length >= 200 && CORE.test(P.norm), terms: n, length: P.norm.length };
  }

  /* ---------- ανάγνωση στοιχείων από το κείμενο ---------- */
  function pickEarly(list) {
    let b = null;
    list.forEach(function (x) { if (x && (!b || x.a < b.a)) b = x; });
    return b;
  }
  function extractFacts(text) {
    const P = prep(text), F = emptyFacts(), found = {};
    const put = function (k, v, r) { F[k] = v; if (r) found[k] = snippet(P, r.a, r.b); };
    const fx = earliest(P, RX.fixed), ix = earliest(P, RX.indef);
    if (fx && (!ix || fx.a <= ix.a)) put('kind', 'fixed', fx);
    else if (ix) put('kind', 'indefinite', ix);
    const pub = first(P, RX.pub);
    if (pub) put('sector', 'public', pub);
    let r;
    if ((r = first(P, RX.rotation))) put('workTime', 'rotation', r);
    else if ((r = earliest(P, RX.variable))) put('workTime', 'variable', r);
    else if ((r = first(P, RX.part))) put('workTime', 'part', r);
    else if ((r = first(P, RX.full))) put('workTime', 'full', r);
    ['telework', 'platform', 'agency', 'apprentice', 'intern', 'service', 'seasonal'].forEach(function (k) {
      const x = earliest(P, RX[k]);
      if (x) put(k, true, x);
    });
    const pay = findPay(P);
    if (pay) { F.payType = pay.type; F.payAmount = pay.amount; F.payBasis = pay.basis; found.pay = snippet(P, pay.a, pay.b); }
    let wk = pickEarly([firstNum(P, W1), firstNum(P, W2)]), dl = pickEarly([firstNum(P, D1), firstNum(P, D2)]);
    const w3 = firstNum(P, W3);
    if (w3) {
      if (w3.v >= 20 && w3.v <= 70) { if (!wk) wk = w3; }
      else if (w3.v >= 3 && w3.v <= 12) { if (!dl) dl = w3; }
    }
    if (wk && wk.v > 0 && wk.v <= 90) put('weeklyHours', wk.v, wk);
    if (dl && dl.v > 0 && dl.v <= 24) put('dailyHours', dl.v, dl);
    const dw = firstNum(P, DW1);
    if (dw && dw.v >= 1 && dw.v <= 7) put('daysPerWeek', dw.v, dw);
    else if ((r = first(P, WDAYS)) && wdCount(r.m) >= 1) put('daysPerWeek', wdCount(r.m), r);
    else if ((r = first(P, /πενθημερ[α-ω]*/g))) put('daysPerWeek', 5, r);
    else if ((r = first(P, /εξαημερ[α-ω]*/g))) put('daysPerWeek', 6, r);
    else if ((r = first(P, /επταημερ[α-ω]*|ολεσ\s+τισ\s+ημερεσ\s+τησ\s+εβδομαδασ/g))) put('daysPerWeek', 7, r);
    const dd = findDates(P);
    if (dd.start) put('start', dd.start.iso, dd.start);
    if (dd.end) put('end', dd.end.iso, dd.end);
    if (F.start && F.end && daysBetween(F.start, F.end) < 0) { F.end = ''; delete found.end; }
    if (!(F.start && F.end)) { const t = findTerm(P); if (t) put('termMonths', t.months, t); }
    const pr = findProbation(P);
    if (pr) {
      F.probationMention = true;
      found.probation = snippet(P, pr.a, pr.b);
      if (pr.months != null) F.probationMonths = pr.months;
    }
    const lv = findLeave(P);
    if (lv) put('leaveDays', lv.days, lv);
    // οι ενδείξεις για τα 7 κριτήρια των πλατφορμών δεν τσεκάρονται μόνες τους: τις βλέπει και τις επιλέγει ο χρήστης
    const hints = CRIT.map(function (rx) { return !!first(P, rx); });
    return { facts: F, found: found, hints: { crit: hints }, looks: looksLikeContract(P) };
  }

  /* ---------- όροι που ψάχνουμε μέσα στο κείμενο ---------- */
  const DT = {
    otExclude: [
      /υπερωρι[α-ω]*[^.;\n]{0,70}?(?:δεν\s+(?:αμειβ|καταβαλλ|δικαιου|προσαυξ|πληρων|θα\s+αμειφθ)|χωρισ\s+(?:προσθετη\s+|ιδιαιτερη\s+)?(?:αμοιβ|προσαυξ))/g,
      /υπερωρι[α-ω]*[^.;\n]{0,50}?(?:καλυπτονται|περιλαμβανονται|συμπεριλαμβανονται|συμψηφιζονται)[^.;\n]{0,25}?(?:στισ?\s+(?:μηνιαιεσ\s+)?(?:αποδοχ|αμοιβ)|στον\s+μισθο|απο\s+τον\s+μισθο|απο\s+τισ\s+αποδοχ|απο\s+την\s+αμοιβη)/g,
      /(?:δεν\s+(?:δικαιουται|λαμβανει|αμειβεται|θα\s+λαβει|θα\s+αμειφθει|προσαυξανεται)|χωρισ\s+(?:προσθετη\s+)?αμοιβη)[^.;\n]{0,60}?(?:υπερωρι|υπερεργασι|εργασι[α-ω]*\s+(?:περαν|εκτοσ)\s+του\s+ωραριου)/g,
      /(?:αποδοχ|μισθ|αμοιβ)[α-ω]*\s+(?:καλυπτ|περιλαμβανουν|συμπεριλαμβανουν|συμψηφιζ)[α-ω]*[^.;\n]{0,50}?(?:υπερωρι|υπερεργασι)/g
    ],
    otPart: [/(?:επιπλεον|προσθετη|συμπληρωματικη|περαν\s+του\s+συμφωνημενου)[α-ω]*\s+(?:ωρ|εργασι|απασχολησ)[α-ω]*[^.;\n]{0,70}?(?:δεν\s+(?:αμειβ|καταβαλλ|δικαιου|προσαυξ|πληρων)|χωρισ\s+(?:προσθετη\s+)?(?:αμοιβ|προσαυξ))/g],
    leaveWaiver: [
      /παραιτειται\s+(?:ρητα\s+)?(?:απο\s+)?(?:το\s+δικαιωμα\s+)?(?:τησ\s+|των\s+)?(?:κανονικησ\s+|ετησιασ\s+)?αδεια[α-ω]*/g,
      /αποζημιωση\s+αντι\s+(?:τησ\s+|των\s+)?(?:κανονικησ\s+|ετησιασ\s+)?αδεια[α-ω]*/g,
      /αδεια[α-ω]*[^.;\n]{0,60}?(?:εξαγοραζεται|μετατρεπεται\s+σε\s+χρημα|πληρωνεται\s+αντι|αντικαθισταται\s+με\s+χρημα|ανταλλασσεται\s+με\s+(?:χρημα|αποζημιωσ)|αποζημιωνεται\s+(?:σε|με)\s+(?:χρημα|μετρητα)|αποζημιωνεται\s+αντι)/g,
      /δεν\s+(?:δικαιουται|λαμβανει|δικαιουνται)\s+(?:ετησια[α-ω]*\s+|κανονικη[α-ω]*\s+)?αδεια[α-ω]*/g
    ],
    bonusKind: [
      /(?:δωρο|δωρα|επιδομα|επιδοματα)\s*(?:χριστουγεννων|πασχα|εορτων|εορτ[α-ω]*)[^.;\n]{0,90}?(?:σε\s+ειδοσ|με\s+ειδη|σε\s+προιοντα|με\s+κουπον[α-ω]*|με\s+δωροεπιταγ[α-ω]*|σε\s+τροφιμα|με\s+τροφιμα)/g,
      /(?:σε\s+ειδοσ|με\s+δωροεπιταγ[α-ω]*|με\s+κουπον[α-ω]*)[^.;\n]{0,60}?(?:δωρο|δωρα|επιδομα)[α-ω]*\s*(?:χριστουγεννων|πασχα|εορτων)/g
    ],
    bonusIncl: [
      /(?:δωρο|δωρα|επιδομα|επιδοματα)[α-ω]*\s*(?:χριστουγεννων|πασχα|εορτων)?[^.;\n]{0,80}?(?:περιλαμβανονται|συμπεριλαμβανονται|ενσωματωνονται|εντασσονται|κατανεμονται|διανεμονται|προκαταβαλλονται|μοιραζονται|περιλαμβανεται|συμπεριλαμβανεται|ενσωματωνεται|εντασσεται|κατανεμεται|διανεμεται|προκαταβαλλεται|μοιραζεται|καταβαλλον?ται?\s+(?:σε\s+)?(?:12|δωδεκα)\s+(?:ισεσ\s+)?(?:μηνιαιεσ\s+)?(?:δοσεισ|μηνεσ)|καταβαλλον?ται?\s+[^.;\n]{0,40}?(?:καθε|ανα)\s+μηνα|μηνιαιωσ)/g,
      /(?:περιλαμβαν|συμπεριλαμβαν|ενσωματωνουν)[α-ω]*[^.;\n]{0,40}?(?:δωρο|δωρα|επιδομα\s+εορτων)/g
    ],
    cash: [
      /(?:αποδοχ|μισθ|αμοιβ|πληρωμ|καταβολ|καταβαλλ|πληρων)[α-ω]*[^.;\n]{0,70}?(?:μετρητα|μετρητοισ|χειροσ\s+εισ\s+χειρα)/g,
      /(?:μετρητα|μετρητοισ)[^.;\n]{0,50}?(?:αποδοχ|μισθ|αμοιβ|καταβ|πληρωμ)/g
    ],
    termNoNotice: [/(?:χωρισ|ανευ)\s+(?:καμια\s+|οποιασδηποτε\s+|την\s+|τησ\s+)?(?:προειδοποιη[α-ω]*|προθεσμια\s+προειδοποιη[α-ω]*|καταβολη\s+αποζημιωσ[α-ω]*|αποζημιωσ[α-ω]*|υποχρεωση\s+(?:προειδοποι[α-ω]*|αποζημιωσ[α-ω]*))/g],
    noticeDays: [
      new RegExp('(?:προειδοποι[α-ω]*|προθεσμια\\s+(?:προειδοποιησησ|καταγγ(?:ελ|ειλ)ιασ))[^.;\\n]{0,40}?' + NUMSRC + '\\s*ημερ', 'g'),
      new RegExp(NUMSRC + '\\s*ημερ[α-ω]*\\s+(?:γραπτη\\s+)?προειδοποιησ', 'g')
    ],
    waiverSev: [
      /παραιτειται\s+(?:ρητα\s+)?(?:και\s+αμετακλητα\s+)?(?:απο\s+)?(?:καθε\s+)?(?:δικαιωμα\s+|αξιωση\s+)?[^.;\n]{0,60}?(?:αποζημιωσ|προειδοποιησ)[α-ω]*/g,
      /δεν\s+δικαιουται\s+(?:καμια\s+)?(?:αποζημιωση|προειδοποιηση)(?:\s+(?:απολυσησ|καταγγ(?:ελ|ειλ)ιασ|λυσησ))?/g,
      /ουδεμια\s+αποζημιωση\s+(?:λογω|για)\s+(?:λυσησ|απολυσησ|καταγγ(?:ελ|ειλ)ιασ)/g
    ],
    waiverGen: [
      /παραιτειται\s+(?:ρητα\s+)?(?:και\s+)?(?:αμετακλητα\s+)?(?:απο\s+)?(?:καθε|παντοσ)\s+(?:δικαιωματοσ|δικαιωμα|αξιωσησ|αξιωση|απαιτησησ|απαιτηση)/g,
      /(?:καθε|οποιαδηποτε)\s+(?:μελλοντικη\s+)?(?:αξιωση|απαιτηση)\s+(?:εναντιον|κατα)\s+του\s+εργοδοτ/g
    ],
    unilateral: [
      /(?:δικαιουται|μπορει|διατηρει\s+το\s+δικαιωμα)\s+(?:μονομερωσ\s+)?να\s+(?:αλλαξει|τροποποιησει|μεταβαλει|μεταβαλλει|μετακινησει|μεταθεσει|αλλαζει|τροποποιει|μετακινει|μεταθετει)[^.;\n]{0,90}?(?:ωραριο|τοπο\s+εργασιασ|τοποσ\s+εργασιασ|αντικειμενο|καθηκοντα|θεση|αποδοχ|ορουσ|χωρο)/g,
      /μονομερ[α-ω]*[^.;\n]{0,60}?(?:μεταβαλ|μεταβολ|αλλαζ|τροποποι|αλλαγ)[α-ω]*/g,
      /(?:μεταβαλλ|μεταβολ|αλλαζ|τροποποι|αλλαγ)[α-ω]*[^.;\n]{0,50}?μονομερ[α-ω]*/g
    ],
    otherWorkBan: [/(?:απαγορευεται|δεν\s+επιτρεπεται|δεν\s+δικαιουται)[^.;\n]{0,60}?(?:να\s+)?(?:εργαζεται|απασχολειται|εργασια|απασχολησ[α-ω]*|παροχη\s+(?:εργασιασ|υπηρεσιων)|παρεχει\s+(?:εργασια|υπηρεσιεσ)|ασκει\s+(?:οποιαδηποτε\s+)?(?:αλλη\s+)?(?:επαγγελματικη\s+)?δραστηριοτητα)[^.;\n]{0,60}?(?:αλλο|αλλον|αλλουσ|τριτ|οποιον|οποιο|αλλη)/g],
    exclusive: [/(?:αποκλειστικη\s+απασχολησ[α-ω]*|αποκλειστικα\s+στον\s+εργοδοτ[α-ω]*)/g],
    deduct: [
      /(?:προστιμ[α-ω]*|ποινικ[α-ω]*\s+ρητρ[α-ω]*|χρηματικ[α-ω]*\s+(?:ποινη|ποινεσ|κυρωσ[α-ω]*)|ζημι[α-ω]*)[^.;\n]{0,90}?(?:μισθ|αποδοχ|αμοιβ|παρακρατ|συμψηφι)[α-ω]*/g,
      /(?:μισθ|αποδοχ|αμοιβ)[α-ω]*[^.;\n]{0,70}?(?:παρακρατ|συμψηφιζ|μειωνονται)[α-ω]*[^.;\n]{0,60}?(?:προστιμ|ποινικ|ζημι|βλαβ)[α-ω]*/g,
      /(?:παρακρατ|συμψηφιζ|αφαιρ)[α-ω]*[^.;\n]{0,50}?(?:μισθ|αποδοχ|αμοιβ)[α-ω]*[^.;\n]{0,40}?(?:προστιμ|ποινικ|ζημι|βλαβ|ρητρ)[α-ω]*/g
    ],
    webcam: [
      /(?:καμερα|webcam|web\s+cam)[α-ω]*[^.;\n]{0,80}?(?:παρακολουθ|ελεγχ|επιτηρ|αποδοση|εποπτ)[α-ω]*/g,
      /(?:παρακολουθ|ελεγχ|επιτηρ|εποπτ)[α-ω]*[^.;\n]{0,80}?(?:καμερα|webcam|web\s+cam)[α-ω]*/g
    ],
    costOnEmp: [
      /(?:εξοδα|δαπανεσ|κοστοσ|εξοπλισμο[α-ω]*|τηλεπικοινων[α-ω]*|ρευμα|ιντερνετ|διαδικτυο)[^.;\n]{0,70}?(?:βαρυνουν|βαρυνει|επιβαρυνεται|επιβαρυνονται|καλυπτει|καλυπτονται)[^.;\n]{0,30}?(?:εργαζομεν|τηλεργαζομεν)/g,
      /(?:τηλ)?εργαζομενοσ\s+(?:επιβαρυνεται|αναλαμβανει|καλυπτει|βαρυνεται)\s+(?:με\s+|τα\s+|το\s+|τισ\s+|τον\s+)*(?:κοστοσ|εξοδα|δαπανεσ|εξοπλισμο)/g
    ],
    costClause: /(?:εξοδα|δαπανεσ|κοστοσ|κοστουσ|εξοπλισμ[α-ω]*|τηλεπικοινων[α-ω]*)/g,
    paySecret: [
      /(?:απαγορευεται|απαγορευονται|δεν\s+επιτρεπεται)\s+(?:η\s+|να\s+)?(?:γνωστοποι[α-ω]*|αποκαλυψη|αποκαλυπτ[α-ω]*|κοινολογ[α-ω]*|συζητηση|συζητ[α-ω]*)[^.;\n]{0,50}?(?:αποδοχ|μισθ|αμοιβ)[α-ω]*/g,
      /(?:εχεμυθει[α-ω]*|απορρητο[α-ω]*|εμπιστευτικ[α-ω]*|μη\s+γνωστοποιηση|να\s+μην\s+γνωστοποι[α-ω]*|δεν\s+γνωστοποι[α-ω]*|να\s+μην\s+αποκαλυπτ[α-ω]*|δεν\s+αποκαλυπτ[α-ω]*)[^.;\n]{0,80}?(?:αποδοχ|μισθ|αμοιβ)[α-ω]*/g,
      /(?:αποδοχ|μισθ|αμοιβ)[α-ω]*[^.;\n]{0,60}?(?:εμπιστευτικ|απορρητ|εχεμυθ|μη\s+γνωστοποι|να\s+μην\s+(?:γνωστοποι|αποκαλυπτ))[α-ω]*/g
    ],
    training: [/(?:εκπαιδευση|σεμιναρι[α-ω]*|επιμορφωση|καταρτιση)[^.;\n]{0,80}?(?:δαπανη|εξοδα|επιβαρυνεται|βαρυνει|εκτοσ\s+ωραριου|με\s+εξοδα\s+του\s+εργαζομενου)/g],
    pregnancy: [
      /(?:εγκυμοσυνη|κυηση|τοκετο|εγκυοσ|εγκυα|λοχεια)[α-ω]*[^.;\n]{0,80}?(?:λυεται|λυση|τερματιζεται|καταγγ(?:ελ|ειλ)|απολυ|αυτοδικαιωσ)[α-ω]*/g,
      /(?:λυεται|λυση|τερματιζεται|καταγγ(?:ελ|ειλ)|απολυ|αυτοδικαιωσ)[α-ω]*[^.;\n]{0,80}?(?:εγκυμοσυνη|κυηση|τοκετο|εγκυοσ|εγκυα|λοχεια)[α-ω]*/g
    ],
    marriage: [
      /(?:γαμο|γαμου|νυφη|παντρει[α-ω]*)[^.;\n]{0,80}?(?:λυεται|λυση|τερματιζεται|καταγγ(?:ελ|ειλ)|απολυ|αυτοδικαιωσ)[α-ω]*/g,
      /(?:λυεται|λυση|τερματιζεται|καταγγ(?:ελ|ειλ)|απολυ|αυτοδικαιωσ)[α-ω]*[^.;\n]{0,80}?(?:γαμο|γαμου|παντρει[α-ω]*)/g
    ],
    restrictive: /(?:μη\s+ανταγωνισμ[α-ω]*|ρητρα\s+μη\s+ανταγωνισμου|εχεμυθει[α-ω]*|απορρητο[α-ω]*|πνευματικ[α-ω]*\s+δικαιωμ[α-ω]*|αρμοδι[α-ω]*\s+δικαστηρι[α-ω]*)/g,
    weekRest: [/(?:εργαζεται|απασχολειται|εργασια)[α-ω]*[^.;\n]{0,60}?(?:επτα\s+ημερεσ|7\s+ημερεσ|καθε\s+ημερα\s+τησ\s+εβδομαδασ|ολεσ\s+τισ\s+ημερεσ|χωρισ\s+(?:εβδομαδιαια\s+)?αναπαυση)/g],
    autoRenew: [/(?:σιωπηρ|αυτοματ)[α-ω]*\s+ανανεω[α-ω]*|ανανεωνεται\s+αυτοματα|θεωρειται\s+ανανεωμεν[α-ω]*|μετατρεπεται\s+σε\s+(?:συμβαση\s+)?αορ[α-ω]*/g],
    earlyTerm: [/πρωρη\s+καταγγ(?:ελ|ειλ)[α-ω]*|καταγγ(?:ελ|ειλ)θει\s+προ\s+τησ\s+ληξησ|λυθει\s+προ\s+τησ\s+ληξησ|λυθει\s+πριν\s+(?:απο\s+)?(?:τη|την)\s+ληξη|δικαιωμα\s+(?:πρωρησ\s+)?καταγγ(?:ελ|ειλ)ιασ/g],
    renewal: /ανανεω[α-ω]*|παραταση|παρατειν[α-ω]*|διαδοχικ[α-ω]*/g,
    objective: /αντικειμενικ[α-ω]*\s+λογ[α-ω]*|λογοσ\s+ανανεωσησ|διεκπεραιωση\s+(?:συγκεκριμενου\s+)?εργου|συγκεκριμεν[α-ω]*\s+(?:εργου|προγραμματοσ)/g,
    limitWords: /εργου|ολοκληρωση|γεγονο|εποχ|προγραμμα|αντικατασταση|επιστροφη\s+του/g,
    partDist: /δευτερα|τριτη|τεταρτη|πεμπτη|παρασκευη|σαββατο|κυριακη|ωραριο|κατανεμ[α-ω]*|βαρδι[α-ω]*|απο\s+τισ\s+\d|ωρα\s+προσελευσ[α-ω]*/g,
    night: [/νυχτερινη[α-ω]*\s+(?:εργασια|βαρδια|απασχολησ)[α-ω]*|(?:^|[^\d.,:/])(?:2[2-4]|0[0-5])[:.][0-5]\d(?![\d.,:/]|\s*(?:€|ευρω|%))/g],
    subord: [/(?:σταθερο|καθορισμενο)\s+ωραριο|ωραριο\s+εργασιασ|οδηγι[α-ω]*\s+του\s+(?:εργοδοτ|εντολεα|πελατη)|υπο\s+την\s+διευθυνση|ελεγχο[α-ω]*\s+(?:του|απο)|αποκλειστικ[α-ω]*\s+(?:απασχολησ|συνεργασι)|προσωπικ[α-ω]*\s+παροχη/g],
    surcharge: /προσαυξησ|προσαυξαν|υπερωρι|υπερεργασι/g,
    disconnect: /αποσυνδεσ/g
  };
  const JUST = /ανταγωνισ|απορρητ|εχεμυθ|συγκρουση\s+συμφεροντων|υγεια|ασφαλεια|εμπιστευτικ/;
  const PERM = /αδεια|εγκριση|συναινεση|συγκαταθεση/;
  const ESS = {
    workplace: /τοποσ\s+εργασιασ|τοπο\s+εργασιασ|χωροσ\s+εργασιασ|εδρα|εγκαταστασ|καταστημα|εργοστασι|αποθηκ|γραφει|εργαστηρι|εργοταξι|μοναδα|διευθυνση|εργαζεται\s+στο|εργαζεται\s+στην|στην\s+επιχειρηση|τηλεργασ/,
    position: /θεση|ειδικοτητα|καθηκοντα|αντικειμενο\s+(?:τησ\s+)?εργασιασ|ιδιοτητα|(?:προσλαμβαν|προσλαβ|απασχολ|εργαζεται|διοριζεται)[α-ω]*[^.;\n]{0,60}?\sωσ\s/,
    start: /εναρξη|ξεκιναει?|αρχιζει|απο\s+την\s+υπογραφη|απο\s+σημερα|ημερομηνια\s+προσληψησ/,
    end: /ληξη|λιγει|εωσ|μεχρι|ολοκληρωση/,
    pay: /αποδοχ|μισθοσ|μισθο\s|αμοιβη|ημερομισθι|ωρομισθι/,
    hours: /ωραριο|ωρεσ\s+εργασιασ|βαρδι|εβδομαδιαι|ημερησι/,
    leave: /αδεια/,
    termination: /καταγγ(?:ελ|ειλ)|λυση\s+τησ\s+συμβασησ|παραιτηση|προειδοποι|λυεται|τερματιζεται/,
    insurance: /εφκα|(?:^|[^α-ωa-z])ικα(?![α-ωa-z])|ασφαλιστικ|κοινωνικ[α-ω]*\s+ασφαλι|ταμειο|αμκα/
  };

  // Η πρώτη εμφάνιση από μια λίστα μοτίβων· το gate (προαιρετικό) ελέγχει την πρόταση όπου βρέθηκε.
  function scan(P, list, gate) {
    let best = null;
    for (let i = 0; i < list.length; i++) {
      const hits = all(P, list[i]);
      for (let j = 0; j < hits.length; j++) {
        const h = hits[j];
        if (best && h.a >= best.a) break;
        if (gate && !gate(clauseText(P, h.a, h.b), h)) continue;
        best = h;
        break;
      }
    }
    return best;
  }
  function detectClauses(P, F) {
    const notNeg = function (ct) { return !NEG.test(ct); };
    const D = {};
    D.otExclude = scan(P, DT.otExclude, function (ct, h) { return !/δεν\s+επιτρεπ|απαγορευ|δεν\s+γινεται|δεν\s+νοειται/.test(P.norm.slice(Math.max(0, h.a - 45), h.a)); });
    // «Υπερωρίες που δεν έχουν εγκριθεί δεν αμείβονται»: δεν είναι σαφής αποκλεισμός, θέλει έλεγχο
    D.otApproval = null;
    if (D.otExclude && /εγκριθ|εγκριση|εγκεκριμεν|εντολη|προηγουμενη\s+συναινεση/.test(clauseText(P, D.otExclude.a, D.otExclude.b))) { D.otApproval = D.otExclude; D.otExclude = null; }
    D.otPart = F.workTime === 'part' ? scan(P, DT.otPart) : null;
    const free = function (ct, h) { return !negBefore(P, h.a, 30); };   // «δεν παραιτείται…» δεν είναι παραίτηση
    D.leaveWaiver = scan(P, DT.leaveWaiver, free);
    D.bonusKind = scan(P, DT.bonusKind);
    D.bonusIncl = scan(P, DT.bonusIncl, notNeg);
    D.cash = F.sector === 'private' ? scan(P, DT.cash, notNeg) : null;
    D.termNoNotice = scan(P, DT.termNoNotice, function (ct) { return /καταγγ(?:ελ|ειλ)|λυση|λυεται|λυθει|τερματ|απολυσ/.test(ct) && !NEG2.test(ct); });
    D.noticeDays = scan(P, DT.noticeDays, function (ct) { return !/παραιτ|απο\s+τον\s+εργαζομεν|εκ\s+μερουσ\s+του\s+εργαζομεν/.test(ct); });
    D.waiverSev = scan(P, DT.waiverSev, free);
    D.waiverGen = D.waiverSev ? null : scan(P, DT.waiverGen, free);
    D.unilateral = scan(P, DT.unilateral, notNeg);
    D.otherWorkBan = scan(P, DT.otherWorkBan);
    D.exclusive = scan(P, DT.exclusive);
    D.deduct = scan(P, DT.deduct, notNeg);
    D.webcam = F.telework ? scan(P, DT.webcam, notNeg) : null;
    D.costOnEmp = F.telework ? scan(P, DT.costOnEmp) : null;
    D.costClause = F.telework ? first(P, DT.costClause) : null;
    D.disconnect = F.telework ? first(P, DT.disconnect) : null;
    D.paySecret = scan(P, DT.paySecret);
    D.training = scan(P, DT.training);
    D.pregnancy = scan(P, DT.pregnancy, notNeg);
    D.marriage = scan(P, DT.marriage, notNeg);
    D.restrictive = first(P, DT.restrictive);
    D.weekRest = scan(P, DT.weekRest);
    D.autoRenew = F.kind === 'fixed' ? scan(P, DT.autoRenew) : null;
    D.earlyTerm = F.kind === 'fixed' ? scan(P, DT.earlyTerm) : null;
    D.renewal = first(P, DT.renewal);
    D.objective = first(P, DT.objective);
    D.limitWords = first(P, DT.limitWords);
    D.partDist = first(P, DT.partDist);
    D.night = F.apprentice ? scan(P, DT.night, notNeg) : null;
    D.subord = F.service ? scan(P, DT.subord) : null;
    D.surcharge = first(P, DT.surcharge);
    return D;
  }

  /* ---------- ο έλεγχος: κοινά εργαλεία ---------- */
  const LEVEL_ORDER = { conflict: 0, check: 1, info: 2 };
  const RENEW = [/(?:ανανεω[α-ω]*|παραταση|παρατειν[α-ω]*)/g];
  const RENEW_PROB = [/νεα\s+δοκιμαστικ[α-ω]*/g, /δοκιμαστικ[α-ω]*[^.;\n]{0,80}?(?:ανανεω|παραταση|παρατειν)[α-ω]*/g, /(?:ανανεω|παραταση|παρατειν)[α-ω]*[^.;\n]{0,80}?δοκιμαστικ[α-ω]*/g];
  const same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
  const nf = function (x) { return fmtNum(x, x % 1 ? 1 : 0); };
  const isoGr = function (iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4); };
  const monthsNom = function (m) {
    if (m < 1) return Math.round(m * 30) + ' ημέρες';
    const r = Math.round(m * 10) / 10;
    return r === 1 ? '1 μήνας' : nf(r) + ' μήνες';
  };
  const TXT = {
    essentialsOk: 'Ουσιώδεις όροι: βρέθηκαν όλοι οι όροι που ψάχνει η εφαρμογή (τόπος και θέση εργασίας, έναρξη, αποδοχές, ωράριο, άδεια, λύση, ασφάλιση).',
    noPay: 'Κατώτατος μισθός: δεν βρέθηκε ποσό αποδοχών στο κείμενο, οπότε δεν έγινε σύγκριση. Μπορείς να το συμπληρώσεις στα στοιχεία.',
    partNoHours: 'Κατώτατος μισθός: η απασχόληση είναι μερική και δεν βρέθηκαν οι ώρες την εβδομάδα, οπότε δεν έγινε σύγκριση με την αναλογία του κατώτατου.',
    partDaily: 'Ημερομίσθιο: η απασχόληση είναι μερική, οπότε δεν έγινε σύγκριση με το κατώτατο ημερομίσθιο.',
    noKind: 'Δεν βρέθηκε αν η σύμβαση είναι ορισμένου ή αορίστου χρόνου. Οι έλεγχοι που εξαρτώνται από αυτό έγιναν με επιφύλαξη.',
    noLeave: 'Άδεια: δεν βρέθηκε αριθμός ημερών ετήσιας άδειας στο κείμενο.',
    shortFixed: 'Άδεια: η σύμβαση διαρκεί λιγότερο από 12 μήνες και η άδεια υπολογίζεται αναλογικά, οπότε δεν έγινε σύγκριση.',
    fewDays: 'Άδεια: η απασχόληση είναι μερική με λιγότερες από 5 ημέρες την εβδομάδα και δεν έγινε σύγκριση.',
    pubScope: 'Δημόσιος τομέας (ΙΔΑΧ, ΙΔΟΧ): έγιναν μόνο οι έλεγχοι που ισχύουν και εκεί (κατώτατος μισθός, ανώτατα όρια ωραρίου, διαδοχικές συμβάσεις, παραιτήσεις και προστασία από απόλυση). Οι υπόλοιποι κανόνες του Κώδικα, που αφορά τον ιδιωτικό τομέα, δεν εφαρμόστηκαν.',
    svcScope: 'Σύμβαση έργου ή υπηρεσιών: δεν έγιναν οι έλεγχοι του μισθού, του ωραρίου και της άδειας. Αν κριθεί ότι καλύπτει εξαρτημένη εργασία, ισχύουν και αυτοί.',
    internScope: 'Πρακτική άσκηση: δεν είναι σύμβαση εργασίας, και γι\u02bc αυτό δεν έγιναν οι έλεγχοι του μισθού, του ωραρίου και της άδειας.',
    appScope: 'Μαθητεία: έγιναν μόνο οι έλεγχοι της μαθητείας (ηλικία, διάρκεια, αμοιβή, ωράριο). Οι γενικοί έλεγχοι δεν εφαρμόστηκαν.',
    appPay: 'Μαθητεία: δεν είναι σαφές αν η αμοιβή είναι μικτή, οπότε η σύγκριση με το 70% του κατώτατου έγινε με επιφύλαξη.',
    clausesRan: 'Έγινε αναζήτηση για {n} κατηγορίες όρων που συχνά συγκρούονται με τον νόμο (π.χ. υπερωρίες χωρίς αμοιβή, παραίτηση από άδεια, κρατήσεις στον μισθό, απόλυση χωρίς προειδοποίηση)· όσες βρέθηκαν φαίνονται στα ευρήματα.',
    fewChecks: 'Δεν έγινε κανένας έλεγχος αριθμών (αποδοχές, ώρες, άδεια), γιατί δεν βρέθηκαν στο κείμενο. Συμπλήρωσέ τους στα στοιχεία για πληρέστερο έλεγχο.'
  };

  function makeCtx(text, facts, R, opts) {
    const P = prep(text);
    const F = Object.assign(emptyFacts(), facts || {});
    const ex = opts && opts.extracted ? opts.extracted : null;
    const C = { P: P, F: F, R: R, prm: R.params, findings: [], passed: [], notChecked: [], ran: 0, clauseRan: 0 };
    C.D = detectClauses(P, F);
    C.pub = F.sector === 'public';
    C.fixed = F.kind === 'fixed';
    C.indef = F.kind === 'indefinite';
    C.apprentice = !!F.apprentice;
    C.service = !C.apprentice && !!F.service;
    C.intern = !C.apprentice && !C.service && !!F.intern;
    C.general = !C.apprentice && !C.service && !C.intern;
    const t = F.start && F.end ? monthsBetween(F.start, F.end) : null;
    C.term = t != null ? t : (F.termMonths != null ? F.termMonths : null);
    C.weekly = F.weeklyHours != null ? F.weeklyHours : (F.dailyHours != null && F.daysPerWeek != null ? F.dailyHours * F.daysPerWeek : null);
    C.hit = function (m) { return m ? snippet(P, m.a, m.b) : null; };
    // το απόσπασμα του κειμένου δείχνεται μόνο όσο το στοιχείο είναι αυτό που βρέθηκε και δεν έχει αλλαχτεί
    C.ev = function (key, fields) {
      if (!ex || !ex.found || !ex.found[key]) return null;
      for (let i = 0; i < fields.length; i++) if (!same(F[fields[i]], ex.facts[fields[i]])) return null;
      return ex.found[key];
    };
    C.add = function (id, vars, ev) {
      const tpl = R.findings[id];
      if (!tpl) throw new Error('Άγνωστο εύρημα ' + id);
      const v = vars || {};
      C.findings.push({ id: id, level: tpl.level, title: fill(tpl.title, v), why: fill(tpl.why, v), action: fill(tpl.action, v), refs: (tpl.refs || []).slice(), evidence: ev || null, order: C.findings.length });
    };
    return C;
  }

  function checkEssentials(C) {
    const F = C.F, n = C.P.norm, miss = [];
    const has = {
      workplace: F.telework || ESS.workplace.test(n),
      position: ESS.position.test(n),
      start: !!F.start || ESS.start.test(n),
      end: !!F.end || F.termMonths != null || ESS.end.test(n),
      pay: F.payAmount != null || ESS.pay.test(n),
      hours: F.weeklyHours != null || F.dailyHours != null || F.workTime === 'variable' || F.workTime === 'rotation' || ESS.hours.test(n),
      leave: F.leaveDays != null || ESS.leave.test(n),
      termination: ESS.termination.test(n),
      insurance: ESS.insurance.test(n)
    };
    C.R.essentials.forEach(function (e) {
      if (e.when === 'fixed' && !C.fixed) return;
      if (!has[e.id]) miss.push(e.label);
    });
    C.ran++;
    if (miss.length >= 4) C.add('R01a', { missing: miss.join(', ') });
    else if (miss.length) C.add('R01b', { missing: miss.join(', ') });
    else C.passed.push(TXT.essentialsOk);
  }

  function checkPay(C) {
    const F = C.F, prm = C.prm, mw = prm.minWage;
    if (F.payAmount == null || !F.payType) { C.notChecked.push(TXT.noPay); return; }
    const ev = C.ev('pay', ['payType', 'payAmount', 'payBasis']);
    const part = F.workTime === 'part';
    const src = ' από ' + isoGr(mw.from) + ', σύμφωνα με την ' + mw.source;
    const basisTxt = F.payBasis === 'net' ? 'Το ποσό φαίνεται να είναι καθαρό, δηλαδή μετά τις κρατήσεις.' : 'Η σύμβαση δεν λέει αν το ποσό είναι μικτό ή καθαρό.';
    const amount = fmtMoney(F.payAmount);
    if (F.payType === 'monthly') {
      let min = mw.monthly, note = src;
      if (part) {
        if (F.weeklyHours == null) { C.notChecked.push(TXT.partNoHours); return; }
        if (F.weeklyHours < prm.fullWeekHours) {
          min = Math.round(mw.monthly * F.weeklyHours / prm.fullWeekHours * 100) / 100;
          note = ' για ' + nf(F.weeklyHours) + ' ώρες την εβδομάδα (αναλογία του κατώτατου των ' + fmtMoney(mw.monthly) + ' για πλήρη απασχόληση' + src + ')';
        }
      }
      C.ran++;
      if (F.payAmount < min - 0.005) {
        if (F.payBasis === 'gross') C.add('R02a', { amount: amount, min: fmtMoney(min), minNote: note }, ev);
        else C.add('R02c', { amount: amount, basis: basisTxt, min: fmtMoney(min) + ' τον μήνα' }, ev);
      } else C.passed.push('Αποδοχές: ' + amount + ' τον μήνα, όχι χαμηλότερες από τον κατώτατο (' + fmtMoney(min) + ').');
    } else if (F.payType === 'daily') {
      if (part) { C.notChecked.push(TXT.partDaily); return; }
      C.ran++;
      if (F.payAmount < mw.daily - 0.005) {
        if (F.payBasis === 'gross') C.add('R02b', { amount: amount, min: fmtMoney(mw.daily), minNote: src }, ev);
        else C.add('R02c', { amount: amount, basis: basisTxt, min: fmtMoney(mw.daily) + ' την ημέρα' }, ev);
      } else C.passed.push('Ημερομίσθιο: ' + amount + ', όχι χαμηλότερο από το κατώτατο (' + fmtMoney(mw.daily) + ').');
    } else if (F.payType === 'hourly') {
      C.ran++;
      const minHour = mw.daily / prm.fullDayHours;
      if (F.payAmount < minHour - 0.005) C.add('R02d', { amount: amount, minDay: fmtMoney(mw.daily), minHour: fmtMoney(minHour) }, ev);
      else C.passed.push('Ωρομίσθιο: ' + amount + ' την ώρα, όχι χαμηλότερο από την αναλογία του κατώτατου ημερομισθίου (' + fmtMoney(minHour) + ').');
    }
  }

  function checkProbation(C) {
    const F = C.F, prm = C.prm, pm = F.probationMonths;
    if (!F.probationMention) return;
    C.ran++;
    const ev = C.ev('probation', ['probationMention', 'probationMonths']);
    if (pm == null) C.add('R03d', {}, ev);
    else {
      const ptxt = fmtMonths(pm), max = prm.probationMaxMonths;
      if (C.fixed && C.term != null) {
        const lim = Math.min(max, C.term * prm.probationFixedShare);
        if (pm > lim + 0.05) C.add('R03a', { probation: ptxt, limitText: 'Σε σύμβαση ορισμένου χρόνου το όριο είναι το 1/4 της συνολικής διάρκειας και έως ' + max + ' μήνες. Για σύμβαση ' + fmtMonths(C.term) + ' αυτό είναι το πολύ ' + monthsNom(lim) + ' (άρθρο 2).' }, ev);
        else C.passed.push('Δοκιμαστική περίοδος: ' + monthsNom(pm) + ', μέσα στο όριο του νόμου.');
      } else if (C.fixed) {
        if (pm > max) C.add('R03a', { probation: ptxt, limitText: 'Το ανώτατο όριο είναι ' + max + ' μήνες και σε σύμβαση ορισμένου χρόνου μόνο το 1/4 της διάρκειάς της (άρθρο 2).' }, ev);
        else C.add('R03b', { probation: ptxt }, ev);
      } else if (pm > max) C.add('R03a', { probation: ptxt, limitText: 'Το ανώτατο όριο είναι ' + max + ' μήνες (άρθρο 2).' }, ev);
      else C.passed.push('Δοκιμαστική περίοδος: ' + monthsNom(pm) + ', μέσα στο όριο των ' + max + ' μηνών.');
    }
    if (C.fixed) {
      const rp = scan(C.P, RENEW_PROB);
      if (rp || F.succN >= 2) C.add('R03c', {}, C.hit(rp));
    }
  }

  function checkTerm(C) {
    const F = C.F, prm = C.prm, D = C.D, n = F.succN, mo = F.succMonths;
    const notNeg = function (ct) { return !NEG.test(ct); };
    if (C.pub) {
      // στον δημόσιο τομέα το «διάστημα < 3 μήνες» δηλώνεται με το ίδιο πεδίο (succClose)
      if (n != null && n >= 2 && F.succClose && !F.succObjective) {
        C.ran++;
        if (mo != null && mo > prm.publicMaxMonths) C.add('R07a', { months: nf(mo) });
        if (n > prm.publicMaxContracts) C.add('R07b', { contracts: String(n) });
      }
      return;
    }
    if (!C.fixed) return;
    C.ran++;
    if (!F.end && F.termMonths == null && !D.limitWords) C.add('R04', {});
    if (n != null && n >= 2) {
      if (!F.succClose) C.passed.push('Διαδοχικές συμβάσεις: το διάστημα ανάμεσά τους ξεπερνά τις ' + prm.successiveGapDays + ' ημέρες, οπότε δεν θεωρούνται διαδοχικές (άρθρο 98).');
      else if (F.succObjective) C.passed.push('Διαδοχικές συμβάσεις: οι ανανεώσεις έχουν αντικειμενικό λόγο που αναφέρεται γραπτά (άρθρο 98).');
      else if ((mo != null && mo > prm.successiveMaxMonths) || n - 1 > prm.successiveMaxRenewals) {
        C.add('R05a', { contracts: String(n), monthsPart: mo != null ? ', ' + nf(mo) + ' μήνες συνολικά' : '' });
      } else C.add('R05b', {});
    } else if (!F.succObjective && !D.objective) {
      const rn = scan(C.P, RENEW, notNeg);
      if (rn) C.add('R05b', {}, C.hit(rn));
    }
    if (D.autoRenew) C.add('R06a', {}, C.hit(D.autoRenew));
    if (D.earlyTerm) C.add('R06b', {}, C.hit(D.earlyTerm));
  }

  function checkTime(C) {
    const F = C.F, prm = C.prm, D = C.D, priv = !C.pub, part = F.workTime === 'part';
    const w = C.weekly, d = F.dailyHours;
    const evw = C.ev('weeklyHours', ['weeklyHours']), evd = C.ev('dailyHours', ['dailyHours']);
    const evt = C.ev('workTime', ['workTime']);
    if (priv) {
      if (part) {
        C.ran++;
        if ((w == null && d == null) || !D.partDist) C.add('R08a', {}, evt);
        if (w != null && w >= prm.fullWeekHours) C.add('R08b', { hours: nf(w) }, F.weeklyHours != null ? evw : evt);
      }
      if (F.workTime === 'rotation') C.add('R09', {}, evt);
      if (F.workTime === 'variable') C.add('R13', {}, evt);
    }
    if (w != null) {
      C.ran++;
      const ew = F.weeklyHours != null ? evw : null;
      if (w > prm.maxWeekHours) C.add('R10a', { hours: nf(w) }, ew);
      else if (w > prm.fullWeekHours) {
        if (!part && priv) {
          if (D.surcharge) C.passed.push('Ωράριο: ' + nf(w) + ' ώρες την εβδομάδα (πάνω από τις ' + prm.fullWeekHours + '): η σύμβαση αναφέρει προσαυξήσεις ή υπερωρίες.');
          else C.add('R10d', { hours: nf(w) }, ew);
        }
      } else C.passed.push('Ωράριο: ' + nf(w) + ' ώρες την εβδομάδα, μέσα στα όρια.');
    }
    if (d != null) {
      C.ran++;
      if (d > prm.maxDayHours) C.add('R10b', { hours: nf(d) }, evd);
      else if (d > prm.plusOneDayHours) { if (priv) C.add('R10c', { hours: nf(d) }, evd); }
      else if (d > prm.fullDayHours) { if (priv) C.add('R10e', { hours: nf(d) }, evd); }
      else C.passed.push('Ωράριο: ' + nf(d) + ' ώρες την ημέρα, μέσα στο κανονικό όριο των ' + prm.fullDayHours + '.');
    }
    if (priv && (D.weekRest || F.daysPerWeek === 7)) C.add('R12', {}, C.hit(D.weekRest));
  }

  function checkLeave(C) {
    const F = C.F, prm = C.prm, dpw = F.daysPerWeek;
    if (F.leaveDays == null) { C.notChecked.push(TXT.noLeave); return; }
    if (C.fixed && C.term != null && C.term < 12) { C.notChecked.push(TXT.shortFixed); return; }
    if (dpw != null && dpw < 5) { C.notChecked.push(TXT.fewDays); return; }
    const ev = C.ev('leaveDays', ['leaveDays']), days = nf(F.leaveDays);
    C.ran++;
    if (dpw != null) {
      const six = dpw >= 6, min = six ? prm.leaveDaysSixDay : prm.leaveDaysFiveDay;
      if (F.leaveDays < min) C.add('R14a', { days: days, min: String(min), weekNote: six ? 'εξαήμερη εβδομάδα' : 'πενθήμερη εβδομάδα' }, ev);
      else C.passed.push('Άδεια: ' + days + ' ημέρες τον χρόνο, όχι λιγότερες από το ελάχιστο (' + min + ' για ' + (six ? 'εξαήμερη' : 'πενθήμερη') + ' εβδομάδα).');
    } else if (F.leaveDays < prm.leaveDaysFiveDay) {
      C.add('R14a', { days: days, min: String(prm.leaveDaysFiveDay), weekNote: 'πενθήμερη εβδομάδα, που είναι και η χαμηλότερη περίπτωση' }, ev);
    } else if (F.leaveDays < prm.leaveDaysSixDay) C.add('R14b', { days: days }, ev);
    else C.passed.push('Άδεια: ' + days + ' ημέρες τον χρόνο, όχι λιγότερες από το ελάχιστο.');
  }

  function checkClauses(C) {
    const F = C.F, D = C.D, priv = C.general && !C.pub;
    let n = 0;
    const chk = function (id, m, vars) { n++; if (m) C.add(id, vars || {}, C.hit(m)); return !!m; };
    chk('RX1', D.restrictive);
    if (C.general) {
      // ισχύουν και στον δημόσιο τομέα
      chk('R15', D.leaveWaiver);
      if (!chk('R19a', D.waiverSev)) chk('R19b', D.waiverGen);
      chk('R30a', D.pregnancy);
      chk('R30b', D.marriage);
    }
    if (priv) {
      chk('R11a', D.otExclude);
      chk('R11c', D.otApproval);
      if (F.workTime === 'part') chk('R11b', D.otPart);
      if (!chk('R16a', D.bonusKind)) chk('R16b', D.bonusIncl);
      chk('R17', D.cash);
      if (!C.fixed) {
        chk('R18a', D.termNoNotice);
        n++;
        const nd = D.noticeDays ? numVal(D.noticeDays.m[1]) : null;
        if (nd != null && nd < C.prm.noticeMinDays) C.add('R18b', { days: nf(nd) }, C.hit(D.noticeDays));
      }
      chk('R20', D.unilateral);
      n++;
      const wb = D.otherWorkBan || D.exclusive;
      if (wb) {
        const ct = clauseText(C.P, wb.a, wb.b);
        const justified = !!D.otherWorkBan && !JUST.test(ct) && !PERM.test(ct);
        C.add(justified ? 'R21a' : 'R21b', {}, C.hit(wb));
      }
      chk('R22', D.deduct);
      chk('R28', D.paySecret);
      chk('R29', D.training);
      if (F.telework) {
        chk('R23a', D.webcam);
        n += 2;
        if (D.costOnEmp) C.add('R23b', {}, C.hit(D.costOnEmp));
        else if (!D.costClause) C.add('R23c', {});
        if (!D.disconnect) C.add('R23d', {});
      }
    }
    C.clauseRan = n;
  }

  function checkApprentice(C) {
    const F = C.F, prm = C.prm, mw = prm.minWage, probs = [];
    let compared = 0;
    if (F.appAge != null) {
      compared++;
      if (F.appAge < prm.apprenticeMinAge || F.appAge > prm.apprenticeMaxAge) probs.push('ηλικία ' + nf(F.appAge) + ' ετών, ενώ η μαθητεία αφορά ' + prm.apprenticeMinAge + ' έως ' + prm.apprenticeMaxAge + ' ετών');
    }
    if (F.appMonths != null) {
      compared++;
      if (F.appMonths > prm.apprenticeMaxMonths) probs.push('διάρκεια ' + nf(F.appMonths) + ' μηνών, ενώ το ανώτατο όριο είναι ' + prm.apprenticeMaxMonths);
    }
    if (F.payAmount != null && F.payBasis !== 'net' && (F.payType === 'monthly' || F.payType === 'daily')) {
      compared++;
      const monthly = F.payType === 'monthly', base = monthly ? mw.monthly : mw.daily;
      const min = Math.round(base * prm.apprenticePay * 100) / 100;
      if (F.payAmount < min - 0.005) {
        probs.push('αμοιβή ' + fmtMoney(F.payAmount) + (monthly ? ' τον μήνα' : ' την ημέρα') + ', χαμηλότερη από το ' + Math.round(prm.apprenticePay * 100) + '% του κατώτατου (' + fmtMoney(min) + ')');
        if (!F.payBasis) C.notChecked.push(TXT.appPay);
      }
    }
    const lim = F.appAge != null && F.appAge < 16 ? prm.apprenticeHoursUnder16 : prm.apprenticeHours16;
    if (C.weekly != null) {
      compared++;
      if (C.weekly > lim.week) probs.push('εβδομαδιαίο ωράριο ' + nf(C.weekly) + ' ώρες, ενώ το όριο είναι ' + lim.week);
    }
    if (F.dailyHours != null) {
      compared++;
      if (F.dailyHours > lim.day) probs.push('ημερήσιο ωράριο ' + nf(F.dailyHours) + ' ώρες, ενώ το όριο είναι ' + lim.day);
    }
    C.ran++;
    if (probs.length) C.add('R26a', { problems: probs.join('· ') });
    else if (compared) C.passed.push('Μαθητεία: τα στοιχεία που βρέθηκαν (ηλικία, διάρκεια, αμοιβή, ωράριο) είναι μέσα στα όρια.');
    if (C.D.night) C.add('R26b', {}, C.hit(C.D.night));
    C.add('R26c', {});
    C.notChecked.push(TXT.appScope);
  }

  function checkSpecial(C) {
    const F = C.F, prm = C.prm, D = C.D;
    if (C.service) {
      C.ran++;
      const personal = F.svcPersonal && F.svcExclusive && F.svcMonths != null && F.svcMonths >= prm.serviceMonths;
      if (personal) C.add('R24a', { months: nf(F.svcMonths) });
      if (D.subord) C.add('R24b', {}, C.hit(D.subord));
      if (!personal) C.add('R24c', {});
      C.notChecked.push(TXT.svcScope);
    }
    if (C.intern) C.notChecked.push(TXT.internScope);
    if (F.platform && !C.apprentice && !C.intern) {
      C.ran++;
      const n = F.crit.filter(Boolean).length;
      C.add(n >= prm.platformNeeded ? 'R25a' : 'R25b', { n: String(n) });
    }
    if (F.agency && C.general) {
      C.ran++;
      if (F.epaMonths != null && F.epaMonths > prm.agencyMaxMonths) C.add('R27a', { months: nf(F.epaMonths) });
      if (F.epaGap) C.add('R27b', {});
      C.add('R27c', {});
    }
  }

  /* ---------- το αποτέλεσμα ---------- */
  function analyze(text, facts, R, opts) {
    opts = opts || {};
    const C = makeCtx(text, facts, R, opts);
    const V = R.verdict;
    const looks = looksLikeContract(C.P);
    const res = { ok: true, looks: looks, findings: [], passed: [], notChecked: [], counts: { conflict: 0, check: 0, info: 0 }, facts: C.F, verdict: null };
    if (!looks.ok && !opts.force) {
      res.ok = false;
      res.verdict = { level: 'none', headline: V.notContractHeadline, sub: V.notContractSub };
      return res;
    }
    if (C.apprentice) checkApprentice(C);
    if (C.general) {
      if (C.pub) C.notChecked.push(TXT.pubScope);
      else checkEssentials(C);
      if (!C.F.kind) C.notChecked.push(TXT.noKind);
      checkPay(C);
      if (!C.pub) checkProbation(C);
      checkTerm(C);
      checkTime(C);
      if (!C.pub) checkLeave(C);
    }
    checkClauses(C);
    checkSpecial(C);
    const list = C.findings.slice().sort(function (a, b) { return (LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]) || (a.order - b.order); });
    list.forEach(function (f) { res.counts[f.level]++; });
    res.findings = list;
    res.passed = C.passed.slice();
    if (C.clauseRan) res.passed.push(fill(TXT.clausesRan, { n: String(C.clauseRan) }));
    res.notChecked = C.notChecked.concat(R.notChecked);
    const c = res.counts;
    if (c.conflict) {
      res.verdict = {
        level: 'conflict',
        headline: c.conflict === 1 ? V.conflictOne : fill(V.conflictMany, { n: String(c.conflict) }),
        sub: c.check ? (c.check === 1 ? V.subOne : fill(V.subMany, { n: String(c.check) })) : ''
      };
    } else if (c.check) {
      res.verdict = { level: 'check', headline: c.check === 1 ? V.checkOne : fill(V.checkMany, { n: String(c.check) }), sub: '' };
    } else {
      res.verdict = { level: 'ok', headline: V.okHeadline, sub: V.okSub + (C.ran === 0 ? ' ' + TXT.fewChecks : '') };
    }
    return res;
  }

  function health(R, todayIso) {
    const out = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(todayIso || '')) return out;
    const from = R.params.minWage.from;
    if (todayIso >= (parseInt(from.slice(0, 4), 10) + 1) + '-04-01') {
      out.push({ kind: 'minwage', text: 'Ο κατώτατος μισθός αναπροσαρμόζεται κάθε 1η Απριλίου. Εδώ ισχύει ο κατώτατος από ' + isoGr(from) + ' (' + fmtMoney(R.params.minWage.monthly) + '), οπότε μπορεί να υπάρχει νεότερος.' });
    }
    const age = daysBetween(R.verified, todayIso);
    if (age > R.staleAfterDays) out.push({ kind: 'age', text: 'Οι κανόνες ελέγχθηκαν τελευταία φορά στις ' + isoGr(R.verified) + ' (πριν από ' + age + ' ημέρες).' });
    return out;
  }

  function catalog(R) {
    return {
      count: R.types.length,
      groups: R.groups.map(function (g) { return { id: g.id, title: g.title, hint: g.hint, types: R.types.filter(function (t) { return t.group === g.id; }) }; }),
      special: R.special
    };
  }

  // Η αναφορά ως απλό κείμενο, για το κουμπί «Αντιγραφή».
  function toText(res, R) {
    const L = R.levels, out = [];
    out.push('ΈΛΕΓΧΟΣ ΣΥΜΒΑΣΗΣ ΕΡΓΑΣΙΑΣ', '', res.verdict.headline);
    if (res.verdict.sub) out.push(res.verdict.sub);
    res.findings.forEach(function (f, i) {
      out.push('', (i + 1) + '. [' + L[f.level] + '] ' + f.title, '   Γιατί: ' + f.why, '   Τι να κάνεις: ' + f.action);
      if (f.evidence) out.push('   Από το κείμενο: «' + f.evidence.pre + f.evidence.hit + f.evidence.post + '»');
      const basis = f.refs.map(function (k) { return R.refs[k] ? R.refs[k].label : ''; }).filter(Boolean);
      if (basis.length) out.push('   Νομική βάση: ' + basis.join(', '));
    });
    if (res.passed.length) { out.push('', 'Τι ελέγχθηκε και δεν βρέθηκε πρόβλημα:'); res.passed.forEach(function (p) { out.push('- ' + p); }); }
    if (res.notChecked.length) { out.push('', 'Τι δεν ελέγχθηκε:'); res.notChecked.forEach(function (p) { out.push('- ' + p); }); }
    out.push('', R.disclaimer);
    return out.join('\n');
  }

  return {
    analyze: analyze, extractFacts: extractFacts, emptyFacts: emptyFacts, looksLikeContract: function (t) { return looksLikeContract(prep(t)); },
    health: health, catalog: catalog, toText: toText, clear: clear,
    normMap: normMap, parseMoney: parseMoney, numVal: numVal, scanDates: function (t) { return scanDates(prep(t)); },
    monthsBetween: monthsBetween, daysBetween: daysBetween, fmtNum: fmtNum, fmtMoney: fmtMoney, fmtMonths: fmtMonths, snippet: function (t, a, b) { return snippet(prep(t), a, b); }
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = CONTRACT;
