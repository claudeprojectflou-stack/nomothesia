/* Λογική και σχέδιο του διαγράμματος «Δίκτυο νόμων»: καθαρός κώδικας, χωρίς DOM (τρέχει στη σελίδα και στο Node για τα τεστ).
   Η σελίδα του δίνει τα έγγραφα (DOCS), τις συνδέσεις (LINKS), τις περιλήψεις (sum-1.json) και μια συνάρτηση που μετράει κείμενο·
   εδώ βγαίνουν: οι ομάδες («Τροποποιήθηκε από», «Αναφέρεται από», «Τροποποιεί», «Αναφέρει»), η διάταξη των κουτιών και των βελών
   με ρήμα πάνω σε κάθε βέλος, το SVG, οι προτάσεις «σε μια ματιά», οι σημειώσεις ακρίβειας και το κείμενο Mermaid.
   Κατεύθυνση: το βέλος πάει πάντα από τον νόμο που ενεργεί (τροποποιεί ή αναφέρει) προς αυτόν που επηρεάζεται. Αριστερά όσοι
   δρουν πάνω στον επιλεγμένο νόμο, δεξιά όσα επηρεάζει εκείνος· σε στενή οθόνη το ίδιο, από πάνω προς τα κάτω.
   Οι περιλήψεις είναι αυτόματες και σύντομες (summaries.py): το διάγραμμα το λέει και δεν τις παρουσιάζει ως επίσημο κείμενο. */
