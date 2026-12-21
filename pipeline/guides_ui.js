/* Περιβάλλον των «Οδηγών διαδικασιών».
   Μπαίνει μέσα στη σελίδα (βλέπει τα $, esc, pl, S, DOCS, MAN, IX, PROF, ADM, RM, getJSON, ensureProf, openReader, copyText, markProfs,
   GTOOL, skipHash) μαζί με τη λογική GUIDES (guides.js). Τα δεδομένα (v3/odigoi-1.json) τα φτιάχνει το guides.py και φορτώνουν
   μόνο όταν χρειαστούν. Τίποτα δεν αποθηκεύεται και τίποτα δεν στέλνεται: ο οδηγός διαβάζεται και ανοίγει νόμους εδώ, στη συσκευή.
   Κάθε κείμενο που προέρχεται από τα δεδομένα περνά από esc() ή textContent, ποτέ ωμό μέσα σε HTML. */
const GD = (() => {
  const G = GUIDES;
  let D = null, loading = null, failed = false, built = false, cur = '', q = '', grp = '', seq = 0, typing = 0, tipT = 0;
  const W = () => $('odigw');
  const dm = G.dm;

  // ο κατάλογος των ΦΕΚ φορτώνει στο παρασκήνιο· αν ο χρήστης πατήσει νωρίς, περιμένουμε αντί να του ζητήσουμε να ξαναδοκιμάσει
  async function catalogReady() {
    for (let i = 0; i < 200 && !(DOCS && MAN); i++) await new Promise(r => setTimeout(r, 150));
    return !!(DOCS && MAN);
  }
  function load() {
    if (D) return Promise.resolve(D);
    if (!loading) {
      loading = (async () => {
        if (!await catalogReady()) throw new Error('δεν φόρτωσε ο κατάλογος');
        if (!MAN.guides) throw new Error('η έκδοση της βάσης δεν έχει οδηγούς');
        const c = G.clean(await getJSON(MAN.guides[0]));
        if (!c) throw new Error('μη αναμενόμενη μορφή');
        D = c;
        return c;
      })();
      loading.catch(() => { failed = true; loading = null; });   // να μη ζητιέται ξανά και ξανά από κάθε κάρτα
    }
    return loading;
  }
  const warm = () => (failed ? Promise.resolve(false) : load().then(() => true, () => false));

  // μικρό μήνυμα δίπλα στο κουμπί που πατήθηκε (η οθόνη μπορεί να είναι πολύ μακριά από την κορυφή)
  function tip(el, text) {
    clearTimeout(tipT);
    for (const x of W().querySelectorAll('.gd-tip')) x.remove();
    const host = (el && el.closest('.rt-basis')) || W().querySelector('.gd') || W();
    const s = document.createElement('p');
    s.className = 'gd-tip rt-fine';
    s.setAttribute('role', 'status');
    s.textContent = text;
    host.append(s);
    tipT = setTimeout(() => s.remove(), 9000);
  }

  // ---------- κομμάτια της σελίδας
  const paras = s => G.pars(s).map(p => `<p>${esc(p)}</p>`).join('');
  const WARN_BAD = 'Στο κείμενο του νόμου της βάσης δεν βρέθηκαν οι φράσεις στις οποίες στηρίζεται αυτό το σημείο· διάβασε τον ίδιο τον νόμο.';
  const WARN_STALE = 'Υπάρχει νεότερη τροποποίηση του νόμου που δεν έχει ελεγχθεί· το σημείο μπορεί να έχει αλλάξει.';
  function chip(g, id) {
    const r = g.refs[id];
    if (!r) return '';
    if (r.ext) return `<a class="ch lnk gd-ref" href="${esc(r.ext)}" target="_blank" rel="noopener noreferrer"><span class="cl">${esc(r.label)}</span><i>εκτός βάσης ↗</i></a>`;
    const warn = r.ok === false ? WARN_BAD : r.stale.length ? WARN_STALE : '';
    return `<button class="ch gd-ref${warn ? ' gd-warn' : ''}" type="button" data-g="${esc(g.id)}" data-r="${esc(id)}"${warn ? ` title="${esc(warn)}"` : ''}><span class="cl">${warn ? '⚠ ' : ''}${esc(r.label)}</span>${r.eff ? `<i>${esc(r.eff)}</i>` : ''}</button>`;
  }
  const basis = (g, ids) => (ids && ids.length ? `<div class="rt-basis"><span class="rt-bl">Νομική βάση</span>${ids.map(id => chip(g, id)).join('')}</div>` : '');
  const item = (g, it) => `<div class="rt-card gd-item"><h4>${esc(it.t)}</h4>${paras(it.d)}${basis(g, it.r)}</div>`;
  const bullets = list => `<ul class="gd-ul">${list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const stepsN = g => pl(g.steps.length, 'βήμα', 'βήματα');

  const LEDE = 'Διάλεξε τι θέλεις να κάνεις. Κάθε οδηγός έχει τα βήματα με τη σειρά, τις προθεσμίες, τα κόστη, τι κρίνει το αποτέλεσμα και τα πιο συνηθισμένα λάθη. Κάθε βήμα έχει κουμπιά που ανοίγουν το άρθρο του νόμου πάνω στο οποίο στηρίζεται.';
  const NOTE = 'Οι οδηγοί γράφτηκαν με τη βοήθεια AI και ελέγχονται αυτόματα απέναντι στα κείμενα των νόμων της βάσης: κάθε παραπομπή πρέπει να περιέχει τις φράσεις στις οποίες στηρίζεται, αλλιώς σημειώνεται με ⚠. Δεν είναι νομική συμβουλή, δεν κρίνουν την υπόθεσή σου και δεν εγγυώνται αποτέλεσμα. Όπου ο νόμος απαιτεί δικηγόρο, ο οδηγός το λέει. Ισχύει πάντα το επίσημο κείμενο του ΦΕΚ, που μπορεί να έχει τροποποιηθεί.';
  const FOOT = 'Οι οδηγοί καλύπτουν λίγες βασικές διαδικασίες· δεν υπάρχει οδηγός για κάθε νόμο. Τα κείμενα και οι προθεσμίες των υπόλοιπων νόμων βρίσκονται στην αναζήτηση της σελίδας.';

  const loadingView = () => { W().innerHTML = '<div class="gd"><p class="rt-empty" role="status">Φορτώνω τους οδηγούς…</p></div>'; };
  const failView = () => {
    W().innerHTML = `<div class="gd"><p class="rt-empty"><b>Οι οδηγοί δεν φόρτωσαν.</b>${MAN && !MAN.guides ? 'Αυτή η έκδοση της βάσης δεν περιέχει οδηγούς.' : 'Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.'}</p><p><button class="rt-btn" type="button" data-retry="1">Δοκίμασε ξανά</button></p></div>`;
  };

  // ---------- η λίστα των οδηγών
  const href = id => `#${PROF[GTOOL].hash}${id ? '/' + id : ''}`;
  function renderList() {
    W().innerHTML = `<div class="gd">
<div class="rt-head"><p class="eyebrow">Οδηγοί διαδικασιών</p><h2 id="gd-h" tabindex="-1">Πώς γίνεται μια διαδικασία, <em>βήμα βήμα</em></h2><p class="rt-lede">${esc(LEDE)}</p></div>
<div class="rt-note gd-intro"><b>Τι είναι και τι δεν είναι.</b> ${esc(NOTE)}</div>
<form class="gd-sf" id="gd-form" role="search"><label class="sr" for="gd-q">Αναζήτηση οδηγού</label><input id="gd-q" type="search" enterkeyhint="search" autocomplete="off" placeholder="π.χ. αγωγή, παράβολο, προθεσμία, έφεση" value="${esc(q)}"></form>
<div class="chs gd-gs" id="gd-gs" role="group" aria-label="Κατηγορία"></div>
<div id="gd-list"></div>
<p class="rt-fine gd-foot">${esc(FOOT)}</p></div>`;
    fillList();
  }
  function fillList() {
    const base = G.search(D, q, ''), cnt = Object.create(null);
    for (const g of base) cnt[g.group] = (cnt[g.group] || 0) + 1;
    if (grp && !cnt[grp]) grp = '';   // η κατηγορία που είχε επιλεγεί δεν έχει πια αποτελέσματα για αυτή την αναζήτηση
    const list = grp ? base.filter(g => g.group === grp) : base;
    $('gd-gs').innerHTML = `<button class="ch" type="button" data-gg="" aria-pressed="${!grp}">Όλοι <i>${base.length}</i></button>` +
      D.groups.filter(x => cnt[x.id]).map(x => `<button class="ch" type="button" data-gg="${esc(x.id)}" aria-pressed="${grp === x.id}">${esc(x.title)} <i>${cnt[x.id]}</i></button>`).join('');
    const card = g => `<a class="gd-card" href="${esc(href(g.id))}"><b>${esc(g.title)}</b><span>${esc(g.short)}</span><small>${esc(stepsN(g))} · ${esc(pl(Object.keys(g.refs).length, 'παραπομπή', 'παραπομπές'))}${g.checked ? ` · ελέγχθηκε ${esc(dm(g.checked))}` : ''}</small>${G.health(g).ok ? '' : '<em class="gd-bad">⚠ Χρειάζεται έλεγχο</em>'}</a>`;
    $('gd-list').innerHTML = list.length
      ? G.byGroup(D, list).map(x => `<section class="gd-grp"><h3>${esc(x.group.title)}</h3>${x.group.desc ? `<p class="rt-fine">${esc(x.group.desc)}</p>` : ''}<div class="gd-grid">${x.items.map(card).join('')}</div></section>`).join('')
      : '<p class="rt-empty"><b>Δεν βρέθηκε οδηγός.</b>Δοκίμασε άλλη λέξη, π.χ. «αγωγή», «διαταγή πληρωμής», «μήνυση», «προσφυγή».</p>';
  }

  // ---------- ένας οδηγός
  function renderGuide(g) {
    const gr = D.groups.find(x => x.id === g.group), h = G.health(g), nref = Object.keys(g.refs).length;
    const secs = [];
    const add = (id, title, html) => { if (html) secs.push([id, title, html]); };
    add('gd-s-notes', 'Πριν ξεκινήσεις', g.notes.map(it => item(g, it)).join(''));
    add('gd-s-lawyer', 'Χρειάζεσαι δικηγόρο;', g.lawyer ? `<div class="rt-note">${paras(g.lawyer)}</div>` : '');
    add('gd-s-steps', 'Τα βήματα', `<ol class="gd-steps">${g.steps.map(s => `<li><h4>${esc(s.t)}</h4>${paras(s.d)}${basis(g, s.r)}</li>`).join('')}</ol>`);
    add('gd-s-win', 'Τι κρίνει το αποτέλεσμα', g.win.length ? `<p class="gd-sub">Κανένας οδηγός δεν εγγυάται ότι θα κερδίσεις. Αυτά είναι τα σημεία που αξίζει να προσέξεις, με βάση όσα ορίζει ο νόμος στα άρθρα του οδηγού.</p>${bullets(g.win)}` : '');
    add('gd-s-limits', 'Προθεσμίες, όρια και τι δεν καλύπτεται', g.limits.map(it => item(g, it)).join(''));
    add('gd-s-cost', 'Κόστη και παράβολα', g.cost.map(it => item(g, it)).join(''));
    add('gd-s-mist', 'Συνηθισμένα λάθη', g.mistakes.length ? bullets(g.mistakes) : '');
    add('gd-s-after', 'Μετά, ή αν δεν πάει όπως θες', g.after.length ? bullets(g.after) : '');
    add('gd-s-see', 'Δες επίσης', g.see.length ? `<div class="chs">${g.see.map(id => `<a class="ch lnk" href="${esc(href(id))}"><span class="cl">${esc(D.byId[id].title)}</span></a>`).join('')}</div>` : '');
    add('gd-s-links', 'Επίσημοι σύνδεσμοι', g.links.length ? `<ul class="gd-ul gd-links">${g.links.map(l => `<li><a href="${esc(l.u)}" target="_blank" rel="noopener noreferrer">${esc(l.t)} ↗</a></li>`).join('')}</ul>` : '');
    const ban = [];
    if (h.bad) ban.push(`Σε ${pl(h.bad, 'παραπομπή', 'παραπομπές')} αυτού του οδηγού δεν βρέθηκαν στο κείμενο του νόμου οι φράσεις στις οποίες στηρίζονται. Διάβασε τον ίδιο τον νόμο πριν στηριχτείς σε αυτά τα σημεία· είναι σημειωμένα με ⚠.`);
    if (h.stale) ban.push(`Για ${pl(h.stale, 'παραπομπή', 'παραπομπές')} υπάρχει νεότερη τροποποίηση του νόμου που δεν έχει ελεγχθεί ακόμη, οπότε κάποια σημεία μπορεί να έχουν αλλάξει. Είναι σημειωμένα με ⚠.`);
    const meta = [g.checked ? `Ελέγχθηκε ${dm(g.checked)}` : '', stepsN(g), nref ? `${pl(nref, 'παραπομπή', 'παραπομπές')} σε νόμους` : ''].filter(Boolean);
    W().innerHTML = `<div class="gd" data-guide="${esc(g.id)}">
<a class="gd-back gd-np" href="${esc(href(''))}">← Όλοι οι οδηγοί</a>
<div class="rt-head"><p class="eyebrow">${esc(gr ? gr.title : 'Οδηγός')}</p><h2 class="gd-title" id="gd-h" tabindex="-1">${esc(g.title)}</h2>${paras(g.lead).replace(/<p>/g, '<p class="rt-lede">')}</div>
<div class="gd-meta"><span>${esc(meta.join(' · '))}</span><span class="gd-acts gd-np"><button class="rt-btn" type="button" data-copy="1">Αντιγραφή ως κείμενο</button><button class="rt-btn" type="button" data-print="1">Εκτύπωση</button></span></div>
${ban.map(b => `<div class="rt-note gd-ban"><b>Προσοχή.</b> ${esc(b)}</div>`).join('')}
<nav class="chs gd-toc gd-np" aria-label="Μέσα στον οδηγό">${secs.map(s => `<button class="ch" type="button" data-sc="${s[0]}">${esc(s[1])}</button>`).join('')}</nav>
${secs.map(s => `<section class="gd-sec" id="${s[0]}"><h3>${esc(s[1])}</h3>${s[2]}</section>`).join('')}
<p class="rt-disc">${esc(G.DISCLAIMER)}${g.checked ? ` Τελευταίος έλεγχος του οδηγού: ${esc(dm(g.checked))}.` : ''}</p></div>`;
  }

  // ---------- παραπομπές στον νόμο
  const pdfUrl = d => (DOCS[d] && DOCS[d].u ? MAN.pdf_base + DOCS[d].u : '');
  function openPdf(btn, d) {
    const u = pdfUrl(d);
    if (!u) { tip(btn, 'Για αυτό το σημείο δεν υπάρχει κείμενο ή PDF στη βάση.'); return; }
    if (!window.open(u, '_blank', 'noopener')) tip(btn, 'Ο browser μπλόκαρε το άνοιγμα του PDF. Επίτρεψε τα αναδυόμενα παράθυρα για αυτή τη σελίδα και δοκίμασε ξανά.');
  }
  async function openRef(btn) {
    const g = D && D.byId[btn.dataset.g], r = g && g.refs[btn.dataset.r];
    if (!r || r.ext || btn.disabled) return;
    const lab = btn.querySelector('.cl'), was = lab.textContent;
    btn.disabled = true;
    lab.textContent = 'Φορτώνω…';
    let d = -1, go = '', E = null, list = [];
    try {
      if (!await catalogReady()) { tip(btn, 'Ο κατάλογος των νόμων δεν φόρτωσε· δοκίμασε ξανά.'); return; }
      d = DOCS.findIndex(x => x.id === r.doc);
      if (d < 0) { tip(btn, 'Αυτό το ΦΕΚ δεν βρέθηκε στον κατάλογο.'); return; }
      // χωρίς συγκεκριμένο άρθρο (π.χ. διάταξη που αντικαταστάθηκε μέσα σε άλλον νόμο): το PDF του ΦΕΚ δείχνει όλο το κείμενο
      if (!r.art && pdfUrl(d)) { openPdf(btn, d); return; }
      const has = Object.keys(DOCS[d].p).filter(k => PROF[k] && !PROF[k].tool && ADM.shown(k) && MAN.files[k]);
      if (!has.length || !DOCS[d].x) { openPdf(btn, d); return; }
      // όποιο επάγγελμα έχει ήδη φορτωμένα τα κείμενα· αλλιώς αυτό του οδηγού· το κείμενο του νόμου είναι το ίδιο σε όλα
      const order = G.profOrder(has, S.prof, g.profs);
      go = order.find(p => IX[p]) || order[0];
      await ensureProf(go);
      E = IX[go];
      if (!E || !E.ix) throw new Error('χωρίς ευρετήριο');
      list = E.ix.byDoc.get(d) || [];
    } catch (e) { tip(btn, 'Δεν φόρτωσε το κείμενο· δοκίμασε ξανά.'); return; }
    finally { btn.disabled = false; lab.textContent = was; }
    if (S.tool !== GTOOL) return;   // ο χρήστης έφυγε από την οθόνη όσο φόρτωνε
    if (!list.length) { openPdf(btn, d); return; }
    let a;
    if (!r.art) a = list[0];
    else {
      // τα μεγάλα άρθρα σπάνε σε κομμάτια «Άρθρο 5 (1/2)» και στους κώδικες ο πίνακας περιεχομένων έχει συντομότερα λήμματα με το ίδιο όνομα·
      // δεν ανοίγουμε ποτέ άλλο άρθρο στη θέση του ζητούμενου, αλλά το PDF
      a = G.pickArt(list.map(x => ({ a: x, label: E.ix.label[x], len: E.ix.text(x).length })), r.art);
      if (a === undefined) { tip(btn, 'Το άρθρο δεν βρέθηκε στο κείμενο της βάσης· ανοίγω το PDF του ΦΕΚ.'); openPdf(btn, d); return; }
    }
    S.prof = go;   // ο αναγνώστης (και η ανάγνωση φωναχτά, η αντιγραφή, το AI) δουλεύουν πάνω στο επάγγελμα που έχει φορτωμένο τον νόμο
    openReader(d, a);
  }

  // ---------- κουμπιά του οδηγού
  function copy(btn) {
    const g = D && D.byId[cur];
    if (!g) return;
    let t = '';
    try { t = G.toText(g); } catch (e) { t = ''; }
    copyText(btn, t, 'Αντιγράφηκε');
  }
  function print() {
    const b = document.body;
    const done = () => { b.classList.remove('gd-printing'); window.removeEventListener('afterprint', done); };
    b.classList.add('gd-printing');
    window.addEventListener('afterprint', done);
    try { window.print(); } catch (e) { done(); }
  }

  // ---------- οθόνη και διαδρομές (#odigoi, #odigoi/<οδηγός>)
  function setHash(id) {
    const h = href(id);
    if (location.hash !== h) { skipHash = true; location.hash = h; }
  }
  async function paint(id, user) {
    const my = ++seq;
    if (!D) loadingView();
    let ok = true;
    try { await load(); } catch (e) { ok = false; }
    if (my !== seq || S.tool !== GTOOL) return;
    if (!ok) { failView(); return; }
    markProfs();   // το πλήθος των οδηγών στην κάρτα της επιλογής
    const g = id ? D.byId[id] : null;
    if (id && !g) setHash('');   // άγνωστος οδηγός (παλιός σύνδεσμος): πίσω στη λίστα
    cur = g ? g.id : '';
    if (g) renderGuide(g); else renderList();
    if (user) {
      const t = $('odigv');
      if (t.getBoundingClientRect().top < 0) t.scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' });
      const h = $('gd-h');
      if (h) h.focus({ preventScroll: true });
    }
  }
  function build() {
    if (built) return;
    built = true;
    const w = W();
    w.addEventListener('click', e => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      const r = t.closest('.gd-ref[data-r]');
      if (r) { openRef(r); return; }
      const sc = t.closest('[data-sc]');
      if (sc) { const el = $(sc.dataset.sc); if (el) el.scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' }); return; }
      const gg = t.closest('[data-gg]');
      if (gg) { grp = gg.dataset.gg; fillList(); return; }
      const cp = t.closest('[data-copy]');
      if (cp) { copy(cp); return; }
      if (t.closest('[data-print]')) { print(); return; }
      if (t.closest('[data-retry]')) { failed = false; loading = null; paint(G.routeOf(location.hash), false); }
    });
    w.addEventListener('input', e => {
      if (!e.target || e.target.id !== 'gd-q') return;
      clearTimeout(typing);
      typing = setTimeout(() => { q = e.target.value; fillList(); }, 120);
    });
    w.addEventListener('submit', e => e.preventDefault());
  }
  // opts.initial: πρώτο άνοιγμα της σελίδας· opts.route: ο χρήστης ήρθε με σύνδεσμο ή με το «πίσω» του browser (κρατάμε τον οδηγό του συνδέσμου)·
  // αλλιώς πάτησε την κάρτα «Οδηγοί διαδικασιών» και θέλει τη λίστα
  function show(opts) {
    opts = opts || {};
    build();
    const keep = !!(opts.initial || opts.route);
    const id = keep ? G.routeOf(location.hash) : '';
    if (!keep) setHash('');
    paint(id, !opts.initial);
  }
  const route = () => paint(G.routeOf(location.hash), true);

  // ---------- στις κάρτες των νόμων και στην επιλογή
  // μια γραμμή «Οδηγός διαδικασίας» στην κάρτα ενός νόμου που έχει οδηγό· τα δεδομένα φορτώνουν στο παρασκήνιο, γι' αυτό η κάρτα μπορεί να μην την έχει στην πρώτη της εμφάνιση
  function cardLine(doc) {
    if (!D) { warm(); return ''; }
    const ids = D.byDoc[doc.id];
    if (!ids || !ids.length) return '';
    return `<div class="gd-cl"><span>Οδηγός διαδικασίας</span>${ids.map(id => `<a class="ch lnk" href="${esc(href(id))}"><span class="cl">${esc(D.byId[id].title)}</span></a>`).join('')}</div>`;
  }
  const cardNote = () => (D ? pl(D.guides.length, 'οδηγός', 'οδηγοί') : 'Βήμα βήμα');
  return { show, route, cardNote, cardLine, warm };
})();
