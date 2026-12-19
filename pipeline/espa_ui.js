/* Περιβάλλον της σελίδας «ΕΣΠΑ και επιδοτήσεις» και του κουδουνιού ειδοποιήσεων.
   Μπαίνει μέσα στη σελίδα (βλέπει τα $, esc, nf, pl, S, DOCS, MAN, PROF, ADM, RM, LS, docOpenLaw, copyText, selectProf)
   μαζί με τη λογική ESPA (pipeline/espa.js) και το στιγμιότυπο ESPA_SNAP: τα δεδομένα της ώρας που χτίστηκε η έκδοση.
   Τα ζωντανά δεδομένα τα φέρνει από τον κλάδο espa-data του αποθετηρίου (τα ανανεώνει το GitHub Actions δύο φορές την ημέρα)
   και κρατά το τελευταίο καλό αντίγραφο στη συσκευή. Ό,τι έρχεται από το δίκτυο περνά πρώτα από το ESPA.sanitize(), και
   όλο το κείμενο γράφεται με esc(): δεν μπαίνει ποτέ αυτούσιο HTML από τις πηγές. */
const EP = (() => {
  const E = ESPA;
  const PK = 'nomothesia-espa-prefs', CK = 'nomothesia-espa-cache';
  const SNAP = typeof ESPA_SNAP !== 'undefined' ? ESPA_SNAP : null;
  const PAGE = 20, EVERY = 30 * 60 * 1000, TICK = 5 * 60 * 1000;
  const TIPS = {
    open: 'Δέχονται αιτήσεις μέχρι τη λήξη.',
    soon: 'Η πρόσκληση δεν έχει ανοίξει ακόμη.',
    rolling: 'Η πηγή δεν δίνει ημερομηνία λήξης. Έλεγξε στην επίσημη σελίδα αν η πρόσκληση ισχύει ακόμη.',
    ongoing: 'Διαρκές πρόγραμμα ή επίδομα: δεν έχει συγκεκριμένη προθεσμία υποβολής.',
    seasonal: 'Προκηρύσσεται κατά περιόδους: δες στην επίσημη σελίδα αν υπάρχει ανοιχτή προκήρυξη.',
    closed: 'Η προθεσμία έχει περάσει.',
    unknown: 'Η πηγή δεν δίνει ημερομηνίες. Δες τις στην ίδια την πρόσκληση.',
    news: ''
  };
  const VIEWS = [['all', 'Όλα'], ['open', 'Ανοιχτά'], ['soon', 'Σύντομα'], ['progs', 'Προγράμματα & επιδόματα'], ['news', 'Νέα'], ['closed', 'Έληξαν'], ['star', 'Ακολουθούμενα']];
  const V = { q: '', cat: '', view: 'all', shown: PAGE };
  const opened = new Set();   // κάρτες με ανοιχτές λεπτομέρειες (μένουν ανοιχτές όταν ξαναζωγραφίζεται η λίστα)
  let data = null, prefs = E.prefs(null), net = 'idle', lastTry = 0, built = false, said = 0, dlgOn = false, inflight = null, qT = 0, started = false;

  const now = () => E.athens();
  const byId = id => (data ? data.items.find(i => i.id === id) : null);
  const setIf = (el, html) => { if (el && el._h !== html) { el.innerHTML = html; el._h = html; } };
  const isOpen = () => built && S.tool === 'espa';
  const watching = () => !E.empty(prefs);
  const osOK = () => typeof Notification === 'function';
  const perm = () => (osOK() ? Notification.permission : 'unsupported');
  const catLabel = k => (E.CKEY[k] || {}).label || k;
  const srcName = id => { const s = data && data.sources.find(x => x.id === id); return s ? s.name : id === 'curated' ? 'Επιμελημένη καταχώριση' : ''; };

  // ---------- προτιμήσεις και δεδομένα
  function loadPrefs() { try { prefs = E.prefs(JSON.parse(LS.get(PK) || 'null')); } catch (e) { prefs = E.prefs(null); } }
  function savePrefs() { LS.set(PK, JSON.stringify(prefs)); syncSW(); }
  function loadData() {
    let best = null;
    try { if (SNAP) best = E.sanitize(SNAP.programs, SNAP.changes); } catch (e) { /* χωρίς στιγμιότυπο */ }
    try { const c = JSON.parse(LS.get(CK) || 'null'); if (c && c.p) best = E.newer(best, E.sanitize(c.p, c.c)); } catch (e) { /* χαλασμένο αντίγραφο */ }
    data = best || { checked: '', items: [], events: [], sources: [] };
  }
  async function getJSON(name) {
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { if (ac) ac.abort(); }, 10000);
    try {
      const r = await fetch(E.RAW + name, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ac ? ac.signal : undefined });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const txt = await r.text();
      if (txt.length > 2000000) throw new Error('too large');
      return JSON.parse(txt);
    } finally { clearTimeout(timer); }
  }
  function refresh() {
    if (inflight) return inflight;
    if (typeof fetch !== 'function') return Promise.resolve();
    lastTry = Date.now();
    if (navigator.onLine === false) { net = 'offline'; paintFresh(); return Promise.resolve(); }
    net = 'loading';
    paintFresh();
    inflight = (async () => {
      try {
        const p = await getJSON('programs.json');
        let c = null;
        try { c = await getJSON('changes.json'); } catch (e) { c = null; }   // χωρίς το changes.json κρατάμε τα γεγονότα που έχουμε
        const got = E.sanitize(p, c || { events: data ? data.events : [] });
        if (!got) throw new Error('bad data');
        data = E.newer(data, got);
        if (data === got) LS.set(CK, JSON.stringify({ p, c }));
        net = 'ok';
      } catch (e) { net = navigator.onLine === false ? 'offline' : 'error'; }
      onData();
    })().finally(() => { inflight = null; });
    return inflight;
  }
  function onData() {
    paintBadge();
    paintCard();
    paintFresh();
    if (isOpen()) render();
    if (dlgOn) renderDlg();
    maybeNotify();
  }

  // ---------- κουδούνι, κάρτα, γραμμή ενημέρωσης
  const notes = () => (data ? E.notes(data, prefs, now()) : []);
  function paintBadge() {
    const b = $('espab'), n = $('espabadge');
    if (!b || !n) return;
    const c = E.unseen(notes(), prefs).length;
    n.hidden = !c;
    n.textContent = c > 9 ? '9+' : String(c);
    b.setAttribute('aria-label', c ? `Ειδοποιήσεις ΕΣΠΑ: ${c} νέες` : 'Ειδοποιήσεις ΕΣΠΑ');
  }
  function cardNote() {
    if (!data || !data.items.length) return 'Προγράμματα και επιδόματα';
    const s = E.summary(data.items, now());
    return s.open || s.soon ? `${pl(s.open, 'ανοιχτή πρόσκληση', 'ανοιχτές προσκλήσεις')}${s.soon ? ` · σύντομα ${nf(s.soon)}` : ''}` : 'Προγράμματα και επιδόματα';
  }
  function paintCard() { const n = $('n-espa'); if (n) n.textContent = cardNote(); }
  function freshHTML() {
    if (!data || !data.items.length) return net === 'loading' ? 'Φορτώνω τα στοιχεία…' : 'Δεν υπάρχουν διαθέσιμα στοιχεία. Έλεγξε τη σύνδεσή σου.';
    const when = E.checkedText(data.checked), all = data.sources.length, good = data.sources.filter(s => s.ok).length;
    let t = when ? `Τελευταίος έλεγχος πηγών: <b>${esc(when)}</b>` : 'Στοιχεία από την έκδοση της εφαρμογής';
    if (all) t += ` · ${nf(good)} από ${nf(all)} πηγές ανταποκρίθηκαν`;
    const warn = [];
    if (net === 'loading') t += ' · ανανεώνω…';
    if (net === 'offline') warn.push('Χωρίς σύνδεση: δείχνω τα τελευταία στοιχεία.');
    else if (net === 'error') warn.push('Η ανανέωση δεν πέτυχε τώρα: δείχνω τα τελευταία στοιχεία.');
    if (E.stale(data, now())) warn.push('Τα στοιχεία είναι παλιά. Έλεγξε τις επίσημες σελίδες.');
    const bad = data.sources.filter(s => !s.ok).map(s => s.name);
    if (bad.length) warn.push('Δεν ανταποκρίθηκε: ' + bad.join(', ') + '.');
    return t + '.' + warn.map(w => ` <span class="es-warn">${esc(w)}</span>`).join('') + (net === 'loading' ? '' : ' <button type="button" class="es-link es-ref">Ανανέωση τώρα</button>');
  }
  function paintFresh() { setIf($('es-fresh'), freshHTML()); }
  function say(t) {
    for (const id of ['es-msg', 'es-dmsg']) { const m = $(id); if (m) m.textContent = t; }
    clearTimeout(said);
    said = setTimeout(() => { for (const id of ['es-msg', 'es-dmsg']) { const m = $(id); if (m) m.textContent = ''; } }, 7000);
  }

  // ---------- η οθόνη
  const SKEL = `
<div class="rt-head es-head">
<p class="eyebrow">Προγράμματα &amp; επιδοτήσεις</p>
<h2 id="es-h">ΕΣΠΑ και <em>επιδοτήσεις</em></h2>
<p class="rt-lede">Ανοιχτές προσκλήσεις, προγράμματα και επιδόματα για επιχειρήσεις, ανέργους, νέους και αγρότες, από επίσημες πηγές. Η λίστα ανανεώνεται αυτόματα δύο φορές την ημέρα.</p>
<p class="es-fresh" id="es-fresh" aria-live="polite"></p>
</div>
<div class="es-bar">
<div class="es-sr"><input id="es-q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="Αναζήτηση, π.χ. νέοι, ψηφιακός, επίδομα, άνεργοι" aria-label="Αναζήτηση προγραμμάτων και επιδομάτων"><button type="button" class="rt-btn es-bellb" id="es-bell">Ειδοποιήσεις</button></div>
<p class="es-lb" id="es-lb1">Για ποιον</p>
<div class="chs" id="es-cats" role="group" aria-labelledby="es-lb1"></div>
<div class="es-fol" id="es-fol"></div>
<p class="es-lb" id="es-lb2">Τι δείχνω</p>
<div class="chs" id="es-views" role="group" aria-labelledby="es-lb2"></div>
</div>
<p class="es-msg" id="es-msg" role="status" aria-live="polite"></p>
<p class="es-count" id="es-count" aria-live="polite"></p>
<ul class="es-list" id="es-list"></ul>
<p class="es-mw"><button type="button" class="rt-btn" id="es-more" hidden></button></p>
<details class="es-src" id="es-src"><summary>Πηγές και ενημέρωση</summary><div id="es-srcb"></div></details>
<p class="rt-disc">Οι πληροφορίες είναι ενδεικτικές και συγκεντρώνονται αυτόματα από επίσημες σελίδες. Οι ημερομηνίες, οι όροι και τα ποσά μπορεί να αλλάξουν ή να έχουν διαβαστεί λάθος: πριν υποβάλεις αίτηση, επιβεβαίωσέ τα πάντα στην ίδια την πρόσκληση, στην επίσημη σελίδα. Η εφαρμογή δεν υποβάλλει αιτήσεις και δεν αποτελεί συμβουλή.</p>`;

  const chip = (attrs, label, n, on) => `<button type="button" class="ch" ${attrs} aria-pressed="${on}"><span class="cl">${esc(label)}</span>${n == null ? '' : `<i>${nf(n)}</i>`}</button>`;
  const fact = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>` : '');
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.5 5.4 5.9.7-4.3 4 1.1 5.8L12 16.2 6.8 19l1.1-5.8-4.3-4 5.9-.7z"/></svg>';
  const icsOK = (it, t) => E.ics(it, t, 'X') !== '';
  const hasMore = it => !!(it.who || it.note || (it.docs && it.docs.length) || (it.more && it.more.length) || (it.law && it.law.length) || it.source || it.verified);

  function details(it) {
    let h = '';
    if (it.who) h += `<p><b>Ποιοι δικαιούνται:</b> ${esc(it.who)}</p>`;
    if (it.note) h += `<p class="es-nt2"><b>Προσοχή:</b> ${esc(it.note)}</p>`;
    if (it.origin === 'curated') h += '<p class="es-nt2">Αυτή η καταχώριση είναι σταθερός σύνδεσμος και δεν διαβάζεται αυτόματα. Οι ημερομηνίες, οι όροι και τα ποσά αλλάζουν: επιβεβαίωσέ τα στην επίσημη σελίδα.</p>';
    for (const [label, list] of [['Έγγραφα', it.docs], ['Περισσότερα', it.more]]) {
      const ls = (list || []).map(x => { const u = E.safeUrl(x.u); return u ? `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(x.t)} ↗</a></li>` : ''; }).join('');
      if (ls) h += `<p class="es-dl"><b>${label}:</b></p><ul class="es-ul">${ls}</ul>`;
    }
    if (it.law && it.law.length) h += `<p class="es-dl"><b>Νομική βάση (άνοιξε το κείμενο):</b></p><div class="chs">${it.law.map(l => `<button type="button" class="ch es-law" data-no="${l.no}" data-y="${l.y}"><span class="cl">${esc(E.lawLabel(l))}</span></button>`).join('')}</div>`;
    const bits = [];
    const sn = srcName(it.source);
    if (sn) bits.push('Πηγή: ' + sn);
    if (it.verified) bits.push('έλεγχος ' + E.dmy(it.verified));
    if (it.first_seen && it.origin !== 'curated') bits.push('πρώτη καταγραφή ' + E.dmy(it.first_seen));
    if (it.last_changed && it.last_changed !== it.first_seen && it.origin !== 'curated') bits.push('τελευταία αλλαγή ' + E.dmy(it.last_changed));
    if (bits.length) h += `<p class="es-src1">${esc(bits.join(' · '))}</p>`;
    return h;
  }
  function fillDetails(d) {
    const box = d.querySelector('.es-dd'), it = byId(d.dataset.id);
    if (box && it && !box.firstChild) box.innerHTML = details(it);
  }

  function card(it, t, star) {
    const st = E.statusOf(it, t), when = E.whenText(it, t), urg = E.urgent(it, t), on = star.has(it.id), url = E.safeUrl(it.url), id = esc(it.id);
    const facts = [];
    if (it.kind === 'news') { if (it.date) facts.push(fact('Ημερομηνία', E.dmy(it.date))); }
    else { facts.push(fact('Άνοιγμα', E.dmy(it.opens)), fact('Λήξη', E.dmy(it.closes))); }
    facts.push(fact('Προϋπολογισμός', E.eur(it.budget)), fact('Είδος ενίσχυσης', it.aid), fact('Ποσό', it.amount), fact('Περιοχές', (it.regions || []).join(', ')));
    const meta = [it.provider, E.KINDS[it.kind], it.origin === 'curated' ? 'Σταθερός σύνδεσμος' : ''].filter(Boolean).map(esc).join(' · ');
    const more = hasMore(it) ? `<details class="es-dt" data-id="${id}"${opened.has(it.id) ? ' open' : ''}><summary>Λεπτομέρειες, έγγραφα και νομική βάση</summary><div class="es-dd">${opened.has(it.id) ? details(it) : ''}</div></details>` : '';
    const ics = st === 'news' || !icsOK(it, t) ? '' : `<button type="button" class="rt-btn es-ics" data-ics="${id}">Υπενθύμιση στο ημερολόγιο</button>`;
    const cats = it.cats.map(c => `<button type="button" class="es-cc" data-setcat="${esc(c)}">${esc((E.CKEY[c] || {}).short || c)}</button>`).join('');
    return `<li><article class="es-card" data-id="${id}" data-st="${st}"${urg ? ' data-u="1"' : ''} aria-labelledby="es-t-${id}">
