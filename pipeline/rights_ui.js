/* Περιβάλλον του υπολογιστή «Δικαιώματα εργαζομένου».
   Μπαίνει μέσα στη σελίδα (βλέπει τα $, esc, S, DOCS, MAN, IX, PROF, ADM, RM, ensureProf, openReader, docOpenLaw, copyText)
   μαζί με τους κανόνες RULES, την κατάσταση ελέγχου RULES_STATUS και τον υπολογιστή RIGHTS. */
const RT = (() => {
  const LSK = 'nomothesia-rights';
  const SAVED = ['pay', 'week', 'amount', 'hired', 'prior', 'leaveTaken', 'carried', 'sickDays', 'recvEaster', 'recvXmas', 'recvAllowance', 'unpaidEaster', 'unpaidXmas', 'efkaSickEaster', 'efkaSickXmas', 'efkaDaily', 'trienYears', 'allowanceAdd'];
  const TEXT = ['amount', 'hired', 'today', 'prior', 'leaveTaken', 'carried', 'sickDays', 'recvEaster', 'recvXmas', 'recvAllowance', 'unpaidEaster', 'unpaidXmas', 'efkaSickEaster', 'efkaSickXmas', 'efkaDaily', 'trienYears'];
  const pad = n => String(n).padStart(2, '0');
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const dm = iso => { const t = RIGHTS.parse(iso); return t == null ? '' : RIGHTS.dmy(t); };
  // dd/mm/yyyy (browsers without a date picker show a plain box) → yyyy-mm-dd
  const toIso = s => { s = String(s || '').trim(); const m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s); return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : s; };
  const st = { pay: 'monthly', week: 5 };
  let built = false, timer = 0, said = 0, lastKey = '';

  const fld = (id, label, hint, date) => `<div class="rt-f"><label for="rt-${id}">${label}</label><input id="rt-${id}" name="${id}" ${date ? 'type="date"' : 'type="text" inputmode="decimal" autocomplete="off"'}>${hint ? `<small>${hint}</small>` : ''}</div>`;
  const seg = (name, lb, opts) => `<div class="rt-f"><span class="lb" id="rt-${name}lb">${lb}</span><div class="seg" role="group" aria-labelledby="rt-${name}lb">${opts.map(o => `<button type="button" data-seg="${name}" data-v="${o[0]}" aria-pressed="${o[2] ? 'true' : 'false'}">${o[1]}</button>`).join('')}</div></div>`;

  const FORM = `
<div class="rt-head">
<p class="eyebrow">Υπολογιστής</p>
<h2 id="rt-h">Δικαιώματα <em>εργαζομένου</em></h2>
<p class="rt-lede">Βάλε τον μισθό σου, πότε προσλήφθηκες και τι έχεις πάρει. Δες αμέσως τι δικαιούσαι: κανονική άδεια, επίδομα αδείας, δώρα, αναρρωτική, κατώτατο μισθό και τι σου οφείλεται αν λήξει η σύμβαση.</p>
<div id="rt-watch"></div>
</div>
<div class="rt-grid">
<form id="rt-form" class="rt-card rt-form" autocomplete="off" novalidate aria-labelledby="rt-h">
<fieldset><legend>Αμοιβή</legend>
${seg('pay', 'Πώς πληρώνεσαι', [['monthly', 'Μηνιαίος μισθός', 1], ['daily', 'Ημερομίσθιο', 0]])}
<div class="rt-f"><label for="rt-amount" id="rt-amountlb">Μηνιαίος μισθός (μικτά, €)</label><input id="rt-amount" name="amount" type="text" inputmode="decimal" autocomplete="off"><small id="rt-amounth">Οι τακτικές αποδοχές πριν από εισφορές και φόρο, μαζί με τα σταθερά επιδόματα.</small></div>
${seg('week', 'Πόσες ημέρες δουλεύεις την εβδομάδα', [['5', '5 ημέρες', 1], ['6', '6 ημέρες', 0]])}
</fieldset>
<fieldset><legend>Εργασία</legend>
<div class="rt-two">${fld('hired', 'Ημερομηνία πρόσληψης', '', 1)}${fld('today', 'Υπολογισμός για την', '', 1)}</div>
</fieldset>
<fieldset><legend>Τι έχεις πάρει</legend>
${fld('leaveTaken', 'Ημέρες κανονικής άδειας που πήρες φέτος', '')}
${fld('sickDays', 'Ημέρες ασθένειας (η τελευταία φορά)', '')}
${fld('recvAllowance', 'Επίδομα αδείας που πήρες φέτος (€)', '')}
<div class="rt-two">${fld('recvEaster', 'Δώρο Πάσχα (€)', '')}${fld('recvXmas', 'Δώρο Χριστουγέννων (€)', '')}</div>
<p class="rt-fine">Άφησε κενά όσα δεν ξέρεις ή δεν έχεις πάρει ακόμη.</p>
</fieldset>
<details class="rt-adv"><summary>Προχωρημένες ρυθμίσεις</summary>
${fld('prior', 'Έτη εργασίας σε άλλους εργοδότες', 'Μετράνε για την άδεια της ΕΓΣΣΕ (12 έτη συνολικά).')}
${fld('carried', 'Ημέρες άδειας από προηγούμενα έτη που δεν πήρες', 'Μπαίνουν μόνο στο «Αν λήξει η σύμβαση».')}
<div class="rt-two">${fld('unpaidEaster', 'Ημέρες χωρίς αποδοχές ή αδικαιολόγητης απουσίας, 1/1–30/4', '')}${fld('unpaidXmas', 'Το ίδιο, 1/5–31/12', '')}</div>
<div class="rt-two">${fld('efkaSickEaster', 'Ημέρες ασθένειας με επίδομα ΕΦΚΑ, 1/1–30/4', '')}${fld('efkaSickXmas', 'Το ίδιο, 1/5–31/12', '')}</div>
${fld('efkaDaily', 'Ημερήσιο επίδομα ασθένειας από τον ΕΦΚΑ (€)', 'Για να υπολογιστεί η διαφορά που οφείλει ο εργοδότης.')}
${fld('trienYears', 'Έτη προϋπηρεσίας για τις τριετίες του κατώτατου', 'Κενό: υπολογίζεται αυτόματα από 1/1/2024.')}
<label class="rt-chk"><input type="checkbox" id="rt-add" checked><span>Στα δώρα να προστίθεται η αναλογία του επιδόματος αδείας (4,17%)</span></label>
</details>
<div class="rt-act"><button type="button" class="rt-btn" id="rt-reset">Καθαρισμός</button><label class="rt-chk"><input type="checkbox" id="rt-rem"><span>Θυμήσου τα στοιχεία σε αυτή τη συσκευή</span></label></div>
<p class="rt-fine">Ο υπολογισμός γίνεται εδώ, στη συσκευή σου· τα στοιχεία δεν στέλνονται πουθενά.</p>
<button type="button" class="rt-btn rt-jump" id="rt-jump">Δες το αποτέλεσμα ↓</button>
</form>
<div id="rt-out" class="rt-out" aria-live="polite"></div>
</div>
<p id="rt-msg" class="rt-fine" role="status"></p>`;

  // ---------- κατάσταση: τι αποθηκεύεται, τι διαβάζεται
  const val = id => { const e = $('rt-' + id); return e ? e.value : ''; };
  const lsGet = () => { try { return JSON.parse(localStorage.getItem(LSK) || 'null'); } catch (e) { return null; } };
  const lsSet = v => { try { if (v) localStorage.setItem(LSK, JSON.stringify(v)); else localStorage.removeItem(LSK); } catch (e) { /* storage off */ } };
  function read() {
    const o = { pay: st.pay, week: st.week, allowanceAdd: $('rt-add').checked };
    for (const k of TEXT) o[k] = val(k);
    o.hired = toIso(o.hired);
    o.today = toIso(o.today) || todayIso();
    return o;
  }
  function syncSeg() {
    for (const b of $('rt-form').querySelectorAll('button[data-seg]')) b.setAttribute('aria-pressed', String(String(st[b.dataset.seg]) === b.dataset.v));
    const d = st.pay === 'daily';
    $('rt-amountlb').textContent = d ? 'Ημερομίσθιο (μικτά, €)' : 'Μηνιαίος μισθός (μικτά, €)';
    $('rt-amounth').textContent = d ? 'Το ημερομίσθιο πριν από εισφορές και φόρο.' : 'Οι τακτικές αποδοχές πριν από εισφορές και φόρο, μαζί με τα σταθερά επιδόματα.';
  }
  function save(o) {
    if (!$('rt-rem').checked) { lsSet(null); return; }
    const v = {};
    for (const k of SAVED) v[k] = o[k];
    lsSet(v);
  }
  function load() {
    const v = lsGet();
    if (!v || typeof v !== 'object') return;
    $('rt-rem').checked = true;
    if (v.pay === 'daily') st.pay = 'daily';
    if (+v.week === 6) st.week = 6;
    if (v.allowanceAdd === false) $('rt-add').checked = false;
    for (const k of TEXT) if (k !== 'today' && v[k] != null && $('rt-' + k)) $('rt-' + k).value = String(v[k]);
    if (['prior', 'carried', 'unpaidEaster', 'unpaidXmas', 'efkaSickEaster', 'efkaSickXmas', 'efkaDaily', 'trienYears'].some(k => v[k])) $('rt-form').querySelector('details').open = true;
    syncSeg();
  }
  function reset() {
    for (const k of TEXT) $('rt-' + k).value = '';
    $('rt-today').value = todayIso();
    st.pay = 'monthly';
    st.week = 5;
    $('rt-add').checked = true;
    $('rt-rem').checked = false;
    lsSet(null);
    syncSeg();
    update(true);
    $('rt-amount').focus();
  }

  // ---------- εμφάνιση
  const TONE = { due: ' rt-due', ok: ' rt-okc', info: '' };
  function secHTML(s) {
    const rows = s.rows.map(r => `<div><dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join('');
    const how = [...(s.explain || []).map(x => `<li>${esc(x)}</li>`), ...(s.notes || []).map(x => `<li class="n">${esc(x)}</li>`)].join('');
    const refs = (s.refs || []).map(k => RULES.refs[k]).filter(Boolean).map(rf => `<button type="button" class="ch rt-ref" data-doc="${esc(rf.doc)}" data-art="${esc(rf.art)}" title="${esc(rf.title)}"><span class="cl">${esc(rf.label)}</span></button>`).join('');
    const src = (s.src || []).map(u => `<a class="ch" href="${esc(SRC.rules(RULES.sources.indexOf(u), u.url))}" target="_blank" rel="noopener noreferrer"><span class="cl">${esc(u.label)} ↗</span></a>`).join('');
    const warn = (s.warnings || []).map(w => `<p class="rt-w">${esc(w)}</p>`).join('');
    return `<article class="rt-sec${TONE[s.tone] || ''}" id="rt-s-${esc(s.key)}"><h3>${esc(s.title)}</h3><p class="rt-hl">${esc(s.headline)}</p>${warn}<dl class="rt-rows">${rows}</dl>` +
      `<details class="rt-how"><summary>Πώς υπολογίστηκε</summary><ul>${how}</ul></details>` +
      `<div class="rt-basis">${refs ? `<span class="rt-bl">Νομική βάση</span>${refs}` : ''}${src ? `<span class="rt-bl">Πηγές</span>${src}` : ''}</div></article>`;
  }
  function plain(r) {
    const L = [`Δικαιώματα εργαζομένου: υπολογισμός για τις ${dm(r.today)} (υπηρεσία ${r.service.text})`, ''];
    for (const s of r.sections) {
      L.push(`${s.title}`, s.headline);
      for (const x of s.rows) L.push(`  ${x[0]}: ${x[1]}`);
      L.push('');
    }
    L.push(`Ενδεικτικός υπολογισμός, όχι νομική συμβουλή. Κανόνες ελεγμένοι στις ${dm(RULES.verified)}.`);
    return L.join('\n');
  }
  function emptyHTML(r, o) {
    if (!o.amount && !o.hired) return '<div class="rt-card rt-empty"><b>Συμπλήρωσε τον μισθό και την ημερομηνία πρόσληψης</b><p>Θα δεις αμέσως τι δικαιούσαι και πώς προκύπτει κάθε ποσό, με το άρθρο του νόμου από κάτω.</p></div>';
    return `<div class="rt-card rt-empty"><b>Λείπει κάτι για να γίνει ο υπολογισμός</b><ul>${r.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
  }
  // Δεν ξαναζωγραφίζουμε όταν τίποτα δεν άλλαξε: το «change» που στέλνει ο browser όταν φεύγεις από ένα πεδίο θα αντικαθιστούσε
  // τα κουμπιά των αποτελεσμάτων ανάμεσα στο πάτημα και την άφεση, και το πρώτο πάτημα θα χανόταν.
  function update(force) {
    clearTimeout(timer);
    const o = read();
    const key = JSON.stringify(o) + $('rt-rem').checked;
    if (force !== true && key === lastKey) return;
    lastKey = key;
    const r = RIGHTS.calc(o, RULES, todayIso());
    save(o);
    const out = $('rt-out');
    if (!r.ok) { out.innerHTML = emptyHTML(r, o); return; }
    const open = new Set([...out.querySelectorAll('details[open]')].map(d => d.parentNode.id));
    const warns = (r.warnings || []).map(w => `<p class="rt-w">${esc(w)}</p>`).join('');
    const sum = `<section class="rt-card rt-sum" aria-labelledby="rt-sumh"><p class="eyebrow" id="rt-sumh">Σύνοψη</p><p class="rt-svc">Για τις ${esc(dm(r.today))} · υπηρεσία ${esc(r.service.text)}</p>` +
      `<ul>${r.summary.map(x => `<li class="${esc(x.tone)}"><span aria-hidden="true"></span><a href="#rt-s-${esc(x.key)}" data-go="rt-s-${esc(x.key)}">${esc(x.text)}</a></li>`).join('')}</ul>${warns}` +
      `<div class="rt-sumact"><button type="button" class="rt-btn" id="rt-copy">Αντιγραφή αποτελεσμάτων</button></div></section>`;
    out.innerHTML = sum + r.sections.map(secHTML).join('') +
      `<p class="rt-disc">Ενδεικτικός υπολογισμός με βάση τον Κώδικα Εργατικού Δικαίου (π.δ. 62/2025) και τον ν. 5239/2025, με μικτά ποσά, για εργαζόμενο του ιδιωτικού τομέα με πλήρη απασχόληση. Δεν αποτελεί νομική συμβουλή. Αν η συλλογική σύμβαση ή η σύμβασή σου δίνει περισσότερα, ισχύουν εκείνα. Για διαφορά με τον εργοδότη απευθύνσου στην Επιθεώρηση Εργασίας ή σε δικηγόρο. Κανόνες ελεγμένοι στις ${esc(dm(RULES.verified))}.</p>`;
    for (const id of open) { const a = $(id); const d = a && a.querySelector('details'); if (d) d.open = true; }
    out._plain = plain(r);
  }

  // ---------- έλεγχος για νέα νομοθεσία
  function watchHTML() {
    const ws = (typeof RULES_STATUS === 'object' && RULES_STATUS) || {};
    const since = ws.reviewedThrough || RULES.watch.reviewedThrough;
    const flags = (ws.flags || []).filter(f => f.level === 'high');   // the weekly check only sends the ones that change an article the calculator uses
    const out = [];
    if (flags.length) {
      out.push(`<div class="rt-note warn" role="note"><b>Νέα νομοθεσία μετά τον τελευταίο έλεγχο.</b> Από τις ${esc(dm(since))} ${flags.length === 1 ? 'δημοσιεύτηκε 1 ΦΕΚ που τροποποιεί' : `δημοσιεύτηκαν ${flags.length} ΦΕΚ που τροποποιούν`} τον Κώδικα Εργατικού Δικαίου και μπορεί να αλλάζει τα ποσά εδώ. ${flags.length === 1 ? 'Δεν έχει ελεγχθεί' : 'Δεν έχουν ελεγχθεί'} ακόμη, οπότε διάβασέ ${flags.length === 1 ? 'το' : 'τα'} πριν βασιστείς στα ποσά.` +
        `<div class="chs">${flags.slice(0, 8).map(f => `<button type="button" class="ch rt-fek" data-id="${esc(f.id)}" title="${esc(f.title + ' · ' + f.why)}"><span class="cl">ΦΕΚ ${esc(f.fek)}</span></button>`).join('')}</div></div>`);
    }
    if (ws.changed && ws.changed.length) out.push(`<div class="rt-note warn" role="note"><b>Άλλαξε το κείμενο άρθρων του Κώδικα στη βάση:</b> ${ws.changed.map(x => esc(x.art)).join(', ')}. Οι τύποι δεν έχουν ελεγχθεί ξανά.</div>`);
    if (ws.failed) out.push(`<div class="rt-note warn" role="note"><b>Ο αυτόματος έλεγχος νέας νομοθεσίας δεν ολοκληρώθηκε</b> στην τελευταία ενημέρωση της σελίδας, οπότε δεν ξέρουμε αν δημοσιεύτηκε κάτι που αλλάζει τα ποσά.</div>`);
    if (ws.tests === false) out.push(`<div class="rt-note warn" role="note"><b>Οι αυτόματοι έλεγχοι του υπολογιστή απέτυχαν</b> στην τελευταία ενημέρωση της σελίδας· τα ποσά μπορεί να έχουν λάθος.</div>`);
    for (const h of RIGHTS.health(RULES, todayIso())) out.push(`<div class="rt-note warn" role="note">${esc(h.text)}</div>`);
    if (!out.length) {
      out.push(`<p class="rt-fine rt-fresh">Κανόνες ελεγμένοι στις ${esc(dm(RULES.verified))}, με βάση τον Κώδικα Εργατικού Δικαίου (π.δ. 62/2025) και τον ν. 5239/2025. ` +
        `Κάθε εβδομάδα η σελίδα ξαναδιαβάζει τα νέα ΦΕΚ και προειδοποιεί εδώ αν δημοσιευτεί κάτι που τους αλλάζει${ws.newest ? ` (ο έλεγχος έφτασε στο ΦΕΚ Α΄ ${esc(String(ws.newest.fek || '').replace(/^Α\s*/, ''))}, ${esc(dm(ws.newest.date))})` : ''}.</p>`);
    }
    return out.join('');
  }

  // ---------- άνοιγμα νόμου από τα «Νομική βάση»
  function say(t) { $('rt-msg').textContent = t; clearTimeout(said); said = setTimeout(() => { $('rt-msg').textContent = ''; }, 5000); }
  // ο κατάλογος των ΦΕΚ φορτώνει στο παρασκήνιο· αν ο χρήστης πατήσει νωρίς, περιμένουμε αντί να του ζητήσουμε να ξαναδοκιμάσει
  async function catalog() {
    for (let i = 0; i < 200 && !(DOCS && MAN); i++) await new Promise(r => setTimeout(r, 150));
    return !!(DOCS && MAN);
  }
  async function openLaw(btn) {
    const lab = btn.querySelector('.cl'), was = lab.textContent;
    btn.disabled = true;
    lab.textContent = 'Φορτώνω…';
    let d = -1, list = [], E = null;
    try {
      if (!await catalog()) { say('Ο κατάλογος των νόμων δεν φόρτωσε· δοκίμασε ξανά.'); return; }
      d = DOCS.findIndex(x => x.id === btn.dataset.doc);
      if (d < 0) { say('Αυτό το ΦΕΚ δεν βρέθηκε στον κατάλογο.'); return; }
      if (!DOCS[d].p.ergatika) { pdf(d); return; }
      await ensureProf('ergatika');
      E = IX.ergatika;
      list = E && E.ix ? (E.ix.byDoc.get(d) || []) : [];
    } catch (e) { say('Δεν φόρτωσε το κείμενο· δοκίμασε ξανά.'); return; }
    finally { btn.disabled = false; lab.textContent = was; }
    if (S.tool !== RTOOL) return;   // ο χρήστης έφυγε από τον υπολογιστή όσο φόρτωνε
    if (!list.length) { pdf(d); return; }
    const want = String(btn.dataset.art || '').replace(/\s+/g, '');
    const a = want ? list.find(x => E.ix.label[x].replace(/\s+/g, '') === 'Άρθρο' + want) : undefined;
    openReader(d, a === undefined ? list[0] : a);
  }
  function pdf(d) {
    if (DOCS[d].u) window.open(MAN.pdf_base + DOCS[d].u, '_blank', 'noopener');
    else say('Δεν υπάρχει κείμενο για αυτό το ΦΕΚ στη βάση.');
  }
  // a ΦΕΚ flagged by the weekly check: the text opens here when it belongs to the labour topic, otherwise in its own profession
  async function openFek(btn) {
    if (!await catalog()) { say('Ο κατάλογος των νόμων δεν φόρτωσε· δοκίμασε ξανά.'); return; }
    const d = DOCS.findIndex(x => x.id === btn.dataset.id);
    if (d < 0) { say('Το ΦΕΚ δεν υπάρχει ακόμη στον κατάλογο.'); return; }
    if (DOCS[d].p.ergatika) { btn.dataset.doc = DOCS[d].id; btn.dataset.art = ''; openLaw(btn); return; }
    if (Object.keys(DOCS[d].p).some(k => PROF[k] && ADM.shown(k))) { docOpenLaw(d, -1); return; }
    pdf(d);
  }

  // ---------- στήσιμο
  function build() {
    const w = $('toolw');
    w.innerHTML = FORM;
    built = true;
    $('rt-today').value = todayIso();
    $('rt-form').addEventListener('submit', e => { e.preventDefault(); update(); });
    w.addEventListener('input', e => { if (e.target.closest('#rt-form') && e.target.type !== 'checkbox') { clearTimeout(timer); timer = setTimeout(update, 150); } });
    w.addEventListener('change', e => { if (e.target.closest('#rt-form')) update(); });
    w.addEventListener('click', e => {
      const sg = e.target.closest('button[data-seg]');
      if (sg) { const k = sg.dataset.seg; st[k] = k === 'week' ? +sg.dataset.v : sg.dataset.v; syncSeg(); update(); return; }
      const rf = e.target.closest('.rt-ref');
      if (rf) { openLaw(rf); return; }
      const fk = e.target.closest('.rt-fek');
      if (fk) { openFek(fk); return; }
      const go = e.target.closest('a[data-go]');
      if (go) { e.preventDefault(); const t = $(go.dataset.go); if (t) t.scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' }); return; }
      if (e.target.closest('#rt-reset')) { reset(); return; }
      const cp = e.target.closest('#rt-copy');
      if (cp) { copyText(cp, $('rt-out')._plain || '', 'Αντιγράφηκε'); return; }
      if (e.target.closest('#rt-jump')) $('rt-out').scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' });
    });
    load();
  }
  function show() {
    if (!built) build();
    // the page shows the screen again when the catalogue has loaded: draw the notes only when they changed, so that a click
    // on one of their buttons is not lost to a redraw between pressing and releasing
    const w = $('rt-watch'), html = watchHTML();
    if (w._html !== html) { w.innerHTML = html; w._html = html; }
    update(true);
  }
  const cardNote = () => `Υπολογιστής · κανόνες ${dm(RULES.verified)}`;
  return { show, cardNote };
})();
