/* Δοκιμές του κομματιού των ειδοποιήσεων μέσα στον service worker (pipeline/pwa/espa-sw.js).
   Τρέχουν με:  node pipeline/espa_sw.test.js [sw.js από build]
   Ο worker τρέχει σε απομονωμένο περιβάλλον με ψεύτικο ρολόι, ψεύτικη μνήμη (caches), ψεύτικο δίκτυο και ψεύτικα παράθυρα.
   Με όρισμα το sw.js που έβγαλε το make_pwa.py, ελέγχεται και ο πλήρης worker (να φορτώνει, να έχει όλους τους χειριστές). */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ESPA_SRC = fs.readFileSync(path.join(__dirname, 'espa.js'), 'utf8');
const SW_SRC = fs.readFileSync(path.join(__dirname, 'pwa', 'espa-sw.js'), 'utf8');
const E = require('./espa.js');

let fails = 0, n = 0;
const fail = m => { fails++; console.log('  ✗ ' + m); };
const ok = (c, m) => { n++; if (!c) fail(m); };
const eq = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: βγήκε ${JSON.stringify(a)}, περίμενα ${JSON.stringify(b)}`); };
const group = t => console.log('• ' + t);

const SCOPE = 'https://claudeprojectflou-stack.github.io/nomothesia/';
const T0 = Date.parse('2026-12-19T12:00:00Z');   // 14:00 στην Ελλάδα
const day = k => new Date(Date.UTC(2026, 11, 19 + k)).toISOString().slice(0, 10);

// ---------- ο ψεύτικος κόσμος του worker
function world(opts) {
  opts = opts || {};
  const w = { handlers: {}, shown: [], opened: [], fetched: [], clock: T0, windows: opts.windows || [], routes: opts.routes || {}, mem: new Map(), espaMissing: !!opts.espaMissing, imported: [] };
  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(w.clock); }
    static now() { return w.clock; }
  }
  const caches = {
    open: async name => {
      if (!w.mem.has(name)) w.mem.set(name, new Map());
      const m = w.mem.get(name);
      return {
        match: async k => (m.has(k) ? new Response(m.get(k)) : undefined),
        put: async (k, r) => { m.set(k, await r.text()); }
      };
    }
  };
  function Notification() {}
  Notification.permission = opts.perm || 'granted';
  const reg = {
    scope: SCOPE,
    showNotification: async (title, o) => { if (w.failShowAt != null && w.shown.length === w.failShowAt) throw new Error('showNotification'); w.shown.push({ title, o }); }
  };
  const self = {
    location: { origin: 'https://claudeprojectflou-stack.github.io' },
    registration: reg,
    clients: { matchAll: async () => w.windows, openWindow: async u => { w.opened.push(u); }, claim: async () => {} },
    addEventListener: (t, f) => { (w.handlers[t] = w.handlers[t] || []).push(f); },
    skipWaiting: () => {}
  };
  const fakeFetch = async (url, o) => {
    w.fetched.push(String(url));
    const r = w.routes[url];
    if (!r) throw new Error('offline');
    if (r instanceof Error) throw r;
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status || 200 });
  };
  const ctx = vm.createContext({ self, caches, Notification, Response, URL, setTimeout, clearTimeout, AbortController, TextEncoder, fetch: fakeFetch, Date: FakeDate, console });
  ctx.importScripts = name => {
    w.imported.push(name);
    if (w.espaMissing) throw new Error('NetworkError: ' + name);
    vm.runInContext(ESPA_SRC, ctx, { filename: 'espa.js' });
  };
  w.ctx = ctx; w.self = self; w.Notification = Notification;
  w.load = (src, file) => vm.runInContext(src, ctx, { filename: file || 'espa-sw.js' });
  return w;
}
async function fire(w, type, ev) {
  const pending = [];
  const e = Object.assign({ waitUntil: p => pending.push(Promise.resolve(p)) }, ev);
  for (const h of w.handlers[type] || []) h(e);
  await Promise.all(pending);
  return e;
}
const saved = async w => { const t = w.mem.get('nomothesia-espa') && w.mem.get('nomothesia-espa').get('espa-prefs.json'); return t ? JSON.parse(t) : null; };
const RAW = E.RAW;
const prog = items => ({ v: 1, checked: '2026-12-19T11:00Z', items, sources: [] });
const call = (id, o) => Object.assign({ id, title: 'Πρόσκληση ' + id, kind: 'call', url: 'https://opske.gr/el/call/' + id, cats: ['epix'], provider: 'ΟΠΣΚΕ', opens: day(-10), closes: day(3) }, o);
const ev = (id, item, o) => Object.assign({ id, t: 'new', ts: day(0), item, title: 'Νέα πρόσκληση ' + item, url: 'https://opske.gr/el/call/' + item, d: 'Περιγραφή', kind: 'call', cats: ['epix'] }, o);
const data = (items, events) => ({ [RAW + 'programs.json']: { body: prog(items) }, [RAW + 'changes.json']: { body: { v: 1, events: events || [] } } });
const prefsMsg = o => ({ data: { type: 'espa-prefs', prefs: Object.assign({ v: 1, cats: ['epix'], starred: [], seen: [], shown: [], os: true }, o || {}) } });
const boot = o => { const w = world(o); w.load(SW_SRC); return w; };

(async () => {
  group('φόρτωση');
  {
    const w = boot();
    eq(w.imported, ['espa.js'], 'φορτώνει το ίδιο espa.js με τη σελίδα');
    for (const t of ['message', 'periodicsync', 'notificationclick']) ok((w.handlers[t] || []).length === 1, 'χειριστής ' + t);
    const none = boot({ espaMissing: true });
    eq(Object.keys(none.handlers), [], 'χωρίς το espa.js δεν γράφονται χειριστές και δεν γίνεται σφάλμα');
  }

  group('προτιμήσεις από τη σελίδα');
  {
    const w = boot();
    await fire(w, 'message', { data: 'skip-waiting' });
    await fire(w, 'message', { data: null });
    await fire(w, 'message', { data: { type: 'άλλο', prefs: {} } });
    await fire(w, 'message', { data: { type: 'espa-prefs' } });
    await fire(w, 'message', { data: { type: 'espa-prefs', prefs: 'x' } });
    eq(await saved(w), null, 'ξένα μηνύματα δεν γράφουν τίποτα');
    await fire(w, 'message', prefsMsg({ cats: ['epix', 'κάτι-άλλο', '__proto__'], starred: ['a-b', '<script>'], seen: ['s1', 5], shown: ['h1'], os: 'ναι' }));
    const p = await saved(w);
    eq(p.cats, ['epix'], 'άγνωστες κατηγορίες φεύγουν');
    eq(p.starred, ['a-b'], 'άκυρα id φεύγουν');
    eq(p.seen, ['s1'], 'μόνο κείμενα στα «είδα»');
    eq(p.os, false, 'το os είναι μόνο true όταν είναι true');
    await fire(w, 'message', prefsMsg({ cats: ['epix'], seen: ['s2'], shown: ['h2'], os: true }));
    const q = await saved(w);
    eq(q.shown, ['h1', 'h2'], 'αυτά που έδειξε ο worker δεν χάνονται');
    eq(q.seen, ['s1', 's2'], 'τα «είδα» μόνο προστίθενται');
    eq(q.os, true, 'το os το ορίζει η τελευταία προτίμηση της σελίδας');
    await fire(w, 'message', prefsMsg({ cats: [], os: false }));
    const r = await saved(w);
    eq([r.cats, r.os], [[], false], 'όταν ο χρήστης κλείσει τις ειδοποιήσεις ή δεν ακολουθεί τίποτα, το αποτυπώνει');
  }

  group('πότε δεν γίνεται τίποτα');
  {
    const base = { routes: data([call('a-1')]) };
    let w = boot(base);
    await fire(w, 'periodicsync', { tag: 'άλλο' });
    eq([w.fetched.length, w.shown.length], [0, 0], 'άλλο tag');
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq([w.fetched.length, w.shown.length], [0, 0], 'χωρίς αποθηκευμένες προτιμήσεις δεν υπάρχει δίκτυο ούτε ειδοποίηση');
    await fire(w, 'message', prefsMsg({ os: false }));
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq([w.fetched.length, w.shown.length], [0, 0], 'ειδοποιήσεις συστήματος κλειστές');
    await fire(w, 'message', prefsMsg({ cats: [], starred: [], os: true }));
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq([w.fetched.length, w.shown.length], [0, 0], 'δεν ακολουθεί τίποτα');
    w = boot(Object.assign({ perm: 'denied' }, base));
    await fire(w, 'message', prefsMsg());
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq([w.fetched.length, w.shown.length], [0, 0], 'χωρίς άδεια του browser');
    w = boot(Object.assign({ windows: [{ url: SCOPE, visibilityState: 'visible' }] }, base));
    await fire(w, 'message', prefsMsg());
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq([w.fetched.length, w.shown.length], [0, 0], 'με ορατή την εφαρμογή τα δείχνει η ίδια η σελίδα');
    w = boot(Object.assign({ windows: [{ url: SCOPE, visibilityState: 'hidden' }] }, base));
    await fire(w, 'message', prefsMsg());
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq(w.shown.length, 1, 'με κρυμμένη καρτέλα ειδοποιεί');
  }

  group('ειδοποίηση για προθεσμία και για νέα γεγονότα');
  {
    const w = boot({ routes: data(
      [call('a-1', { title: 'Επιδότηση ψηφιακού μετασχηματισμού' }), call('a-2', { closes: day(30) }), call('b-1', { cats: ['neoi'], closes: day(1) }), call('c-1', { closes: day(-2) })],
      [ev('new:a-2', 'a-2'), ev('new:b-1', 'b-1', { cats: ['neoi'] }), ev('ext:c-1', 'c-1', { t: 'ext' })]) });
    await fire(w, 'message', prefsMsg());
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq(w.fetched, [RAW + 'programs.json', RAW + 'changes.json'], 'διαβάζει τα δύο αρχεία από το κλάδο δεδομένων');
    const tags = w.shown.map(x => x.o.tag).sort();
    eq(tags, [`rem:a-1:${day(3)}:3`, 'new:a-2'].sort(), 'μία υπενθύμιση για ό,τι λήγει σε 3 ημέρες και μία για το νέο της κατηγορίας που ακολουθεί');
    const rem = w.shown.find(x => x.o.tag.startsWith('rem:'));
    eq(rem.title, 'Λήγει σε 3 ημέρες: Επιδότηση ψηφιακού μετασχηματισμού', 'τίτλος υπενθύμισης');
    ok(rem.o.data && rem.o.data.app === 'espa' && rem.o.data.url === '#espa', 'η ειδοποίηση ξέρει ότι ανοίγει το ΕΣΠΑ');
    eq([rem.o.icon, rem.o.lang], ['icons/icon-192.png', 'el'], 'εικονίδιο και γλώσσα');
    const p = await saved(w);
    eq(p.shown.slice().sort(), tags, 'ό,τι έδειξε καταχωρείται');
    w.shown.length = 0;
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq(w.shown.length, 0, 'τη δεύτερη φορά δεν ξαναδείχνει τα ίδια');
    // την επόμενη μέρα η προθεσμία είναι πιο κοντά: νέο στάδιο, νέα υπενθύμιση
    w.clock = T0 + 2 * 86400000;
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq(w.shown.map(x => x.o.tag), [`rem:a-1:${day(3)}:1`], 'στάδιο «αύριο»');
    // καινούριο γεγονός στο changes.json
    w.routes = data([call('a-1'), call('a-2', { closes: day(30) })], [ev('new:a-2', 'a-2'), ev('ext:a-2', 'a-2', { t: 'ext', d: 'Νέα προθεσμία' })]);
    w.shown.length = 0;
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq(w.shown.map(x => x.o.tag), ['ext:a-2'], 'μόνο το καινούριο');
    eq(w.shown[0].title, 'Παράταση προθεσμίας: Νέα πρόσκληση a-2', 'τίτλος γεγονότος');
  }

  group('πολλές μαζί και ειδοποίηση που αποτυγχάνει');
  {
    const items = [1, 2, 3, 4, 5].map(i => call('m-' + i, { closes: day(1) }));
    const w = boot({ routes: data(items) });
    await fire(w, 'message', prefsMsg());
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq(w.shown.length, 4, 'τρεις και μία περίληψη');
    eq(w.shown[3].o.tag, 'espa:more', 'περίληψη');
    eq(w.shown[3].o.body, 'Και 2 ακόμη νέες ειδοποιήσεις στο κουδούνι.', 'κείμενο περίληψης');
    eq((await saved(w)).shown.length, 5, 'όλες καταχωρούνται, ώστε να μην επιστρέψουν');
    const f = boot({ routes: data(items) });
    f.failShowAt = 1;
    await fire(f, 'message', prefsMsg());
    await fire(f, 'periodicsync', { tag: 'espa-check' });
    eq(f.shown.length, 1, 'η δεύτερη ειδοποίηση απέτυχε');
    eq((await saved(f)).shown.length, 1, 'καταχωρείται μόνο ό,τι πράγματι εμφανίστηκε');
  }

  group('το δίκτυο και τα δεδομένα δεν είναι πάντα καλά');
  {
    const cases = [
      ['χωρίς σύνδεση', {}],
      ['σφάλμα HTTP', { [RAW + 'programs.json']: { status: 500, body: 'x' } }],
      ['όχι JSON', { [RAW + 'programs.json']: { body: 'δεν είναι json' } }],
      ['άλλη έκδοση', { [RAW + 'programs.json']: { body: { v: 2, items: [call('a-1')] } } }],
      ['χωρίς στοιχεία', { [RAW + 'programs.json']: { body: prog([]) } }],
      ['πολύ μεγάλο (σωστό JSON, αλλά πάνω από 2 MB)', { [RAW + 'programs.json']: { body: JSON.stringify(prog([call('a-1')])).slice(0, -1) + ',"pad":"' + 'x'.repeat(2000100) + '"}' } }]
    ];
    for (const [name, routes] of cases) {
      const w = boot({ routes });
      await fire(w, 'message', prefsMsg());
      let threw = false;
      try { await fire(w, 'periodicsync', { tag: 'espa-check' }); } catch (e) { threw = true; }
      ok(!threw && w.shown.length === 0, name + ': καμία ειδοποίηση και κανένα σφάλμα προς τον browser');
    }
    // το changes.json λείπει: οι υπενθυμίσεις προθεσμιών δουλεύουν παρ' όλα αυτά
    const w = boot({ routes: { [RAW + 'programs.json']: { body: prog([call('a-1')]) } } });
    await fire(w, 'message', prefsMsg());
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq(w.shown.map(x => x.o.tag), [`rem:a-1:${day(3)}:3`], 'χωρίς το changes.json μένουν οι υπενθυμίσεις');
  }

  group('κακόβουλα δεδομένα');
  {
    const bad = [
      call('evil-1', { url: 'javascript:alert(1)', title: 'Κακό' }),
      call('evil-2', { url: 'https://evil.example.com/x', title: 'Ξένος κόμβος' }),
      call('evil-3', { url: 'http://opske.gr/x', title: 'Χωρίς https' }),
      call('ok-1', { title: 'Τίτλος\u0000με\u202eελεγκτικούς   χαρακτήρες ' + 'α'.repeat(500) })
    ];
    const w = boot({ routes: data(bad) });
    await fire(w, 'message', prefsMsg());
    await fire(w, 'periodicsync', { tag: 'espa-check' });
    eq(w.shown.map(x => x.o.tag), [`rem:ok-1:${day(3)}:3`], 'μόνο η έγκυρη εγγραφή ειδοποιεί');
    const t = w.shown[0].title;
    ok(t.length <= 110 && !/[\u0000-\u001f\u202a-\u202e]/.test(t), 'τίτλος καθαρός και κομμένος: ' + t.length);
  }

  group('πάτημα ειδοποίησης');
  {
    const note = d => { const x = { data: d, closed: 0, close() { x.closed++; } }; return x; };
    let w = boot();
    let nt = note({ app: 'άλλη' });
    await fire(w, 'notificationclick', { notification: nt });
    eq([nt.closed, w.opened.length], [0, 0], 'ξένη ειδοποίηση: δεν πειράζουμε');
    await fire(w, 'notificationclick', { notification: note(null) });
    await fire(w, 'notificationclick', {});
    nt = note({ app: 'espa', url: '#espa' });
    await fire(w, 'notificationclick', { notification: nt });
    eq([nt.closed, w.opened], [1, [SCOPE + '#espa']], 'χωρίς ανοιχτό παράθυρο: ανοίγει την εφαρμογή στη λίστα ΕΣΠΑ');
    const win = { url: SCOPE + '#nomos', focused: 0, msgs: [], focus() { this.focused++; return Promise.resolve(this); }, postMessage(m) { this.msgs.push(m); } };
    const other = { url: 'https://claudeprojectflou-stack.github.io/ΑΛΛΟ/', focused: 0, msgs: [], focus() { this.focused++; return Promise.resolve(this); }, postMessage(m) { this.msgs.push(m); } };
    w = boot({ windows: [other, win] });
    nt = note({ app: 'espa', url: '#espa' });
    await fire(w, 'notificationclick', { notification: nt });
    eq([w.opened.length, win.focused, win.msgs, other.focused, other.msgs], [0, 1, [{ type: 'espa-open' }], 0, []], 'με ανοιχτό παράθυρο της εφαρμογής: το φέρνει μπροστά και του λέει να δείξει τη λίστα· ξένα παράθυρα όχι');
    const stubborn = { url: SCOPE, msgs: [], focus() { return Promise.reject(new Error('refused')); }, postMessage(m) { this.msgs.push(m); } };
    w = boot({ windows: [stubborn] });
    await fire(w, 'notificationclick', { notification: note({ app: 'espa' }) });
    eq(stubborn.msgs, [{ type: 'espa-open' }], 'ακόμη κι αν ο browser αρνηθεί το focus, το μήνυμα φτάνει');
  }

  const built = process.argv[2];
  if (built) {
    group('ο πλήρης worker από το build: ' + built);
    const src = fs.readFileSync(built, 'utf8');
    const w = world();
    w.load(src, 'sw.js');
    for (const t of ['install', 'activate', 'fetch', 'message', 'periodicsync', 'notificationclick']) ok((w.handlers[t] || []).length >= 1, 'χειριστής ' + t);
    eq(w.handlers.message.length, 2, 'δύο χειριστές μηνυμάτων: skip-waiting και προτιμήσεις ΕΣΠΑ');
    eq(w.imported, ['espa.js'], 'εισάγει μόνο το espa.js');
    ok(fs.existsSync(path.join(path.dirname(built), 'espa.js')), 'το espa.js βρίσκεται δίπλα στον worker');
    ok(fs.readFileSync(path.join(path.dirname(built), 'espa.js'), 'utf8') === ESPA_SRC, 'και είναι το ίδιο αρχείο με της σελίδας');
  }

  console.log(fails ? `\n${fails} αποτυχίες από ${n} ελέγχους` : `\nΟλα καλά: ${n} έλεγχοι`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('Σφάλμα δοκιμής: ' + (e && e.stack || e)); process.exit(2); });