<div class="es-top"><span class="es-bd es-b-${st}" title="${esc(TIPS[st] || '')}">${esc(E.STATUS[st])}</span>${when ? `<span class="es-when">${esc(when)}</span>` : ''}${it.kind === 'news' ? '' : `<button type="button" class="es-star" data-star="${id}" aria-pressed="${on}" aria-label="${on ? 'Σταμάτα τις ειδοποιήσεις για' : 'Ειδοποίησέ με για'}: ${esc(it.title)}" title="${on ? 'Ακολουθείς: θα σε ειδοποιώ' : 'Ειδοποίησέ με για αυτό'}">${STAR}</button>`}</div>
<h3 id="es-t-${id}">${esc(it.title)}</h3>
<p class="es-meta">${meta}</p>
${it.summary ? `<p class="es-sum">${esc(it.summary)}</p>` : ''}
${facts.join('') ? `<dl class="es-facts">${facts.join('')}</dl>` : ''}
${more}
<div class="es-act">${url ? `<a class="es-off" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Επίσημη σελίδα ↗</a>` : ''}${ics}</div>
<div class="es-cs" aria-label="Κατηγορίες">${cats}</div>
</article></li>`;
  }

  function empty() {
    if (!data || !data.items.length) return `<li class="es-empty"><b>Δεν φόρτωσαν τα στοιχεία.</b>Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά. <button type="button" class="es-link es-ref">Ανανέωση τώρα</button></li>`;
    if (V.view === 'star') return '<li class="es-empty"><b>Δεν ακολουθείς ακόμη κάτι.</b>Πάτα το αστέρι σε ένα πρόγραμμα ή ακολούθησε μια κατηγορία και θα σε ειδοποιώ για νέα, παρατάσεις και προθεσμίες.</li>';
    return '<li class="es-empty"><b>Δεν βρέθηκε τίποτα.</b>Δοκίμασε λιγότερες ή άλλες λέξεις, άλλη κατηγορία ή άλλη προβολή. <button type="button" class="es-link es-clear">Καθαρισμός φίλτρων</button></li>';
  }

  function render() {
    if (!built || !data) return;
    const t = now(), star = new Set(prefs.starred);
    const cc = E.catCounts(data.items, t), vc = E.counts(data.items, V, t, star);
    setIf($('es-cats'), chip('data-cat=""', 'Όλοι', cc[''], !V.cat) + E.CATS.map(c => chip(`data-cat="${c.key}"`, c.short, cc[c.key], V.cat === c.key)).join(''));
    setIf($('es-views'), VIEWS.map(([k, l]) => chip(`data-view="${k}"`, l, vc[k], V.view === k)).join(''));
    const fol = V.cat ? prefs.cats.includes(V.cat) : false;
    setIf($('es-fol'), V.cat ? `<button type="button" class="rt-btn es-fcat" data-fcat="${V.cat}" aria-pressed="${fol}">${fol ? 'Ακολουθείς' : 'Ειδοποίησέ με για'}: ${esc(catLabel(V.cat))}${fol ? ' (διακοπή)' : ''}</button>` : '');
    const list = E.filter(data.items, V, t, star), n = Math.min(V.shown, list.length);
    setIf($('es-list'), n ? list.slice(0, n).map(it => card(it, t, star)).join('') : empty());
    $('es-count').textContent = list.length ? `${pl(list.length, 'αποτέλεσμα', 'αποτελέσματα')}${n < list.length ? `, δείχνω τα πρώτα ${nf(n)}` : ''}` : '';
    const more = $('es-more');
    more.hidden = n >= list.length;
    more.textContent = `Δείξε περισσότερα (${nf(list.length - n)} ακόμη)`;
    paintFresh();
    paintSources();
  }
  function paintSources() {
    const rows = data.sources.map(s => `<li><span class="es-sd ${s.ok ? 'ok' : 'bad'}" aria-hidden="true"></span>${esc(s.name)}: ${s.ok ? pl(s.items, 'καταχώριση', 'καταχωρίσεις') : 'δεν ανταποκρίθηκε'}</li>`).join('');
    setIf($('es-srcb'), `${rows ? `<ul class="es-ul es-srcl">${rows}</ul>` : ''}
