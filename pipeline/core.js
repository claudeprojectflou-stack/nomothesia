/* LexCore — search core for the legislation page (plain script, no dependencies). */
(function (G) {
  'use strict';
  const MAP = { 'ά': 'α', 'έ': 'ε', 'ή': 'η', 'ί': 'ι', 'ό': 'ο', 'ύ': 'υ', 'ώ': 'ω', 'ϊ': 'ι', 'ϋ': 'υ', 'ΐ': 'ι', 'ΰ': 'υ', 'ς': 'σ',
    a: 'α', b: 'β', e: 'ε', h: 'η', i: 'ι', k: 'κ', m: 'μ', n: 'ν', o: 'ο', p: 'ρ', t: 'τ', u: 'υ', v: 'ν', x: 'χ', y: 'υ', z: 'ζ' };
  const MAP_RE = /[άέήίόύώϊϋΐΰςabehikmnoptuvxyz]/g;
  const norm = s => s.toLowerCase().replace(MAP_RE, c => MAP[c]);
  const isW = c => (c >= 0x3b1 && c <= 0x3c9) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57);
  const ENDS = ['ουσ', 'εισ', 'ων', 'ου', 'ησ', 'ασ', 'οσ', 'εσ', 'ια', 'ιο', 'οι', 'αι', 'α', 'ε', 'η', 'ι', 'ο', 'υ', 'ω', 'σ'];
  function stem(w) {
    if (w.length <= 4 || /^[0-9]/.test(w)) return w;
    for (const e of ENDS) if (w.endsWith(e) && w.length - e.length >= 4) return w.slice(0, -e.length);
    return w;
  }
  function phon(w) {
    return w.replace(/ου/g, '0').replace(/αυ/g, 'αφ').replace(/ευ/g, 'εφ').replace(/ει|οι|υι/g, 'ι')
      .replace(/[ηυ]/g, 'ι').replace(/ω/g, 'ο').replace(/αι/g, 'ε').replace(/([βγδζθκλμνξπρστφχψ])\1/g, '$1').replace(/0/g, 'ου');
  }
  const STOP = new Set(('και η ο το οι τα του τησ των τον την τουσ τισ ενα ενασ μια μιασ σε στο στη στην στον στα στουσ στισ με για απο ' +
    'ωσ που πωσ τι ποιο ποια ποιοσ ποιεσ ποιον ποτε αν να θα δεν μη μην ειναι ειμαι εισαι ηταν εχω εχει εχουν μπορω μπορο μπορει ' +
    'μπορουν μπορουμε μου σου μασ σασ αυτο αυτα αυτοσ αυτη αυτοι αυτεσ κατα μετα προσ χωρισ οταν οπωσ οτι πρεπει θελω ψαχνω βρω πεσ ' +
    'γινεται τροπο τροποσ καποιο καποια καποιον καποιοσ ποσο ποσα ποσοσ ισχυει ισχυουν νομοσ νομου νομο νομοι νομων νομοθεσια ' +
    'νομοθεσιασ διαταξη διαταξεισ διαταξεων αρθρο αρθρου αρθρα παρ παραγραφοσ ειτε ουτε ακομα επισησ πολυ λιγο ολα ολοι ολεσ καθε ' +
    'μονο εγω εμεισ εσυ εσεισ εδω εκει τωρα σημερα χρειαζεται χρειαζομαι κανω κανει γινει λεει λενε ποιουσ ποιεσ ποιων υπαρχει ' +
    'σχετικα σχετικο σχετικη ειναι the and of').split(/\s+/));
  // acronyms / names -> alternatives (normalised). Multi-word alternatives are matched as stemmed phrases.
  const SYN = {
    'φπα': ['φπα', 'φ.π.α', 'προστιθεμενησ αξιασ'], 'ενφια': ['ενφια', 'ε.ν.φ.ι.α', 'ενιαιοσ φοροσ ιδιοκτησιασ'],
    'κφε': ['κφε', 'κ.φ.ε', 'κωδικα φορολογιασ εισοδηματοσ'], 'κφδ': ['κφδ', 'κ.φ.δ', 'κωδικα φορολογικησ διαδικασιασ'],
    'νοκ': ['νοκ', 'ν.ο.κ', 'νεοσ οικοδομικοσ κανονισμοσ', 'οικοδομικου κανονισμου'],
    'γοκ': ['γοκ', 'γ.ο.κ', 'γενικοσ οικοδομικοσ κανονισμοσ'], 'τεε': ['τεε', 'τ.ε.ε', 'τεχνικο επιμελητηριο'],
    'ααδε': ['ααδε', 'α.α.δ.ε', 'ανεξαρτητη αρχη δημοσιων εσοδων'], 'γεμη': ['γεμη', 'γ.ε.μη', 'γ.ε.μ.η', 'γενικο εμπορικο μητρωο'],
    'ελπ': ['ελπ', 'ελληνικα λογιστικα προτυπα'], 'ικε': ['ικε', 'ι.κ.ε', 'ιδιωτικη κεφαλαιουχικη εταιρεια'],
    'επε': ['επε', 'ε.π.ε', 'εταιρεια περιορισμενησ ευθυνησ'], 'αε': ['ανωνυμη εταιρεια', 'ανωνυμεσ εταιρειεσ'],
    'κασ': ['κασ', 'κ.α.σ', 'κεντρικο αρχαιολογικο συμβουλιο'], 'σδ': ['συντελεστη δομησησ'],
    'εφκα': ['εφκα', 'ε.φ.κ.α', 'φορεα κοινωνικησ ασφαλισησ'], 'εφκ': ['εφκ', 'ε.φ.κ', 'ειδικου φορου καταναλωσησ', 'ειδικων φορων καταναλωσησ'],
    'οτα': ['οτα', 'ο.τ.α', 'τοπικησ αυτοδιοικησησ'], 'γδπρ': ['προσωπικων δεδομενων'], 'gdpr': ['προσωπικων δεδομενων'],
    'μυdατα': ['μυdατα', 'ηλεκτρονικων βιβλιων'], 'ακινητο': ['ακινητ'], 'σπιτι': ['κατοικι', 'οικι'], 'λεφτα': ['χρηματ', 'ποσ']
  };
  // English / Latin terms people use for web, apps and crypto -> Greek legal wording (keys and values normalised at load)
  const SYN_LAT = {
    'mica': ['2023/1114', 'αγορεσ κρυπτοστοιχειων', 'αγορων κρυπτοστοιχειων'], 'crypto': ['κρυπτοστοιχ', 'κρυπτονομισ', 'εικονικων νομισματων', 'εικονικα νομισματα'],
    'cryptocurrency': ['κρυπτοστοιχ', 'κρυπτονομισ', 'εικονικων νομισματων', 'εικονικα νομισματα'],
    'cryptocurrencies': ['κρυπτοστοιχ', 'κρυπτονομισ', 'εικονικων νομισματων', 'εικονικα νομισματα'],
    'bitcoin': ['κρυπτοστοιχ', 'κρυπτονομισ', 'εικονικων νομισματων', 'εικονικα νομισματα'],
    'blockchain': ['κατανεμημενου καθολικου', 'κατανεμημενο καθολικο', 'αλυσιδα συστοιχιων', 'blockchain'],
    'dlt': ['κατανεμημενου καθολικου', 'κατανεμημενο καθολικο'],
    'casp': ['παροχοι υπηρεσιων κρυπτοστοιχειων', 'παροχων υπηρεσιων κρυπτοστοιχειων', 'παροχο υπηρεσιων κρυπτοστοιχειων'],
    'dsa': ['2022/2065', 'ψηφιακων υπηρεσιων'], 'dma': ['2022/1925', 'ψηφιακων αγορων'], 'p2b': ['2019/1150', 'επιγραμμικων υπηρεσιων διαμεσολαβησησ'],
    'gdpr': ['προσωπικων δεδομενων', '2016/679'], 'nis2': ['κυβερνοασφαλει', '2022/2555'], 'nis': ['κυβερνοασφαλει', 'ασφαλειασ συστηματων δικτυου'],
    'dora': ['2022/2554', 'ψηφιακη επιχειρησιακη ανθεκτικοτητα'], 'psd2': ['υπηρεσιων πληρωμων', '2015/2366'],
    'aml': ['νομιμοποιησησ εσοδων', 'ξεπλυμα'], 'kyc': ['δεουσα επιμελεια', 'δεουσασ επιμελειασ'],
    'dac6': ['2018/822', 'διασυνοριακων ρυθμισεων'], 'dac7': ['2021/514', 'διαχειριστεσ πλατφορμων', 'διαχειριστων πλατφορμων'],
    'dac8': ['2023/2226', 'κρυπτοστοιχ'], 'carf': ['πλαισιο αναφορασ κρυπτοστοιχειων', 'κρυπτοστοιχ'],
    'crs': ['κοινο προτυπο αναφορασ', 'κοινου προτυπου αναφορασ', 'χρηματοοικονομικων λογαριασμων'], 'pillar': ['ελαχιστου επιπεδου φορολογιασ'],
    'ecommerce': ['ηλεκτρονικου εμποριου', 'ηλεκτρονικο εμποριο', 'εξ αποστασεωσ'], 'eshop': ['ηλεκτρονικου εμποριου', 'ηλεκτρονικο εμποριο', 'εξ αποστασεωσ'],
    'shop': ['ηλεκτρονικου εμποριου', 'ηλεκτρονικο εμποριο', 'εξ αποστασεωσ'], 'online': ['επιγραμμικ', 'διαδικτυακ', 'ηλεκτρονικου εμποριου'],
    'app': ['ψηφιακου περιεχομενου', 'ψηφιακων υπηρεσιων', 'κινητεσ συσκευεσ', 'φορητεσ συσκευεσ'], 'apps': ['ψηφιακου περιεχομενου', 'ψηφιακων υπηρεσιων', 'κινητεσ συσκευεσ', 'φορητεσ συσκευεσ'],
    'web': ['διαδικτυ', 'ιστοτοπ', 'ηλεκτρονικου εμποριου'], 'website': ['ιστοτοπ', 'ιστοσελιδ', 'διαδικτυακ'], 'site': ['ιστοτοπ', 'ιστοσελιδ', 'διαδικτυακ'],
    'cookies': ['τερματικο εξοπλισμο', 'τερματικου εξοπλισμου', 'cookies'], 'cookie': ['τερματικο εξοπλισμο', 'τερματικου εξοπλισμου', 'cookies'],
    'spam': ['αυτοκλητ', 'ζητηθεισα επικοινωνια'], 'startup': ['νεοφυ'], 'startups': ['νεοφυ'],
    'nomad': ['ψηφιακων νομαδων', 'ψηφιακοι νομαδεσ'], 'nomads': ['ψηφιακων νομαδων', 'ψηφιακοι νομαδεσ'], 'ai': ['τεχνητησ νοημοσυνησ']
  };
  for (const k in SYN_LAT) SYN[norm(k)] = SYN_LAT[k].map(norm);
  for (const k of Object.keys(SYN)) { const nk = norm(k); if (!SYN[nk]) SYN[nk] = SYN[k]; }
  const CODE_REFS = {
    'ακ': { ids: ['code:AK'] }, 'κπολδ': { ids: ['code:KPolD'] }, 'κπδ': { ids: ['code:KPoinD'], laws: [['4620', 2019]] },
    'πκ': { ids: ['code:PK'], laws: [['4619', 2019]] }, 'κφε': { laws: [['4172', 2013]] },
    'κφδ': { laws: [['4174', 2013], ['4987', 2022], ['5104', 2024]] }, 'νοκ': { laws: [['4067', 2012]] },
    'ελπ': { laws: [['4308', 2014]] }, 'κδ': { ids: ['code:KD'], laws: [['4194', 2013]] }
  };
  const CODE_ART_ONLY = { 'φπα': { laws: [['2859', 2000], ['5144', 2024]] } };
  const SYN_STEM = { 'αυθαιρεσ': ['αυθαιρετ'], 'αυθαιρετ': ['αυθαιρεσ'], 'μεταβιβασ': ['μεταβιβαζ'], 'πολεοδομ': ['πολεοδομικ'] };
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function altFor(phrase) {
    const ws = phrase.split(' ').filter(Boolean);
    if (ws.length === 1) return { t: 'p', s: ws[0].includes('.') ? ws[0] : stem(ws[0]) };
    return { t: 'r', src: ws.map(w => esc(stem(w))).join('[α-ωa-z0-9]* +') };
  }

  function parseQuery(q) {
    let s = ' ' + norm(q || '') + ' ';
    const lawRefs = [];
    s = s.replace(/([^α-ωa-z0-9])(?:(ν|πδ|π\.δ|πνπ|νομοσ|νομου|νομο)\.?\s*)?([0-9]{1,4})\s*\/\s*([0-9]{2,4})(?![0-9])/g, (m, pre, kind, no, yr) => {
      let y = +yr; if (yr.length === 2) y = y <= 30 ? 2000 + y : 1900 + y;
      lawRefs.push({ no: String(+no), year: y, kind: kind || '' }); return pre + ' ';
    });
    s = s.replace(/([^α-ωa-z0-9])(ν|πδ|π\.δ)\.?\s*([0-9]{2,4})(?![0-9/])/g, (m, pre, kind, no) => {
      lawRefs.push({ no: String(+no), year: 0, kind }); return pre + ' ';
    });
    let artRef = '';
    s = s.replace(/αρθρ[α-ω]*\.?\s*([0-9]{1,4})\s*([α-ω](?![α-ω0-9]))?/g, (m, n, l) => { artRef = n + (l || ''); return ' '; });
    s = s.replace(/κ\.?\s*πολ\.?\s*δ\.?/g, ' κπολδ ').replace(/κ\.?\s*ποιν\.?\s*δ\.?/g, ' κπδ ');
    s = s.replace(/(^|[^α-ωa-z0-9.])((?:[α-ωa-z]\.)+[α-ωa-z]?)(?=[^α-ωa-z0-9]|$)/g, (m, p, a) => p + a.replace(/\./g, ''));
    let toks = s.split(/[^α-ωa-z0-9]+/).filter(Boolean);
    const docRefs = { ids: new Set(), laws: [] };
    const hasCode = toks.some(t => CODE_REFS[t] || CODE_ART_ONLY[t]);
    if (hasCode && !artRef) {
      const k = toks.findIndex(t => /^[0-9]{1,4}[α-ω]?$/.test(t) && !(+t >= 1990 && +t <= 2030));
      if (k >= 0) { artRef = toks[k]; toks.splice(k, 1); }
    }
    toks = toks.filter(t => {
      const ref = CODE_REFS[t] || (artRef && CODE_ART_ONLY[t]);
      if (!ref) return true;
      (ref.ids || []).forEach(x => docRefs.ids.add(x));
      (ref.laws || []).forEach(([no, year]) => docRefs.laws.push({ no, year }));
      return false;
    });
    const terms = [], seen = new Set();
    for (const tok of toks) {
      if (STOP.has(tok)) continue;
      let alts;
      if (/^[0-9]+$/.test(tok)) {
        if (tok.length < 2) continue;
        alts = [{ t: 'x', s: tok }];
        const v = +tok;
        if (tok.length >= 3 && tok.length <= 4 && !(v >= 1990 && v <= 2030)) lawRefs.push({ no: String(v), year: 0, loose: true });
      } else if (SYN[tok]) {
        alts = SYN[tok].map(altFor);
      } else {
        if (tok.length < 3) continue;
        const st = stem(tok);
        alts = [{ t: 'p', s: st }];
        for (const k in SYN_STEM) if (st.startsWith(k)) SYN_STEM[k].forEach(x => alts.push({ t: 'p', s: x }));
      }
      const key = alts.map(a => a.s || a.src).join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      terms.push({ raw: tok, alts });
    }
    return { terms, lawRefs, artRef, docRefs };
  }
  // does a catalog doc match the explicit references of the query? 2 = strict, 1 = loose (a bare number), 0 = no
  function refHit(pq, doc) {
    if (pq.docRefs.ids.has(doc.id) || pq.docRefs.laws.some(r => doc.no === r.no && doc.year === r.year && doc.k !== 'CODE')) return 2;
    let best = 0;
    for (const r of pq.lawRefs) if (doc.no === r.no && (!r.year || doc.year === r.year) && doc.k !== 'CODE') best = Math.max(best, r.loose ? 1 : 2);
    return best;
  }
  const hasRefs = pq => pq.lawRefs.length > 0 || pq.docRefs.ids.size > 0 || pq.docRefs.laws.length > 0;

  // every occurrence of an alternative in text T, starting at a word boundary
  // every occurrence over the whole text once, cached on the alternative (big index texts only)
  function allPos(T, alt) {
    const P = [], Ls = [];
    rawScan(T, alt, 0, T.length, (p, l) => { P.push(p); Ls.push(l); });
    alt.pos = Int32Array.from(P); alt.len = Int32Array.from(Ls); alt.posT = T;
  }
  function scanAll(T, alt, from, to, cb) {
    if (T.length < 200000) { rawScan(T, alt, from, to, cb); return; }
    if (alt.posT !== T) allPos(T, alt);
    const P = alt.pos, Ls = alt.len;
    let lo = 0, hi = P.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (P[mid] < from) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < P.length && P[i] < to; i++) cb(P[i], Ls[i]);
  }
  function rawScan(T, alt, from, to, cb) {
    if (alt.t === 'r') {
      const re = alt.re || (alt.re = new RegExp('(^|[^α-ωa-z0-9])(' + alt.src + ')', 'g'));
      re.lastIndex = from;
      let m;
      while ((m = re.exec(T)) && m.index < to) {
        const p = m.index + m[1].length;
        cb(p, m[2].length);
        re.lastIndex = p + 1;
      }
      return;
    }
    const s = alt.s, L = s.length;
    let p = T.indexOf(s, from);
    while (p !== -1 && p < to) {
      if ((p === 0 || !isW(T.charCodeAt(p - 1))) && (alt.t !== 'x' || !isW(T.charCodeAt(p + L)))) {
        let e = p + L;
        if (alt.t === 'p') while (e < T.length && isW(T.charCodeAt(e))) e++;
        cb(p, e - p);
      }
      p = T.indexOf(s, p + 1);
    }
  }

  // edit distance capped at max; a swap of two neighbouring letters counts as one edit
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let pp = null, prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (pp && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
        cur.push(v);
        if (v < best) best = v;
      }
      if (best > max) return max + 1;
      pp = prev;
      prev = cur;
    }
    return prev[b.length];
  }

  // a and b differ only by two neighbouring letters swapped
  function swapped(a, b) {
    if (a.length !== b.length) return false;
    let k = 0;
    while (k < a.length && a[k] === b[k]) k++;
    return k < a.length - 1 && a[k] === b[k + 1] && a[k + 1] === b[k] && a.slice(k + 2) === b.slice(k + 2);
  }
  class Speller {
    constructor(words) { this.w = words; this.n = null; }
    init() {
      if (this.n) return;
      this.n = this.w.map(norm);
      this.p = this.n.map(phon);
      this.ps = this.n.map(x => phon(stem(x)));
    }
    // The most frequent word that a token missing from the texts probably meant: { i, sure } or null.
    // sure: it sounds the same (accents, ι/η/υ/ει/οι, ο/ω, ε/αι, double letters, or it starts a longer word) or
    // two neighbouring letters are swapped, so the search can switch to it. Any other one- or two-letter
    // difference is only offered as a suggestion: such a token is as often a correct word that these texts
    // simply do not contain («κβαντικός», «ορειβασία», «κλωνοποίηση») as a typo.
    fix(tok) {
      this.init();
      const ps = phon(stem(tok));
      if (ps.length < 4) return null;
      for (let i = 0; i < this.p.length; i++) if (this.p[i].startsWith(ps) || this.ps[i] === ps) return { i, sure: true };
      const pt = phon(tok);  // swaps are also checked on the whole word, since the stem cuts off a swapped ending («-ςο»)
      if (pt.length >= 5) for (let i = 0; i < this.p.length; i++) if (this.p[i].length === pt.length && swapped(this.p[i], pt)) return { i, sure: true };
      const max = ps.length >= 9 ? 2 : ps.length >= 5 ? 1 : 0;
      let bi = -1, bd = max + 1;
      for (let i = 0; i < this.ps.length && bd > 1; i++) {
        const c = this.ps[i];
        if (c[0] !== ps[0] || Math.abs(c.length - ps.length) > max) continue;
        const d = lev(c, ps, bd - 1);
        if (d < bd) { bd = d; bi = i; }
      }
      return bi < 0 ? null : { i: bi, sure: bd === 1 && swapped(this.ps[bi], ps) };
    }
  }

  class Index {
    // recs: [docIdx, label, heading, text]
    constructor(recs) {
      const n = this.n = recs.length;
      this.doc = new Int32Array(n);
      this.off = new Int32Array(n + 1);
      this.hl = new Int32Array(n);
      this.label = new Array(n);
      this.head = new Array(n);
      this.num = new Array(n);
      this.byDoc = new Map();
      const parts = new Array(n);
      let pos = 0;
      for (let i = 0; i < n; i++) {
        const r = recs[i];
        this.doc[i] = r[0];
        this.label[i] = r[1];
        this.head[i] = r[2];
        const m = /^Άρθρο\s+([0-9]+[Α-Ωα-ωA-Za-z]?)/.exec(r[1]);
        this.num[i] = m ? norm(m[1]) : norm(r[1].replace(/^Άρθρο\s+/, '').replace(/\s*\(.*$/, ''));
        const seg = r[2] + '\n' + r[3];
        parts[i] = seg;
        this.off[i] = pos;
        this.hl[i] = r[2].length + 1;
        pos += seg.length + 1;
        let list = this.byDoc.get(r[0]);
        if (!list) this.byDoc.set(r[0], list = []);
        list.push(i);
      }
      this.off[n] = pos;
      this.O = parts.join('\u0001') + '\u0001';
      parts.length = 0;
      recs.length = 0;
      this.T = norm(this.O);
      this.aligned = this.T.length === this.O.length;
      let tot = 0;
      for (let i = 0; i < n; i++) tot += this.off[i + 1] - this.off[i];
      this.avg = tot / Math.max(1, n);
    }
    text(i) { return this.O.slice(this.off[i] + this.hl[i], this.off[i + 1] - 1); }
    // tf per article for one term (all its alternatives)
    countTerm(term) {
      const tf = new Uint16Array(this.n), hd = new Uint8Array(this.n);
      const T = this.T, off = this.off, hl = this.hl;
      let df = 0;
      for (const alt of term.alts) {
        let a = 0;
        scanAll(T, alt, 0, T.length, p => {
          while (off[a + 1] <= p) a++;
          if (tf[a] === 0) df++;
          if (tf[a] < 60000) tf[a]++;
          if (p < off[a] + hl[a] && hd[a] < 255) hd[a]++;
        });
      }
      return { tf, hd, df };
    }
    hits(i, terms, inHeading) {
      const s = this.off[i] + (inHeading ? 0 : this.hl[i]);
      const e = inHeading ? this.off[i] + this.hl[i] - 1 : this.off[i + 1] - 1;
      const out = [];
      terms.forEach((t, k) => t.alts.forEach(alt => scanAll(this.T, alt, s, e, (p, len) => {
        if (p + len <= e) out.push([p - s, len, k]);
      })));
      out.sort((x, y) => x[0] - y[0]);
      return out;
    }
  }

  // docs: catalog objects; ctx: {prof, docIds:Set|null, cat:'', titleNorm: Map(doc->normalised title)}
  function search(ix, speller, q, ctx) {
    const pq = parseQuery(q);
    const fixes = [], sugg = [];
    const stats = [];
    for (const term of pq.terms) {
      let c = ix.countTerm(term);
      if (c.df === 0 && speller && term.alts.length === 1 && term.alts[0].t === 'p' && !/^[0-9]/.test(term.raw)) {
        const f = speller.fix(term.raw);
        if (f) {
          const alt = { t: 'p', s: stem(speller.n[f.i]) };
          const nc = ix.countTerm({ alts: [alt] });
          if (nc.df > 0 && !f.sure) sugg.push([term.raw, speller.w[f.i]]);
          else if (nc.df > 0) {
            fixes.push([term.raw, speller.w[f.i]]);
            term.alts = [alt];
            for (const k in SYN_STEM) if (alt.s.startsWith(k)) SYN_STEM[k].forEach(x => term.alts.push({ t: 'p', s: x }));
            c = term.alts.length > 1 ? ix.countTerm(term) : nc;
          }
        }
      }
      stats.push(c);
    }
    const miss = pq.terms.filter((t, k) => !stats[k].df).map(t => t.raw);
    const T = pq.terms.length, N = ix.n, k1 = 1.2, b = 0.5;
    const idf = stats.map(c => Math.log(1 + (N - c.df + 0.5) / (c.df + 0.5)));
    const docs = ctx.docs, allow = ctx.allow;
    const refs = hasRefs(pq);
    const rh = new Map();
    const lawHit = d => { let v = rh.get(d); if (v === undefined) rh.set(d, v = refHit(pq, d)); return v; };
    const aScore = new Float64Array(N);
    const cand = [];
    for (let a = 0; a < N; a++) {
      if (allow && !allow(ix.doc[a])) continue;
      let s = 0, m = 0;
      const len = (ix.off[a + 1] - ix.off[a]) / ix.avg;
      for (let t = 0; t < T; t++) {
        const tf = stats[t].tf[a];
        if (!tf) continue;
        m++;
        const f = tf + 2 * stats[t].hd[a];
        s += idf[t] * (f * (k1 + 1)) / (f + k1 * (1 - b + b * len));
      }
      if (T && m) s *= (m / T) ** 2;
      const artMatch = pq.artRef && ix.num[a] === pq.artRef;
      if (artMatch) s = (s || 0.5) * 4;
      if (!s) continue;
      if (refs) { const h = lawHit(docs[ix.doc[a]]); if (h) s *= artMatch ? 40 : (T ? 3 : 6); }
      aScore[a] = s;
      cand.push(a);
    }
    // proximity bonus for the strongest candidates
    cand.sort((x, y) => aScore[y] - aScore[x]);
    if (T > 1) {
      for (const a of cand.slice(0, 400)) {
        const h = ix.hits(a, pq.terms, false);
        if (new Set(h.map(x => x[2])).size < 2) continue;
        let best = 1e9;
        for (let i = 0; i < h.length; i++) {
          const seen = new Set();
          for (let j = i; j < h.length && h[j][0] - h[i][0] < 1200; j++) {
            seen.add(h[j][2]);
            if (seen.size === Math.min(T, 4)) { best = Math.min(best, h[j][0] - h[i][0]); break; }
          }
        }
        aScore[a] *= best < 160 ? 1.7 : best < 450 ? 1.35 : best < 1200 ? 1.1 : 1;
      }
    }
    // aggregate per doc
    const byDoc = new Map();
    for (const a of cand) {
      const d = ix.doc[a];
      let e = byDoc.get(d);
      if (!e) byDoc.set(d, e = { d, arts: [] });
      e.arts.push(a);
    }
    // title-only matches (and direct law references)
    const tmatch = d => {
      const tn = ctx.titleNorm(d);
      let m = 0;
      for (const term of pq.terms) {
        let ok = false;
        for (const alt of term.alts) { scanAll(tn, alt, 0, tn.length, () => { ok = true; }); if (ok) break; }
        if (ok) m++;
      }
      return m;
    };
    if (refs || T) {
      for (const d of ctx.members) {
        if (byDoc.has(d)) continue;
        const doc = docs[d];
        const lh = refs && lawHit(doc);
        const tm = T ? tmatch(d) : 0;
        if (lh || (T && tm === T)) byDoc.set(d, { d, arts: [], titleOnly: true });
      }
    }
    const out = [];
    for (const e of byDoc.values()) {
      const doc = docs[e.d];
      e.arts.sort((x, y) => aScore[y] - aScore[x]);
      const sc = e.arts.slice(0, 3).map(a => aScore[a]);
      let s = (sc[0] || 0) + 0.25 * (sc[1] || 0) + 0.1 * (sc[2] || 0);
      const tm = T ? tmatch(e.d) / T : 0;
      if (e.titleOnly) s = 0.6 * T * tm + 0.5;
      const tier = doc.p[ctx.prof] ? doc.p[ctx.prof][0] : 'A';
      s *= (tier === 'K' ? 1.3 : tier === 'B' ? 0.8 : 1) * (doc.k === 'CODE' ? 1.15 : 1) * (1 + 1.2 * tm * tm);
      const h = refs ? lawHit(doc) : 0;
      if (h) s *= h === 2 ? (T ? 3 : 30) : (T ? 1.5 : 4);
      e.score = s;
      e.ref = h;
      out.push(e);
    }
    // an explicit reference with nothing else to look for: show only the referenced documents
    if (refs && !T && out.some(e => e.ref === 2)) for (let i = out.length - 1; i >= 0; i--) if (out[i].ref !== 2) out.splice(i, 1);
    out.sort((x, y) => y.score - x.score || (docs[y.d].d > docs[x.d].d ? 1 : -1));
    return { pq, fixes, sugg, miss, results: out, aScore, nArts: cand.length };
  }

  // title search across the whole catalog (the "all" view)
  function searchTitles(docs, tnorm, speller, q, allow) {
    const pq = parseQuery(q);
    const fixes = [];
    const T = pq.terms.length;
    const df = pq.terms.map(term => {
      let c = 0;
      for (let d = 0; d < docs.length; d++) {
        const tn = tnorm[d];
        let ok = false;
        for (const alt of term.alts) { scanAll(tn, alt, 0, tn.length, () => { ok = true; }); if (ok) break; }
        if (ok) c++;
      }
      return c;
    });
    const sugg = [];
    pq.terms.forEach((term, k) => {
      if (df[k] || !speller || term.alts.length !== 1 || term.alts[0].t !== 'p' || /^[0-9]/.test(term.raw)) return;
      const f = speller.fix(term.raw);
      if (f && !f.sure) sugg.push([term.raw, speller.w[f.i]]);
      else if (f) { fixes.push([term.raw, speller.w[f.i]]); term.alts = [{ t: 'p', s: stem(speller.n[f.i]) }]; df[k] = 1; }
    });
    const miss = pq.terms.filter((t, k) => !df[k]).map(t => t.raw);
    const N = docs.length;
    const idf = df.map(c => Math.log(1 + N / (c + 1)));
    const out = [];
    for (let d = 0; d < N; d++) {
      if (allow && !allow(d)) continue;
      const doc = docs[d];
      let s = 0, m = 0;
      pq.terms.forEach((term, k) => {
        let ok = false;
        for (const alt of term.alts) { scanAll(tnorm[d], alt, 0, tnorm[d].length, () => { ok = true; }); if (ok) break; }
        if (ok) { m++; s += idf[k]; }
      });
      if (T) { if (!m) continue; s *= (m / T) ** 2 / (1 + tnorm[d].length / 220); }
      const lh = refHit(pq, doc);
      if (hasRefs(pq)) { if (lh) s = (s || 1) * (lh === 2 ? 50 : 5); else if (!T) continue; }
      if (!T && !hasRefs(pq)) continue;
      if (s > 0) out.push({ d, score: s });
    }
    out.sort((x, y) => y.score - x.score || (docs[y.d].d > docs[x.d].d ? 1 : -1));
    return { pq, fixes, sugg, miss, results: out };
  }

  const escH = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // text[s:e] as HTML with the hits marked; newlines become paragraph breaks (or spaces)
  function markup(text, s, e, hits, para) {
    let out = '', p = s;
    for (const [hp, hl] of hits) {
      if (hp + hl <= p || hp >= e) continue;
      const a = Math.max(hp, p), b = Math.min(hp + hl, e);
      out += escH(text.slice(p, a)) + '<mark>' + escH(text.slice(a, b)) + '</mark>';
      p = b;
    }
    out += escH(text.slice(p, e));
    return para ? '<p>' + out.replace(/\n/g, '</p><p>') + '</p>' : out.replace(/\n/g, ' ');
  }
  function snippet(ix, a, terms, width) {
    width = width || 260;
    const text = ix.text(a);
    const hits = ix.aligned ? ix.hits(a, terms, false) : [];
    let ws = 0;
    if (hits.length) {
      let best = -1, bi = 0;
      for (let i = 0; i < hits.length; i++) {
        const set = new Set();
        for (let j = i; j < hits.length && hits[j][0] - hits[i][0] < width - 60; j++) set.add(hits[j][2]);
        if (set.size > best) { best = set.size; bi = i; }
      }
      ws = Math.max(0, hits[bi][0] - 70);
      if (ws > 0) { const sp = text.lastIndexOf(' ', ws); if (sp > ws - 25) ws = sp + 1; }
    }
    let we = Math.min(text.length, ws + width);
    if (we < text.length) { const sp = text.indexOf(' ', we); if (sp > 0 && sp - we < 25) we = sp; }
    return (ws > 0 ? '… ' : '') + markup(text, ws, we, hits, false) + (we < text.length ? ' …' : '');
  }
  function headingHTML(ix, a, terms) {
    const h = ix.head[a] || '';
    return markup(h, 0, h.length, ix.aligned && h ? ix.hits(a, terms, true) : [], false);
  }
  function articleHTML(ix, a, terms) {
    const text = ix.text(a);
    return markup(text, 0, text.length, ix.aligned && terms.length ? ix.hits(a, terms, false) : [], true);
  }

  G.LexCore = { norm, stem, phon, parseQuery, scanAll, Index, Speller, search, searchTitles, isW, snippet, headingHTML, articleHTML, escH };
})(typeof window !== 'undefined' ? window : globalThis);
