/* Λογική της σελίδας «ΕΣΠΑ και επιδοτήσεις»: καθαρός κώδικας, χωρίς DOM (τρέχει στη σελίδα και στο Node για τα τεστ).
   Τα δεδομένα τα φτιάχνει το espa/update.py στο GitHub Actions, δύο φορές την ημέρα. Ό,τι έρχεται από το δίκτυο θεωρείται
   ανεπίσημο μέχρι να περάσει από το sanitize(): γνωστά πεδία, περιορισμένα μεγέθη, ημερομηνίες που υπάρχουν και μόνο
   σύνδεσμοι https σε επίσημους ιστότοπους (η ίδια λίστα με το HOST_SUFFIXES του espa/core.py, τη συγκρίνει δοκιμή).
   Ημερομηνίες: κείμενο «ΕΕΕΕ-ΜΜ-ΗΗ» ή «ΕΕΕΕ-ΜΜ-ΗΗΩΩ:ΛΛ» στην ώρα της Ελλάδας· ποτέ Date για σύγκριση, ώστε το αποτέλεσμα να μη
   εξαρτάται από τη ζώνη της συσκευής. */
const ESPA = (function () {
  'use strict';

  const RAW = 'https://raw.githubusercontent.com/claudeprojectflou-stack/nomothesia/espa-data/';
  const FEED = RAW + 'feed.xml';

  const CATS = [
    { key: 'epix', label: 'Επιχειρήσεις & επενδύσεις', short: 'Επιχειρήσεις' },
    { key: 'neoi', label: 'Νέοι & νέα επιχειρηματικότητα', short: 'Νέοι' },
    { key: 'anergoi', label: 'Άνεργοι & εργασία', short: 'Άνεργοι' },
    { key: 'epidomata', label: 'Επιδόματα & παροχές', short: 'Επιδόματα' },
    { key: 'stegasi', label: 'Στέγαση & ενέργεια', short: 'Στέγαση' },
    { key: 'agrotes', label: 'Αγρότες & αλιεία', short: 'Αγρότες' },
    { key: 'foreis', label: 'Φορείς & ΟΤΑ', short: 'Φορείς' }
  ];
  // λεξικά χωρίς πρωτότυπο: το «__proto__» ή το «constructor» που έρχεται από το δίκτυο δεν είναι κλειδί
  const dict = o => Object.assign(Object.create(null), o);
  const CKEY = dict(Object.fromEntries(CATS.map(c => [c.key, c])));
  const KINDS = dict({ call: 'Πρόσκληση', program: 'Πρόγραμμα', benefit: 'Επίδομα / παροχή', news: 'Ανακοίνωση' });
  const STATUS = dict({ open: 'Ανοιχτό', soon: 'Σύντομα', rolling: 'Χωρίς λήξη στην πηγή', ongoing: 'Διαρκές', seasonal: 'Περιοδικό', closed: 'Έληξε', unknown: 'Δείτε την πρόσκληση', news: 'Ανακοίνωση'  });
  const HINTS = ['open', 'soon', 'ongoing', 'seasonal', 'closed'];
  const RANK = dict({ open: 0, soon: 1, rolling: 2, seasonal: 3, ongoing: 4, unknown: 5, closed: 6, news: 7 });
  const EV_LABEL = dict({ new: 'Νέο', ext: 'Παράταση προθεσμίας', chg: 'Άλλαξε', news: 'Ανακοίνωση' });
  // οι μόνοι ιστότοποι στους οποίους δείχνει σύνδεσμος της σελίδας (όπως στο espa/core.py)
  const HOSTS = ['gov.gr', 'espa.gr', 'opske.gr', 'antagonistikotita.gr', 'agrotikianaptixi.gr', 'epidomastegasis.gr', 'idika.gr', 'hdb.gr', 'aade.gr', 'opeka.gr', 'efka.gr'];
  const STAGES = [0, 1, 3, 7];   // πόσες ημέρες πριν τη λήξη θυμίζουμε (η πιο κοντινή που ισχύει)

  // ---------- ημερομηνίες (κείμενο, ώρα Ελλάδας)
  const pad = n => String(n).padStart(2, '0');
  const RE_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
  function validDate(s) {
    if (typeof s !== 'string' || !RE_DATE.test(s)) return false;
    const y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10), t = new Date(Date.UTC(y, m - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d || y < 2000 || y > 2100) return false;
    return s.length === 10 || (+s.slice(11, 13) <= 23 && +s.slice(14, 16) <= 59);
  }
  const startOf = s => (s.length === 10 ? s + 'T00:00' : s);
  const endOf = s => (s.length === 10 ? s + 'T23:59' : s);
  const dayNum = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000);
  const dayDiff = (a, b) => dayNum(b) - dayNum(a);   // πόσες ημέρες από την a ως τη b
  function athens(d) {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d || new Date());
    const g = t => p.find(x => x.type === t).value;
    return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`;
  }
  function dmy(s, withTime) {
    if (!validDate(s)) return '';
    const base = `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
    return withTime !== false && s.length > 10 && s.slice(11) !== '00:00' ? `${base} ${s.slice(11)}` : base;
  }
  // «2026-12-19T16:06Z» (UTC, από το update.py) → «19/12/2026 18:06» στην Ελλάδα
  function checkedText(c) {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2})?Z$/.exec(String(c || ''));
    if (!m) return '';
    const t = new Date(m[1] + 'T' + m[2] + ':00Z');
    return isNaN(t) ? '' : dmy(athens(t));
  }
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  // ---------- κατάσταση, ταξινόμηση
  function statusOf(it, now) {
    if (it.kind === 'news') return 'news';
    const o = it.opens ? startOf(it.opens) : '', c = it.closes ? endOf(it.closes) : '';
    if (o && now < o) return 'soon';
    if (c && now > c) return 'closed';
    if (c) return 'open';
    if (o) return 'rolling';                       // άνοιξε και η πηγή δεν δίνει λήξη: ίσως ισχύει ακόμη
    if (it.hint === 'open') return 'rolling';      // η πηγή τη λέει ενεργή αλλά χωρίς ημερομηνίες
    if (HINTS.includes(it.hint)) return it.hint;
    return it.kind === 'program' || it.kind === 'benefit' ? 'ongoing' : 'unknown';
  }
  function compare(a, b, now) {
    const sa = statusOf(a, now), sb = statusOf(b, now);
    if (sa !== sb) return RANK[sa] - RANK[sb];
    let ka = '', kb = '';
    if (sa === 'open') { ka = endOf(a.closes); kb = endOf(b.closes); }              // η πιο κοντινή προθεσμία πρώτη
    else if (sa === 'soon') { ka = a.opens ? startOf(a.opens) : ''; kb = b.opens ? startOf(b.opens) : ''; }
    else if (sa === 'news') { ka = b.date || ''; kb = a.date || ''; }               // η πιο πρόσφατη πρώτη
    else if (sa === 'closed') { ka = b.closes ? endOf(b.closes) : ''; kb = a.closes ? endOf(a.closes) : ''; }
    if (ka !== kb) return ka < kb ? -1 : 1;
    return a.title.localeCompare(b.title, 'el');
  }
  // η φράση δίπλα στη σήμανση: «Λήγει σε 5 ημέρες», «Ανοίγει αύριο»
  function whenText(it, now) {
    const st = statusOf(it, now), today = now.slice(0, 10);
    if (st === 'open' && it.closes) {
      const d = dayDiff(today, it.closes.slice(0, 10)), tm = it.closes.length > 10 && it.closes.slice(11) !== '23:59' ? ' στις ' + it.closes.slice(11) : '';
      if (d <= 0) return 'Λήγει σήμερα' + tm;
      if (d === 1) return 'Λήγει αύριο' + tm;
      return d <= 45 ? `Λήγει σε ${d} ημέρες` : 'Λήγει ' + dmy(it.closes, false);
    }
    if (st === 'soon' && it.opens) {
      const d = dayDiff(today, it.opens.slice(0, 10));
      if (d <= 0) return 'Ανοίγει σήμερα' + (it.opens.length > 10 ? ' στις ' + it.opens.slice(11) : '');
      if (d === 1) return 'Ανοίγει αύριο';
      return d <= 45 ? `Ανοίγει σε ${d} ημέρες` : 'Ανοίγει ' + dmy(it.opens, false);
    }
    if (st === 'rolling' && it.opens) return 'Από ' + dmy(it.opens, false);
    if (st === 'closed' && it.closes) return 'Έληξε ' + dmy(it.closes, false);
    if (st === 'news' && it.date) return dmy(it.date);
    return '';
  }
  // επείγον: λήγει σε λιγότερο από 8 ημέρες
  const urgent = (it, now) => statusOf(it, now) === 'open' && !!it.closes && dayDiff(now.slice(0, 10), it.closes.slice(0, 10)) <= 7;

  // ---------- αναζήτηση και φίλτρα
  const fold = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ς/g, 'σ');
  const FOLD = new WeakMap();
  function haystack(it) {
    let h = FOLD.get(it);
    if (h === undefined) { h = fold([it.title, it.provider, it.summary, it.who, it.aid, it.amount, (it.regions || []).join(' '), (it.cats || []).map(c => (CKEY[c] || {}).label).join(' ')].join(' ')); FOLD.set(it, h); }
    return h;
  }
  const VIEWS = dict({
    all: (it, st) => st !== 'closed',
    open: (it, st) => st === 'open' || st === 'rolling',
    soon: (it, st) => st === 'soon',
    progs: (it, st) => (it.kind === 'program' || it.kind === 'benefit') && st !== 'closed',
    news: (it, st) => st === 'news',
    closed: (it, st) => st === 'closed'
  });
  // f: { q, cat, view }, starred: Set. Το «star» (όσα ακολουθείς) δείχνει και τις ανακοινώσεις και όσα έληξαν.
  function filter(items, f, now, starred) {
    const terms = fold(f.q || '').split(/\s+/).filter(Boolean);
    const view = f.view || 'all';
    return items.filter(it => {
      if (f.cat && !it.cats.includes(f.cat)) return false;
      const st = statusOf(it, now);
      if (view === 'star') { if (!(starred && starred.has(it.id))) return false; }
      else if (!(VIEWS[view] || VIEWS.all)(it, st)) return false;
      if (terms.length) { const h = haystack(it); for (const t of terms) if (!h.includes(t)) return false; }
      return true;
    }).sort((a, b) => compare(a, b, now));
  }
  function counts(items, f, now, starred) {
    const out = {};
    for (const v of ['all', 'open', 'soon', 'progs', 'news', 'closed', 'star']) out[v] = filter(items, { q: f.q, cat: f.cat, view: v }, now, starred).length;
    return out;
  }
  // πόσα στοιχεία έχει κάθε κατηγορία (για τα κουμπιά), με ό,τι ισχύει τώρα (όχι έληξε, όχι ανακοινώσεις)
  function catCounts(items, now) {
    const out = { '': 0 };
    for (const c of CATS) out[c.key] = 0;
    for (const it of items) {
      const st = statusOf(it, now);
      if (st === 'closed' || st === 'news') continue;
      out['']++;
      for (const c of it.cats) if (out[c] !== undefined) out[c]++;
    }
    return out;
  }
  // η περίληψη για την κάρτα του επιλογέα: «12 ανοιχτά · 3 σύντομα»
  function summary(items, now) {
    let open = 0, soon = 0;
    for (const it of items) { const st = statusOf(it, now); if (st === 'open') open++; else if (st === 'soon') soon++; }
    return { open, soon };
  }

  // ---------- μορφή
  function eur(n) {
    if (typeof n !== 'number' || !isFinite(n) || n <= 0) return '';
    if (n >= 1e6) return `${(n / 1e6).toLocaleString('el-GR', { maximumFractionDigits: 1 })} εκ. €`;
    return `${Math.round(n).toLocaleString('el-GR')} €`;
  }
  const lawLabel = l => `ν. ${l.no}/${l.y}`;

  // ---------- έλεγχος συνδέσμων και δεδομένων από το δίκτυο
  function safeUrl(u) {
    if (typeof u !== 'string' || u.length > 600) return '';
    let p;
    try { p = new URL(u); } catch (e) { return ''; }
    if (p.protocol !== 'https:' || p.username || p.password || (p.port && p.port !== '443')) return '';
    const h = p.hostname.toLowerCase().replace(/\.$/, '');
    if (!/^[a-z0-9.-]+$/.test(h) || !HOSTS.some(s => h === s || h.endsWith('.' + s))) return '';
    return p.href;
  }
  const BAD = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
  const text = (v, n) => (typeof v === 'string' ? v.replace(BAD, '').replace(/\s+/g, ' ').trim().slice(0, n) : '');
  const ID = /^[a-z0-9][a-z0-9\-_.]{1,70}$/;
  const EVID = /^[a-z]{2,6}:[A-Za-z0-9\-_.:]{1,140}$/;
  const links = (v, max) => (Array.isArray(v) ? v : []).map(x => {
    const u = x && typeof x === 'object' ? safeUrl(x.u) : '', t = x && typeof x === 'object' ? text(x.t, 140) : '';
    return u && t ? { t, u } : null;
  }).filter(Boolean).slice(0, max);

  function item(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !ID.test(raw.id)) return null;
    const url = safeUrl(raw.url), title = text(raw.title, 240);
    if (!url || !title || !KINDS[raw.kind]) return null;
    const it = { id: raw.id, title, kind: raw.kind, url, cats: [], provider: text(raw.provider, 120), summary: text(raw.summary, 400) };
    it.cats = [...new Set((Array.isArray(raw.cats) ? raw.cats : []).filter(c => CKEY[c]))].slice(0, 3);
    if (!it.cats.length) it.cats = ['epix'];
    for (const [k, n] of [['who', 700], ['aid', 120], ['amount', 160], ['note', 300], ['source', 30], ['origin', 12]]) { const v = text(raw[k], n); if (v) it[k] = v; }
    for (const k of ['opens', 'closes', 'date', 'first_seen', 'last_changed', 'verified']) if (validDate(raw[k])) it[k] = raw[k];
    if (it.opens && it.closes && endOf(it.closes) < startOf(it.opens)) { delete it.opens; delete it.closes; it.note = it.note || 'Οι ημερομηνίες στην πηγή δεν συμφωνούν. Δείτε τις στην ίδια την πρόσκληση.'; }
    if (typeof raw.budget === 'number' && isFinite(raw.budget) && raw.budget > 0 && raw.budget < 1e12) it.budget = raw.budget;
    if (HINTS.includes(raw.hint)) it.hint = raw.hint;
    const regions = (Array.isArray(raw.regions) ? raw.regions : []).map(r => text(r, 60)).filter(Boolean).slice(0, 8);
    if (regions.length) it.regions = regions;
    const docs = links(raw.docs, 5), more = links(raw.more, 4);
    if (docs.length) it.docs = docs;
    if (more.length) it.more = more;
    const law = (Array.isArray(raw.law) ? raw.law : []).filter(l => l && Number.isInteger(l.no) && Number.isInteger(l.y) && l.no >= 100 && l.no <= 9999 && l.y >= 1990 && l.y <= 2035).map(l => ({ no: l.no, y: l.y })).slice(0, 4);
    if (law.length) it.law = law;
    return it;
  }
  function event(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !EVID.test(raw.id) || !EV_LABEL[raw.t] || !validDate(raw.ts) || typeof raw.item !== 'string' || !ID.test(raw.item)) return null;
    const url = safeUrl(raw.url), title = text(raw.title, 240);
    if (!url || !title) return null;
    return { id: raw.id, t: raw.t, ts: raw.ts, item: raw.item, title, url, d: text(raw.d, 200), kind: KINDS[raw.kind] ? raw.kind : 'call', cats: [...new Set((Array.isArray(raw.cats) ? raw.cats : []).filter(c => CKEY[c]))].slice(0, 3) };
  }
  // programs: το programs.json, changes: το changes.json (ή null). Επιστρέφει null αν το programs δεν είναι αποδεκτό.
  function sanitize(programs, changes) {
    if (!programs || typeof programs !== 'object' || programs.v !== 1 || !Array.isArray(programs.items)) return null;
    const seen = new Set(), items = [];
    for (const r of programs.items.slice(0, 600)) { const it = item(r); if (it && !seen.has(it.id)) { seen.add(it.id); items.push(it); } }
    if (!items.length) return null;
    const ev = [], eseen = new Set();
    for (const r of (changes && Array.isArray(changes.events) ? changes.events : []).slice(0, 400)) { const e = event(r); if (e && !eseen.has(e.id)) { eseen.add(e.id); ev.push(e); } }
    const sources = (Array.isArray(programs.sources) ? programs.sources : []).filter(s => s && typeof s === 'object').slice(0, 20)
      .map(s => ({ id: text(s.id, 30), name: text(s.name, 120), ok: s.ok === true, items: Number.isInteger(s.items) ? s.items : 0 }));
    const checked = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z$/.test(programs.checked || '') ? programs.checked : '';
    return { checked, items, events: ev, sources };
  }
  // από δύο εκδόσεις των δεδομένων κρατάμε τη νεότερη
  const newer = (a, b) => (!a ? b : !b ? a : (b.checked || '') >= (a.checked || '') ? b : a);
  const stale = (data, now) => { const c = data && data.checked ? data.checked.slice(0, 10) : ''; return !c || dayDiff(c, now.slice(0, 10)) > 4; };

  // ---------- προτιμήσεις (τι ακολουθεί ο χρήστης και τι έχει δει)
  const uniq = a => [...new Set(a)];
  function prefs(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      v: 1,
      cats: uniq((Array.isArray(r.cats) ? r.cats : []).filter(c => CKEY[c])),
      starred: uniq((Array.isArray(r.starred) ? r.starred : []).filter(i => typeof i === 'string' && ID.test(i))).slice(-200),
      seen: uniq((Array.isArray(r.seen) ? r.seen : []).filter(i => typeof i === 'string' && i.length <= 200)).slice(-800),
      shown: uniq((Array.isArray(r.shown) ? r.shown : []).filter(i => typeof i === 'string' && i.length <= 200)).slice(-800),
      os: r.os === true
    };
  }
  const empty = p => !p.cats.length && !p.starred.length;
  // Όταν ακολουθείς κάτι νέο, ό,τι έγινε ήδη δεν είναι «νέο» για σένα: τα παλιά γεγονότα του μπαίνουν στα «είδα».
  function follow(p, data, what) {
    const q = prefs(p), ids = new Set();
    if (what.cat && CKEY[what.cat] && !q.cats.includes(what.cat)) { q.cats.push(what.cat); for (const e of data.events) if (e.cats.includes(what.cat)) ids.add(e.id); }
    if (what.star && ID.test(what.star) && !q.starred.includes(what.star)) { q.starred.push(what.star); for (const e of data.events) if (e.item === what.star) ids.add(e.id); }
    q.seen = uniq(q.seen.concat([...ids])).slice(-800);
    return q;
  }
  function unfollow(p, what) {
    const q = prefs(p);
    if (what.cat) q.cats = q.cats.filter(c => c !== what.cat);
    if (what.star) q.starred = q.starred.filter(i => i !== what.star);
    return q;
  }
  function markSeen(p, list) { const q = prefs(p); q.seen = uniq(q.seen.concat(list.map(n => n.id))).slice(-800); return q; }
  function markShown(p, list) { const q = prefs(p); q.shown = uniq(q.shown.concat(list.map(n => n.id))).slice(-800); return q; }

  // ---------- ειδοποιήσεις: υπενθυμίσεις προθεσμιών και γεγονότα από το changes.json
  function stageOf(d) { for (const s of STAGES) if (d <= s) return s; return null; }
  const mine = (p, it) => p.starred.includes(it.id) || it.cats.some(c => p.cats.includes(c));
  function reminders(items, p, now) {
    const today = now.slice(0, 10), out = [];
    for (const it of items) {
      if (it.kind === 'news' || !mine(p, it)) continue;
      const st = statusOf(it, now);
      if (st === 'open' && it.closes) {
        const d = dayDiff(today, it.closes.slice(0, 10)), stage = stageOf(d);
        if (stage == null) continue;
        out.push({ id: `rem:${it.id}:${it.closes}:${stage}`, type: 'remind', item: it.id, title: it.title, head: whenText(it, now), text: it.provider, url: it.url, d, ts: now.slice(0, 10) });
      } else if (st === 'soon' && it.opens) {
        const d = dayDiff(today, it.opens.slice(0, 10));
        if (d <= 1) out.push({ id: `opn:${it.id}:${it.opens}:${Math.max(d, 0)}`, type: 'opens', item: it.id, title: it.title, head: whenText(it, now), text: it.provider, url: it.url, d: Math.max(d, 0), ts: now.slice(0, 10) });
      }
    }
    return out.sort((a, b) => a.d - b.d || a.title.localeCompare(b.title, 'el'));
  }
  function notes(data, p, now) {
    if (empty(p)) return [];
    const byId = new Map(data.items.map(i => [i.id, i])), out = reminders(data.items, p, now), ev = [];
    for (const e of data.events) {
      const it = byId.get(e.item);
      if (!it || !mine(p, it) || statusOf(it, now) === 'closed' && e.t !== 'news') continue;
      ev.push({ id: e.id, type: e.t, item: e.item, title: e.title, head: EV_LABEL[e.t], text: e.d, url: e.url, d: 0, ts: e.ts });
    }
    ev.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : a.id < b.id ? -1 : 1));
    return out.concat(ev);
  }
  const unseen = (list, p) => list.filter(n => !p.seen.includes(n.id));
  // όσα δεν έχουν δείξει ακόμη ειδοποίηση συστήματος
  const fresh = (list, p) => list.filter(n => !p.seen.includes(n.id) && !p.shown.includes(n.id));

  // ---------- υπενθύμιση στο ημερολόγιο (.ics): ειδοποιεί η εφαρμογή ημερολογίου της συσκευής, ακόμη κι αν η εφαρμογή είναι κλειστή
  const icsText = s => String(s == null ? '' : s).replace(BAD, ' ').replace(/\r?\n/g, ' ').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,');
  const icsLines = a => a.map(icsText).join('\\n');   // η αλλαγή γραμμής μέσα σε τιμή γράφεται «\n»
  function foldLine(line) {
    const enc = new TextEncoder(), out = [];
    let cur = '', n = 0;
    for (const ch of line) {
      const b = enc.encode(ch).length;
      if (n + b > 73) { out.push(cur); cur = ' ' + ch; n = 1 + b; } else { cur += ch; n += b; }
    }
    out.push(cur);
    return out.join('\r\n');
  }
  const compact = s => s.slice(0, 10).replace(/-/g, '');
  function nextDay(s) { const t = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) + 86400000); return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}`; }
  // Επιστρέφει το κείμενο του .ics ή '' αν δεν υπάρχει ημερομηνία που να αξίζει υπενθύμιση.
  function ics(it, now, stamp) {
    const today = now.slice(0, 10), ev = [];
    const desc = () => icsLines([it.provider, it.summary, 'Επίσημη σελίδα: ' + it.url, 'Οι πληροφορίες είναι ενδεικτικές: επιβεβαίωσε ημερομηνίες και όρους στην επίσημη πρόσκληση.'].filter(Boolean));
    const one = (kind, date, label, alarms) => {
      const L = ['BEGIN:VEVENT', `UID:espa-${it.id}-${kind}@nomothesia`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${compact(date)}`, `DTEND;VALUE=DATE:${nextDay(date)}`,
        `SUMMARY:${icsText(label + ': ' + it.title)}`, `DESCRIPTION:${desc()}`, 'URL:' + it.url, 'TRANSP:TRANSPARENT'];
      for (const [trig, what] of alarms) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:' + trig, `DESCRIPTION:${icsText(what + ': ' + it.title)}`, 'END:VALARM');
      L.push('END:VEVENT');
      return L;
    };
    if (it.opens && it.opens.slice(0, 10) >= today && statusOf(it, now) === 'soon') ev.push(...one('opens', it.opens, 'Ανοίγει η πρόσκληση', [['-P1D', 'Αύριο ανοίγει η πρόσκληση'], ['PT8H', 'Σήμερα ανοίγει η πρόσκληση']]));
    if (it.closes && it.closes.slice(0, 10) >= today) ev.push(...one('closes', it.closes, 'Λήγει η προθεσμία', [['-P7D', 'Σε 7 ημέρες λήγει η προθεσμία'], ['-P1D', 'Αύριο λήγει η προθεσμία'], ['PT8H', 'Σήμερα λήγει η προθεσμία']]));
    if (!ev.length) return '';
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nomothesia//ESPA//EL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...ev, 'END:VCALENDAR'].map(foldLine).join('\r\n') + '\r\n';
  }

  return { RAW, FEED, CATS, CKEY, KINDS, STATUS, EV_LABEL, HOSTS, STAGES, validDate, athens, dmy, checkedText, dayDiff, plural, statusOf, compare, whenText, urgent, fold, filter, counts, catCounts, summary, eur, lawLabel, safeUrl, sanitize, newer, stale, prefs, empty, follow, unfollow, markSeen, markShown, reminders, notes, unseen, fresh, ics };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ESPA;
