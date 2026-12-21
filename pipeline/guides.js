// guides.js — «Οδηγοί διαδικασιών»: καθαρή λογική, χωρίς DOM, δοκιμάζεται με node.
// Δουλεύει πάνω στο αρχείο v3/odigoi-1.json που γράφει το guides.py: καθαρίζει τα δεδομένα, ψάχνει οδηγούς, διαλέγει το σωστό
// άρθρο όταν ένα κουμπί ζητά «άρθρο 72 του νόμου Χ», και γράφει τον οδηγό ως απλό κείμενο για αντιγραφή.
// Τίποτα δεν στέλνεται πουθενά και τίποτα δεν αποθηκεύεται.
const GUIDES = (function () {
  'use strict';

  const MARKS = /\p{M}/gu;
  /** Πεζά, χωρίς τόνους, σ στη θέση του ς, ένα κενό ανάμεσα στις λέξεις. */
  function fold(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(MARKS, '').toLowerCase().replace(/ς/g, 'σ').replace(/[\s\u00a0]+/g, ' ').trim();
  }

  const isStr = v => typeof v === 'string';
  const strs = v => (Array.isArray(v) ? v.filter(isStr) : []);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const HTTPS = /^https:\/\/[^\s<>"'`\\]+$/i;

  function cleanItems(v) {
    return (Array.isArray(v) ? v : []).filter(x => x && isStr(x.t) && isStr(x.d)).map(x => ({ t: x.t, d: x.d, r: strs(x.r) }));
  }

  /**
   * Ελέγχει και καθαρίζει το περιεχόμενο του odigoi-1.json. Επιστρέφει null αν δεν είναι αυτό που περιμένουμε (τότε η σελίδα λέει ότι
   * οι οδηγοί δεν φόρτωσαν). Ένας οδηγός που δεν έχει id, τίτλο ή βήματα παραλείπεται· οι υπόλοιποι μένουν.
   */
  function clean(raw) {
    if (!raw || raw.v !== 1 || !Array.isArray(raw.groups) || !Array.isArray(raw.guides) || !raw.byDoc || typeof raw.byDoc !== 'object') return null;
    const groups = raw.groups.filter(g => g && isStr(g.id) && isStr(g.title)).map(g => ({ id: g.id, title: g.title, desc: isStr(g.desc) ? g.desc : '' }));
    const gid = new Set(groups.map(g => g.id));
    const guides = [], byId = Object.create(null);
    for (const g of raw.guides) {
      if (!g || !isStr(g.id) || !isStr(g.title) || !/^[a-z0-9-]{1,60}$/.test(g.id) || own(byId, g.id)) continue;
      const steps = cleanItems(g.steps);
      if (!steps.length || !gid.has(g.group)) continue;
      const refs = Object.create(null);
      for (const k of Object.keys(g.refs && typeof g.refs === 'object' ? g.refs : {})) {
        const r = g.refs[k];
        if (!r || typeof r !== 'object' || !isStr(r.label)) continue;
        if (r.ext) { if (!isStr(r.ext) || !HTTPS.test(r.ext)) continue; refs[k] = { ext: r.ext, label: r.label, ok: r.ok !== false, stale: [] }; continue; }
        if (!isStr(r.doc)) continue;
        refs[k] = { doc: r.doc, art: isStr(r.art) ? r.art : '', label: r.label, eff: isStr(r.eff) ? r.eff : '', ok: r.ok !== false, stale: Array.isArray(r.stale) ? r.stale : [] };
      }
      const keep = items => items.map(x => Object.assign({}, x, { r: x.r.filter(id => own(refs, id)) }));
      const one = {
        id: g.id, group: g.group, title: g.title, short: isStr(g.short) ? g.short : '', lead: isStr(g.lead) ? g.lead : '',
        profs: strs(g.profs), kw: strs(g.kw), lawyer: isStr(g.lawyer) ? g.lawyer : '',
        notes: keep(cleanItems(g.notes)), steps: keep(steps), limits: keep(cleanItems(g.limits)), cost: keep(cleanItems(g.cost)),
        win: strs(g.win), mistakes: strs(g.mistakes), after: strs(g.after), see: strs(g.see),
        links: (Array.isArray(g.links) ? g.links : []).filter(l => l && isStr(l.t) && isStr(l.u) && HTTPS.test(l.u)).map(l => ({ t: l.t, u: l.u })),
        checked: isStr(g.checked) ? g.checked : '', refs,
        bad: strs(g.bad).filter(id => own(refs, id)), stale: strs(g.stale).filter(id => own(refs, id))
      };
      one.see = one.see.filter(id => id !== one.id);
      guides.push(one);
      byId[one.id] = one;
    }
    for (const g of guides) g.see = g.see.filter(id => own(byId, id));
    const byDoc = Object.create(null);
    for (const k of Object.keys(raw.byDoc)) {
      const ids = strs(raw.byDoc[k]).filter(id => own(byId, id));
      if (ids.length) byDoc[k] = ids;
    }
    return { groups, guides, byId, byDoc };
  }

  /** Οι οδηγοί που ταιριάζουν στο κείμενο (όλες οι λέξεις πρέπει να υπάρχουν κάπου) και στην ομάδα, με τους πιο σχετικούς πρώτους. */
  function search(data, q, group) {
    const words = fold(q).split(' ').filter(Boolean);
    const gt = Object.create(null);
    for (const g of data.groups) gt[g.id] = fold(g.title);
    const out = [];
    data.guides.forEach((g, i) => {
      if (group && g.group !== group) return;
      if (!words.length) { out.push({ g, score: 0, i }); return; }
      const title = fold(g.title), kw = fold(g.kw.join(' ')), short = fold(g.short + ' ' + g.lead), steps = fold(g.steps.map(s => s.t).join(' ')), grp = gt[g.group] || '';
      let score = 0;
      for (const w of words) {
        let s = 0;
        if (title.includes(w)) s = 6;
        else if (kw.includes(w)) s = 4;
        else if (grp.includes(w)) s = 3;
        else if (short.includes(w)) s = 2;
        else if (steps.includes(w)) s = 1;
        if (!s) return;
        score += s;
      }
      out.push({ g, score, i });
    });
    out.sort((a, b) => b.score - a.score || a.i - b.i);
    return out.map(x => x.g);
  }

  /** [{group, items}] με τη σειρά των ομάδων του αρχείου, χωρίς κενές ομάδες. */
  function byGroup(data, list) {
    const out = [];
    for (const gr of data.groups) {
      const items = list.filter(g => g.group === gr.id);
      if (items.length) out.push({ group: gr, items });
    }
    return out;
  }

  /** Οι παράγραφοι ενός κειμένου: κάθε αλλαγή γραμμής ξεκινά νέα. */
  function pars(s) { return String(s == null ? '' : s).split(/\n+/).map(x => x.trim()).filter(Boolean); }

  /** «#odigoi/agogi» -> «agogi»· οτιδήποτε άλλο -> ''. */
  function routeOf(hash) {
    const m = /^#[^/]+\/([a-z0-9-]{1,60})\/?$/.exec(String(hash || ''));
    return m ? m[1] : '';
  }

  /**
   * Ποιο από τα κομμάτια ενός νόμου να ανοίξει για «Άρθρο want». cands: [{a, label, len}] (a: ό,τι χρειάζεται ο αναγνώστης,
   * label: «Άρθρο 72» ή «Άρθρο 72 (1/3)», len: μήκος του κειμένου). Δεν ανοίγει ποτέ άλλο άρθρο στη θέση του ζητούμενου.
   * Τα μεγάλα άρθρα σπάνε σε κομμάτια· ανοίγει το πρώτο. Αν το ίδιο όνομα υπάρχει πολλές φορές (π.χ. ένα σύντομο λήμμα του πίνακα
   * περιεχομένων ενός κώδικα και το πραγματικό άρθρο), κερδίζει το μακρύτερο κείμενο.
   */
  function pickArt(cands, want) {
    const w = String(want || '').replace(/\s+/g, '');
    if (!w) return undefined;
    let best, bl = -1;
    for (const c of cands) {
      const m = /^Άρθρο(.+?)(?:\((\d+)\/\d+\))?$/.exec(String(c.label || '').replace(/[\s\u00a0]+/g, ''));
      if (!m || m[1] !== w || (m[2] && m[2] !== '1')) continue;
      if (c.len > bl) { bl = c.len; best = c.a; }
    }
    return best;
  }

  /** Με ποια σειρά να δοκιμαστούν τα επαγγέλματα για να βρεθεί ένας νόμος: το τρέχον, αυτά του οδηγού, μετά τα υπόλοιπα. */
  function profOrder(has, cur, guideProfs) {
    const seen = new Set(), out = [];
    for (const p of [cur].concat(guideProfs || [], has)) if (p && has.includes(p) && !seen.has(p)) { seen.add(p); out.push(p); }
    return out;
  }

  const dm = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${+m[3]}/${+m[2]}/${m[1]}` : ''; };

  /** Πόσες παραπομπές του οδηγού δεν επαληθεύτηκαν ή έχουν νεότερη τροποποίηση που δεν έχει ελεγχθεί. */
  function health(g) {
    return { bad: g.bad.length, stale: g.stale.length, ok: !g.bad.length && !g.stale.length };
  }

  const DISCLAIMER = 'Ο οδηγός γράφτηκε με τη βοήθεια AI και ελέγχεται αυτόματα απέναντι στα κείμενα των νόμων της βάσης· δεν είναι νομική συμβουλή και δεν εγγυάται αποτέλεσμα. Ισχύει πάντα το επίσημο κείμενο του ΦΕΚ, που μπορεί να έχει τροποποιηθεί.';

  /** Κεφαλαία χωρίς τόνο (ΒΗΜΑΤΑ, όχι ΒΉΜΑΤΑ), όπως γράφονται τα κεφαλαία ελληνικά· κρατά τη διαλυτικά (Ϊ, Ϋ). */
  const caps = (s) => String(s).normalize('NFD').replace(/\u0301/g, '').normalize('NFC').toUpperCase();

  /** Ο οδηγός ως απλό κείμενο (για αντιγραφή και εκτύπωση). */
  function toText(g) {
    const refText = (item) => {
      const labels = item.r.map(id => g.refs[id]).filter(Boolean).map(r => r.label + (r.eff ? ` (${r.eff})` : '') + (r.ext ? ` — ${r.ext}` : ''));
      return labels.length ? `Νομική βάση: ${labels.join(' · ')}` : '';
    };
    const sect = (title, items, numbered) => {
      if (!items.length) return [];
      const out = ['', caps(title)];
      items.forEach((it, i) => {
        out.push('', `${numbered ? `${i + 1}. ` : '- '}${it.t}`);
        for (const p of pars(it.d)) out.push(p);
        const rt = refText(it);
        if (rt) out.push(rt);
      });
      return out;
    };
    const list = (title, items) => (items.length ? ['', caps(title), ...items.map(x => `- ${x}`)] : []);
    const out = [g.title, '', ...pars(g.lead)];
    out.push(...sect('Πριν ξεκινήσεις', g.notes, false));
    if (g.lawyer) out.push('', 'ΧΡΕΙΑΖΕΣΑΙ ΔΙΚΗΓΟΡΟ;', ...pars(g.lawyer));
    out.push(...sect('Βήματα', g.steps, true));
    out.push(...sect('Προθεσμίες, όρια και τι δεν καλύπτεται', g.limits, false));
    out.push(...sect('Κόστη και παράβολα', g.cost, false));
    out.push(...list('Τι κρίνει το αποτέλεσμα', g.win), ...list('Συνηθισμένα λάθη', g.mistakes), ...list('Τι ακολουθεί', g.after));
    if (g.links.length) out.push('', 'ΕΠΙΣΗΜΟΙ ΣΥΝΔΕΣΜΟΙ', ...g.links.map(l => `- ${l.t}: ${l.u}`));
    out.push('', DISCLAIMER + (g.checked ? ` Τελευταίος έλεγχος του οδηγού: ${dm(g.checked)}.` : ''));
    return out.join('\n');
  }

  return { fold, clean, search, byGroup, pars, routeOf, pickArt, profOrder, health, toText, dm, DISCLAIMER };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = GUIDES;
