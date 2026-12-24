/* Περιβάλλον των «Μισθωτηρίων».
   Μπαίνει μέσα στη σελίδα (βλέπει τα $, esc, pl, S, DOCS, MAN, IX, PROF, ADM, AUTH, RM, PDFS, GUIDES, ensureProf, openReader, copyText,
   markProfs, LTOOL, skipHash) μαζί με τη λογική LEASES (leases.js) και τα πρότυπα LEASES_DATA (rules/misthotiria.json).
   Όσα γράφει ο χρήστης στη φόρμα μένουν μόνο στη μνήμη της σελίδας: δεν αποθηκεύονται και δεν στέλνονται πουθενά. Στη συσκευή κρατιούνται
   μόνο «οι όροι μου» (τίτλος και κείμενο), ανά λογαριασμό. Κάθε κείμενο περνά από esc() ή textContent, ποτέ ωμό μέσα σε HTML. */
const LU = (() => {
  const L = LEASES;
  let D, built = false, cur = '', typing = 0, msgT = 0, editOwn = -1, editMine = -1, armT = 0;
  const ST = Object.create(null);   // η φόρμα κάθε προτύπου, όσο μένει ανοιχτή η σελίδα
  const W = () => $('misthw');
  const data = () => { if (D === undefined) D = L.clean(LEASES_DATA); return D; };
  const tpl = () => (cur && data() ? data().byId[cur] : null);
  const state = t => ST[t.id] || (ST[t.id] = L.fresh(t));
  const href = id => `#${PROF[LTOOL].hash}${id ? '/' + id : ''}`;
  const dm = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? `${+m[3]}/${+m[2]}/${m[1]}` : ''; };

  const LEDE = 'Διάλεξε πρότυπο, γράψε τα στοιχεία, διάλεξε ποιους όρους θέλεις, πρόσθεσε δικούς σου και κατέβασε το συμφωνητικό σε PDF ή Word. Αν το αφήσεις κενό, βγαίνει με γραμμές για να το συμπληρώσεις με το χέρι.';
  const PRIV = 'Τα στοιχεία που γράφεις στη φόρμα δεν αποθηκεύονται και δεν στέλνονται πουθενά· σβήνουν όταν κλείσεις ή ξαναφορτώσεις τη σελίδα.';

  // ---------- οι όροι μου: μένουν σε αυτή τη συσκευή, χωριστά για κάθε λογαριασμό
  const tkey = () => 'nomothesia-lease-terms-' + ((AUTH.on && AUTH.uid()) || 'all');
  function mine() { try { return L.terms(JSON.parse(localStorage.getItem(tkey()) || '[]')); } catch (e) { return []; } }
  function saveMine(list) { try { localStorage.setItem(tkey(), JSON.stringify(L.terms(list))); return localStorage.getItem(tkey()) !== null; } catch (e) { return false; } }

  // μικρό μήνυμα κάτω από τα κουμπιά της οθόνης
  function say(text, cls) {
    const els = [$('ls-msg'), $('ls-msg2')].filter(Boolean);
    if (!els.length) return;
    clearTimeout(msgT);
    for (const el of els) { el.textContent = text || ''; el.className = 'rt-fine ls-msg' + (cls ? ' ls-' + cls : ''); }   // ls-ok, ls-err: όχι τα γενικά .ok/.err της σελίδας
    if (text) msgT = setTimeout(() => { for (const el of els) el.textContent = ''; }, 9000);
  }
  // κουμπί που σβήνει κάτι: θέλει δεύτερο πάτημα
  function armed(btn, label) {
    if (btn.dataset.arm === '1') { btn.dataset.arm = ''; clearTimeout(armT); return true; }
    const was = btn.textContent;
    btn.dataset.arm = '1';
    btn.textContent = label || 'Σίγουρα; Πάτα ξανά';
    clearTimeout(armT);
    armT = setTimeout(() => { btn.dataset.arm = ''; btn.textContent = was; }, 4000);
    return false;
  }

  // ---------- κομμάτια της σελίδας
  const paras = s => String(s).split('\n').filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');
  // η αρχή ενός όρου όπως βγαίνει τώρα με όσα έχει γράψει ο χρήστης, για τη λίστα των όρων (τα κενά γίνονται «…»)
  const brief = (c, t, st) => { const s = L.render(c.x, t, st).split(L.BLANK).join('…').replace(/\s+/g, ' ').trim(); return s.length > 130 ? s.slice(0, 128).replace(/\s+\S*$/, '') + '…' : s; };
  const WARN_BAD = 'Στο κείμενο του νόμου της βάσης δεν βρέθηκαν οι φράσεις στις οποίες στηρίζεται αυτή η σημείωση· διάβασε τον ίδιο τον νόμο.';
  const WARN_STALE = 'Υπάρχει νεότερη τροποποίηση του νόμου που δεν έχει ελεγχθεί ακόμη· η σημείωση μπορεί να μην ισχύει όπως είναι γραμμένη.';
  function chip(id) {
    const r = data().refs[id];
    if (!r) return '';
    if (r.ext) return `<a class="ch lnk gd-ref" href="${esc(r.ext)}" target="_blank" rel="noopener noreferrer"><span class="cl">${esc(r.label)}</span><i>εκτός βάσης ↗</i></a>`;
    const warn = r.bad ? WARN_BAD : r.stale.length ? `${WARN_STALE} Νεότερη τροποποίηση: ${r.stale.join(' · ')}.` : '';
    return `<button class="ch gd-ref${warn ? ' gd-warn' : ''}" type="button" data-ref="${esc(id)}"${warn ? ` title="${esc(warn)}"` : ''}><span class="cl">${warn ? '⚠ ' : ''}${esc(r.label)}</span></button>`;
  }
  // μια σημείωση που στηρίζεται σε παραπομπή με πρόβλημα το λέει και με λόγια, όχι μόνο με το σημάδι
  function flagLine(ids) {
    const R = data().refs, list = (ids || []).map(id => R[id]).filter(Boolean);
    if (list.some(r => r.bad)) return `<p class="rt-fine ls-flag">⚠ ${esc(WARN_BAD)}</p>`;
    const st = list.filter(r => r.stale.length);
    if (st.length) return `<p class="rt-fine ls-flag">⚠ ${esc(WARN_STALE)} ${esc(st.map(r => r.stale.join(' · ')).join(' · '))}.</p>`;
    return '';
  }
  const basis = ids => (ids && ids.length ? `<div class="rt-basis"><span class="rt-bl">Νομική βάση</span>${ids.map(chip).join('')}</div>` : '');

  function fieldHTML(t, f, st) {
    const id = 'lsf-' + f.id, v = st.v[f.id] == null ? '' : String(st.v[f.id]);
    let ctl;
    if (f.type === 'area') ctl = `<textarea id="${id}" rows="3" maxlength="2000" data-f="${f.id}" placeholder="${esc(f.ph)}">${esc(v)}</textarea>`;
    else if (f.type === 'select') ctl = `<select id="${id}" data-f="${f.id}">${f.opts.map(o => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${esc(o || '—')}</option>`).join('')}</select>`;
    else if (f.type === 'choice') ctl = `<select id="${id}" data-f="${f.id}">${f.opts.map(o => `<option value="${esc(o.v)}"${o.v === (v || f.def) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
    else ctl = `<input id="${id}" type="${f.type === 'date' ? 'date' : 'text'}"${f.type === 'num' || f.type === 'money' ? ' inputmode="decimal"' : ''} maxlength="300" autocomplete="off" data-f="${f.id}" value="${esc(v)}" placeholder="${esc(f.ph || (f.type === 'money' ? 'ποσό σε ευρώ, π.χ. 650' : ''))}">`;
    const wide = f.type === 'area' || f.type === 'choice' || /dieythynsi|perigrafi|drastiriotita|kalliergeia|dimos|pliromi|iban/.test(f.id);
    return `<div class="rt-f ls-f${wide ? ' ls-wide' : ''}" data-fw="${f.id}"${L.visible(t, f, st) ? '' : ' hidden'}><label for="${id}">${esc(f.label)}${f.opt ? ' <i>προαιρετικό</i>' : ''}</label>${ctl}${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</div>`;
  }

  // πότε διαβάστηκαν τα πρότυπα από άνθρωπο και πότε τα σύγκρινε τελευταία φορά το build με τους νόμους της βάσης
  function checkedLine() {
    const d = data();
    return (d.verified ? ` Τελευταίος έλεγχος των προτύπων: ${esc(dm(d.verified))}.` : '') + (d.status.ran && dm(d.status.checked) ? ` Τελευταία σύγκριση με τους νόμους της βάσης: ${esc(dm(d.status.checked))}.` : '');
  }

  // ---------- η λίστα των προτύπων
  function termsHTML(list, kind) {
    if (!list.length) return '<p class="rt-fine">Δεν έχεις κρατήσει ακόμη κανέναν όρο.</p>';
    return list.map((c, i) => `<div class="rt-card ls-term"><h4>${esc(c.t || 'Ειδικός όρος')}</h4>${paras(c.x)}<div class="ls-row"><button class="rt-btn" type="button" data-${kind}e="${i}">Αλλαγή</button><button class="rt-btn" type="button" data-${kind}d="${i}">Σβήσιμο</button></div></div>`).join('');
  }
  function fillMine() {
    const el = $('ls-terms');
    if (el) el.innerHTML = termsHTML(mine(), 'm');
  }
  function renderList() {
    const d = data();
    const card = t => `<a class="gd-card" href="${esc(href(t.id))}"><b>${esc(t.title)}</b><span>${esc(t.short)}</span><small>${esc(t.basis)} · ${esc(pl(t.clauses.length + t.end.length, 'βασικός όρος', 'βασικοί όροι'))} · ${esc(pl(t.options.length, 'προαιρετικός', 'προαιρετικοί'))}</small></a>`;
    W().innerHTML = `<div class="gd ls">
<div class="rt-head"><p class="eyebrow">Μισθωτήρια</p><h2 id="ls-h" tabindex="-1">Πρότυπα μισθωτηρίων, <em>έτοιμα να τα συμπληρώσεις</em></h2><p class="rt-lede">${esc(LEDE)}</p></div>
<div class="rt-note gd-intro"><b>Τι είναι και τι δεν είναι.</b> ${esc(d.disclaimer)}</div>
<div class="gd-grid ls-grid">${d.templates.map(card).join('')}</div>
<section class="gd-sec ls-mine" id="ls-mine"><h3>Οι όροι μου</h3>
<p class="rt-fine">Γράψε εδώ όρους και προϋποθέσεις που χρησιμοποιείς συχνά. Τους βρίσκεις μέσα σε κάθε πρότυπο και τους προσθέτεις με ένα πάτημα. Μένουν σε αυτή τη συσκευή${AUTH.on ? ', στον λογαριασμό σου' : ''}.</p>
<div id="ls-terms"></div>
<div class="rt-card ls-add"><div class="rt-f"><label for="ls-mt">Τίτλος του όρου</label><input id="ls-mt" type="text" maxlength="120" autocomplete="off" placeholder="π.χ. Θέση στάθμευσης"></div>
<div class="rt-f"><label for="ls-mx">Κείμενο του όρου</label><textarea id="ls-mx" rows="4" maxlength="4000" placeholder="Γράψε τον όρο όπως θέλεις να μπει στο συμφωνητικό."></textarea></div>
<div class="ls-row"><button class="rt-btn ls-pri" type="button" data-msave="1">Αποθήκευση στους όρους μου</button><button class="rt-btn" type="button" data-mcancel="1" hidden>Άκυρο</button></div></div>
<p class="rt-fine ls-msg" id="ls-msg" role="status"></p></section>
<p class="rt-fine gd-foot">${esc(PRIV)}${checkedLine()}</p></div>`;
    editMine = -1;
    fillMine();
  }

  // ---------- ένα πρότυπο
  function ownHTML(st) {
    if (!st.custom.length) return '<p class="rt-fine">Δεν έχεις προσθέσει δικό σου όρο σε αυτό το μισθωτήριο.</p>';
    return st.custom.map((c, i) => `<div class="rt-card ls-own"><h4>${esc(c.t || 'Ειδικός όρος')}</h4>${paras(c.x)}<div class="ls-row"><button class="rt-btn" type="button" data-oup="${i}"${i ? '' : ' disabled'} aria-label="Πιο πάνω">↑</button><button class="rt-btn" type="button" data-odown="${i}"${i < st.custom.length - 1 ? '' : ' disabled'} aria-label="Πιο κάτω">↓</button><button class="rt-btn" type="button" data-oe="${i}">Αλλαγή</button><button class="rt-btn" type="button" data-od="${i}">Αφαίρεση</button></div></div>`).join('');
  }
  function pickHTML() {
    const list = mine();
    if (!list.length) return '';
    return `<p class="rt-fine">Από τους όρους μου (πάτα για να μπει):</p><div class="chs">${list.map((c, i) => `<button class="ch" type="button" data-pick="${i}"><span class="cl">${esc(c.t || c.x.slice(0, 40))}</span></button>`).join('')}</div>`;
  }
  function previewHTML(m) {
    return `<h4>${esc(m.title)}</h4>${m.intro.map(s => `<p>${esc(s)}</p>`).join('')}${m.clauses.map(c => `<h5>${c.n}. ${esc(c.t)}</h5>${paras(c.x)}`).join('')}<h5 class="ls-sh">ΟΙ ΣΥΜΒΑΛΛΟΜΕΝΟΙ</h5><div class="ls-signs">${m.signs.map(s => `<div>${esc(s)}<span>……………………</span></div>`).join('')}</div>`;
  }
  function renderTpl(t) {
    const d = data(), st = state(t);
    const ck = (c, attr, on, req) => `<label class="ls-ck"><input type="checkbox" data-${attr}="${esc(c.id)}"${on ? ' checked' : ''}${req ? ' disabled' : ''}><span><b>${esc(c.t)}${req ? ' <i>πάντα</i>' : ''}</b><small data-b="${esc(c.id)}">${esc(brief(c, t, st))}</small></span></label>`;
    const h = L.health(t, d.refs), ban = [];
    if (h.bad) ban.push(`Για ${pl(h.bad, 'παραπομπή', 'παραπομπές')} αυτού του προτύπου δεν βρέθηκαν στο κείμενο του νόμου οι φράσεις στις οποίες στηρίζονται οι σημειώσεις. Διάβασε τον ίδιο τον νόμο πριν στηριχτείς σε αυτές· είναι σημειωμένες με ⚠.`);
    if (h.stale) ban.push(`Για ${pl(h.stale, 'παραπομπή', 'παραπομπές')} αυτού του προτύπου υπάρχει νεότερη τροποποίηση του νόμου που δεν έχει ελεγχθεί ακόμη, οπότε κάποιες σημειώσεις ή όροι μπορεί να θέλουν αλλαγή. Είναι σημειωμένες με ⚠.`);
    const secs = [['ls-s-notes', 'Πριν ξεκινήσεις'], ['ls-s-form', 'Στοιχεία'], ['ls-s-terms', 'Όροι'], ['ls-s-prev', 'Προεπισκόπηση'], ['ls-s-after', 'Μετά την υπογραφή']];
    W().innerHTML = `<div class="gd ls" data-tpl="${esc(t.id)}">
<a class="gd-back" href="${esc(href(''))}">← Όλα τα πρότυπα</a>
<div class="rt-head"><p class="eyebrow">Πρότυπο μισθωτηρίου</p><h2 class="gd-title" id="ls-h" tabindex="-1">${esc(t.title)}</h2><p class="rt-lede">${esc(t.short)}. Νομική βάση: ${esc(t.basis)}.</p></div>
${ban.map(b => `<div class="rt-note gd-ban"><b>Προσοχή.</b> ${esc(b)}</div>`).join('')}
<div class="gd-meta"><span class="ls-st" id="ls-status"></span><span class="gd-acts"><button class="rt-btn ls-pri" type="button" data-dl="pdf">Λήψη PDF</button><button class="rt-btn" type="button" data-dl="docx">Λήψη Word</button><button class="rt-btn" type="button" data-dl="copy">Αντιγραφή κειμένου</button></span></div>
<p class="rt-fine ls-msg" id="ls-msg" role="status"></p>
<nav class="chs gd-toc" aria-label="Μέσα στο πρότυπο">${secs.map(s => `<button class="ch" type="button" data-sc="${s[0]}">${esc(s[1])}</button>`).join('')}</nav>
<section class="gd-sec" id="ls-s-notes"><h3>Πριν ξεκινήσεις</h3>${t.notes.map(x => `<div class="rt-card gd-item"><h4>${esc(x.t)}</h4>${paras(x.d)}${flagLine(x.r)}${basis(x.r)}</div>`).join('')}</section>
<section class="gd-sec" id="ls-s-form"><h3>Στοιχεία</h3><p class="rt-fine ls-lead">Ό,τι αφήσεις κενό τυπώνεται ως γραμμή με τελείες, για να το συμπληρώσεις με το χέρι. ${esc(PRIV)}</p>
<form class="ls-form" id="ls-form" autocomplete="off">${t.groups.map(g => `<fieldset><legend>${esc(g.title)}</legend>${g.fields.map(f => fieldHTML(t, f, st)).join('')}</fieldset>`).join('')}</form>
<div class="ls-row ls-clear"><button class="rt-btn" type="button" data-clear="1">Καθάρισμα φόρμας</button></div></section>
<section class="gd-sec" id="ls-s-terms"><h3>Όροι</h3>
<h4>Βασικοί όροι</h4><p class="rt-fine ls-lead">Μπαίνουν όλοι· ξετσέκαρε όποιον δεν ταιριάζει στη δική σου περίπτωση.</p>
<div class="ls-list">${[...t.clauses, ...t.end].map(c => ck(c, 'std', c.req || !st.off[c.id], c.req)).join('')}</div>
<h4>Προαιρετικοί όροι</h4>
<div class="ls-list">${t.options.map(o => ck(o, 'opt', !!st.on[o.id], false) + (o.fields.length ? `<div class="ls-of" data-of="${esc(o.id)}"${st.on[o.id] ? '' : ' hidden'}>${o.fields.map(f => fieldHTML(t, f, st)).join('')}</div>` : '')).join('')}</div>
<h4>Δικοί σου όροι και προϋποθέσεις</h4><p class="rt-fine ls-lead">Μπαίνουν μετά τους προαιρετικούς, με τη σειρά που τους βλέπεις, και αριθμούνται μαζί με τους υπόλοιπους.</p>
<div id="ls-own">${ownHTML(st)}</div>
<div class="rt-card ls-add"><div class="rt-f"><label for="ls-ct">Τίτλος του όρου</label><input id="ls-ct" type="text" maxlength="120" autocomplete="off" placeholder="π.χ. Θέση στάθμευσης"></div>
<div class="rt-f"><label for="ls-cx">Κείμενο του όρου</label><textarea id="ls-cx" rows="4" maxlength="4000" placeholder="Γράψε τον όρο όπως θέλεις να μπει στο συμφωνητικό."></textarea></div>
<label class="ls-keep"><input type="checkbox" id="ls-ckeep"> Κράτησέ τον και στους όρους μου, για άλλα μισθωτήρια</label>
<div class="ls-row"><button class="rt-btn ls-pri" type="button" data-oadd="1">Προσθήκη όρου</button><button class="rt-btn" type="button" data-ocancel="1" hidden>Άκυρο</button></div></div>
<div id="ls-pick">${pickHTML()}</div></section>
<section class="gd-sec" id="ls-s-prev"><h3>Προεπισκόπηση</h3><div id="ls-warn"></div><div class="ls-paper" id="ls-prev" lang="el"></div>
<div class="ls-row ls-dl"><button class="rt-btn ls-pri" type="button" data-dl="pdf">Λήψη PDF</button><button class="rt-btn" type="button" data-dl="docx">Λήψη Word</button><button class="rt-btn" type="button" data-dl="copy">Αντιγραφή κειμένου</button></div><p class="rt-fine ls-msg" id="ls-msg2" role="status"></p></section>
<section class="gd-sec" id="ls-s-after"><h3>Μετά την υπογραφή</h3><ul class="gd-ul">${t.after.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>
<p class="rt-disc">${esc(d.disclaimer)}${checkedLine()}</p></div>`;
    editOwn = -1;
    refresh();
  }
  // ό,τι αλλάζει όταν γράφει ο χρήστης: ποια πεδία φαίνονται, η προεπισκόπηση, τι λείπει
  function refresh() {
    const t = tpl();
    if (!t || !$('ls-prev')) return;
    const st = state(t), w = W();
    for (const el of w.querySelectorAll('[data-fw]')) el.hidden = !L.visible(t, t.fields[el.dataset.fw], st);
    for (const el of w.querySelectorAll('[data-of]')) el.hidden = !st.on[el.dataset.of];
    const byId = Object.create(null);
    for (const c of [...t.clauses, ...t.end, ...t.options]) byId[c.id] = c;
    for (const el of w.querySelectorAll('small[data-b]')) if (byId[el.dataset.b]) el.textContent = brief(byId[el.dataset.b], t, st);
    const m = L.build(t, st);
    $('ls-prev').innerHTML = previewHTML(m);
    $('ls-warn').innerHTML = m.warnings.map(x => `<div class="rt-note ls-warn"><b>Πρόσεξε.</b> ${esc(x)}</div>`).join('');
    $('ls-status').textContent = `${pl(m.clauses.length, 'όρος', 'όροι')} · ${m.missing.length ? `${pl(m.missing.length, 'στοιχείο μένει κενό', 'στοιχεία μένουν κενά')}` : 'όλα τα στοιχεία συμπληρωμένα'}`;
  }
  const soon = () => { clearTimeout(typing); typing = setTimeout(refresh, 160); };
  function fillOwn() {
    const t = tpl();
    if (!t) return;
    $('ls-own').innerHTML = ownHTML(state(t));
    $('ls-pick').innerHTML = pickHTML();
    refresh();
  }
  function ownForm(c, editing) {
    $('ls-ct').value = c ? c.t : '';
    $('ls-cx').value = c ? c.x : '';
    $('ls-ckeep').checked = false;
    const add = W().querySelector('[data-oadd]'), cancel = W().querySelector('[data-ocancel]');
    add.textContent = editing ? 'Αποθήκευση αλλαγής' : 'Προσθήκη όρου';
    cancel.hidden = !editing;
  }
  function mineForm(c, editing) {
    $('ls-mt').value = c ? c.t : '';
    $('ls-mx').value = c ? c.x : '';
    W().querySelector('[data-msave]').textContent = editing ? 'Αποθήκευση αλλαγής' : 'Αποθήκευση στους όρους μου';
    W().querySelector('[data-mcancel]').hidden = !editing;
  }

  // ---------- λήψεις
  const fileName = (t, ext) => `Μισθωτήριο - ${t.title}`.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.' + ext;
  async function download(btn, kind) {
    const t = tpl();
    if (!t || btn.disabled) return;
    const m = L.build(t, state(t));
    if (kind === 'copy') { copyText(btn, L.toText(m), 'Αντιγράφηκε'); return; }
    const was = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Μισό λεπτό…';
    try {
      if (kind === 'docx') {
        PDFS.saveBlob(new Blob([L.docx(L.paragraphs(m))], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), fileName(t, 'docx'));
        say('Το αρχείο Word κατέβηκε. Εκεί μπορείς να αλλάξεις και τη διατύπωση κάθε όρου.', 'ok');
      } else {
        const k = await PDFS.maker();
        const pdf = await k.makePdf({ title: m.title, sections: L.sections(m), center: true, fonts: { regular: k.regular, bold: k.bold } });
        PDFS.saveBlob(new Blob([pdf], { type: 'application/pdf' }), fileName(t, 'pdf'));
        say('Το PDF κατέβηκε.', 'ok');
      }
    } catch (e) {
      say(kind === 'pdf' ? 'Το PDF δεν φτιάχτηκε: τα αρχεία που χρειάζεται δεν έχουν κατέβει ακόμα στη συσκευή. Δοκίμασε με ίντερνετ ή κατέβασε το Word.' : 'Το αρχείο δεν φτιάχτηκε. Δοκίμασε ξανά.', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = was;
    }
  }

  // ---------- παραπομπές: ανοίγουν το άρθρο στον αναγνώστη της βάσης, αλλιώς το PDF του ΦΕΚ
  function openPdf(d) {
    if (!DOCS[d] || !DOCS[d].u) { say('Δεν υπάρχει PDF για αυτό το κείμενο.', 'err'); return; }
    PDFS.init().then(() => PDFS.open(DOCS[d].u)).catch(() => say('Το PDF δεν άνοιξε.', 'err'));
  }
  async function openRef(btn) {
    const r = data().refs[btn.dataset.ref];
    if (!r || r.ext || btn.disabled) return;
    const lab = btn.querySelector('.cl'), was = lab.textContent;
    btn.disabled = true;
    lab.textContent = 'Φορτώνω…';
    let d = -1, go = '', E = null, list = [];
    try {
      for (let i = 0; i < 200 && !(DOCS && MAN); i++) await new Promise(res => setTimeout(res, 150));
      if (!(DOCS && MAN)) { say('Ο κατάλογος των νόμων δεν φόρτωσε· δοκίμασε ξανά.', 'err'); return; }
      d = DOCS.findIndex(x => x.id === r.doc);
      if (d < 0) { say('Αυτό το κείμενο δεν βρέθηκε στον κατάλογο.', 'err'); return; }
      const has = Object.keys(DOCS[d].p || {}).filter(k => PROF[k] && !PROF[k].tool && ADM.shown(k) && MAN.files[k]);
      if (!has.length || !DOCS[d].x) { openPdf(d); return; }
      const order = GUIDES.profOrder(has, S.prof, []);
      go = order.find(p => IX[p]) || order[0];
      await ensureProf(go);
      E = IX[go];
      if (!E || !E.ix) throw new Error('χωρίς ευρετήριο');
      list = E.ix.byDoc.get(d) || [];
    } catch (e) { say('Δεν φόρτωσε το κείμενο· δοκίμασε ξανά.', 'err'); return; }
    finally { btn.disabled = false; lab.textContent = was; }
    if (S.tool !== LTOOL) return;   // ο χρήστης έφυγε από την οθόνη όσο φόρτωνε
    if (!list.length) { openPdf(d); return; }
    const a = r.art ? GUIDES.pickArt(list.map(x => ({ a: x, label: E.ix.label[x], len: E.ix.text(x).length })), r.art) : list[0];
    if (a === undefined) { say('Το άρθρο δεν βρέθηκε στο κείμενο της βάσης· ανοίγω το PDF του ΦΕΚ.'); openPdf(d); return; }
    S.prof = go;   // ο αναγνώστης δουλεύει πάνω στο επάγγελμα που έχει φορτωμένο τον νόμο
    openReader(d, a);
  }

  // ---------- οθόνη και διαδρομές (#misthotiria, #misthotiria/<πρότυπο>)
  function setHash(id) {
    const h = href(id);
    if (location.hash !== h) { skipHash = true; location.hash = h; }
  }
  function paint(id, user) {
    const d = data();
    if (!d) { W().innerHTML = '<div class="gd ls"><p class="rt-empty"><b>Τα πρότυπα δεν φόρτωσαν.</b>Ξαναφόρτωσε τη σελίδα.</p></div>'; return; }
    const t = id ? d.byId[id] : null;
    if (id && !t) setHash('');   // άγνωστο πρότυπο (παλιός σύνδεσμος): πίσω στη λίστα
    cur = t ? t.id : '';
    if (t) renderTpl(t); else renderList();
    if (user) {
      const v = $('misthv');
      if (v.getBoundingClientRect().top < 0) v.scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' });
      const h = $('ls-h');
      if (h) h.focus({ preventScroll: true });
    }
  }
  function build() {
    if (built) return;
    built = true;
    const w = W();
    const val = id => { const el = $(id); return el ? el.value : ''; };
    w.addEventListener('click', e => {
      const x = e.target;
      if (!(x instanceof Element)) return;
      const r = x.closest('.gd-ref[data-ref]');
      if (r) { openRef(r); return; }
      const sc = x.closest('[data-sc]');
      if (sc) { const el = $(sc.dataset.sc); if (el) el.scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' }); return; }
      const b = x.closest('button');
      if (!b) return;
      const ds = b.dataset, t = tpl();
      if (ds.dl) { download(b, ds.dl); return; }
      // ---- οι όροι μου (στη λίστα των προτύπων)
      if (ds.msave) {
        const c = L.terms([{ t: val('ls-mt'), x: val('ls-mx') }])[0], list = mine();
        if (!c) { say('Γράψε το κείμενο του όρου.', 'err'); return; }
        if (editMine >= 0 && editMine < list.length) list[editMine] = c; else list.push(c);
        if (!saveMine(list)) { say('Ο όρος δεν αποθηκεύτηκε: η συσκευή δεν επιτρέπει αποθήκευση.', 'err'); return; }
        editMine = -1; mineForm(null, false); fillMine(); say('Ο όρος αποθηκεύτηκε.', 'ok');
        return;
      }
      if (ds.mcancel) { editMine = -1; mineForm(null, false); return; }
      if (ds.me !== undefined) { const c = mine()[+ds.me]; if (c) { editMine = +ds.me; mineForm(c, true); $('ls-mt').focus(); } return; }
      if (ds.md !== undefined) {
        if (!armed(b)) return;
        const list = mine(); list.splice(+ds.md, 1); saveMine(list);
        editMine = -1; mineForm(null, false); fillMine(); say('Ο όρος σβήστηκε.', 'ok');
        return;
      }
      if (!t) return;
      const st = state(t);
      // ---- δικοί μου όροι μέσα στο μισθωτήριο
      if (ds.oadd) {
        const c = L.terms([{ t: val('ls-ct'), x: val('ls-cx') }])[0];
        if (!c) { say('Γράψε το κείμενο του όρου.', 'err'); $('ls-cx').focus(); return; }
        if (editOwn >= 0 && editOwn < st.custom.length) st.custom[editOwn] = c; else st.custom.push(c);
        let kept = '';
        if ($('ls-ckeep').checked) {
          const list = mine();
          if (!list.some(y => y.t === c.t && y.x === c.x)) list.push(c);
          kept = saveMine(list) ? ' Κρατήθηκε και στους όρους μου.' : ' Δεν κρατήθηκε στους όρους μου: η συσκευή δεν επιτρέπει αποθήκευση.';
        }
        editOwn = -1; ownForm(null, false); fillOwn(); say('Ο όρος μπήκε στο μισθωτήριο.' + kept, 'ok');
        return;
      }
      if (ds.ocancel) { editOwn = -1; ownForm(null, false); return; }
      if (ds.oe !== undefined) { const c = st.custom[+ds.oe]; if (c) { editOwn = +ds.oe; ownForm(c, true); $('ls-ct').focus(); } return; }
      if (ds.od !== undefined) { st.custom.splice(+ds.od, 1); editOwn = -1; ownForm(null, false); fillOwn(); return; }
      if (ds.oup !== undefined || ds.odown !== undefined) {
        const i = +(ds.oup !== undefined ? ds.oup : ds.odown), j = ds.oup !== undefined ? i - 1 : i + 1;
        if (st.custom[i] && st.custom[j]) { const y = st.custom[i]; st.custom[i] = st.custom[j]; st.custom[j] = y; editOwn = -1; ownForm(null, false); fillOwn(); }
        return;
      }
      if (ds.pick !== undefined) {
        const c = mine()[+ds.pick];
        if (!c) return;
        if (st.custom.some(y => y.t === c.t && y.x === c.x)) { say('Αυτός ο όρος είναι ήδη στο μισθωτήριο.'); return; }
        st.custom.push(c); fillOwn(); say('Ο όρος μπήκε στο μισθωτήριο.', 'ok');
        return;
      }
      if (ds.clear) {
        if (!armed(b, 'Θα σβηστούν όσα έγραψες. Πάτα ξανά')) return;
        delete ST[t.id];
        renderTpl(t);
        say('Η φόρμα καθαρίστηκε.', 'ok');
      }
    });
    w.addEventListener('input', e => {
      const el = e.target, t = tpl();
      if (!t || !el || !el.dataset || !el.dataset.f || el.tagName === 'SELECT') return;
      state(t).v[el.dataset.f] = el.value;
      soon();
    });
    w.addEventListener('change', e => {
      const el = e.target, t = tpl();
      if (!t || !el || !el.dataset) return;
      const st = state(t);
      if (el.dataset.f) st.v[el.dataset.f] = el.value;
      else if (el.dataset.std) st.off[el.dataset.std] = !el.checked;
      else if (el.dataset.opt) st.on[el.dataset.opt] = el.checked;
      else return;
      clearTimeout(typing);
      refresh();
    });
    w.addEventListener('submit', e => e.preventDefault());
  }
  // opts.initial: πρώτο άνοιγμα της σελίδας· opts.route: ο χρήστης ήρθε με σύνδεσμο ή με το «πίσω» του browser (κρατάμε το πρότυπο του συνδέσμου)·
  // αλλιώς πάτησε την κάρτα «Μισθωτήρια» και θέλει τη λίστα
  function show(opts) {
    opts = opts || {};
    build();
    const keep = !!(opts.initial || opts.route);
    const id = keep ? L.routeOf(location.hash) : '';
    if (!keep) setHash('');
    paint(id, !opts.initial);
  }
  const route = () => paint(L.routeOf(location.hash), true);
  const cardNote = () => { const d = data(); return d ? pl(d.templates.length, 'πρότυπο', 'πρότυπα') : 'Πρότυπα'; };
  return { show, route, cardNote };
})();
