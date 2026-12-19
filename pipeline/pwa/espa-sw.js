/* «ΕΣΠΑ και επιδοτήσεις»: οι ειδοποιήσεις μέσα από τον service worker. Το make_pwa.py το προσθέτει στο τέλος του sw.js.
   - Η σελίδα στέλνει εδώ τις προτιμήσεις της (τι ακολουθεί ο χρήστης, αν άνοιξε τις ειδοποιήσεις συστήματος).
   - Όπου ο browser δίνει «περιοδικό συγχρονισμό» (Chrome και Edge, σε εγκατεστημένη εφαρμογή), ελέγχει τα δεδομένα και με
     κλειστή την εφαρμογή. Αλλού δεν τρέχει τίποτα στο παρασκήνιο: οι ειδοποιήσεις έρχονται όσο η εφαρμογή είναι ανοιχτή.
   - Το πάτημα μιας ειδοποίησης ανοίγει την εφαρμογή ή τη φέρνει μπροστά, στη λίστα ΕΣΠΑ.
   Η λογική (ESPA) είναι το ίδιο αρχείο, espa.js, που τρέχει και στη σελίδα· δεν υπάρχει δεύτερη εκδοχή της.
   Αν το espa.js λείπει για οποιονδήποτε λόγο, ο υπόλοιπος service worker (η λειτουργία χωρίς σύνδεση) δουλεύει κανονικά. */
let ESPA_OK = false;
try { importScripts("espa.js"); ESPA_OK = typeof ESPA === "object" && ESPA !== null && typeof ESPA.notes === "function"; } catch (e) { ESPA_OK = false; }

if (ESPA_OK) {
  const ESPA_CACHE = "nomothesia-espa", ESPA_KEY = "espa-prefs.json";

  const espaLoad = async () => {
    try {
      const r = await (await caches.open(ESPA_CACHE)).match(ESPA_KEY);
      return r ? ESPA.prefs(await r.json()) : null;
    } catch (e) { return null; }
  };
  const espaStore = async p => {
    try { await (await caches.open(ESPA_CACHE)).put(ESPA_KEY, new Response(JSON.stringify(p), { headers: { "content-type": "application/json" } })); } catch (e) { /* προαιρετικό */ }
  };
  // Οι προτιμήσεις από τη σελίδα. Αυτά που «είδε» και «έδειξε» μόνο προστίθενται, ώστε να μη χαθεί ό,τι έδειξε ο worker με κλειστή την εφαρμογή.
  const espaUpdate = async raw => {
    const n = ESPA.prefs(raw), o = await espaLoad();
    if (o) {
      n.shown = ESPA.prefs({ shown: o.shown.concat(n.shown) }).shown;
      n.seen = ESPA.prefs({ seen: o.seen.concat(n.seen) }).seen;
    }
    await espaStore(n);
  };
  const espaShow = n => self.registration.showNotification(n.title, { body: n.body, tag: n.tag, icon: "icons/icon-192.png", lang: "el", data: { app: "espa", url: "#espa" } });
  const espaGet = async name => {
    const ac = typeof AbortController === "function" ? new AbortController() : null;
    const timer = setTimeout(() => { if (ac) ac.abort(); }, 10000);
    try {
      const r = await fetch(ESPA.RAW + name, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: ac ? ac.signal : undefined });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const t = await r.text();
      if (t.length > 2000000) throw new Error("too large");
      return JSON.parse(t);
    } finally { clearTimeout(timer); }
  };

  // Επιστρέφει πόσες ειδοποιήσεις (από τις νέες) καταχωρήθηκαν ως εμφανισμένες.
  const espaCheck = async () => {
    const prefs = await espaLoad();
    if (!prefs || !prefs.os || ESPA.empty(prefs)) return 0;
    if (typeof Notification === "function" && Notification.permission !== "granted") return 0;
    // με την εφαρμογή ορατή τα ίδια τα δείχνει η σελίδα
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (wins.some(c => c.visibilityState === "visible")) return 0;
    let p, c = null;
    try { p = await espaGet("programs.json"); } catch (e) { return 0; }
    try { c = await espaGet("changes.json"); } catch (e) { c = null; }
    const data = ESPA.sanitize(p, c || { events: [] });
    if (!data) return 0;
    const list = ESPA.fresh(ESPA.notes(data, prefs, ESPA.athens()), prefs);
    if (!list.length) return 0;
    let done = [];
    try {
      for (const n of list.slice(0, 3)) { await espaShow({ title: `${n.head}: ${n.title}`.slice(0, 110), body: String(n.text || "").slice(0, 160), tag: n.id }); done.push(n); }
      if (list.length > 3) { await espaShow({ title: "Ειδοποιήσεις ΕΣΠΑ", body: `Και ${list.length - 3} ακόμη νέες ειδοποιήσεις στο κουδούνι.`, tag: "espa:more" }); done = list; }
    } finally {
      if (done.length) await espaStore(ESPA.markShown(prefs, done));
    }
    return done.length;
  };

  self.addEventListener("message", e => {
    const m = e.data;
    if (m && typeof m === "object" && m.type === "espa-prefs" && m.prefs && typeof m.prefs === "object") e.waitUntil(espaUpdate(m.prefs));
  });
  self.addEventListener("periodicsync", e => {
    if (e.tag === "espa-check") e.waitUntil(espaCheck().catch(() => 0));
  });
  self.addEventListener("notificationclick", e => {
    const d = e.notification && e.notification.data;
    if (!d || d.app !== "espa") return;
    e.notification.close();
    e.waitUntil((async () => {
      const scope = self.registration.scope;
      const win = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find(c => c.url.startsWith(scope));
      if (win) {
        try { await win.focus(); } catch (err) { /* δεν πειράζει */ }
        win.postMessage({ type: "espa-open" });
        return;
      }
      await self.clients.openWindow(new URL("./#espa", scope).href);
    })());
  });
}
