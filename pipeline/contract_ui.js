/* Περιβάλλον του «Έλεγχος σύμβασης εργασίας».
   Μπαίνει μέσα στη σελίδα (βλέπει τα $, esc, S, DOCS, MAN, IX, PROF, ADM, RM, ensureProf, openReader, docOn, docReader,
   DSTEP, nf, copyText, CTOOL) μαζί με τους κανόνες CRULES, την κατάσταση ελέγχου CRULES_STATUS και τη μηχανή CONTRACT.
   Τίποτα δεν αποθηκεύεται και τίποτα δεν στέλνεται: το έγγραφο διαβάζεται και κρίνεται εδώ, στη συσκευή. */
const CT = (() => {
  const MAXTEXT = 400000;            // χαρακτήρες· πάνω από αυτό το κείμενο κόβεται και ο χρήστης το μαθαίνει
  const ACCEPT = '.pdf,.docx,.doc,.odt,.rtf,.txt,.htm,.html,.jpg,.jpeg,.png,.webp,.gif,.bmp,image/*,application/pdf';
  const pad = n => String(n).padStart(2, '0');
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const dm = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${+m[3]}/${+m[2]}/${m[1]}` : ''; };
  const toIso = s => { s = String(s || '').trim(); const m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s); return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : s; };
  const N = CONTRACT.catalog(CRULES).count;

  // Η κατάσταση ζει μόνο σε αυτή τη μεταβλητή: κλείνοντας ή πατώντας «Καθαρισμός» χάνεται, δεν γράφεται πουθενά.
  const st = { text: '', name: '', ocr: false, notes: [], ex: null, facts: null, touched: new Set(), force: false, busy: 0, ctrl: null, res: null, tab: 'check' };
  let built = false, timer = 0, said = 0, lastHtml = '';

  // ---------- τα πεδία της φόρμας
  // [κλειδί, είδος, ετικέτα, βοήθεια, ομάδα]· οι ομάδες «more» ανοίγουν όταν κάτι τις αφορά
  const SEL = {
    kind: [['', 'Δεν ξέρω / δεν φαίνεται'], ['indefinite', 'Αορίστου χρόνου'], ['fixed', 'Ορισμένου χρόνου']],
    sector: [['private', 'Ιδιωτικός τομέας'], ['public', 'Δημόσιος τομέας, δήμος ή ΝΠΔΔ']],
    workTime: [['', 'Δεν ξέρω / δεν φαίνεται'], ['full', 'Πλήρης απασχόληση'], ['part', 'Μερική απασχόληση'], ['rotation', 'Εκ περιτροπής'], ['variable', 'Μεταβλητό ωράριο, κατά απαίτηση']],
    payType: [['', 'Δεν ξέρω / δεν φαίνεται'], ['monthly', 'Μηνιαίος μισθός'], ['daily', 'Ημερομίσθιο'], ['hourly', 'Ωρομίσθιο']],
    payBasis: [['', 'Δεν ξέρω'], ['gross', 'Μικτά (πριν τις κρατήσεις)'], ['net', 'Καθαρά (μετά τις κρατήσεις)']],
    daysPerWeek: [['', 'Δεν ξέρω'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6'], ['7', '7']]
  };
  const FIELDS = [
    ['kind', 'sel', 'Είδος σύμβασης', '', 'a'],
    ['sector', 'sel', 'Εργοδότης', '', 'a'],
    ['workTime', 'sel', 'Απασχόληση', '', 'a'],
    ['payType', 'sel', 'Πώς ορίζεται η αμοιβή', '', 'b'],
    ['payAmount', 'num', 'Ποσό αμοιβής (€)', 'Όπως γράφεται στη σύμβαση.', 'b'],
    ['payBasis', 'sel', 'Μικτά ή καθαρά', 'Ο κατώτατος μισθός είναι μικτός, πριν από τις κρατήσεις.', 'b'],
    ['weeklyHours', 'num', 'Ώρες την εβδομάδα', '', 'c'],
    ['dailyHours', 'num', 'Ώρες την ημέρα', '', 'c'],
    ['daysPerWeek', 'sel', 'Ημέρες εργασίας την εβδομάδα', '', 'c'],
    ['start', 'date', 'Έναρξη', '', 'd'],
    ['end', 'date', 'Λήξη', 'Μόνο για ορισμένου χρόνου.', 'd'],
    ['termMonths', 'num', 'Διάρκεια σε μήνες', 'Αν η σύμβαση δεν γράφει ημερομηνία λήξης.', 'd'],
    ['probationMonths', 'num', 'Δοκιμαστική περίοδος (μήνες)', 'Άφησέ το κενό αν δεν υπάρχει.', 'e'],
    ['leaveDays', 'num', 'Ετήσια άδεια (εργάσιμες ημέρες)', 'Όχι οι ημερολογιακές.', 'e']
  ];
  const FOUND = { payType: 'pay', payAmount: 'pay', payBasis: 'pay', probationMonths: 'probation' };
  const FLAGS = [['telework', 'Τηλεργασία'], ['platform', 'Εργασία μέσω ψηφιακής πλατφόρμας'], ['agency', 'Μέσω επιχείρησης προσωρινής απασχόλησης (ΕΠΑ)'],
    ['apprentice', 'Μαθητεία'], ['service', 'Σύμβαση έργου ή ανεξάρτητων υπηρεσιών'], ['intern', 'Πρακτική άσκηση'], ['seasonal', 'Εποχική απασχόληση']];
  const same = (a, b) => (a == null || a === '' || a === false ? '' : a) === (b == null || b === '' || b === false ? '' : b);
  const numTxt = v => (v == null || v === '' || !isFinite(v)) ? '' : String(v).replace('.', ',');
  const readNum = s => { s = String(s || '').trim(); if (!s) return null; const v = CONTRACT.parseMoney(s); return isFinite(v) && v >= 0 ? v : null; };
  const fid = k => 'ct-f-' + k;

  const selHTML = (k, label, help) => `<div class="rt-f ct-fld" data-k="${k}"><label for="${fid(k)}">${label}<span class="ct-src" hidden>από το κείμενο</span></label><select id="${fid(k)}">${SEL[k].map(o => `<option value="${o[0]}">${esc(o[1])}</option>`).join('')}</select>${help ? `<small>${esc(help)}</small>` : ''}</div>`;
  const inpHTML = (k, label, help, date) => `<div class="rt-f ct-fld" data-k="${k}"><label for="${fid(k)}">${label}<span class="ct-src" hidden>από το κείμενο</span></label><input id="${fid(k)}" ${date ? 'type="date" placeholder="ηη/μμ/εεεε"' : 'type="text" inputmode="decimal" autocomplete="off"'}>${help ? `<small>${esc(help)}</small>` : ''}</div>`;
  const chkHTML = (k, label) => `<label class="rt-chk ct-fld" data-k="${k}"><input type="checkbox" id="${fid(k)}"><span>${label}<span class="ct-src" hidden>από το κείμενο</span></span></label>`;
  const fieldHTML = f => f[1] === 'sel' ? selHTML(f[0], f[2], f[3]) : inpHTML(f[0], f[2], f[3], f[1] === 'date');
  const grp = g => FIELDS.filter(f => f[4] === g).map(fieldHTML).join('');

  const FORM = `
<form id="ct-form" class="rt-card rt-form ct-form" autocomplete="off" novalidate aria-labelledby="ct-fh">
<div><h3 id="ct-fh" class="ct-h3">Στοιχεία που βρέθηκαν</h3><p class="rt-fine">Διόρθωσε ό,τι δεν είναι σωστό ή συμπλήρωσε ό,τι λείπει: ο έλεγχος ξανατρέχει αμέσως. Όσα γράφουν «από το κείμενο» τα διάβασε η σελίδα από τη σύμβαση.</p></div>
<fieldset><legend>Η σύμβαση</legend>${grp('a')}</fieldset>
<fieldset><legend>Αμοιβή</legend>${grp('b')}</fieldset>
<fieldset><legend>Ωράριο</legend>${grp('c')}</fieldset>
<fieldset><legend>Διάρκεια</legend>${grp('d')}
<div id="ct-succ" class="ct-cond" hidden>
${inpHTML('succN', 'Πόσες διαδοχικές συμβάσεις έχουν γίνει με τον ίδιο εργοδότη (μαζί με αυτή)', '', false)}
${inpHTML('succMonths', 'Συνολική διάρκεια όλων τους (μήνες)', '', false)}
${chkHTML('succClose', '<span id="ct-succcl">Ανάμεσά τους πέρασαν λιγότερες από 45 ημέρες</span>')}
${chkHTML('succObjective', '<span id="ct-succob">Η σύμβαση γράφει αντικειμενικό λόγο για την ανανέωση</span>')}
</div></fieldset>
<fieldset><legend>Δοκιμαστική και άδεια</legend>${grp('e')}</fieldset>
<details class="rt-adv" id="ct-more"><summary>Ειδικές περιπτώσεις</summary>
<p class="rt-fine">Τικάρισε ό,τι ισχύει για τη σύμβασή σου. Αλλάζουν οι κανόνες που εφαρμόζονται.</p>
${FLAGS.map(f => chkHTML(f[0], f[1])).join('')}
<div id="ct-c-service" class="ct-cond" hidden>${chkHTML('svcPersonal', 'Η εργασία γίνεται προσωπικά, από τον ίδιο')}${chkHTML('svcExclusive', 'Γίνεται αποκλειστικά ή κυρίως για έναν εργοδότη')}${inpHTML('svcMonths', 'Για πόσους συνεχόμενους μήνες', '', false)}</div>
<div id="ct-c-platform" class="ct-cond" hidden><p class="rt-fine"><b>Ποια από αυτά ισχύουν στη σύμβαση;</b> Αν συντρέχουν τουλάχιστον 4 από τα 7, τεκμαίρεται εξαρτημένη εργασία.</p>${CRULES.criteria.map((c, i) => chkHTML('crit' + i, esc(c.text))).join('')}</div>
<div id="ct-c-apprentice" class="ct-cond" hidden>${inpHTML('appAge', 'Ηλικία του μαθητευόμενου', '', false)}${inpHTML('appMonths', 'Διάρκεια της μαθητείας (μήνες)', '', false)}</div>
<div id="ct-c-agency" class="ct-cond" hidden>${inpHTML('epaMonths', 'Πόσους μήνες διαρκεί η τοποθέτηση στον ίδιο έμμεσο εργοδότη', '', false)}${chkHTML('epaGap', 'Ο εργαζόμενος συνεχίζει στον έμμεσο εργοδότη μετά τη λήξη της τοποθέτησης')}</div>
</details>
</form>`;

  const INTAKE = `
<section class="rt-card ct-intake" aria-labelledby="ct-ih">
<h3 id="ct-ih" class="ct-h3">Η σύμβασή σου</h3>
<div id="ct-dz" class="ct-dz" role="button" tabindex="0" aria-describedby="ct-dzh">
<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 18v-6M9.5 14.5 12 12l2.5 2.5"/></svg>
<b>Σύρε εδώ το αρχείο ή πάτα για να το διαλέξεις</b>
<span id="ct-dzh">PDF, Word, .odt, .rtf, .txt ή φωτογραφίες της σύμβασης (πολλές φωτογραφίες μαζί διαβάζονται ως σελίδες του ίδιου εγγράφου).</span>
</div>
<div class="rt-act ct-acts"><button type="button" class="rt-btn" id="ct-pick">Επιλογή αρχείου</button><button type="button" class="rt-btn" id="ct-cam">Φωτογραφία</button><button type="button" class="rt-btn" id="ct-pastebtn">Επικόλληση κειμένου</button></div>
<input type="file" id="ct-file" multiple hidden accept="${ACCEPT}">
<input type="file" id="ct-camf" accept="image/*" capture="environment" hidden>
<div id="ct-work" class="ct-work" hidden role="status"><p id="ct-wt"></p><div class="ct-pb"><i id="ct-pb"></i></div><button type="button" class="rt-btn" id="ct-stop">Διακοπή</button></div>
<p id="ct-msg" class="rt-fine ct-m" role="status"></p>
<p id="ct-off" class="rt-fine" hidden>Το διάβασμα αρχείων δεν είναι ενεργό σε αυτή τη σελίδα· επικόλλησε το κείμενο της σύμβασης.</p>
<div id="ct-textw" hidden>
<label for="ct-text" class="ct-lb">Το κείμενο της σύμβασης <span class="rt-fine" id="ct-tname"></span></label>
<textarea id="ct-text" spellcheck="false" rows="9" placeholder="Επικόλλησε εδώ το κείμενο της σύμβασης. Αν διαβάστηκε από φωτογραφία, διόρθωσε τυχόν λάθη της αναγνώρισης, ιδίως στους αριθμούς."></textarea>
<p class="rt-fine" id="ct-tn"></p>
</div>
<p class="rt-fine">Το έγγραφο διαβάζεται μόνο σε αυτή τη συσκευή. Δεν ανεβαίνει πουθενά και δεν αποθηκεύεται: όταν κλείσεις ή ανανεώσεις τη σελίδα, χάνεται.</p>
<div class="rt-act"><button type="button" class="rt-btn" id="ct-reset">Καθαρισμός</button></div>
</section>`;

  const TABS = `
<div class="ct-tabs" role="tablist" aria-label="Έλεγχος σύμβασης εργασίας">
<button type="button" role="tab" id="ct-tab-check" data-tab="check" aria-selected="true" aria-controls="ct-p-check">Έλεγχος σύμβασης</button>
<button type="button" role="tab" id="ct-tab-types" data-tab="types" aria-selected="false" aria-controls="ct-p-types" tabindex="-1">Τύποι συμβάσεων <i>${N}</i></button>
</div>`;

  // ---------- στοιχεία ⇄ φόρμα
  const P = CRULES.params;
  const NUMK = ['payAmount', 'weeklyHours', 'dailyHours', 'termMonths', 'probationMonths', 'leaveDays', 'succN', 'succMonths', 'svcMonths', 'appAge', 'appMonths', 'epaMonths'];
  const TXTK = NUMK.concat(['kind', 'sector', 'workTime', 'payType', 'payBasis', 'daysPerWeek', 'start', 'end']);
  const BOOLK = FLAGS.map(f => f[0]).concat(['succClose', 'succObjective', 'svcPersonal', 'svcExclusive', 'epaGap']);
  const $$ = sel => Array.from(document.querySelectorAll(sel));
  const readDec = s => { s = String(s || '').trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
  const readEur = s => { s = String(s || '').trim(); if (!s) return null; const v = CONTRACT.parseMoney(s); return typeof v === 'number' && isFinite(v) && v >= 0 ? v : null; };
  const clone = v => Array.isArray(v) ? v.slice() : v;
  const blank = () => CONTRACT.emptyFacts();
  st.facts = blank();
  const say = t => { const m = $('ct-msg'); if (!m) return; m.textContent = t; clearTimeout(said); said = setTimeout(() => { m.textContent = ''; }, 7000); };

  function writeForm() {
    const F = st.facts, act = document.activeElement;
    for (const k of TXTK) {
      const el = $(fid(k));
      if (!el || el === act) continue;   // όσο ο χρήστης πληκτρολογεί σε ένα πεδίο δεν του το ξαναγράφουμε
      el.value = NUMK.includes(k) ? numTxt(F[k]) : F[k] == null ? '' : String(F[k]);
    }
    for (const k of BOOLK) { const el = $(fid(k)); if (el) el.checked = !!F[k]; }
    F.crit.forEach((v, i) => { const el = $(fid('crit' + i)); if (el) el.checked = !!v; });
    refreshConds();
    refreshBadges();
  }
  function readField(el) {
    const k = el.id.slice(5), F = st.facts;
    if (/^crit\d$/.test(k)) { F.crit[+k.slice(4)] = el.checked; return 'crit'; }
    if (BOOLK.includes(k)) F[k] = el.checked;
    else if (k === 'payAmount') F[k] = readEur(el.value);
    else if (k === 'daysPerWeek') F[k] = el.value ? +el.value : null;
    else if (NUMK.includes(k)) F[k] = readDec(el.value);
    else if (k === 'start' || k === 'end') { const v = toIso(el.value); F[k] = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; }
    else if (k in F) F[k] = el.value;
    else return '';
    return k;
  }
  function onField(el) {
    const k = readField(el);
    if (!k) return;
    st.touched.add(k);
    if (k === 'probationMonths') st.facts.probationMention = st.facts.probationMonths != null;
    refreshConds();
    refreshBadges();
    schedule(150, false);
  }
  function refreshConds() {
    const F = st.facts;
    $('ct-succ').hidden = F.kind !== 'fixed';
    $('ct-succcl').textContent = F.sector === 'public' ? 'Ανάμεσά τους πέρασαν λιγότεροι από 3 μήνες' : `Ανάμεσά τους πέρασαν λιγότερες από ${P.successiveGapDays} ημέρες`;
    for (const [id, on] of [['service', F.service], ['platform', F.platform], ['apprentice', F.apprentice], ['agency', F.agency]]) $('ct-c-' + id).hidden = !on;
  }
  // «από το κείμενο»: μόνο όσο η τιμή είναι ίδια με αυτήν που διάβασε η σελίδα· μόλις την αλλάξεις, το σήμα φεύγει
  function refreshBadges() {
    const ex = st.ex, F = st.facts;
    $$('#ct-form .ct-fld').forEach(w => {
      const k = w.dataset.k, b = w.querySelector('.ct-src'), m = /^crit(\d)$/.exec(k);
      let on = false, t = 'από το κείμενο';
      if (ex && m) { on = !!ex.hints.crit[+m[1]]; t = 'ενδείξεις στο κείμενο'; }
      else if (ex && ex.found[FOUND[k] || k]) on = !same(F[k], '') && same(F[k], ex.facts[k]);
      if (b) { b.hidden = !on; b.textContent = t; }
    });
  }

  // ---------- κείμενο και εξαγωγή στοιχείων
  const OCR_NOTE = 'Το κείμενο διαβάστηκε από φωτογραφία και μπορεί να έχει λάθη, ιδίως στους αριθμούς. Διόρθωσέ το πριν εμπιστευτείς το αποτέλεσμα.';
  function showText(focus) { $('ct-textw').hidden = false; if (focus) $('ct-text').focus(); }
  function textNote(extra) { $('ct-tn').textContent = [extra, st.ocr ? OCR_NOTE : '', st.notes.join(' ')].filter(Boolean).join(' '); }
  function setText(t, name, append, ocr, notes) {
    t = String(t || '');
    if (append && st.text.trim()) { t = st.text.replace(/\s+$/, '') + '\n\n' + t; name = (st.name ? st.name + ' + ' : '') + name; ocr = ocr || st.ocr; notes = st.notes.concat(notes || []); }
    let cut = '';
    if (t.length > MAXTEXT) { t = t.slice(0, MAXTEXT); cut = `Το κείμενο ήταν πολύ μεγάλο· κρατήθηκαν οι πρώτοι ${nf(MAXTEXT)} χαρακτήρες.`; }
    Object.assign(st, { text: t, name: name || '', ocr: !!ocr, notes: notes || [] });
    showText(false);
    $('ct-text').value = t;
    $('ct-tname').textContent = st.name ? '· ' + st.name : '';
    textNote(cut);
    extract(true);
  }
  function extract(first) {
    clearTimeout(timer);
    if (!st.text.trim()) {
      Object.assign(st, { ex: null, facts: blank(), force: false });
      st.touched.clear();
    } else {
      let ex = null;
      try { ex = CONTRACT.extractFacts(st.text); } catch (e) { say('Δεν διαβάστηκαν αυτόματα τα στοιχεία· συμπλήρωσέ τα με το χέρι.'); }
      if (!st.ex) first = true;   // πρώτο κείμενο μετά από άδειο: δεν υπάρχει τίποτα δικό σου να προστατεύσουμε
      st.ex = ex;
      const base = ex ? ex.facts : blank();
      if (first) { st.facts = JSON.parse(JSON.stringify(base)); st.touched.clear(); st.force = false; }
      else for (const k of Object.keys(base)) if (!st.touched.has(k)) st.facts[k] = clone(base[k]);
      if (st.touched.has('probationMonths')) st.facts.probationMention = st.facts.probationMonths != null;
      if (first) $('ct-more').open = FLAGS.some(f => st.facts[f[0]]);
    }
    $('ct-form').hidden = !st.text.trim();
    writeForm();
    update(false);
  }
  function schedule(ms, again) {
    clearTimeout(timer);
    timer = setTimeout(() => { if (S.tool !== CTOOL) return; if (again) extract(false); else update(false); }, ms);
  }

  // ---------- ανάγνωση αρχείων (ίδιος αναγνώστης με την ανάλυση εγγράφων της σελίδας· όλα γίνονται στη συσκευή)
  function work(on, t, frac) {
    $('ct-work').hidden = !on;
    if (!on) return;
    $('ct-wt').textContent = t;
    const pb = $('ct-pb');
    pb.style.width = frac == null ? '100%' : Math.max(3, Math.min(100, frac * 100)).toFixed(1) + '%';
    pb.classList.toggle('ind', frac == null);
  }
  async function loadFiles(list, append) {
    let files = Array.from(list || []).filter(f => f && f.size > 0);
    if (!files.length) return;
    if (!docOn() && !MAN) { work(true, 'Περιμένω να φορτώσει η σελίδα…', null); await catalogReady(); work(false, ''); }
    if (!docOn()) { say('Το διάβασμα αρχείων δεν είναι διαθέσιμο εδώ· επικόλλησε το κείμενο της σύμβασης.'); showText(true); return; }
    const big = files.find(f => f.size > 80 * 1048576);
    if (big) { say(`Το «${big.name}» είναι πολύ μεγάλο (${mb(big.size)} MB)· έως 80 MB.`); return; }
    if (files.length > 30) { files = files.slice(0, 30); say('Διαβάζονται τα πρώτα 30 αρχεία.'); }
    if (st.ctrl) st.ctrl.abort();
    const ctrl = st.ctrl = new AbortController(), id = ++st.busy;
    work(true, 'Ανοίγω…', null);
    let R;
    try { R = await docReader(); }
    catch (e) { work(false, ''); say(navigator.onLine === false ? 'Χωρίς internet δεν φόρτωσαν τα εργαλεία ανάγνωσης· δοκίμασε όταν συνδεθείς (μία φορά αρκεί).' : 'Δεν φόρτωσαν τα εργαλεία ανάγνωσης· επικόλλησε το κείμενο.'); return; }
    const parts = [], errs = [], notes = [];
    let ocr = false;
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        try {
          const r = await R.read(f, { signal: ctrl.signal, progress: x => {
            if (id !== st.busy) return;
            const t = (DSTEP[x.step] || (() => 'Διαβάζω…'))(x);
            const part = x.pages ? ((x.page - 1) + (x.step === 'ocr' ? x.frac || 0 : 0.5)) / x.pages : x.step === 'ocr' ? x.frac || 0 : 0;
            work(true, (files.length > 1 ? `Αρχείο ${nf(i + 1)} από ${nf(files.length)} · ` : '') + t, (i + part) / files.length);
          } });
          parts.push(r.pages.map(p => p.text).join('\n\n'));
          if (r.pages.some(p => p.how === 'ocr')) ocr = true;
          for (const n of r.notes || []) notes.push(`«${f.name}»: ${n}`);
        } catch (e) {
          if (e && e.name === 'AbortError') throw e;
          errs.push(`«${f.name}»: ${e && e.user || 'δεν διαβάστηκε'}`);
        }
      }
    } catch (e) { if (id === st.busy) { work(false, ''); st.ctrl = null; say('Σταμάτησε.'); } return; }
    if (id !== st.busy) return;
    work(false, '');
    st.ctrl = null;
    const text = parts.join('\n\n');
    if ((text.match(/\p{L}/gu) || []).length < 20) {
      say(errs.length ? errs.join(' ') : 'Δεν βρέθηκε κείμενο στο έγγραφο. Αν είναι φωτογραφία, τράβηξέ τη πιο κοντά, ίσια και με καλό φως, ή επικόλλησε το κείμενο.');
      showText(false);
      return;
    }
    if (errs.length) say(errs.join(' '));
    setText(text, files.length === 1 ? files[0].name : `${nf(files.length)} αρχεία`, append, ocr, notes);
    if (matchMedia('(max-width:900px)').matches) $('ct-out').scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' });
  }
  function reset() {
    if (st.ctrl) st.ctrl.abort();
    st.ctrl = null;
    st.busy++;
    clearTimeout(timer);
    Object.assign(st, { text: '', name: '', ocr: false, notes: [], ex: null, facts: blank(), force: false, res: null });
    st.touched.clear();
    $('ct-text').value = '';
    $('ct-tname').textContent = '';
    $('ct-textw').hidden = true;
    $('ct-form').hidden = true;
    textNote('');
    work(false, '');
    CONTRACT.clear();
    writeForm();
    update(true);
    say('Καθαρίστηκε.');
  }

  // ---------- αποτέλεσμα
  const ICON = {
    conflict: '<path d="M12 3 2.5 20h19z"/><path d="M12 10v4.5M12 17.4v.1"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.8M12 17v.1"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.7v.1"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.8 2.8 5.2-5.6"/>',
    none: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M10.2 13.2a1.9 1.9 0 1 1 2.7 1.7c-.5.3-.9.7-.9 1.3M12 18.4v.1"/>'
  };
  const ico = k => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON[k]}</svg>`;
  const SHORT = { conflict: 'Πιθανές συγκρούσεις', check: 'Προς έλεγχο', info: 'Ενημερωτικά' };
  function refs(keys) {
    const seen = new Set(), out = [];
    for (const k of keys || []) {
      const r = CRULES.refs[k];
      if (!r) continue;
      const id = r.doc + '|' + r.art;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(`<button type="button" class="ch ct-ref" data-doc="${esc(r.doc)}" data-art="${esc(r.art)}" title="${esc(r.title)}"><span class="cl">${esc(r.label)}</span></button>`);
    }
    return out.length ? `<div class="rt-basis"><span class="rt-bl">Νομική βάση</span>${out.join('')}</div>` : '';
  }
  // το απόσπασμα της σύμβασης είναι κείμενο του χρήστη: περνά πάντα από esc, και μόνο το <mark> είναι δικό μας
  const evid = ev => ev && ev.hit ? `<figure class="ct-ev"><blockquote>${esc(ev.pre)}<mark>${esc(ev.hit)}</mark>${esc(ev.post)}</blockquote><figcaption>Το σημείο της σύμβασης που διαβάστηκε</figcaption></figure>` : '';
  const finding = f => `<article class="rt-sec ct-f ct-f-${f.level}" id="ct-fi-${esc(f.id)}"><p class="ct-lv ct-lv-${f.level}">${ico(f.level)}<span>${esc(CRULES.levels[f.level])}</span></p><h3>${esc(f.title)}</h3>${evid(f.evidence)}` +
    (f.why ? `<p class="ct-why">${esc(f.why)}</p>` : '') + (f.action ? `<p class="ct-do"><b>Τι μπορείς να κάνεις</b>${esc(f.action)}</p>` : '') + `${refs(f.refs)}</article>`;
  function verdictHTML(res) {
    const v = res.verdict, lv = v.level, c = res.counts;
    const chips = ['conflict', 'check', 'info'].filter(k => c[k]).map(k => `<li class="ct-n ct-n-${k}">${ico(k)}<span>${SHORT[k]}</span><b>${nf(c[k])}</b></li>`).join('');
    const btns = (lv === 'none' ? '<button type="button" class="rt-btn" id="ct-force">Έλεγξε το κείμενο ούτως ή άλλως</button>' : '') +
      (res.ok ? '<button type="button" class="rt-btn" id="ct-copy">Αντιγραφή αναφοράς</button><a class="rt-btn ct-lk" href="#ct-form" data-go="ct-form">Έλεγξε τα στοιχεία που διαβάστηκαν</a>' : '');
    return `<section class="rt-card ct-verdict ct-v-${lv}" aria-labelledby="ct-vh"><div class="ct-vt">${ico(lv)}<div><p class="eyebrow">Αποτέλεσμα του αυτόματου ελέγχου</p><h3 id="ct-vh">${esc(v.headline)}</h3></div></div>` +
      (v.sub ? `<p class="ct-vs">${esc(v.sub)}</p>` : '') + (chips ? `<ul class="ct-ns">${chips}</ul>` : '') +
      (res.ok ? '<p class="rt-fine">Ο έλεγχος γίνεται αυτόματα, με λέξεις και αριθμούς του κειμένου. Δεν είναι νομική συμβουλή και δεν πιστοποιεί ότι μια σύμβαση είναι νόμιμη ή άκυρη.</p>' : '') +
      (btns ? `<div class="rt-act">${btns}</div>` : '') + '</section>';
  }
  const det = (id, title, items, def, keep) => items.length
    ? `<details class="ct-det" id="${id}"${(keep[id] == null ? def : keep[id]) ? ' open' : ''}><summary>${esc(title)}</summary><ul>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : '';
  function reportHTML(res, keep) {
    const lv = res.verdict.level, out = [verdictHTML(res)];
    if (res.findings.length) out.push(`<div class="ct-list">${res.findings.map(finding).join('')}</div>`);
    if (res.ok) {
      out.push(det('ct-d-pass', `Τι ελέγχθηκε και δεν βρέθηκε πρόβλημα (${nf(res.passed.length)})`, res.passed, lv === 'ok', keep));
      out.push(det('ct-d-not', `Τι δεν ελέγχθηκε (${nf(res.notChecked.length)})`, res.notChecked, lv === 'ok', keep));
    }
    out.push(`<p class="rt-disc">${esc(CRULES.disclaimer)}</p>`);
    return out.join('');
  }
  const EMPTY = '<div class="rt-card rt-empty ct-empty"><b>Το αποτέλεσμα θα φανεί εδώ</b>Ανέβασε ή επικόλλησε μια σύμβαση εργασίας. Η σελίδα διαβάζει το κείμενο, βρίσκει τα στοιχεία της (αμοιβή, ωράριο, διάρκεια, δοκιμαστική περίοδο, άδεια) και ελέγχει αν κάποιος όρος συγκρούεται με τον νόμο. Σου δείχνει κάθε φορά το σημείο του κειμένου και το άρθρο του νόμου.' +
    '<ul><li>Αμοιβή: κατώτατος μισθός, ημερομίσθιο, ωρομίσθιο, δώρα εορτών, πληρωμή με μετρητά, κρατήσεις και πρόστιμα στον μισθό.</li><li>Ωράριο: ανώτατα όρια, υπερωρίες, μερική και εκ περιτροπής απασχόληση.</li><li>Διάρκεια: δοκιμαστική περίοδος, συμβάσεις ορισμένου χρόνου και διαδοχικές συμβάσεις, στον ιδιωτικό και στον δημόσιο τομέα.</li><li>Άδεια, καταγγελία, προειδοποίηση και αποζημίωση.</li><li>Όροι που ο νόμος δεν επιτρέπει: παραίτηση από δικαιώματα, μονομερής αλλαγή όρων, απαγόρευση άλλου εργοδότη, λύση λόγω εγκυμοσύνης ή γάμου.</li><li>Ειδικές μορφές: τηλεργασία, πλατφόρμες, μαθητεία, επιχειρήσεις προσωρινής απασχόλησης, σύμβαση έργου.</li></ul></div>';
  const ERRH = '<div class="rt-note warn" role="alert">Κάτι πήγε στραβά στον έλεγχο. Άλλαξε λίγο το κείμενο ή τα στοιχεία· αν επιμένει, ανανέωσε τη σελίδα.</div>';
  function update(force) {
    const out = $('ct-out');
    if (!out) return;
    let html;
    if (!st.text.trim()) { st.res = null; html = EMPTY; }
    else {
      let res = null;
      try { res = CONTRACT.analyze(st.text, st.facts, CRULES, { extracted: st.ex, force: st.force }); } catch (e) { res = null; }
      st.res = res;
      const keep = {};
      for (const id of ['ct-d-pass', 'ct-d-not']) { const e = $(id); if (e) keep[id] = e.open; }
      html = res ? reportHTML(res, keep) : ERRH;
    }
    // μόνο όταν άλλαξε το αποτέλεσμα ξαναζωγραφίζεται, ώστε ένα κουμπί να μη χαθεί ανάμεσα στο πάτημα και το άφημα
    if (!force && html === lastHtml) return;
    lastHtml = html;
    out.innerHTML = html;
    const lv = $('ct-live'), head = st.res && st.res.verdict ? st.res.verdict.headline : '';
    if (lv && lv._h !== head) { lv._h = head; lv.textContent = head; }
  }
  function copyReport(btn) {
    if (!st.res) return;
    let t = '';
    try { t = CONTRACT.toText(st.res, CRULES); } catch (e) { t = ''; }
    copyText(btn, t, 'Αντιγράφηκε');
  }

  // ---------- παραπομπές στον νόμο
  const pdf = d => { if (DOCS[d].u) window.open(MAN.pdf_base + DOCS[d].u, '_blank', 'noopener'); else say('Δεν υπάρχει κείμενο για αυτό το ΦΕΚ στη βάση.'); };
  // ο κατάλογος των ΦΕΚ φορτώνει στο παρασκήνιο· αν ο χρήστης πατήσει νωρίς, περιμένουμε αντί να του ζητήσουμε να ξαναδοκιμάσει
  async function catalogReady() {
    for (let i = 0; i < 200 && !(DOCS && MAN); i++) await new Promise(r => setTimeout(r, 150));
    return !!(DOCS && MAN);
  }
  async function openLaw(btn) {
    const lab = btn.querySelector('.cl'), was = lab.textContent;
    btn.disabled = true;
    lab.textContent = 'Φορτώνω…';
    let d = -1, list = [], E = null;
    try {
      if (!await catalogReady()) { say('Ο κατάλογος των νόμων δεν φόρτωσε· δοκίμασε ξανά.'); return; }
      d = DOCS.findIndex(x => x.id === btn.dataset.doc);
      if (d < 0) { say('Αυτό το ΦΕΚ δεν βρέθηκε στον κατάλογο.'); return; }
      if (!DOCS[d].p.ergatika) { pdf(d); return; }
      await ensureProf('ergatika');
      E = IX.ergatika;
      list = E && E.ix ? (E.ix.byDoc.get(d) || []) : [];
    } catch (e) { say('Δεν φόρτωσε το κείμενο· δοκίμασε ξανά.'); return; }
    finally { btn.disabled = false; lab.textContent = was; }
    if (S.tool !== CTOOL) return;   // ο χρήστης έφυγε από την οθόνη όσο φόρτωνε
    const want = String(btn.dataset.art || '').replace(/\s+/g, '');
    if (!want) { if (list.length) openReader(d, list[0]); else pdf(d); return; }
    // τα μεγάλα άρθρα σπάνε σε κομμάτια «Άρθρο 5 (1/2)»· δεν ανοίγουμε ποτέ άλλο άρθρο στη θέση του ζητούμενου, αλλά το PDF
    const a = list.find(x => { const l = E.ix.label[x].replace(/\s+/g, ''); return l === 'Άρθρο' + want || l.startsWith('Άρθρο' + want + '('); });
    if (a === undefined) pdf(d); else openReader(d, a);
  }
  // ένα ΦΕΚ που σημείωσε ο εβδομαδιαίος έλεγχος: ανοίγει εδώ αν ανήκει στα εργατικά, αλλιώς στο επάγγελμά του
  async function openFek(btn) {
    if (!await catalogReady()) { say('Ο κατάλογος των νόμων δεν φόρτωσε· δοκίμασε ξανά.'); return; }
    const d = DOCS.findIndex(x => x.id === btn.dataset.id);
    if (d < 0) { say('Το ΦΕΚ δεν υπάρχει ακόμη στον κατάλογο.'); return; }
    if (DOCS[d].p.ergatika) { btn.dataset.doc = DOCS[d].id; btn.dataset.art = ''; openLaw(btn); return; }
    if (Object.keys(DOCS[d].p).some(k => PROF[k] && ADM.shown(k))) { docOpenLaw(d, -1); return; }
    pdf(d);
  }
  function watchHTML() {
    const ws = (typeof CRULES_STATUS === 'object' && CRULES_STATUS) || {};
    const since = ws.reviewedThrough || CRULES.watch.reviewedThrough;
    const flags = (ws.flags || []).filter(f => f.level === 'high');
    const out = [];
    if (flags.length) {
      out.push(`<div class="rt-note warn" role="note"><b>Νέα νομοθεσία μετά τον τελευταίο έλεγχο.</b> Από τις ${esc(dm(since))} ${flags.length === 1 ? 'δημοσιεύτηκε 1 ΦΕΚ που τροποποιεί' : `δημοσιεύτηκαν ${flags.length} ΦΕΚ που τροποποιούν`} τον Κώδικα Εργατικού Δικαίου και μπορεί να αλλάζει όρια που χρησιμοποιεί ο έλεγχος. ${flags.length === 1 ? 'Δεν έχει ελεγχθεί' : 'Δεν έχουν ελεγχθεί'} ακόμη, οπότε διάβασέ ${flags.length === 1 ? 'το' : 'τα'} πριν βασιστείς στο αποτέλεσμα.` +
        `<div class="chs">${flags.slice(0, 8).map(f => `<button type="button" class="ch ct-fek" data-id="${esc(f.id)}" title="${esc(f.title + ' · ' + f.why)}"><span class="cl">ΦΕΚ ${esc(f.fek)}</span></button>`).join('')}</div></div>`);
    }
    if (ws.changed && ws.changed.length) out.push(`<div class="rt-note warn" role="note"><b>Άλλαξε το κείμενο άρθρων του Κώδικα στη βάση:</b> ${ws.changed.map(x => esc(x.art)).join(', ')}. Οι κανόνες δεν έχουν ελεγχθεί ξανά.</div>`);
    if (ws.failed) out.push('<div class="rt-note warn" role="note"><b>Ο αυτόματος έλεγχος νέας νομοθεσίας δεν ολοκληρώθηκε</b> στην τελευταία ενημέρωση της σελίδας, οπότε δεν ξέρουμε αν δημοσιεύτηκε κάτι που αλλάζει τα όρια.</div>');
    if (ws.tests === false) out.push('<div class="rt-note warn" role="note"><b>Οι αυτόματοι έλεγχοι του ελέγχου συμβάσεων απέτυχαν</b> στην τελευταία ενημέρωση της σελίδας· το αποτέλεσμα μπορεί να έχει λάθη.</div>');
    for (const h of CONTRACT.health(CRULES, todayIso())) out.push(`<div class="rt-note warn" role="note">${esc(h.text)}</div>`);
    if (!out.length) {
      out.push(`<p class="rt-fine rt-fresh">Κανόνες ελεγμένοι στις ${esc(dm(CRULES.verified))}, με βάση τον Κώδικα Εργατικού Δικαίου (π.δ. 62/2025) και τον ν. 5239/2025. ` +
        `Κάθε εβδομάδα η σελίδα ξαναδιαβάζει τα νέα ΦΕΚ και προειδοποιεί εδώ αν δημοσιευτεί κάτι που τους αλλάζει${ws.newest ? ` (ο έλεγχος έφτασε στο ΦΕΚ Α΄ ${esc(String(ws.newest.fek || '').replace(/^Α\s*/, ''))}, ${esc(dm(ws.newest.date))})` : ''}.</p>`);
    }
    return out.join('');
  }

  // ---------- οι τύποι συμβάσεων
  const DEPTH = { full: ['Ελέγχεται σε βάθος', 'full'], partial: ['Μερικός έλεγχος', 'partial'], info: ['Μόνο ενημέρωση', 'info'] };
  function typeCard(t) {
    const d = DEPTH[t.depth] || ['', 'info'];
    return `<article class="rt-card ct-type"><div class="ct-th"><h4>${esc(t.title)}</h4><span class="ct-depth ct-d-${d[1]}">${d[0]}</span></div><p class="ct-what">${esc(t.what)}</p>` +
      `<ul class="ct-pts">${(t.points || []).map(p => `<li>${esc(p)}</li>`).join('')}</ul><p class="rt-fine"><b>Τι ελέγχει η εφαρμογή:</b> ${esc(t.cover)}</p>${refs(t.refs)}</article>`;
  }
  function typesHTML() {
    const K = CONTRACT.catalog(CRULES);
    const oxi = K.groups.filter(g => g.id === 'oxi').reduce((n, g) => n + g.types.length, 0), work = K.count - oxi;
    return `<div class="ct-types"><p class="rt-lede ct-tl">Καταγράφουμε <b>${nf(K.count)} τύπους συμβάσεων</b> σε ${nf(K.groups.length)} ομάδες: οι ${nf(work)} είναι συμβάσεις εργασίας και ${oxi === 1 ? '1 δεν είναι, αλλά μπερδεύεται συχνά μαζί τους' : `${nf(oxi)} δεν είναι, αλλά μπερδεύονται συχνά μαζί τους`}. ` +
      'Δεν υπάρχει επίσημος κατάλογος ή αριθμός: η ταξινόμηση είναι της εφαρμογής, με βάση τον Κώδικα Εργατικού Δικαίου (π.δ. 62/2025) και τους νόμους που τον τροποποιούν, και άλλοι μπορεί να τις ομαδοποιούν διαφορετικά.</p>' +
      K.groups.map(g => `<section class="ct-grp" aria-labelledby="ct-g-${esc(g.id)}"><h3 id="ct-g-${esc(g.id)}">${esc(g.title)}</h3>${g.hint ? `<p class="rt-fine">${esc(g.hint)}</p>` : ''}<div class="ct-tg">${g.types.map(typeCard).join('')}</div></section>`).join('') +
      `<section class="ct-grp" aria-labelledby="ct-g-special"><h3 id="ct-g-special">Ειδικές κατηγορίες που δεν ελέγχονται σε βάθος</h3><p class="rt-fine">Για αυτές ισχύουν ειδικοί κανόνες που η εφαρμογή δεν ελέγχει. Αν ανήκεις σε μία από αυτές, ρώτα δικηγόρο ή συνδικάτο.</p>` +
      `<div class="ct-tg">${K.special.map(s => `<article class="rt-card ct-type"><h4>${esc(s.title)}</h4><p class="ct-what">${esc(s.why)}</p>${refs(s.refs)}</article>`).join('')}</div></section></div>`;
  }

  // ---------- στήσιμο
  const HEAD = `
<div class="rt-head">
<p class="eyebrow">Εργασιακά</p>
<h2 id="ct-h">Έλεγχος <em>σύμβασης εργασίας</em></h2>
<p class="rt-lede">Ανέβασε ή επικόλλησε τη σύμβασή σου και η σελίδα την ελέγχει με τον νόμο: κατώτατο μισθό, δοκιμαστική περίοδο, ωράριο, άδεια, διαδοχικές συμβάσεις και όρους που ο νόμος δεν επιτρέπει. Σου δείχνει κάθε φορά το σημείο της σύμβασης και το άρθρο του νόμου. Στην άλλη καρτέλα βλέπεις ποιοι τύποι συμβάσεων εργασίας υπάρχουν.</p>
<div id="ct-watch"></div>
</div>`;
  function setTab(t, focus) {
    st.tab = t;
    for (const k of ['check', 'types']) {
      const b = $('ct-tab-' + k), on = k === t;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      $('ct-p-' + k).hidden = !on;
      if (on && focus) b.focus();
    }
  }
  // το διάβασμα αρχείων το ορίζει η σελίδα (και ο διαχειριστής)· αν είναι κλειστό, μένει μόνο η επικόλληση
  function syncIntake() {
    const off = !!MAN && !docOn();
    for (const id of ['ct-dz', 'ct-pick', 'ct-cam']) $(id).hidden = off;
    $('ct-off').hidden = !off;
    if (off) showText(false);
  }
  function build() {
    $('symvw').innerHTML = HEAD + TABS +
      `<div id="ct-p-check" class="rt-grid ct-grid" role="tabpanel" aria-labelledby="ct-tab-check"><div class="ct-left">${INTAKE}${FORM}</div><div class="rt-out ct-right"><div id="ct-out"></div><p id="ct-live" class="sr" role="status"></p></div></div>` +
      `<div id="ct-p-types" role="tabpanel" aria-labelledby="ct-tab-types" hidden>${typesHTML()}</div>`;
    built = true;
    const W = $('symvw'), dz = $('ct-dz');
    $('ct-form').addEventListener('submit', e => e.preventDefault());
    W.addEventListener('click', e => {
      const t = e.target, btn = t.closest('button');
      const ref = t.closest('.ct-ref'); if (ref) { openLaw(ref); return; }
      const fk = t.closest('.ct-fek'); if (fk) { openFek(fk); return; }
      const tab = t.closest('[data-tab]'); if (tab) { setTab(tab.dataset.tab, false); return; }
      const go = t.closest('a[data-go]');
      if (go) { e.preventDefault(); const to = $(go.dataset.go); if (to) to.scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' }); return; }
      if (t.closest('#ct-dz')) { $('ct-file').click(); return; }
      const id = btn && btn.id;
      if (id === 'ct-pick') $('ct-file').click();
      else if (id === 'ct-cam') $('ct-camf').click();
      else if (id === 'ct-pastebtn') showText(true);
      else if (id === 'ct-stop') { if (st.ctrl) st.ctrl.abort(); }
      else if (id === 'ct-reset') reset();
      else if (id === 'ct-copy') copyReport(btn);
      else if (id === 'ct-force') { st.force = true; update(false); }
    });
    W.addEventListener('keydown', e => {
      if (e.target.id === 'ct-dz' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('ct-file').click(); return; }
      if (e.target.matches && e.target.matches('[role=tab]') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); setTab(st.tab === 'check' ? 'types' : 'check', true); }
    });
    W.addEventListener('change', e => {
      const el = e.target;
      if (el.id === 'ct-file' || el.id === 'ct-camf') { const fl = Array.from(el.files || []); el.value = ''; loadFiles(fl, el.id === 'ct-camf'); return; }
      if (el.closest('#ct-form')) onField(el);
    });
    W.addEventListener('input', e => {
      const el = e.target;
      if (el.id === 'ct-text') {
        let v = el.value;
        if (v.length > MAXTEXT) { v = v.slice(0, MAXTEXT); el.value = v; textNote(`Το κείμενο κόπηκε στους ${nf(MAXTEXT)} χαρακτήρες.`); }
        st.text = v;
        if (!v.trim()) extract(true); else schedule(450, true);
        return;
      }
      if (el.closest('#ct-form') && el.type !== 'checkbox' && el.tagName !== 'SELECT') onField(el);
    });
    // το αρχείο που αφήνεις πάνω στην περιοχή διαβάζεται εδώ και δεν πάει στην ανάλυση εγγράφων της σελίδας
    const over = on => dz.classList.toggle('is-over', on);
    const hasFiles = e => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    ['dragenter', 'dragover'].forEach(n => dz.addEventListener(n, e => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; over(true); }));
    dz.addEventListener('dragleave', e => { e.stopPropagation(); if (!e.relatedTarget || !dz.contains(e.relatedTarget)) over(false); });
    dz.addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); over(false); loadFiles(e.dataTransfer.files, false); });
    refreshConds();
  }
  function show() {
    if (!built) build();
    // η σελίδα ξαναδείχνει την οθόνη όταν φορτώσει ο κατάλογος: ξαναγράφουμε τις σημειώσεις μόνο αν άλλαξαν,
    // για να μη χαθεί ένα πάτημα κουμπιού ανάμεσα στο πάτημα και το άφημα
    const w = $('ct-watch'), html = watchHTML();
    if (w._html !== html) { w.innerHTML = html; w._html = html; }
    syncIntake();
    setTab(st.tab, false);
    update(false);
  }
  const cardNote = () => `Έλεγχος · ${N} τύποι · κανόνες ${dm(CRULES.verified)}`;
  return { show, cardNote };
})();