<p class="rt-fine">Η λίστα φτιάχνεται από επίσημες σελίδες (ΟΠΣΚΕ, Πρόγραμμα «Ανταγωνιστικότητα», ΟΠΕΚΑ, υπουργεία) και συμπληρώνεται με σταθερούς συνδέσμους προς ΔΥΠΑ, ΕΦΚΑ, ΑΑΔΕ και Αγροτική Ανάπτυξη. Σελίδες που δεν διαβάζονται αυτόματα, όπως το espa.gr, η ΔΥΠΑ, το gov.gr και η ΑΑΔΕ, εμφανίζονται μόνο ως σταθεροί σύνδεσμοι χωρίς ημερομηνίες.</p>
<p class="rt-fine">Ροή Atom για εφαρμογή ροών (RSS): <code class="es-feed">${esc(E.FEED)}</code> <button type="button" class="es-link es-cf">Αντιγραφή</button></p>`);
  }

  // ---------- ενέργειες
  function toggleStar(id) {
    if (!data || !byId(id)) return;
    if (prefs.starred.includes(id)) { prefs = E.unfollow(prefs, { star: id }); say('Δεν θα σε ειδοποιώ πια για αυτό.'); }
    else { prefs = E.follow(prefs, data, { star: id }); say(`Θα σε ειδοποιώ για αλλαγές και για την προθεσμία του. Τις βλέπεις στο κουδούνι${osOK() && !prefs.os ? ', όπου μπορείς να ενεργοποιήσεις και ειδοποιήσεις συστήματος' : ''}.`); }
    savePrefs(); paintBadge(); render(); if (dlgOn) renderDlg();
  }
  function toggleCat(k) {
    if (!data || !E.CKEY[k]) return;
    if (prefs.cats.includes(k)) { prefs = E.unfollow(prefs, { cat: k }); say(`Δεν θα σε ειδοποιώ πια για: ${catLabel(k)}.`); }
    else { prefs = E.follow(prefs, data, { cat: k }); say(`Θα σε ειδοποιώ για νέα, παρατάσεις και προθεσμίες: ${catLabel(k)}. Τις βλέπεις στο κουδούνι${osOK() && !prefs.os ? ', όπου μπορείς να ενεργοποιήσεις και ειδοποιήσεις συστήματος' : ''}.`); }
    savePrefs(); paintBadge(); render();
    if (dlgOn) { renderNotes(); }
    if (watching()) refresh();
  }
  function downloadICS(id) {
    const it = byId(id);
    if (!it) return;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const txt = E.ics(it, now(), stamp);
    if (!txt) { say('Δεν υπάρχει μελλοντική ημερομηνία για υπενθύμιση.'); return; }
    const url = URL.createObjectURL(new Blob([txt], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `espa-${it.id}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    say('Κατέβηκε αρχείο ημερολογίου (.ics): άνοιξέ το για να μπει η υπενθύμιση στο ημερολόγιό σου.');
  }
  // ο κατάλογος των ΦΕΚ φορτώνει στο παρασκήνιο· αν ο χρήστης πατήσει νωρίς, περιμένουμε αντί να του ζητήσουμε να ξαναδοκιμάσει
  async function catalog() {
    for (let i = 0; i < 200 && !(DOCS && MAN); i++) await new Promise(r => setTimeout(r, 150));
    return !!(DOCS && MAN);
  }
  async function openLaw(btn) {
    const lab = btn.querySelector('.cl'), was = lab.textContent;
    btn.disabled = true;
    lab.textContent = 'Φορτώνω…';
    try {
      if (!await catalog()) { say('Ο κατάλογος των νόμων δεν φόρτωσε· δοκίμασε ξανά.'); return; }
      const d = DOCS.findIndex(x => x.k === 'N' && x.no === btn.dataset.no && x.d.slice(0, 4) === btn.dataset.y);
      if (d < 0) { say('Ο νόμος δεν βρέθηκε στον κατάλογο των ΦΕΚ.'); return; }
      if (Object.keys(DOCS[d].p).some(k => PROF[k] && ADM.shown(k))) { docOpenLaw(d, -1); return; }
      if (DOCS[d].u) window.open(MAN.pdf_base + DOCS[d].u, '_blank', 'noopener');
      else say('Δεν υπάρχει κείμενο για αυτό το ΦΕΚ στη βάση.');
    } catch (e) { say('Δεν φόρτωσε το κείμενο· δοκίμασε ξανά.'); } finally { btn.disabled = false; lab.textContent = was; }
  }
  function resetFilters() { V.q = ''; V.cat = ''; V.view = 'all'; V.shown = PAGE; const q = $('es-q'); if (q) q.value = ''; render(); }
  function onClick(e) {
    const t = e.target;
    let b;
    if ((b = t.closest('[data-cat]'))) { V.cat = b.dataset.cat === '' || V.cat === b.dataset.cat ? '' : b.dataset.cat; V.shown = PAGE; render(); return; }
    if ((b = t.closest('[data-setcat]'))) { V.cat = b.dataset.setcat; V.shown = PAGE; render(); return; }
    if ((b = t.closest('[data-view]'))) { V.view = b.dataset.view; V.shown = PAGE; render(); return; }
    if ((b = t.closest('[data-star]'))) { toggleStar(b.dataset.star); return; }
    if ((b = t.closest('[data-fcat]'))) { toggleCat(b.dataset.fcat); return; }
    if ((b = t.closest('[data-ics]'))) { downloadICS(b.dataset.ics); return; }
    if ((b = t.closest('.es-law'))) { openLaw(b); return; }
    if (t.closest('#es-more')) { V.shown += PAGE; render(); return; }
    if (t.closest('.es-ref')) { say('Ανανεώνω τα στοιχεία…'); refresh().then(() => { if (net === 'ok') say('Τα στοιχεία ανανεώθηκαν.'); }); return; }
    if (t.closest('.es-clear')) { resetFilters(); return; }
    if (t.closest('#es-bell')) { openDlg(); return; }
    if (t.closest('.es-cf')) { copyText(t.closest('.es-cf'), E.FEED, 'Αντιγράφηκε'); }
  }
  function build() {
    const w = $('espaw');
    w.innerHTML = SKEL;
    built = true;
    w.addEventListener('click', onClick);
    w.addEventListener('input', e => { if (e.target.id === 'es-q') { clearTimeout(qT); const v = e.target.value; qT = setTimeout(() => { V.q = v; V.shown = PAGE; render(); }, 120); } });
    w.addEventListener('keydown', e => { if (e.key === 'Escape' && e.target.id === 'es-q' && e.target.value) { e.target.value = ''; V.q = ''; V.shown = PAGE; render(); } });
    w.addEventListener('toggle', e => {
      const d = e.target;
      if (d.classList && d.classList.contains('es-dt')) { if (d.open) { opened.add(d.dataset.id); fillDetails(d); } else opened.delete(d.dataset.id); }
    }, true);
  }
  function show(opts) {
    if (!started) start();
    if (!built) build();
    render();
    paintBadge();
    if (!lastTry || Date.now() - lastTry > 5 * 60 * 1000) refresh();
    // ήρθε με σύνδεσμο (π.χ. από ειδοποίηση): η λίστα φέρνεται στην οθόνη αντί να μένει ο χρήστης στην κορυφή της σελίδας
    if (opts && opts.initial && window.scrollY < 80) requestAnimationFrame(() => { const v = $('espav'); if (v && !v.hidden) v.scrollIntoView({ behavior: 'auto', block: 'start' }); });
  }

  // ---------- το παράθυρο ειδοποιήσεων
  const ndate = n => (n.type === 'remind' || n.type === 'opens' ? '' : E.dmy(n.ts));
  function noteHTML(n, isNew) {
    const u = E.safeUrl(n.url);
    return `<li class="es-n${isNew ? ' new' : ''}"><div class="es-nh"><b>${esc(n.head)}</b>${isNew ? '<span class="es-nw">νέο</span>' : ''}${ndate(n) ? `<span class="es-nd">${esc(ndate(n))}</span>` : ''}</div><p class="es-nt">${esc(n.title)}</p>${n.text ? `<p class="es-nx">${esc(n.text)}</p>` : ''}<div class="es-na">${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">Επίσημη σελίδα ↗</a>` : ''}<button type="button" class="es-link" data-find="${esc(n.item)}">Στη λίστα</button></div></li>`;
  }
  function notesHTML() {
    if (watching()) {
      const list = notes();
      if (!list.length) return '<p class="es-none">Δεν υπάρχει κάτι νέο αυτή τη στιγμή. Θα εμφανιστεί εδώ όταν βγει νέα πρόσκληση, αλλάξει μια προθεσμία ή πλησιάσει μια λήξη.</p>';
      const un = new Set(E.unseen(list, prefs).map(n => n.id));
      return `<ul class="es-nl">${list.slice(0, 40).map(n => noteHTML(n, un.has(n.id))).join('')}</ul>${list.length > 40 ? `<p class="fine">Και ${nf(list.length - 40)} παλιότερες.</p>` : ''}`;
    }
    return '<p class="es-none">Δεν ακολουθείς ακόμη τίποτα. Διάλεξε κατηγορίες εδώ κάτω ή πάτα το αστέρι σε ένα πρόγραμμα, και θα βλέπεις εδώ νέες προσκλήσεις, παρατάσεις και υπενθυμίσεις προθεσμιών.</p>';
  }
  function renderNotes() { const el = $('es-notes'); if (el) { el.innerHTML = notesHTML(); } }
  function osHTML() {
    const p = perm();
    let msg, btns = '';
    if (p === 'unsupported') msg = 'Αυτή η συσκευή ή το πρόγραμμα περιήγησης δεν υποστηρίζει ειδοποιήσεις συστήματος. Το κουδούνι, το ημερολόγιο και η ροή δουλεύουν κανονικά.';
    else if (p === 'denied') msg = 'Οι ειδοποιήσεις είναι μπλοκαρισμένες για αυτή τη σελίδα. Άλλαξέ το από τις ρυθμίσεις του προγράμματος περιήγησης (το εικονίδιο δίπλα στη διεύθυνση) και ξαναδοκίμασε.';
    else if (p === 'granted' && prefs.os) { msg = 'Ενεργές. Θα βλέπεις ειδοποίηση όταν βγει κάτι νέο ή πλησιάζει προθεσμία.'; btns = '<button type="button" id="es-os-off">Απενεργοποίηση</button><button type="button" id="es-os-test">Δοκιμαστική ειδοποίηση</button>'; }
    else { msg = 'Κλειστές. Όταν τις ενεργοποιήσεις, το πρόγραμμα περιήγησης θα σε ρωτήσει αν τις επιτρέπει.'; btns = '<button type="button" class="pri" id="es-os-on">Ενεργοποίηση</button>'; }
    return `<p>${esc(msg)}</p>${btns ? `<div class="es-oa">${btns}</div>` : ''}<p class="fine">Οι ειδοποιήσεις συστήματος εμφανίζονται όσο η εφαρμογή είναι ανοιχτή· σε κινητό ή σε εγκατεστημένη εφαρμογή μπορεί να έρχονται και όταν είναι κλειστή, αλλά αυτό δεν είναι εγγυημένο. Για υπενθύμιση που δουλεύει πάντα, πάτα «Υπενθύμιση στο ημερολόγιο» στην κάρτα ενός προγράμματος.</p>`;
  }
  function renderOS() { const el = $('es-os'); if (el) el.innerHTML = osHTML(); }
  function renderDlg() {
    const box = $('espad').querySelector('.in3');
    const sw = E.CATS.map(c => `<li><label class="sw"><input type="checkbox" data-dcat="${c.key}"${prefs.cats.includes(c.key) ? ' checked' : ''}><i aria-hidden="true"></i><span>${esc(c.label)}</span></label></li>`).join('');
    box.innerHTML = `<header><h2 id="espat">Ειδοποιήσεις ΕΣΠΑ</h2><button class="ib" id="espax" type="button" aria-label="Κλείσιμο"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