const NETVIEW = (function () {
  'use strict';

  const FAMILY = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const FONTS = {
    head: `600 12.5px ${FAMILY}`, body: `400 12px ${FAMILY}`, small: `600 10.5px ${FAMILY}`,
    big: `700 14.5px ${FAMILY}`, title: `600 12.5px ${FAMILY}`, chip: `600 11px ${FAMILY}`
  };

  // μέγεθη σε εικονοστοιχεία του SVG
  const PAD = 12, FGAP = 14, CGAP = 8, FPADX = 10, TITLE_H = 28, MORE_H = 28, MORE_H_TOUCH = 40, TRUNK = 100, MIN_SIDE = 200;
  const LH = 15, CARD_TOP = 34, CAP = 5, STEP = 10, RAIL = 12, NARROW_X = 30;

  const OTHER = { PYS: 'ΠΥΣ', AP: 'Απόφαση', KAN: 'Κανονισμός', DS: 'Διόρθωση', PNP: 'ΠΝΠ' };
  const KINDW = { N: 'ν.', PD: 'π.δ.' };
  // οι τέσσερις ομάδες: ποιος ενεργεί πάνω σε ποιον. Το ρήμα γράφεται πάνω στο βέλος (αριστερά: το κουτί ενεργεί στον επιλεγμένο·
  // δεξιά: ο επιλεγμένος ενεργεί στο κουτί). Οι τίτλοι δεν έχουν φύλο, ώστε να ταιριάζουν σε νόμο, διάταγμα, κώδικα ή απόφαση.
  const GROUPS = [
    { key: 'amby', side: 'L', cls: 'am', title: 'Τροποποιήθηκε από', verb: 'τροποποιεί', sort: 'date' },
    { key: 'inc', side: 'L', cls: 'ci', title: 'Αναφέρεται από', verb: 'αναφέρει', sort: 'weight' },
    { key: 'am', side: 'R', cls: 'am', title: 'Τροποποιεί', verb: 'τροποποιεί', sort: 'date' },
    { key: 'out', side: 'R', cls: 'ci', title: 'Αναφέρει', verb: 'αναφέρει', sort: 'weight' }
  ];
  const GKEY = Object.fromEntries(GROUPS.map(g => [g.key, g]));

  // ---------------------------------------------------------------- κείμενο
  const nf = n => Number(n).toLocaleString('el-GR');
  const texts = n => `${nf(n)}\u00a0${n === 1 ? 'κείμενο' : 'κείμενα'}`;
  const times = n => `${nf(n)}\u00a0${n === 1 ? 'φορά' : 'φορές'}`;
  const cmpStr = (a, b) => (a > b) - (a < b);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const r1 = v => Math.round(v * 10) / 10;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? `${+m[3]}.${+m[2]}.${m[1]}` : ''; };

  function ref(doc) {
    if (!doc) return '';
    if (doc.k === 'CODE') return String(doc.t || '').replace(/ — ενοποιημένο κείμενο$/, '').replace(/\s*\((?:ν|π\.δ)\.[^)]*\)/, '');
    if ((doc.k === 'N' || doc.k === 'PD') && doc.no) return `${KINDW[doc.k]} ${doc.no}/${doc.year}`;
    return `${OTHER[doc.k] || 'ΦΕΚ'} · ${doc.f}`;
  }
  function cut(t, n) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    if (t.length <= n) return t;
    let s = t.slice(0, n - 1);
    const sp = s.lastIndexOf(' ');
    if (sp > n * 0.5) s = s.slice(0, sp);
    return s.replace(/[\s,;:·\-–—(«]+$/, '') + '…';
  }
  // η σύντομη περίληψη του sum-1.json, αλλιώς ο τίτλος κομμένος
  const shortOf = (ctx, d) => (ctx.sum && ctx.sum.s && ctx.sum.s[d]) || cut(ctx.docs[d].t, 66);
  const longOf = (ctx, d) => (ctx.sum && ctx.sum.d && ctx.sum.d[d]) || '';

  // μετρημένο κείμενο: m(κείμενο, είδος) → πλάτος σε εικονοστοιχεία
  function fit(s, maxW, kind, m) {
    s = String(s || '');
    if (m(s, kind) <= maxW) return s;
    const base = s.replace(/…$/, '');
    let lo = 0, hi = base.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (m(base.slice(0, mid).trimEnd() + '…', kind) <= maxW) lo = mid; else hi = mid - 1; }
    return lo ? base.slice(0, lo).trimEnd() + '…' : '';
  }
  function wrap(text, maxW, maxLines, kind, m) {
    const words = String(text || '').split(/\s+/).filter(Boolean), all = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (!cur || m(t, kind) <= maxW) cur = t; else { all.push(cur); cur = w; }
    }
    if (cur) all.push(cur);
    const cutOff = all.length > maxLines, lines = all.slice(0, maxLines);
    return lines.map((l, i) => (cutOff && i === lines.length - 1) ? fit(l.replace(/[\s,;:.·\-–—]+$/, '') + '…', maxW, kind, m) : fit(l, maxW, kind, m));
  }

  // ---------------------------------------------------------------- μοντέλο
  // Ο επιλεγμένος νόμος f με τις τέσσερις ομάδες του. Όποιος τροποποιεί τον f δεν εμφανίζεται ξανά στο «Αναφέρεται από»
  // (σχεδόν πάντα τον αναφέρει και αυτός)· το ίδιο και δεξιά. Οι τυπικές αναφορές (boil) κρύβονται μόνο όταν είναι στόχοι του f.
  function egoModel(f, ctx, opt) {
    opt = opt || {};
    const hide = !!opt.hideBoil, cap = Math.max(1, opt.cap || CAP), expand = opt.expand || {};
    const L = ctx.links, docs = ctx.docs, boil = ctx.boil || new Set();
    const hidden = new Set();
    const keep = j => { if (j === f) return false; if (hide && boil.has(j)) { hidden.add(j); return false; } return true; };
    const amby = L.amby[f].filter(j => j !== f), ambySet = new Set(amby);
    const inc = L.inc[f].filter(([j]) => j !== f && !ambySet.has(j));
    const amAll = new Set(L.am[f]);
    const am = L.am[f].filter(keep);
    const out = L.out[f].filter(([j]) => j !== f && !amAll.has(j) && keep(j));
    const dateDesc = (a, b) => cmpStr(docs[b.d].d || '', docs[a.d].d || '') || b.d - a.d;
    const wDesc = (a, b) => b.w - a.w || docs[b.d].year - docs[a.d].year || b.d - a.d;
    const lists = {
      amby: amby.map(d => ({ d, w: 1 })).sort(dateDesc),
      inc: inc.map(([d, w]) => ({ d, w })).sort(wDesc),
      am: am.map(d => ({ d, w: 1 })).sort(dateDesc),
      out: out.map(([d, w]) => ({ d, w })).sort(wDesc)
    };
    const groups = [];
    for (const g of GROUPS) {
      const items = lists[g.key];
      if (!items.length) continue;
      const shown = Math.min(items.length, Math.max(cap, expand[g.key] || 0));
      groups.push(Object.assign({}, g, { total: items.length, shown, more: items.length - shown, items }));
    }
    const counts = { amby: lists.amby.length, inc: lists.inc.length, am: lists.am.length, out: lists.out.length };
    return { mode: 'ego', f, groups, counts, hidden: [...hidden], empty: !groups.length, declared: docs[f].am || 0 };
  }

  // Δίκτυο λίστας: οι «κεντρικοί» νόμοι της λίστας (όσοι έχουν τους περισσότερους άλλους της λίστας να τους αναφέρουν ή να τους
  // τροποποιούν) και, για καθέναν, αυτοί που στηρίζονται πάνω του.
  function setModel(list, ctx, opt) {
    opt = opt || {};
    const maxHubs = opt.maxHubs || 6, cap = Math.max(1, opt.cap || 4), expand = opt.expand || {};
    const L = ctx.links, docs = ctx.docs, boil = ctx.boil || new Set();
    const inSet = new Set(list), into = new Map(), touched = new Set();
    let edges = 0;
    const add = (hub, member, kind, w) => {
      let m = into.get(hub);
      if (!m) into.set(hub, m = new Map());
      if (!m.has(member)) { m.set(member, { d: member, kind, w }); edges++; touched.add(hub); touched.add(member); }
    };
    for (const a of list) {
      const amS = new Set(L.am[a]);
      for (const b of amS) if (b !== a && inSet.has(b)) add(b, a, 'am', 1);
      for (const [b, w] of L.out[a]) if (b !== a && inSet.has(b) && !boil.has(b) && !amS.has(b)) add(b, a, 'ci', w);
    }
    const dateDesc = (x, y) => cmpStr(docs[y.d].d || '', docs[x.d].d || '') || y.d - x.d;
    const ranked = [...into.entries()].map(([hub, m]) => ({ d: hub, members: [...m.values()] }))
      .sort((a, b) => b.members.length - a.members.length || (docs[b.d].nin || 0) - (docs[a.d].nin || 0) || a.d - b.d);
    const hubs = ranked.slice(0, maxHubs).map(h => {
      // πρώτα όσοι τροποποιούν, μετά οι πιο συχνές αναφορές, μετά οι νεότεροι
      const items = h.members.map(x => ({ d: x.d, w: x.w, cls: x.kind, verb: x.kind === 'am' ? 'τροποποιεί' : 'αναφέρει' }))
        .sort((a, b) => (a.cls === 'am' ? 0 : 1) - (b.cls === 'am' ? 0 : 1) || b.w - a.w || dateDesc(a, b));
      const key = 'h' + h.d, shown = Math.min(items.length, Math.max(cap, expand[key] || 0));
      return { key, d: h.d, side: 'L', cls: 'ci', title: 'Αναφέρουν ή τροποποιούν', mode: 'set', total: items.length, shown, more: items.length - shown, items };
    });
    const top = ranked.slice(0, 60).map(h => [h.d, h.members.length]);
    return { mode: 'set', total: list.length, edges, connected: touched.size, isolated: list.length - touched.size, hubs, groups: hubs, top, empty: !hubs.length };
  }

  // ---------------------------------------------------------------- προτάσεις
  // «Σε μια ματιά»: γεγονότα που βγαίνουν από τα νούμερα, χωρίς κρίσεις. Κάθε πρόταση είναι ξεχωριστό κομμάτι.
  function facts(model, ctx) {
    const docs = ctx.docs, c = model.counts, out = [];
    const G = k => model.groups.find(g => g.key === k);
    const names = (g, n) => g.items.slice(0, n).map(it => ref(docs[it.d])).join(', ');
    if (model.mode === 'set') {
      out.push(`Στη λίστα υπάρχουν ${texts(model.total)}. ${model.edges ? `Βρέθηκαν ${nf(model.edges)} ${model.edges === 1 ? 'σύνδεση' : 'συνδέσεις'} ανάμεσα σε ${nf(model.connected)} από αυτά.` : 'Κανένα δεν αναφέρει ή τροποποιεί άλλο της λίστας.'}`);
      if (model.hubs.length) out.push(`Πιο κεντρικά: ${model.hubs.slice(0, 3).map(h => `${ref(docs[h.d])} (${nf(h.total)})`).join(', ')}.`);
      if (model.isolated > 0 && model.edges) out.push(`${texts(model.isolated)} της λίστας δεν συνδέονται με κάποιο άλλο της λίστας.`);
      return out;
    }
    if (c.amby) {
      const g = G('amby'), newest = docs[g.items[0].d], dt = fmtDate(newest.d);
      out.push(`Τροποποιήθηκε από ${texts(c.amby)} της βάσης· το πιο πρόσφατο: ${ref(newest)}${dt ? ` (${dt})` : ''}.`);
    } else if (model.declared > 0) {
      out.push(`Η πηγή δηλώνει ${nf(model.declared)} ${model.declared === 1 ? 'τροποποίηση' : 'τροποποιήσεις'}, αλλά κανένα από τα κείμενά τους δεν βρέθηκε στη βάση.`);
    } else {
      out.push('Δεν βρέθηκαν τροποποιήσεις του στη βάση.');
    }
    if (c.inc) out.push(`Αναφέρεται από ακόμη ${texts(c.inc)}${c.amby ? ' (χωρίς όσα το τροποποιούν)' : ''}· συχνότερα από: ${names(G('inc'), 3)}.`);
    if (c.am) out.push(`Τροποποιεί ${texts(c.am)}: ${names(G('am'), 3)}${c.am > 3 ? ' …' : ''}.`);
    if (c.out) out.push(`Αναφέρει ακόμη ${texts(c.out)}· συχνότερα: ${names(G('out'), 3)}.`);
    if (!c.am && !c.out) out.push('Δεν βρέθηκε να τροποποιεί ή να αναφέρει άλλο κείμενο της βάσης.');
    return out;
  }

  // «Σημειώσεις ακρίβειας»: τι να μην περιμένει κανείς από το διάγραμμα
  function notes(model, ctx) {
    const docs = ctx.docs, out = [];
    out.push('Οι συνδέσεις βρέθηκαν αυτόματα: από τις αναφορές μέσα στα κείμενα και από τις τροποποιήσεις που δηλώνει η πηγή. Μπορεί να λείπουν ή να περισσεύουν μερικές.');
    out.push('Η βάση περιέχει ΦΕΚ της περιόδου 2000–2026 και τους ενοποιημένους κώδικες· συνδέσεις με άλλα κείμενα δεν φαίνονται.');
    if (model.mode === 'ego') {
      const found = model.counts.amby;
      if (model.declared > found) out.push(`Σύμφωνα με την πηγή έχει ${nf(model.declared)} τροποποιήσεις· στη βάση βρέθηκαν ως κείμενα οι ${nf(found)}. Οι υπόλοιπες γίνονται με ΦΕΚ που δεν περιέχονται.`);
      if (model.hidden.length) {
        const hb = model.hidden.slice(0, 4).map(d => ref(docs[d])).join(', ');
        out.push(`Κρύφτηκαν ${nf(model.hidden.length)} τυπικές αναφορές (κείμενα που αναφέρονται σχεδόν παντού): ${hb}${model.hidden.length > 4 ? '…' : ''}. Ξεσημείωσε το πλαίσιο κάτω για να τις δεις.`);
      }
    } else {
      out.push('Στο διάγραμμα φαίνονται μόνο οι πιο κεντρικοί νόμοι της λίστας· οι υπόλοιποι είναι στη λίστα από κάτω.');
    }
    if (ctx.sum) out.push('Οι περιλήψεις στα κουτιά είναι αυτόματες και σύντομες (από τον τίτλο και τον σκοπό του νόμου)· δεν αντικαθιστούν το επίσημο κείμενο.');
    return out;
  }

  const REL = {
    amby: () => 'Τροποποιεί το επιλεγμένο κείμενο',
    inc: w => `Παραπέμπει ${times(w)} στο επιλεγμένο κείμενο`,
    am: () => 'Τροποποιείται από το επιλεγμένο κείμενο',
    out: w => `Το επιλεγμένο κείμενο παραπέμπει σε αυτό ${times(w)}`
  };
  const relText = (key, w) => (REL[key] ? REL[key](w || 1) : '');

  function legend(mode, narrow) {
    if (mode === 'set') return [
      { cls: 'f', text: 'Κεντρικός νόμος της λίστας: τον αναφέρουν ή τον τροποποιούν άλλοι της λίστας' },
      { cls: 'am', text: 'Τροποποίηση: ο ένας νόμος αλλάζει το κείμενο του άλλου' },
      { cls: 'ci', text: 'Αναφορά: ο ένας νόμος παραπέμπει στον άλλον χωρίς να τον αλλάζει' },
      { cls: 'none', text: narrow ? 'Το βέλος πάει προς τον κεντρικό νόμο' : 'Το βέλος πάει από όσους αναφέρουν ή τροποποιούν προς τον κεντρικό νόμο' }
    ];
    return [
      { cls: 'f', text: 'Ο νόμος που διάλεξες' },
      { cls: 'am', text: 'Τροποποίηση: ο ένας νόμος αλλάζει το κείμενο του άλλου' },
      { cls: 'ci', text: 'Αναφορά: ο ένας νόμος παραπέμπει στον άλλον χωρίς να τον αλλάζει' },
      { cls: 'none', text: narrow ? 'Το βέλος πάει από αυτόν που ενεργεί προς αυτόν που επηρεάζεται· κάθε ομάδα έχει το ρήμα της' : 'Το βέλος πάει από αυτόν που ενεργεί προς αυτόν που επηρεάζεται· το ρήμα είναι γραμμένο πάνω του' },
      { cls: 'none', text: 'Στις τροποποιήσεις πρώτες οι νεότερες· στις αναφορές πρώτες οι συχνότερες' }
    ];
  }
  function hint(model, narrow) {
    if (model.mode === 'set') {
      if (model.empty) return '';
      return narrow ? 'Κάθε πλαίσιο δείχνει ποιοι νόμοι της λίστας στηρίζονται στον νόμο από κάτω του. Πάτα ένα κουτί για να δεις το δικό του δίκτυο.'
        : 'Δεξιά είναι οι πιο κεντρικοί νόμοι της λίστας, αριστερά όσοι τους αναφέρουν ή τους τροποποιούν. Πάτα ένα κουτί για να δεις το δικό του δίκτυο.';
    }
    if (model.empty) return 'Δεν βρέθηκαν αναφορές από ή προς άλλα ΦΕΚ της βάσης (2000–2026).';
    return narrow ? 'Από πάνω προς τα κάτω: πρώτα όσοι ενεργούν πάνω στον νόμο, μετά ο ίδιος, μετά όσα επηρεάζει εκείνος. Πάτα ένα κουτί για να δεις το δικό του δίκτυο.'
      : 'Αριστερά όσοι ενεργούν πάνω στον νόμο, στη μέση ο ίδιος, δεξιά όσα επηρεάζει εκείνος. Πάτα ένα κουτί για να δεις το δικό του δίκτυο.';
  }

  // ---------------------------------------------------------------- Mermaid (για αντιγραφή σε άλλα εργαλεία)
  const mq = s => String(s == null ? '' : s).replace(/"/g, "'").replace(/[<>#\\`]/g, '').replace(/&/g, 'και').replace(/[\r\n]+/g, ' ').trim();
  function mermaid(model, ctx) {
    const docs = ctx.docs, nodeText = d => `${mq(ref(docs[d]))}<br/>${mq(cut(shortOf(ctx, d), 60))}`;
    const L = ['flowchart LR'];
    if (model.mode === 'ego') {
      L.push(`  c0(["${nodeText(model.f)}"])`);
      for (const g of model.groups) {
        L.push(`  subgraph s_${g.key}["${mq(g.title)} (${nf(g.total)})"]`);
        g.items.slice(0, g.shown).forEach(it => L.push(`    ${g.key}_${it.d}["${nodeText(it.d)}"]`));
        L.push('  end');
      }
      for (const g of model.groups) for (const it of g.items.slice(0, g.shown)) {
        const id = `${g.key}_${it.d}`;
        L.push(g.side === 'L' ? `  ${id} -->|${g.verb}| c0` : `  c0 -->|${g.verb}| ${id}`);
      }
    } else {
      for (const h of model.hubs) {
        const hid = `${h.key}_hub`;
        L.push(`  ${hid}(["${nodeText(h.d)}"])`);
        L.push(`  subgraph s_${h.key}["${mq(h.title)} (${nf(h.total)})"]`);
        h.items.slice(0, h.shown).forEach(it => L.push(`    ${h.key}_${it.d}["${nodeText(it.d)}"]`));
        L.push('  end');
        for (const it of h.items.slice(0, h.shown)) L.push(`  ${h.key}_${it.d} -->|${it.verb}| ${hid}`);
      }
    }
    return L.join('\n') + '\n';
  }

  // ---------------------------------------------------------------- διάταξη
  function cardBox(ctx, d, w, m, o) {
    o = o || {};
    const doc = ctx.docs[d];
    const right = o.verb || (doc.year ? String(doc.year) : '');
    const rightW = right ? m(right, 'small') + 8 : 0;
    const head = fit(ref(doc), w - 20 - rightW, 'head', m);
    const body = wrap(shortOf(ctx, d), w - 20, o.lines || 2, 'body', m);
    return { d, w, h: CARD_TOP + body.length * LH + (body.length ? 0 : -6), head, right, body };
  }
  function centerBox(f, ctx, w, m, maxLines) {
    const doc = ctx.docs[f], year = doc.year ? String(doc.year) : '';
    const head = fit(ref(doc), w - 24 - (year ? m(year, 'small') + 10 : 0), 'big', m);
    const lt = longOf(ctx, f), auto = !!(lt || (ctx.sum && ctx.sum.s && ctx.sum.s[f]));
    const body = wrap(lt || (ctx.sum && ctx.sum.s && ctx.sum.s[f]) || doc.t || '', w - 24, maxLines, 'body', m);
    return { d: f, w, h: Math.max(104, 12 + 24 + 8 + body.length * LH + 14 + (auto ? 14 : 0)), head, year, body, auto };
  }
  function frameBox(g, ctx, w, m, pill) {
    const cw = w - 2 * FPADX;
    const cards = g.items.slice(0, g.shown).map(it => Object.assign(cardBox(ctx, it.d, cw, m, { verb: g.mode === 'set' ? it.verb : '' }), { g: g.key, wt: it.w, cls: g.mode === 'set' ? it.cls : g.cls }));
    let y = TITLE_H;
    for (const c of cards) { c.x = FPADX; c.y = y; y += c.h + CGAP; }
    let more = null;
    if (g.more > 0) {
      const mh = pill ? MORE_H_TOUCH : MORE_H;   // on a narrow (phone) layout the button is a finger target
      more = { x: FPADX, y, w: cw, h: mh, key: g.key, text: g.more > STEP ? `+ ${nf(g.more)} ακόμη · δείξε ${nf(STEP)} ακόμη` : `+ ${nf(g.more)} ακόμη` };
      y += mh + CGAP;
    }
    const h = y - CGAP + FPADX;
    const pillBox = pill ? { text: pill, w: m(pill, 'chip') + 14, h: 18 } : null;
    const titleMax = cw - (pillBox ? pillBox.w + 6 : 0);
    const title = fit(`${g.title} · ${nf(g.total)}`, titleMax, 'title', m);
    return { key: g.key, side: g.side, cls: g.cls, mode: g.mode || 'ego', w, h, title, cards, more, pill: pillBox, x: 0, y: 0 };
  }
  // βάζει το πλαίσιο στη θέση του (οι συντεταγμένες των κουτιών γίνονται απόλυτες)
  function place(fr, x, y) {
    fr.x = x; fr.y = y;
    for (const c of fr.cards) { c.x += x; c.y += y; }
    if (fr.more) { fr.more.x += x; fr.more.y += y; }
    if (fr.pill) { fr.pill.x = x + fr.w - FPADX - fr.pill.w; fr.pill.y = y + 5; }
    return fr;
  }
  const bez = (x1, y1, x2, y2) => { const mx = (x1 + x2) / 2; return `M${r1(x1)} ${r1(y1)}C${r1(mx)} ${r1(y1)} ${r1(mx)} ${r1(y2)} ${r1(x2)} ${r1(y2)}`; };
  const chipAt = (x, y, text, m) => ({ x: r1(x - (m(text, 'chip') + 14) / 2), y: r1(y - 9), w: r1(m(text, 'chip') + 14), h: 18, text });
  const spread = (n, i) => (n === 1 ? 0.5 : 0.3 + 0.4 * i / (n - 1));

  function layoutEgo(model, ctx, W, m) {
    W = Math.max(300, Math.round(W));
    const cwC = clamp(Math.round(W * 0.27), 210, 320);
    const sw = Math.floor((W - 2 * PAD - cwC - 2 * TRUNK) / 2);
    return sw < MIN_SIDE ? egoNarrow(model, ctx, W, m) : egoWide(model, ctx, W, m, cwC, sw);
  }
  function egoWide(model, ctx, W, m, cwC, sw) {
    const FL = model.groups.filter(g => g.side === 'L').map(g => frameBox(g, ctx, sw, m, null));
    const FR = model.groups.filter(g => g.side === 'R').map(g => frameBox(g, ctx, sw, m, null));
    const colH = fs => fs.reduce((s, f) => s + f.h, 0) + Math.max(0, fs.length - 1) * FGAP;
    const center = centerBox(model.f, ctx, cwC, m, 7);
    const hL = colH(FL), hR = colH(FR), Hc = Math.max(hL, hR, center.h);
    const col = (fs, x, h) => { let y = PAD + (Hc - h) / 2; for (const f of fs) { place(f, x, y); y += f.h + FGAP; } };
    col(FL, PAD, hL);
    col(FR, W - PAD - sw, hR);
    center.x = PAD + sw + TRUNK;
    center.y = PAD + (Hc - center.h) / 2;
    const trunks = [];
    FL.forEach((f, i) => {
      const y2 = center.y + center.h * spread(FL.length, i), x1 = f.x + f.w, x2 = center.x, y1 = f.y + f.h / 2;
      trunks.push({ key: f.key, cls: f.cls, d: bez(x1, y1, x2, y2), chip: chipAt((x1 + x2) / 2, (y1 + y2) / 2, GKEY[f.key].verb, m) });
    });
    FR.forEach((f, i) => {
      const y1 = center.y + center.h * spread(FR.length, i), x1 = center.x + center.w, x2 = f.x, y2 = f.y + f.h / 2;
      trunks.push({ key: f.key, cls: f.cls, d: bez(x1, y1, x2, y2), chip: chipAt((x1 + x2) / 2, (y1 + y2) / 2, GKEY[f.key].verb, m) });
    });
    return { mode: 'ego', narrow: false, W, H: Math.ceil(PAD + Hc + PAD), frames: FL.concat(FR), center, trunks, rails: [] };
  }
  function egoNarrow(model, ctx, W, m) {
    const fw = W - NARROW_X - 10, A = model.groups.filter(g => g.side === 'L'), B = model.groups.filter(g => g.side === 'R');
    const fa = A.map(g => frameBox(g, ctx, fw, m, GKEY[g.key].verb)), fb = B.map(g => frameBox(g, ctx, fw, m, GKEY[g.key].verb));
    const center = centerBox(model.f, ctx, fw, m, 8);
    let y = PAD;
    const frames = [], trunks = [], rails = [];
    const stub = (f, into) => {
      const sy = f.y + 14;
      trunks.push({ key: f.key, cls: f.cls, chip: null, d: into ? `M${r1(f.x)} ${r1(sy)}H${RAIL}` : `M${RAIL} ${r1(sy)}H${r1(f.x)}` });
      return sy;
    };
    let firstA = null, lastB = null;
    for (const f of fa) { place(f, NARROW_X, y); y += f.h + FGAP; frames.push(f); const sy = stub(f, true); if (firstA === null) firstA = sy; }
    if (fa.length) y += 14;
    center.x = NARROW_X; center.y = y; y += center.h;
    if (fb.length) y += 28;
    for (const f of fb) { place(f, NARROW_X, y); y += f.h + FGAP; frames.push(f); lastB = stub(f, false); }
    const cyIn = center.y + 20, cyOut = center.y + center.h - 20;
    if (fa.length) rails.push({ d: `M${RAIL} ${r1(firstA)}V${r1(cyIn)}H${r1(center.x - 1)}`, arrow: true });
    if (fb.length) rails.push({ d: `M${r1(center.x)} ${r1(cyOut)}H${RAIL}V${r1(lastB)}`, arrow: false });
    return { mode: 'ego', narrow: true, W, H: Math.ceil(y - (fb.length ? FGAP : 0) + PAD), frames, center, trunks, rails };
  }

  function layoutSet(model, ctx, W, m) {
    W = Math.max(300, Math.round(W));
    const sw = Math.floor((W - 2 * PAD - TRUNK) / 2), narrow = sw < MIN_SIDE + 40;
    const frames = [], hubs = [], trunks = [];
    let y = PAD;
    if (!narrow) {
      const hw = Math.min(sw, 420), mw = Math.min(sw, 460), x0 = PAD + Math.max(0, (W - 2 * PAD - mw - hw - TRUNK) / 2);
      for (const h of model.hubs) {
        const fr = frameBox(h, ctx, mw, m, null), hub = centerBox(h.d, ctx, hw, m, 5);
        const rowH = Math.max(fr.h, hub.h);
        place(fr, x0, y + (rowH - fr.h) / 2);
        hub.x = x0 + mw + TRUNK; hub.y = y + (rowH - hub.h) / 2; hub.key = h.key;
        const y1 = fr.y + fr.h / 2, y2 = hub.y + hub.h / 2;
        trunks.push({ key: h.key, cls: 'ci', chip: null, d: bez(fr.x + fr.w, y1, hub.x, y2) });
        frames.push(fr); hubs.push(hub);
        y += rowH + 22;
      }
      return { mode: 'set', narrow, W, H: Math.ceil(y - 22 + PAD), frames, hubs, trunks, rails: [] };
    }
    const fw = W - 2 * PAD;
    for (const h of model.hubs) {
      const fr = place(frameBox(h, ctx, fw, m, null), PAD, y);
      y += fr.h + 30;
      const hub = centerBox(h.d, ctx, fw, m, 5);
      hub.x = PAD; hub.y = y; hub.key = h.key;
      trunks.push({ key: h.key, cls: 'ci', chip: null, d: `M${r1(W / 2)} ${r1(fr.y + fr.h)}V${r1(hub.y - 1)}` });
      y += hub.h + 24;
      frames.push(fr); hubs.push(hub);
    }
    return { mode: 'set', narrow, W, H: Math.ceil(y - 24 + PAD), frames, hubs, trunks, rails: [] };
  }

  const layout = (model, ctx, W, m) => (model.mode === 'set' ? layoutSet : layoutEgo)(model, ctx, W, m);

  // ---------------------------------------------------------------- SVG
  const mk = (id, cls) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto"><path class="ah ${cls}" d="M0 1L10 5 0 9z"/></marker>`;
  const MARKERS = '<defs>' + mk('nv-a-am', 'am') + mk('nv-a-ci', 'ci') + mk('nv-a-n', 'nu') + '</defs>';

  function cardSVG(c, ctx, extra) {
    const doc = ctx.docs[c.d], label = `${ref(doc)}${c.right && !/^\d{4}$/.test(c.right) ? ' · ' + c.right : ''}: ${shortOf(ctx, c.d)}`;
    let s = `<g class="n ${c.cls || ''}${doc.k === 'CODE' ? ' code' : ''}" data-d="${c.d}"${c.g ? ` data-g="${c.g}"` : ''}${c.wt ? ` data-w="${c.wt}"` : ''} transform="translate(${r1(c.x)},${r1(c.y)})" tabindex="0" role="button" aria-label="${esc(label)}">`;
    s += `<rect class="nb" width="${r1(c.w)}" height="${r1(c.h)}" rx="9"/>`;
    s += `<text class="nh" x="10" y="20">${esc(c.head)}</text>`;
    if (c.right) s += `<text class="ny${/^\d{4}$/.test(c.right) ? '' : ' vb'}" x="${r1(c.w - 10)}" y="20" text-anchor="end">${esc(c.right)}</text>`;
    c.body.forEach((l, i) => { s += `<text class="ns" x="10" y="${38 + i * LH}">${esc(l)}</text>`; });
    return s + (extra || '') + '</g>';
  }
  function centerSVG(c, ctx, cls) {
    let s = `<g class="n f${cls ? ' ' + cls : ''}${ctx.docs[c.d].k === 'CODE' ? ' code' : ''}" data-d="${c.d}"${c.key ? ` data-g="${c.key}"` : ''} transform="translate(${r1(c.x)},${r1(c.y)})" tabindex="0" role="button" aria-label="${esc(ref(ctx.docs[c.d]) + ': ' + (longOf(ctx, c.d) || ctx.docs[c.d].t))}">`;
    s += `<rect class="nb" width="${r1(c.w)}" height="${r1(c.h)}" rx="12"/>`;
    s += `<text class="nh big" x="12" y="30">${esc(c.head)}</text>`;
    if (c.year) s += `<text class="ny" x="${r1(c.w - 12)}" y="30" text-anchor="end">${esc(c.year)}</text>`;
    c.body.forEach((l, i) => { s += `<text class="ns" x="12" y="${54 + i * LH}">${esc(l)}</text>`; });
    if (c.auto) s += `<text class="tag" x="${r1(c.w - 12)}" y="${r1(c.h - 9)}" text-anchor="end">αυτόματη περίληψη</text>`;
    return s + '</g>';
  }
  function frameSVG(f) {
    let s = `<g class="fr ${f.cls}" data-g="${f.key}" role="group" aria-label="${esc(f.title)}"><rect class="fb" x="${r1(f.x)}" y="${r1(f.y)}" width="${r1(f.w)}" height="${r1(f.h)}" rx="13"/>`;
    s += `<text class="ft" x="${r1(f.x + FPADX)}" y="${r1(f.y + 19)}">${esc(f.title)}</text>`;
    if (f.pill) s += `<g class="pill ${f.cls}"><rect x="${r1(f.pill.x)}" y="${r1(f.pill.y)}" width="${r1(f.pill.w)}" height="${f.pill.h}" rx="9"/><text x="${r1(f.pill.x + f.pill.w / 2)}" y="${r1(f.pill.y + 13)}" text-anchor="middle">${esc(f.pill.text)}</text></g>`;
    if (f.more) s += `<g class="more" data-more="${f.key}" tabindex="0" role="button" aria-label="${esc(f.more.text)}"><rect x="${r1(f.more.x)}" y="${r1(f.more.y)}" width="${r1(f.more.w)}" height="${f.more.h}" rx="8"/><text x="${r1(f.more.x + f.more.w / 2)}" y="${r1(f.more.y + f.more.h / 2 + 4)}" text-anchor="middle">${esc(f.more.text)}</text></g>`;
    return s + '</g>';
  }
  function trunkSVG(t) {
    let s = `<g class="tk ${t.cls}" data-g="${t.key}"><path d="${t.d}" marker-end="url(#nv-a-${t.cls})"/>`;
    if (t.chip) s += `<g class="chip ${t.cls}"><rect x="${t.chip.x}" y="${t.chip.y}" width="${t.chip.w}" height="${t.chip.h}" rx="9"/><text x="${r1(t.chip.x + t.chip.w / 2)}" y="${r1(t.chip.y + 13)}" text-anchor="middle">${esc(t.chip.text)}</text></g>`;
    return s + '</g>';
  }
  function svg(L, ctx) {
    let s = MARKERS + '<g class="lk">';
    for (const r of L.rails) s += `<path class="rail" d="${r.d}"${r.arrow ? ' marker-end="url(#nv-a-n)"' : ''}/>`;
    for (const t of L.trunks) s += trunkSVG(t);
    s += '</g><g class="frs">' + L.frames.map(frameSVG).join('') + '</g><g class="nds">';
    for (const f of L.frames) for (const c of f.cards) s += cardSVG(c, ctx);
    if (L.mode === 'ego') s += centerSVG(L.center, ctx);
    else for (const h of L.hubs) s += centerSVG(h, ctx, 'hub');
    return s + '</g>';
  }

  return { FONTS, GROUPS, CAP, STEP, ref, cut, shortOf, longOf, fit, wrap, fmtDate, texts, egoModel, setModel, facts, notes, relText, legend, hint, mermaid, layout, svg, esc };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = NETVIEW;
