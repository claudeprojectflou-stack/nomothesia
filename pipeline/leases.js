/* Λογική των «Μισθωτηρίων»: από ένα πρότυπο (rules/misthotiria.json) και όσα έγραψε ο χρήστης φτιάχνει το κείμενο του συμφωνητικού.
   Καθαρές συναρτήσεις, χωρίς σελίδα: δοκιμάζονται μόνες τους (leases.test.js). Η οθόνη είναι στο leases_ui.js.

   Στα κείμενα του προτύπου:
     {{πεδίο}}                    η τιμή του πεδίου· αν είναι κενό, γραμμή με τελείες (για συμπλήρωση με το χέρι)
     {{πεδίο|ενικός|πληθυντικός}}  αριθμός με το ουσιαστικό του («1 έτος», «3 έτη»)
     [[πεδίο|κείμενο]]            το κείμενο μπαίνει μόνο αν το πεδίο έχει τιμή
   Τα ποσά γράφονται και ολογράφως, οι ημερομηνίες με το όνομα του μήνα, και η λήξη υπολογίζεται από την έναρξη και τη διάρκεια όταν μείνει κενή. */
const LEASES = (() => {
  const BLANK = '…………';
  const MONTHS = ['Ιανουαρίου', 'Φεβρουαρίου', 'Μαρτίου', 'Απριλίου', 'Μαΐου', 'Ιουνίου', 'Ιουλίου', 'Αυγούστου', 'Σεπτεμβρίου', 'Οκτωβρίου', 'Νοεμβρίου', 'Δεκεμβρίου'];

  // ---------- αριθμοί ολογράφως (ουδέτερο γένος: «ευρώ», «λεπτά»· θηλυκό για τις χιλιάδες)
  const U_N = ['', 'ένα', 'δύο', 'τρία', 'τέσσερα', 'πέντε', 'έξι', 'επτά', 'οκτώ', 'εννέα'];
  const U_F = ['', 'μία', 'δύο', 'τρεις', 'τέσσερις', 'πέντε', 'έξι', 'επτά', 'οκτώ', 'εννέα'];
  const T_N = ['δέκα', 'έντεκα', 'δώδεκα', 'δεκατρία', 'δεκατέσσερα', 'δεκαπέντε', 'δεκαέξι', 'δεκαεπτά', 'δεκαοκτώ', 'δεκαεννέα'];
  const T_F = ['δέκα', 'έντεκα', 'δώδεκα', 'δεκατρείς', 'δεκατέσσερις', 'δεκαπέντε', 'δεκαέξι', 'δεκαεπτά', 'δεκαοκτώ', 'δεκαεννέα'];
  const TENS = ['', '', 'είκοσι', 'τριάντα', 'σαράντα', 'πενήντα', 'εξήντα', 'εβδομήντα', 'ογδόντα', 'ενενήντα'];
  const H_N = ['', 'εκατό', 'διακόσια', 'τριακόσια', 'τετρακόσια', 'πεντακόσια', 'εξακόσια', 'επτακόσια', 'οκτακόσια', 'εννιακόσια'];
  const H_F = ['', 'εκατό', 'διακόσιες', 'τριακόσιες', 'τετρακόσιες', 'πεντακόσιες', 'εξακόσιες', 'επτακόσιες', 'οκτακόσιες', 'εννιακόσιες'];
  function below1000(n, fem) {
    const h = Math.floor(n / 100), r = n % 100, out = [];
    if (h) out.push(h === 1 ? (r ? 'εκατόν' : 'εκατό') : (fem ? H_F : H_N)[h]);
    if (r >= 20) { out.push(TENS[Math.floor(r / 10)]); if (r % 10) out.push((fem ? U_F : U_N)[r % 10]); }
    else if (r >= 10) out.push((fem ? T_F : T_N)[r - 10]);
    else if (r) out.push((fem ? U_F : U_N)[r]);
    return out.join(' ');
  }
  // ακέραιος 0 έως 999.999.999
  function words(n) {
    n = Math.floor(Number(n));
    if (!(n >= 0) || n > 999999999) return '';
    if (n === 0) return 'μηδέν';
    const m = Math.floor(n / 1e6), t = Math.floor(n / 1000) % 1000, r = n % 1000, out = [];
    if (m) out.push(m === 1 ? 'ένα εκατομμύριο' : below1000(m, false) + ' εκατομμύρια');
    if (t) out.push(t === 1 ? 'χίλια' : below1000(t, true) + ' χιλιάδες');
    if (r) out.push(below1000(r, false));
    return out.join(' ');
  }

  // «500», «500,5», «1.250,50», «1250.5», «1.250» -> αριθμός· NaN αν δεν είναι ποσό
  function parseMoney(s) {
    s = String(s == null ? '' : s).replace(/[\s€]/g, '');
    if (!s || !/^\d[\d.,]*$/.test(s)) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    if ((s.match(/\./g) || []).length > 1) return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
  }
  function fmtMoney(n) {
    const c = Math.round(n * 100), e = Math.floor(c / 100), d = String(c % 100).padStart(2, '0');
    return String(e).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + d;
  }
  // «500,00 € (πεντακόσια ευρώ)»· ό,τι δεν είναι ποσό μένει όπως γράφτηκε
  function moneyText(s) {
    const raw = String(s == null ? '' : s).trim();
    if (!raw) return '';
    const n = parseMoney(raw);
    if (Number.isNaN(n) || n > 999999999) return raw;
    const c = Math.round(n * 100), e = Math.floor(c / 100), l = c % 100;
    const w = (e || !l ? words(e) + ' ευρώ' : '') + (l ? (e ? ' και ' : '') + words(l) + (l === 1 ? ' λεπτό' : ' λεπτά') : '');
    return `${fmtMoney(n)} € (${w})`;
  }

  // «2027-01-15» -> «15 Ιανουαρίου 2027»· ό,τι δεν είναι ημερομηνία μένει όπως γράφτηκε
  const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
  function dateEl(s) {
    const raw = String(s == null ? '' : s).trim(), m = ISO.exec(raw);
    if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return raw;
    return `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}`;
  }
  // η τελευταία ημέρα μιας μίσθωσης που αρχίζει στο iso και διαρκεί years έτη («2027-01-01», 3 -> «2029-12-31»)
  function endDate(iso, years) {
    const m = ISO.exec(String(iso || '').trim()), y = Number(String(years == null ? '' : years).replace(',', '.'));
    if (!m || !Number.isInteger(y) || y < 1 || y > 99) return '';
    const d = new Date(Date.UTC(+m[1] + y, +m[2] - 1, +m[3]) - 86400000);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
  }

  // ---------- το αρχείο των προτύπων: οι αναφορές στη «βιβλιοθήκη» (lib) γίνονται ολόκληρα αντικείμενα
  const str = v => (typeof v === 'string' ? v : '');
  const TYPES = ['text', 'area', 'date', 'num', 'money', 'select', 'choice'];
  function clean(data) {
    try {
      if (!data || !Array.isArray(data.templates) || !data.lib) return null;
      const lib = data.lib, refs = data.refs || {};
      const pick = (v, from) => (typeof v === 'string' ? from && from[v] : v);
      const field = v => {
        const f = pick(v, lib.fields);
        if (!f || !str(f.id) || !TYPES.includes(f.type)) throw new Error('πεδίο: ' + JSON.stringify(v));
        const o = { id: f.id, label: str(f.label) || f.id, type: f.type, ph: str(f.ph), hint: str(f.hint), def: str(f.def), opt: !!f.opt, when: f.when || null, opts: [] };
        if (f.type === 'select') o.opts = (f.opts || []).map(String);
        if (f.type === 'choice') {
          o.opts = (f.opts || []).map(x => ({ v: str(x.v), label: str(x.label), x: str(x.x) }));
          if (!o.opts.length || !o.opts.some(x => x.v === o.def)) throw new Error('επιλογή χωρίς προεπιλογή: ' + f.id);
        }
        return o;
      };
      const clause = v => {
        const c = pick(v, lib.clauses);
        if (!c || !str(c.id) || !str(c.t) || !str(c.x)) throw new Error('όρος: ' + JSON.stringify(v));
        return { id: c.id, t: c.t, x: c.x, req: !!c.req };
      };
      const templates = data.templates.map(t => {
        const fields = Object.create(null);
        const add = (f, owner) => {
          if (fields[f.id]) throw new Error('διπλό πεδίο: ' + t.id + '/' + f.id);
          f.owner = owner || '';
          fields[f.id] = f;
          return f;
        };
        const groups = t.groups.map(g => {
          const G = pick(g, lib.groups);
          if (!G || !Array.isArray(G.fields)) throw new Error('ομάδα: ' + JSON.stringify(g));
          return { title: str(G.title), fields: G.fields.map(f => add(field(f))) };
        });
        const options = (t.options || []).map(v => {
          const o = pick(v, lib.options);
          if (!o || !str(o.id) || !str(o.t) || !str(o.x)) throw new Error('προαιρετικός όρος: ' + JSON.stringify(v));
          return { id: o.id, t: o.t, x: o.x, sign: str(o.sign), on: !!o.on, fields: (o.fields || []).map(f => add(field(f), o.id)) };
        });
        const notes = (t.notes || []).map(v => {
          const n = pick(v, lib.notes);
          if (!n || !str(n.t) || !str(n.d)) throw new Error('σημείωση: ' + JSON.stringify(v));
          const r = (n.r || []).filter(id => refs[id]);
          if (r.length !== (n.r || []).length) throw new Error('άγνωστη παραπομπή στη σημείωση: ' + n.t);
          return { t: n.t, d: n.d, r };
        });
        const out = {
          id: str(t.id), title: str(t.title), short: str(t.short), docTitle: str(t.docTitle), basis: str(t.basis),
          minYears: Number(t.minYears) || 0, minText: str(t.minText), capPct: Number(t.capPct) || 0, capText: str(t.capText), signs: (t.signs || []).map(String),
          intro: (t.intro || []).map(s => (s[0] === '@' ? str((lib.text || {})[s.slice(1)]) : str(s))),
          groups, fields, clauses: (t.clauses || []).map(clause), end: (t.end || []).map(clause), options, notes,
          after: (t.after || []).map(String)
        };
        if (!/^[a-z0-9-]+$/.test(out.id) || !out.title || !out.docTitle || !out.clauses.length || out.intro.some(s => !s)) throw new Error('πρότυπο: ' + t.id);
        const ids = [...out.clauses, ...out.end, ...out.options].map(c => c.id);
        if (new Set(ids).size !== ids.length) throw new Error('διπλός όρος: ' + t.id);
        return out;
      });
      const byId = Object.create(null);
      for (const t of templates) { if (byId[t.id]) throw new Error('διπλό πρότυπο: ' + t.id); byId[t.id] = t; }
      // το αποτέλεσμα του ελέγχου του build απέναντι στα κείμενα των νόμων (leases_check.py): ποιες παραπομπές θέλουν επανέλεγχο
      const st = data.status && typeof data.status === 'object' ? data.status : {};
      const bad = new Set(Array.isArray(st.bad) ? st.bad.map(String) : []);
      const stale = st.stale && typeof st.stale === 'object' ? st.stale : {};
      const R = Object.create(null);
      for (const k of Object.keys(refs)) {
        const r = refs[k];
        if (!str(r.label) || !(str(r.ext) || str(r.doc))) throw new Error('παραπομπή: ' + k);
        const ext = /^https:\/\//.test(str(r.ext)) ? r.ext : '';
        R[k] = { label: r.label, ext, doc: str(r.doc), art: str(r.art), bad: !ext && bad.has(k), stale: !ext && Array.isArray(stale[k]) ? stale[k].map(String).filter(Boolean).slice(0, 6) : [] };
      }
      return { templates, byId, refs: R, disclaimer: str(data.disclaimer), verified: str(data.verified), status: { ran: !!st.ran, checked: str(st.checked) } };
    } catch (e) {
      return null;
    }
  }

  // ---------- η κατάσταση μιας φόρμας:
  //   { v: {πεδίο: τιμή}, on: {προαιρετικός όρος: true}, off: {βασικός όρος που έσβησε ο χρήστης: true}, custom: [{t, x}] }
  function fresh(tpl) {
    const v = Object.create(null), on = Object.create(null);
    for (const id of Object.keys(tpl.fields)) if (tpl.fields[id].def) v[id] = tpl.fields[id].def;
    for (const o of tpl.options) if (o.on) on[o.id] = true;
    return { v, on, off: Object.create(null), custom: [] };
  }
  // μπαίνει ο βασικός όρος στο συμφωνητικό; (όσοι έχουν req μπαίνουν πάντα)
  const kept = (c, state) => c.req || !(state.off && state.off[c.id]);
  const rawOf = (state, id) => String((state.v && state.v[id]) == null ? '' : state.v[id]).trim();
  // φαίνεται το πεδίο; (ανήκει σε ενεργό προαιρετικό όρο και ισχύει η συνθήκη του)
  function visible(tpl, f, state) {
    if (f.owner && !(state.on && state.on[f.owner])) return false;
    if (f.when) for (const k of Object.keys(f.when)) {
      const dep = tpl.fields[k];
      if ((rawOf(state, k) || (dep ? dep.def : '')) !== f.when[k]) return false;
    }
    return true;
  }
  // η τιμή ενός πεδίου όπως γράφεται στο συμφωνητικό· '' αν είναι κενό
  function value(tpl, id, state, depth) {
    const f = tpl.fields[id];
    if (!f) return '';
    let raw = rawOf(state, id);
    if (id === 'lixi' && !raw) raw = endDate(rawOf(state, 'enarxi'), rawOf(state, 'eti'));
    if (f.type === 'date') return dateEl(raw);
    if (f.type === 'money') return moneyText(raw);
    if (id === 'iban') { const b = raw.replace(/\s+/g, '').toUpperCase(); return /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(b) ? b.replace(/(.{4})(?=.)/g, '$1 ') : raw; }
    if (f.type === 'area') return raw.split(/\n+/).map(s => s.trim().replace(/[,;]+$/, '')).filter(Boolean).join(', ');
    if (f.type === 'choice') {
      const o = f.opts.find(x => x.v === raw) || f.opts.find(x => x.v === f.def);
      return o && (depth || 0) < 3 ? render(o.x, tpl, state, (depth || 0) + 1) : '';
    }
    return raw;
  }
  const SEG = /\[\[([A-Za-z0-9_]+)\|((?:[^\[\]]|\[(?!\[)|\](?!\]))*)\]\]/g;
  const VAR = /\{\{([A-Za-z0-9_]+)(?:\|([^|{}]*)\|([^|{}]*))?\}\}/g;
  function render(text, tpl, state, depth) {
    return String(text)
      .replace(SEG, (m, id, inner) => (value(tpl, id, state, depth) ? inner : ''))
      .replace(VAR, (m, id, one, many) => {
        const v = value(tpl, id, state, depth);
        if (one === undefined) return v || BLANK;
        return `${v || BLANK} ${Number(v.replace(',', '.')) === 1 ? one : many}`;
      });
  }

  // τι δεν έχει συμπληρωθεί ακόμη (ετικέτες των υποχρεωτικών πεδίων που φαίνονται)
  function missing(tpl, state) {
    const out = [];
    for (const g of tpl.groups) for (const f of g.fields) if (!f.opt && visible(tpl, f, state) && !value(tpl, f.id, state)) out.push(f.label);
    for (const o of tpl.options) if (state.on && state.on[o.id]) for (const f of o.fields) if (!f.opt && visible(tpl, f, state) && !value(tpl, f.id, state)) out.push(f.label);
    return out;
  }
  function warnings(tpl, state) {
    const out = [], y = Number(rawOf(state, 'eti').replace(',', '.'));
    if (tpl.minYears && rawOf(state, 'eti') && y < tpl.minYears && tpl.minText) out.push(tpl.minText);
    // ποσοστό αύξησης πάνω από το όριο που ο νόμος βάζει σε αυτό το είδος μίσθωσης (μόνο όταν έχει επιλεγεί αύξηση με ποσοστό)
    const pct = Number(rawOf(state, 'pososto').replace('%', '').replace(',', '.'));
    if (tpl.capPct && tpl.capText && tpl.fields.pososto && visible(tpl, tpl.fields.pososto, state) && pct > tpl.capPct) out.push(tpl.capText);
    const a = rawOf(state, 'enarxi'), b = rawOf(state, 'lixi');
    if (ISO.test(a) && ISO.test(b) && b <= a) out.push('Η λήξη είναι πριν από την έναρξη της μίσθωσης.');
    if (rawOf(state, 'iban') && !/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(rawOf(state, 'iban').replace(/\s+/g, '').toUpperCase())) out.push('Το IBAN δεν έχει τη μορφή που περιμένουμε (π.χ. GR και 25 ψηφία).');
    for (const k of ['ek_afm', 'mi_afm', 'et_afm', 'eg_afm']) {
      const f = tpl.fields[k];
      if (f && visible(tpl, f, state) && rawOf(state, k) && !/^\d{9}$/.test(rawOf(state, k))) out.push(`Ο ΑΦΜ στο πεδίο «${f.label}» δεν έχει 9 ψηφία.`);
    }
    return out;
  }

  // ---------- το συμφωνητικό
  const tidy = s => String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
  function build(tpl, state) {
    const custom = (state.custom || []).map(c => ({ t: tidy(c.t).replace(/\n/g, ' ') || 'Ειδικός όρος', x: tidy(c.x) })).filter(c => c.x);
    const list = [
      ...tpl.clauses.filter(c => kept(c, state)).map(c => ({ kind: 'std', t: c.t, x: render(c.x, tpl, state) })),
      ...tpl.options.filter(o => state.on && state.on[o.id]).map(o => ({ kind: 'opt', t: o.t, x: render(o.x, tpl, state) })),
      ...custom.map(c => ({ kind: 'own', t: c.t, x: c.x })),
      ...tpl.end.filter(c => kept(c, state)).map(c => ({ kind: 'end', t: c.t, x: render(c.x, tpl, state) }))
    ];
    return {
      title: tpl.docTitle,
      intro: tpl.intro.map(s => render(s, tpl, state)),
      clauses: list.map((c, i) => Object.assign({ n: i + 1 }, c)),
      signs: [...tpl.signs, ...tpl.options.filter(o => o.sign && state.on && state.on[o.id]).map(o => o.sign)],
      warnings: warnings(tpl, state),
      missing: missing(tpl, state)
    };
  }
  const SIGN_LINE = '……………………………………';
  function toText(m) {
    const out = [m.title, '', ...m.intro, ''];
    for (const c of m.clauses) out.push(`${c.n}. ${c.t}`, c.x, '');
    out.push('ΟΙ ΣΥΜΒΑΛΛΟΜΕΝΟΙ', '');
    for (const s of m.signs) out.push(`${s}: ${SIGN_LINE}`, '');
    return out.join('\n').trim() + '\n';
  }
  // για το PDF (doc/pdfw.mjs). Οι υπογραφές δεν μένουν μόνες τους σε σελίδα: ο τελευταίος όρος πηγαίνει μαζί τους στην επόμενη, αν δεν χωρούν και τα δύο
  function sections(m) {
    const signNeed = 60 + m.signs.length * 40, last = m.clauses.length - 1;
    const tall = c => 34 + 15 * c.x.split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(p.length / 85)), 0);   // πόσο ύψος πιάνει περίπου ένας όρος (σε pt)
    return [
      { head: '', text: m.intro.join('\n') },
      ...m.clauses.map((c, i) => Object.assign({ head: `${c.n}. ${c.t}`, text: c.x }, i === last ? { keep: Math.min(420, tall(c) + 22 + signNeed) } : {})),
      { head: 'ΟΙ ΣΥΜΒΑΛΛΟΜΕΝΟΙ', center: true, space: 22, keep: signNeed, lead: 24, text: m.signs.map(s => `${s}: ${SIGN_LINE}`).join('\n') }
    ];
  }
  // για το Word: παράγραφοι, και στο τέλος ένας πίνακας με τις υπογραφές
  function paragraphs(m) {
    const out = [{ text: m.title, bold: true, center: true, size: 14, after: 14 }];
    for (const s of m.intro) out.push({ text: s, after: 6 });
    m.clauses.forEach((c, i) => {
      const last = i === m.clauses.length - 1;   // ο τελευταίος όρος μένει στην ίδια σελίδα με τις υπογραφές
      out.push({ text: `${c.n}. ${c.t}`, bold: true, before: 10, after: 3, keep: true });
      for (const p of c.x.split('\n')) out.push(last ? { text: p, after: 4, keep: true } : { text: p, after: 4 });
    });
    out.push({ text: 'ΟΙ ΣΥΜΒΑΛΛΟΜΕΝΟΙ', bold: true, center: true, before: 24, after: 10, keep: true });
    const line = '…'.repeat(Math.max(8, Math.floor(34 / Math.max(1, m.signs.length))));   // χωρά σε μία γραμμή του κελιού, όσοι κι αν υπογράφουν
    out.push({ cells: m.signs.map(s => [s, '', '', line]) }, { text: '' });
    return out;
  }

  // ---------- αρχείο Word (.docx): ένα zip χωρίς συμπίεση με τα τρία αρχεία που χρειάζεται το Word
  let CRC = null;
  function crc32(bytes) {
    if (!CRC) {
      CRC = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
    }
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zip(files, when) {
    const enc = new TextEncoder(), d = when || new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const parts = [], central = [];
    let pos = 0;
    for (const f of files) {
      const name = enc.encode(f.name), data = f.data, crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
      c.setUint32(42, pos, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      central.push(new Uint8Array(c.buffer), name);
      pos += 30 + name.length + data.length;
    }
    const csize = central.reduce((n, x) => n + x.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, csize, true); e.setUint32(16, pos, true);
    const all = [...parts, ...central, new Uint8Array(e.buffer)];
    const out = new Uint8Array(all.reduce((n, x) => n + x.length, 0));
    let o = 0;
    for (const x of all) { out.set(x, o); o += x.length; }
    return out;
  }
  const xml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function docx(paras, when) {
    const FONT = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>';
    const run = (t, p) => `<w:r><w:rPr>${FONT}${p.bold ? '<w:b/>' : ''}<w:sz w:val="${Math.round((p.size || 11) * 2)}"/><w:lang w:val="el-GR"/></w:rPr><w:t xml:space="preserve">${xml(t)}</w:t></w:r>`;
    const par = (t, p) => `<w:p><w:pPr>${p.keep ? '<w:keepNext/>' : ''}<w:spacing w:before="${Math.round((p.before || 0) * 20)}" w:after="${Math.round((p.after || 0) * 20)}" w:line="300" w:lineRule="auto"/><w:jc w:val="${p.center ? 'center' : 'both'}"/></w:pPr>${t ? run(t, p) : ''}</w:p>`;
    const table = cells => `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${cells.map(() => `<w:gridCol w:w="${Math.floor(9638 / cells.length)}"/>`).join('')}</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.map(lines => `<w:tc><w:tcPr><w:tcW w:w="${Math.floor(9638 / cells.length)}" w:type="dxa"/></w:tcPr>${lines.map((t, i) => par(t, { center: true, bold: i === 0, after: 4 })).join('')}</w:tc>`).join('')}</w:tr></w:tbl>`;
    const body = paras.map(p => (p.cells ? table(p.cells) : par(p.text, p))).join('');
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const types = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
    const enc = new TextEncoder();
    return zip([
      { name: '[Content_Types].xml', data: enc.encode(types) },
      { name: '_rels/.rels', data: enc.encode(rels) },
      { name: 'word/document.xml', data: enc.encode(doc) }
    ], when);
  }

  // πόσες παραπομπές ενός προτύπου θέλουν επανέλεγχο: { bad: δεν βρέθηκαν οι φράσεις στο κείμενο του νόμου, stale: υπάρχει νεότερη τροποποίηση }
  function health(tpl, refs) {
    const ids = new Set();
    for (const n of tpl.notes) for (const id of n.r) ids.add(id);
    let bad = 0, stale = 0;
    for (const id of ids) { const r = refs[id]; if (!r) continue; if (r.bad) bad++; else if (r.stale.length) stale++; }
    return { bad, stale };
  }

  // «#misthotiria/katoikia» -> «katoikia»
  function routeOf(hash) {
    const m = /^#?[^/]+\/([a-z0-9-]+)$/.exec(String(hash || ''));
    return m ? m[1] : '';
  }
  // οι όροι που κρατά ο χρήστης: μόνο τίτλος και κείμενο, με όρια
  function terms(list) {
    if (!Array.isArray(list)) return [];
    return list.map(c => ({ t: tidy(c && c.t).replace(/\n/g, ' ').slice(0, 120), x: tidy(c && c.x).slice(0, 4000) })).filter(c => c.x).slice(0, 60);
  }

  return { BLANK, words, parseMoney, moneyText, dateEl, endDate, clean, fresh, visible, value, render, missing, warnings, build, toText, sections, paragraphs, crc32, zip, docx, routeOf, terms, health };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = LEASES;