<div class="sb">
<p class="es-dmsg" id="es-dmsg" role="status" aria-live="polite"></p>
<section aria-labelledby="es-d1"><h3 id="es-d1">Νέα για σένα</h3><div id="es-notes">${notesHTML()}</div></section>
<section aria-labelledby="es-d2"><h3 id="es-d2">Τι ακολουθώ</h3><p class="fine">Διάλεξε κατηγορίες για να ειδοποιείσαι για νέες προσκλήσεις, παρατάσεις και προθεσμίες. Και κάθε πρόγραμμα έχει αστέρι για να το ακολουθείς μόνο αυτό.</p><ul class="es-fl">${sw}</ul><p class="fine">${prefs.starred.length ? `Ακολουθείς και ${pl(prefs.starred.length, 'πρόγραμμα', 'προγράμματα')} με αστέρι. <button type="button" class="es-link" id="es-showstar">Δείξε τα</button>` : 'Δεν έχεις βάλει αστέρι σε κάποιο πρόγραμμα.'}</p></section>
<section aria-labelledby="es-d3"><h3 id="es-d3">Ειδοποιήσεις συστήματος</h3><div id="es-os">${osHTML()}</div></section>
<section aria-labelledby="es-d4"><h3 id="es-d4">Εκτός εφαρμογής</h3>
<p><b>Ημερολόγιο:</b> κάθε κάρτα με προθεσμία έχει κουμπί «Υπενθύμιση στο ημερολόγιο». Η υπενθύμιση μπαίνει στο ημερολόγιο του κινητού ή του υπολογιστή σου και ειδοποιεί ακόμη κι αν η εφαρμογή είναι κλειστή.</p>
<p><b>Ροή Atom (RSS):</b> βάλε αυτή τη διεύθυνση σε εφαρμογή ροών: <code class="es-feed">${esc(E.FEED)}</code> <button type="button" class="es-link es-cf">Αντιγραφή</button></p>
<p class="fine">Οι ειδοποιήσεις υπολογίζονται πάνω στη συσκευή σου και οι προτιμήσεις σου μένουν μόνο εδώ· δεν στέλνονται πουθενά.</p></section>
</div>
<footer><button type="button" class="pri" id="espaok">Έτοιμο</button></footer>`;
  }
  function openDlg() {
    const d = $('espad');
    renderDlg();
    dlgOn = true;
    if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
    if (!lastTry || Date.now() - lastTry > 5 * 60 * 1000) refresh();
  }
  function closeDlg() { const d = $('espad'); if (d.close) d.close(); else { d.removeAttribute('open'); onClosed(); } }
  function onClosed() {
    dlgOn = false;
    if (data) { prefs = E.markSeen(prefs, notes()); savePrefs(); }   // ό,τι είδες στο παράθυρο δεν μένει «νέο»
    paintBadge();
  }
  function findInList(id) {
    const it = byId(id);
    if (!it) return;
    closeDlg();
    V.q = it.title; V.cat = ''; V.shown = PAGE;
    const st = E.statusOf(it, now());
    V.view = prefs.starred.includes(id) ? 'star' : st === 'closed' ? 'closed' : st === 'news' ? 'news' : 'all';
    if (S.tool !== 'espa') { selectProf('espa'); }
    else { show(); }
    const q = $('es-q');
    if (q) q.value = V.q;
    render();
    opened.add(id);
    $('espav').scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' });
  }

  // ---------- ειδοποιήσεις συστήματος
  async function showOS(n) {
    const opts = { body: n.body, tag: n.tag, icon: 'icons/icon-192.png', lang: 'el', data: { app: 'espa', url: '#espa' } };
    try {
      const reg = navigator.serviceWorker && navigator.serviceWorker.getRegistration ? await navigator.serviceWorker.getRegistration() : null;
      if (reg && reg.showNotification) { await reg.showNotification(n.title, opts); return true; }
    } catch (e) { /* πάμε στο απλό Notification */ }
    try {
      const x = new Notification(n.title, opts);
      x.onclick = () => { try { window.focus(); } catch (e) { /* δεν πειράζει */ } if (location.hash !== '#espa') location.hash = '#espa'; x.close(); };
      return true;
    } catch (e) { return false; }
  }
  let notifying = false;
  async function maybeNotify() {
    if (notifying || !prefs.os || perm() !== 'granted' || !data) return;
    const list = E.fresh(notes(), prefs);
    if (!list.length) return;
    notifying = true;
    try {
      for (const n of list.slice(0, 3)) await showOS({ title: `${n.head}: ${n.title}`.slice(0, 110), body: String(n.text || '').slice(0, 160), tag: n.id });
      if (list.length > 3) await showOS({ title: 'Ειδοποιήσεις ΕΣΠΑ', body: `Και ${list.length - 3} ακόμη νέες ειδοποιήσεις στο κουδούνι.`, tag: 'espa:more' });
      prefs = E.markShown(prefs, list);
      savePrefs();
    } finally { notifying = false; }
  }
  async function enableOS() {
    if (!osOK()) { renderOS(); return; }
    let p = Notification.permission;
    if (p === 'default') { try { p = await Notification.requestPermission(); } catch (e) { p = Notification.permission; } }
    if (p === 'granted') {
      prefs.os = true;
      if (data) prefs = E.markShown(prefs, notes());   // όσα υπάρχουν ήδη τα βλέπεις στο κουδούνι· οι ειδοποιήσεις συστήματος αφορούν ό,τι έρχεται από εδώ και πέρα
      savePrefs();
      await showOS({ title: 'Ειδοποιήσεις ΕΣΠΑ ενεργές', body: 'Θα σε ειδοποιώ για νέες προσκλήσεις, παρατάσεις και προθεσμίες.', tag: 'espa:on' });
    }
    renderOS();
  }
  function disableOS() { prefs.os = false; savePrefs(); renderOS(); }

  // Ό,τι ο service worker έδειξε με κλειστή την εφαρμογή δεν ξαναδείχνεται: το αντίγραφο των προτιμήσεών του μπαίνει στις δικές μας.
  async function mergeSW() {
    try {
      if (!window.caches || !(await caches.has('nomothesia-espa'))) return;
      const r = await (await caches.open('nomothesia-espa')).match('espa-prefs.json');
      if (!r) return;
      const o = E.prefs(await r.json());
      const was = prefs.shown.length + prefs.seen.length;
      const m = E.prefs({ cats: prefs.cats, starred: prefs.starred, os: prefs.os, shown: prefs.shown.concat(o.shown), seen: prefs.seen.concat(o.seen) });
      if (m.shown.length + m.seen.length !== was) { prefs = m; savePrefs(); paintBadge(); }
    } catch (e) { /* προαιρετικό */ }
  }

  // Προαιρετικό: ενημερώνει το service worker ώστε, όπου ο browser το επιτρέπει, να ελέγχει και με κλειστή την εφαρμογή.
  async function syncSW() {
    try {
      const reg = navigator.serviceWorker && navigator.serviceWorker.getRegistration ? await navigator.serviceWorker.getRegistration() : null;
      if (!reg) return;
      const on = prefs.os && perm() === 'granted' && watching();
      if (reg.active) reg.active.postMessage({ type: 'espa-prefs', prefs: { v: 1, cats: prefs.cats, starred: prefs.starred, seen: prefs.seen, shown: prefs.shown, os: on } });
      if (reg.periodicSync) { if (on) await reg.periodicSync.register('espa-check', { minInterval: 12 * 3600 * 1000 }); else await reg.periodicSync.unregister('espa-check'); }
    } catch (e) { /* προαιρετικό */ }
  }

  // ---------- εκκίνηση
  function wake(force) { if ((isOpen() || watching()) && (force || Date.now() - lastTry > EVERY)) refresh(); }
  function tick() {
    paintBadge();
    paintCard();
    if (isOpen()) render();
    maybeNotify();
    wake();
  }
  function start() {
    if (started) return;
    started = true;
    loadPrefs();
    loadData();
    paintBadge();
    paintCard();
    const d = $('espad');
    d.addEventListener('close', onClosed);
    d.addEventListener('click', e => {
      const t = e.target;
      if (t === d || t.closest('#espax') || t.closest('#espaok')) { closeDlg(); return; }
      let b;
      if ((b = t.closest('[data-find]'))) { findInList(b.dataset.find); return; }
      if (t.closest('#es-os-on')) { enableOS(); return; }
      if (t.closest('#es-os-off')) { disableOS(); return; }
      if (t.closest('#es-os-test')) { showOS({ title: 'Ειδοποιήσεις ΕΣΠΑ', body: 'Έτσι θα εμφανίζονται οι υπενθυμίσεις προθεσμιών.', tag: 'espa:test' }); return; }
      if (t.closest('#es-showstar')) { closeDlg(); V.view = 'star'; V.q = ''; V.cat = ''; V.shown = PAGE; if (S.tool !== 'espa') selectProf('espa'); else { const q = $('es-q'); if (q) q.value = ''; render(); } return; }
      if (t.closest('.es-cf')) copyText(t.closest('.es-cf'), E.FEED, 'Αντιγράφηκε');
    });
    d.addEventListener('change', e => { const k = e.target && e.target.dataset && e.target.dataset.dcat; if (k) toggleCat(k); });
    $('espab').addEventListener('click', openDlg);
    // πάτημα σε ειδοποίηση συστήματος ενώ η εφαρμογή είναι ήδη ανοιχτή: ο service worker ζητά να φανεί η λίστα
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) navigator.serviceWorker.addEventListener('message', e => {
        const m = e.data;
        if (!m || m.type !== 'espa-open') return;
        if (location.hash !== '#espa') location.hash = '#espa';
        else if (isOpen()) { render(); $('espav').scrollIntoView({ behavior: 'auto', block: 'start' }); }
      });
    } catch (e) { /* χωρίς service worker */ }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); } });
    addEventListener('online', () => wake(true));
    setInterval(tick, TICK);
    if (watching()) setTimeout(() => refresh(), 3000);
    mergeSW().then(maybeNotify);
  }
  return { start, show, cardNote, open: openDlg };
})();
