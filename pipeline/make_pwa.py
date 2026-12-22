#!/usr/bin/env python3
"""Turns a built site (index.html, fonts/, v3/) into an installable web app (PWA) for phones.

Usage: python3 -I make_pwa.py <site_dir> <out_dir>

- copies the site, giving every data file a content hash in its name (v3/t-D-1.<hash>.json, v3/e-D-1.<hash>.bin) so an
  installed copy never mixes data from two weekly builds, and points v3/manifest-3.json at the new names
- the search by meaning (ai/): its engine (ai/sem.mjs) is part of the page; the model and libraries are cached on first
  use in a cache named after their content, so they are downloaded again only when they change; the document
  analysis (doc/: its reader, pdf.js and the OCR) is cached the same way
- adds manifest.webmanifest, the icons, sw.js (offline cache, versioned per build) and .nojekyll
- sw.js ends with pwa/espa-sw.js, which shows the deadline reminders of the «ΕΣΠΑ» screen where the browser allows it and
  opens the list when a notification is pressed; it uses the same espa.js as the page, copied next to sw.js
- adds to index.html the install / update / "save everything for offline use" bar
Only the phone build gets this: the Windows app and the Claude page use the plain site."""
import hashlib
import json
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
site, out = sys.argv[1], sys.argv[2]
if os.path.exists(out):
    shutil.rmtree(out)
shutil.copytree(site, out)

# ---------------------------------------------------------------- content-hashed data files
v3 = os.path.join(out, "v3")
renames, sizes = {}, {}
for name in sorted(os.listdir(v3)):
    if name == "manifest-3.json" or not name.endswith((".json", ".bin")):
        continue
    p = os.path.join(v3, name)
    h = hashlib.sha256(open(p, "rb").read()).hexdigest()[:10]
    stem, ext = os.path.splitext(name)
    new = f"{stem}.{h}{ext}"
    os.rename(p, os.path.join(v3, new))
    renames["v3/" + name] = "v3/" + new
    sizes["v3/" + new] = os.path.getsize(os.path.join(v3, new))

man_path = os.path.join(v3, "manifest-3.json")
man = json.load(open(man_path, encoding="utf-8"))


def remap(x):
    if isinstance(x, str):
        return renames.get(x, x)
    if isinstance(x, list):
        return [remap(v) for v in x]
    if isinstance(x, dict):
        return {k: remap(v) for k, v in x.items()}
    return x


man = remap(man)
with open(man_path, "w", encoding="utf-8") as f:
    json.dump(man, f, ensure_ascii=False, separators=(",", ":"))
left = [k for k in renames if k in open(man_path, encoding="utf-8").read()]
assert not left, f"manifest still names old files: {left[:3]}"
sizes["v3/manifest-3.json"] = os.path.getsize(man_path)

# ---------------------------------------------------------------- icons, web app manifest
shutil.copytree(os.path.join(HERE, "pwa", "icons"), os.path.join(out, "icons"))
webman = {
    "id": "./",
    "name": "Νομοθεσία ανά επάγγελμα",
    "short_name": "Νομοθεσία",
    "description": "Αναζήτηση στους νόμους (ΦΕΚ Α΄) ανά επάγγελμα και θέμα, και χωρίς internet.",
    "lang": "el",
    "dir": "ltr",
    "start_url": "./",
    "scope": "./",
    "display": "standalone",
    "background_color": "#000000",
    "theme_color": "#000000",
    "categories": ["reference", "productivity", "education"],
    "icons": [
        {"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
        {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
        {"src": "icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
    ],
}
with open(os.path.join(out, "manifest.webmanifest"), "w", encoding="utf-8") as f:
    json.dump(webman, f, ensure_ascii=False, indent=2)
open(os.path.join(out, ".nojekyll"), "w").close()

# ---------------------------------------------------------------- service worker
catalog = man["files"]["catalog"][0][0]
links = man["links"][0]
fonts = sorted("fonts/" + n for n in os.listdir(os.path.join(out, "fonts")))
icons = sorted("icons/" + n for n in os.listdir(os.path.join(out, "icons")))
shell = ["./", "index.html", "manifest.webmanifest"] + fonts + icons + ["v3/manifest-3.json"]
all_data = sorted((u, n) for u, n in sizes.items() if u != "v3/manifest-3.json" and u.endswith(".json"))
total = sum(n for _, n in all_data)
# search by meaning: vectors (hashed, in the data cache) and the model with its libraries (their own cache)
emb = man.get("emb") or {}
sem_vectors = sorted((u, n) for u, n in sizes.items() if u.endswith(".bin"))
ai_assets = [(u, n) for u, n in emb.get("assets", []) if not u.endswith("sem.mjs")]
# document analysis: the reader, pdf.js and the OCR are cached the same way, on first use
doc = man.get("doc") or {}
if doc:
    ai_assets += [(doc["read"], os.path.getsize(os.path.join(out, doc["read"])))] + [(u, n) for u, n in doc.get("assets", [])]
if any(u.endswith("sem.mjs") for u, _ in emb.get("assets", [])):
    shell.append(next(u for u, _ in emb["assets"] if u.endswith("sem.mjs")))
ai_digest = hashlib.sha256()
for u, _ in ai_assets:
    ai_digest.update(u.encode() + b"\0" + open(os.path.join(out, u), "rb").read())
ai_cache = "nomothesia-ai-" + ai_digest.hexdigest()[:12]

# «ΕΣΠΑ»: the service worker imports the very logic the page runs (espa.js, also inlined in index.html), and ends with the
# notification part. If either is missing the build stops: an installed copy must never get a broken worker.
espa_js = os.path.join(HERE, "espa.js")
espa_sw = open(os.path.join(HERE, "pwa", "espa-sw.js"), encoding="utf-8").read()
assert os.path.isfile(espa_js) and "importScripts" in espa_sw and "notificationclick" in espa_sw, "ESPA service worker parts are missing"
shutil.copyfile(espa_js, os.path.join(out, "espa.js"))

idx_path = os.path.join(out, "index.html")
html = open(idx_path, encoding="utf-8").read()
digest = hashlib.sha256()
digest.update(html.encode("utf-8"))
digest.update(open(man_path, "rb").read())
digest.update(open(__file__, "rb").read())
digest.update(open(espa_js, "rb").read())
digest.update(espa_sw.encode("utf-8"))
version = digest.hexdigest()[:12]

SW = """/* Νομοθεσία ανά επάγγελμα: service worker, γραμμένο από το pipeline/make_pwa.py σε κάθε έκδοση. */
const SHELL_CACHE = %(shell_cache)s, DATA_CACHE = "nomothesia-data", AI_CACHE = %(ai_cache)s;
const SHELL = %(shell)s;      // the page itself: replaced as a whole with every version
const BOOT = %(boot)s;        // data the page needs to start
const FILES = %(files)s;      // every data file of this version; their names carry a content hash
const AI = %(ai)s;            // model and libraries of the search by meaning: cached on first use
const HASHED = /\\/v3\\/[^/]+\\.[0-9a-f]{10}\\.(json|bin)$/;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const s = await caches.open(SHELL_CACHE);
    await s.addAll(SHELL.map(u => new Request(u, { cache: "reload" })));
    const d = await caches.open(DATA_CACHE);
    for (const u of BOOT) if (!(await d.match(u))) await d.add(u);
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys())
      if ((k.startsWith("nomothesia-shell-") && k !== SHELL_CACHE) || (k.startsWith("nomothesia-ai-") && k !== AI_CACHE)) await caches.delete(k);
    // texts saved for offline use stay; only files that no longer belong to the data are dropped
    const keep = new Set(FILES.map(u => new URL(u, self.registration.scope).href));
    const d = await caches.open(DATA_CACHE);
    for (const req of await d.keys()) if (!keep.has(req.url.split("?")[0])) await d.delete(req);
    await self.clients.claim();
  })());
});

self.addEventListener("message", e => { if (e.data === "skip-waiting") self.skipWaiting(); });

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.endsWith("/sw.js")) return;   // PDFs, links: as usual
  e.respondWith((async () => {
    const s = await caches.open(SHELL_CACHE);
    if (req.mode === "navigate") return (await s.match("index.html")) || fetch(req);
    const d = await caches.open(DATA_CACHE);
    const hit = (await s.match(req, { ignoreSearch: true })) || (await d.match(req, { ignoreSearch: true }));
    if (hit) return hit;
    const ai = AI.some(u => url.href === new URL(u, self.registration.scope).href);
    if (ai) { const a = await caches.open(AI_CACHE), h = await a.match(req, { ignoreSearch: true }); if (h) return h; }
    const res = await fetch(req);
    if (res.status === 200 && HASHED.test(url.pathname)) e.waitUntil(d.put(req, res.clone()));
    else if (res.status === 200 && ai) { const copy = res.clone(); e.waitUntil(caches.open(AI_CACHE).then(a => a.put(req, copy))); }   // cloned now, before the page reads the body
    return res;
  })());
});
""" % {"shell_cache": json.dumps("nomothesia-shell-" + version), "shell": json.dumps(shell, ensure_ascii=False),
       "boot": json.dumps([catalog, links]), "files": json.dumps([u for u, _ in all_data + sem_vectors]),
       "ai_cache": json.dumps(ai_cache), "ai": json.dumps([u for u, _ in ai_assets])}
with open(os.path.join(out, "sw.js"), "w", encoding="utf-8") as f:
    f.write(SW + "\n" + espa_sw)   # appended after the formatting: the notification part contains % and braces of its own

# ---------------------------------------------------------------- index.html: head tags, offline line, bar
HEAD = """<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#000000">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Νομοθεσία">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
"""
OFFLINE_LINE = """<p class="src" id="pwaoff" hidden>Χωρίς internet: <span id="pwast">…</span> <button type="button" class="sg" id="pwadl" hidden>Αποθήκευση όλων στη συσκευή</button></p>"""
BAR = """<style>
.pwa{position:fixed;left:max(12px,env(safe-area-inset-left,0px));right:max(12px,env(safe-area-inset-right,0px));bottom:max(12px,env(safe-area-inset-bottom,0px));z-index:30;max-width:620px;margin:0 auto;display:flex;align-items:center;gap:10px;padding:10px 8px 10px 16px;border-radius:16px;background:var(--ink);color:var(--bg);box-shadow:0 12px 32px rgba(0,0,0,.28);font-size:15px;line-height:1.4}
.pwa p{flex:1;margin:0}
.pwa .go{flex:none;min-height:44px;padding:0 16px;border:0;border-radius:12px;background:var(--blue);color:var(--onblue);font-weight:600;white-space:nowrap}
.pwa .x{flex:none;width:40px;height:44px;border:0;background:none;color:inherit;font-size:24px;line-height:1;opacity:.72}
body.pwa-on .up{bottom:calc(max(12px,env(safe-area-inset-bottom,0px)) + 86px)}
</style>
<div class="pwa" id="pwa" role="status" aria-live="polite" hidden><p id="pwat"></p><button type="button" class="go" id="pwago"></button><button type="button" class="x" id="pwax" aria-label="Κλείσιμο">×</button></div>
<script>
(() => {
  const DATA = 'nomothesia-data', AIC = %(ai_cache)s, TEXTS = %(all)s, SEMF = %(sem)s;
  const semOn = () => { try { return localStorage.getItem('nomothesia-sem') === '1'; } catch (e) { return false; } };
  let ALL = TEXTS, TOTAL = 0;
  const plan = () => { ALL = semOn() ? TEXTS.concat(SEMF) : TEXTS; TOTAL = ALL.reduce((s, f) => s + f[1], 0); };
  plan();
  if (!('serviceWorker' in navigator) || !window.caches || window.top !== window) return;
  if (location.protocol !== 'https:' && !/^(localhost|127\\.0\\.0\\.1)$/.test(location.hostname)) return;
  const $ = id => document.getElementById(id);
  const bar = $('pwa'), txt = $('pwat'), go = $('pwago'), x = $('pwax');
  const mb = n => (n / 1048576).toLocaleString('el-GR', { maximumFractionDigits: n < 10485760 ? 1 : 0 }) + ' MB';
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
                  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let current = null, busy = false;
  function show(kind, text, label, act) {
    current = kind; txt.textContent = text;
    go.hidden = !label; go.textContent = label || ''; go.onclick = act || null;
    bar.hidden = false; document.body.classList.add('pwa-on');
  }
  function hide(remember) {
    if (remember && current) store.set('pwa-no-' + current, '1');
    bar.hidden = true; current = null; document.body.classList.remove('pwa-on');
  }
  x.onclick = () => { if (!busy) hide(true); };

  // ---- what is already on the device
  async function stored() {
    plan();
    let files = 0, bytes = 0;
    for (const [u, n] of ALL) if (await caches.match(u)) { files++; bytes += n; }
    return { files, bytes };
  }
  async function refreshLine() {
    const s = await stored();
    $('pwaoff').hidden = false;
    const all = s.files === ALL.length;
    $('pwast').textContent = all ? 'όλα τα κείμενα' + (semOn() ? ' και η αναζήτηση με νόημα' : '') + ' (' + mb(TOTAL) + ') είναι αποθηκευμένα στη συσκευή.'
      : 'αποθηκευμένα ' + mb(s.bytes) + ' από ' + mb(TOTAL) + '. Ό,τι ανοίγεις μένει στη συσκευή.';
    $('pwadl').hidden = all || busy;
    return all;
  }
  // auto: after an update, quietly fetch the texts that changed, for someone who chose to keep everything
  async function saveAll(auto) {
    if (busy) return;
    busy = true; $('pwadl').hidden = true;
    store.set('pwa-offline', '1');
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
    plan();
    const c = await caches.open(DATA), ai = await caches.open(AIC);
    let done = 0;
    const say = t => { if (auto) $('pwast').textContent = t; else show('save', t); };
    try {
      for (const [u, n] of ALL) {
        if (!(await caches.match(u))) {
          say((auto ? 'ενημέρωση των αποθηκευμένων κειμένων: ' : 'Αποθήκευση για χρήση χωρίς internet: ') + mb(done) + ' από ' + mb(TOTAL) + '…');
          await (/\\/ai\\//.test(u) ? ai : c).add(u);
        }
        done += n;
      }
      if (!auto) show('save', 'Έτοιμο: η εφαρμογή δουλεύει πλέον και χωρίς internet.', 'Εντάξει', () => hide(false));
    } catch (e) {
      if (!auto) show('save', 'Η αποθήκευση σταμάτησε (' + mb(done) + ' από ' + mb(TOTAL) + '). Δοκίμασε ξανά με σύνδεση.', 'Συνέχεια', () => { busy = false; saveAll(); });
    }
    busy = false;
    refreshLine();
  }
  $('pwadl').onclick = () => saveAll(false);

  // ---- install
  let deferred = null;
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferred = e;
    if (!current && !store.get('pwa-no-install'))
      show('install', 'Βάλε τη Νομοθεσία στο κινητό σου, σαν εφαρμογή.', 'Εγκατάσταση', async () => {
        hide(false); deferred.prompt(); try { await deferred.userChoice; } catch (e) {} deferred = null;
      });
  });
  addEventListener('appinstalled', () => { if (current === 'install') hide(false); });
  if (ios && !standalone() && !store.get('pwa-no-ios'))
    setTimeout(() => { if (!current) show('ios', 'Για να μπει στην αρχική οθόνη: πάτησε Κοινοποίηση και μετά «Προσθήκη στην οικιακή οθόνη».'); }, 1500);

  // ---- the page's «Ενημερώσεις» button: look for a new version now, and switch to it
  window.nomoPWA = {
    async check() {
      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg) reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(r, 4000))]);
      // no service worker (blocked by the browser): the page comes straight from the server, always the newest
      if (!reg) return { state: 'none' };
      store.set('pwa-upd-last', String(Date.now()));
      try { await reg.update(); }
      catch (e) { return { state: 'error', message: navigator.onLine === false ? 'δεν υπάρχει σύνδεση στο internet.' : 'δεν απάντησε ο server. Δοκίμασε ξανά σε λίγο.' }; }
      const w = reg.installing || reg.waiting;
      if (!w) return { state: 'none' };
      if (w.state !== 'installed') await new Promise(res => {
        const t = setTimeout(res, 120000);
        w.addEventListener('statechange', () => { if (w.state === 'installed' || w.state === 'redundant' || w.state === 'activated') { clearTimeout(t); res(); } });
      });
      return reg.waiting ? { state: 'ready' } : { state: 'none' };
    },
    apply() { navigator.serviceWorker.getRegistration().then(reg => { if (reg && reg.waiting) reg.waiting.postMessage('skip-waiting'); else location.reload(); }); }
  };
  window.dispatchEvent(new Event('nomopwa'));

  // ---- service worker and updates
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloading) { reloading = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    const offer = w => show('update', 'Υπάρχει νέα έκδοση με νεότερα ΦΕΚ.', 'Ενημέρωση', () => { go.disabled = true; w.postMessage('skip-waiting'); });
    // how often the app looks for newer laws by itself: the administrator's choice in the page («Αναζήτηση νέων
    // νόμων»): every day, week, month (the default) or never. A new version is offered only when a look is due.
    const EVERY = { day: 24 * 3600e3, week: 7 * 24 * 3600e3, month: 30 * 24 * 3600e3, manual: 0 };
    const every = () => { try { const e = JSON.parse(store.get('nomothesia-admin') || '{}').updEvery; return e in EVERY ? EVERY[e] : EVERY.month; } catch (e) { return EVERY.month; } };
    let allowed = false;
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller && allowed) offer(w); });
    });
    const tick = () => {
      const ev = every();
      if (!ev || Date.now() - (Number(store.get('pwa-upd-last')) || 0) < ev) return;
      store.set('pwa-upd-last', String(Date.now()));
      allowed = true;
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.update().catch(() => {});
    };
    tick();
    setInterval(tick, 3600 * 1000);
    return navigator.serviceWorker.ready;
  }).then(async () => {
    const all = await refreshLine();
    if (!all && store.get('pwa-offline') && navigator.onLine) saveAll(true);
    else if (standalone() && !all && !current && !store.get('pwa-no-offer'))
      show('offer', 'Θες να δουλεύει και χωρίς internet; Αποθήκευσε όλα τα κείμενα (' + mb(TOTAL) + ').', 'Αποθήκευση', () => { hide(false); saveAll(false); });
  }).catch(() => {});
})();
</script>
""" % {"all": json.dumps([[u, n] for u, n in all_data]), "sem": json.dumps([[u, n] for u, n in sem_vectors + ai_assets]),
       "ai_cache": json.dumps(ai_cache)}

m = re.search(r'<meta name="viewport"[^>]*>\n?', html)
assert m, "no viewport meta in index.html"
html = html[:m.end()] + HEAD + html[m.end():]
m = re.search(r'<p class="src">.*?</p>', html, re.S)
assert m, "no source note in index.html"
html = html[:m.end()] + "\n" + OFFLINE_LINE + html[m.end():]
assert html.count("</body>") == 1
html = html.replace("</body>", BAR + "</body>")
with open(idx_path, "w", encoding="utf-8") as f:
    f.write(html)
print(f"pwa ready: {out} | version {version} | {len(all_data)} data files, {total / 1048576:.0f} MB | shell {len(shell)} files")
