'use strict';
// Νομοθεσία ανά επάγγελμα: the search page and all its data run from inside the app, without internet.
// The page is served over an app:// scheme because fetch() cannot read file:// URLs.
// Only the AI answers go online, straight to the Claude API with the user's own key, and the voice model
// is downloaded once, the first time the microphone is used.
const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, session, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, 'app');
const HOME = 'app://nomothesia/index.html';
const isWeb = url => /^https?:\/\//i.test(url);
// module scripts and WebAssembly are only accepted with the right type
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.bin': 'application/octet-stream', '.woff2': 'font/woff2' };

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }
]);

// The portable edition (Nomothesia-Portable-….exe) runs without being installed: its launcher unpacks the app to a
// temporary folder and says where the .exe itself is. Accounts, settings, saved PDFs and the voice model then live next
// to it, in «Nomothesia-Data», so they travel with a USB stick. On a read-only disk the usual folder of the user is used.
const PORTABLE = app.isPackaged && process.env.PORTABLE_EXECUTABLE_DIR ? process.env.PORTABLE_EXECUTABLE_DIR : '';
if (PORTABLE) {
  const dir = path.join(PORTABLE, 'Nomothesia-Data');
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.write-test');
    fs.writeFileSync(probe, '');
    fs.rmSync(probe);
    app.setPath('userData', dir);   // before the lock and before anything is read
  } catch (e) { /* not writable */ }
}
if (!app.requestSingleInstanceLock()) app.quit();
// the document self-test (below) asks for the camera as the page does; a fake one, so a computer without a camera passes too
if (process.env.NOMO_SELFTEST_DOC) app.commandLine.appendSwitch('use-fake-device-for-media-stream');
if (process.platform === 'win32') app.setAppUserModelId('gr.nomothesia.desktop');

let win = null;

// ---------------------------------------------------------------- updates
// Weekly releases on GitHub carry the newest laws. The app looks for one by itself as often as the administrator
// has set in the page («Αναζήτηση νέων νόμων»: every day, week, month — the default — or never), downloads in the
// background and installs when it is closed (or at once, if the user agrees). The page's «Ενημερώσεις» button
// asks for a check at any time and shows the progress.
let upd = { state: 'idle' };
let manual = false, asked = false, updater = null;
function sendUpd(s) {
  upd = s;
  if (win && !win.isDestroyed()) win.webContents.send('upd:status', s);
}
function updates() {
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  updater = autoUpdater;
  // the portable edition only hears that there is a newer one: nothing is installed on a computer that may not be the
  // user's own, and the page offers the new portable file instead
  autoUpdater.autoDownload = !PORTABLE;
  autoUpdater.autoInstallOnAppQuit = !PORTABLE;
  if (PORTABLE) autoUpdater.setFeedURL({ provider: 'github', owner: 'claudeprojectflou-stack', repo: 'nomothesia' });
  autoUpdater.on('checking-for-update', () => sendUpd({ state: 'checking' }));
  autoUpdater.on('update-available', info => sendUpd(PORTABLE ? { state: 'portable', version: info.version } : { state: 'available', version: info.version, percent: 0 }));
  autoUpdater.on('update-not-available', () => sendUpd({ state: 'none', version: app.getVersion() }));
  autoUpdater.on('download-progress', p => sendUpd({ state: 'downloading', version: upd.version, percent: Math.floor(p.percent || 0) }));
  autoUpdater.on('update-downloaded', info => {
    sendUpd({ state: 'ready', version: info.version });
    if (manual || asked || !win) return;   // asked from the page: the page shows the button
    asked = true;
    dialog.showMessageBox(win, {
      type: 'info',
      title: 'Νέα έκδοση',
      message: `Κατέβηκε νέα έκδοση (${info.version}) με τους νεότερους νόμους.`,
      detail: 'Θα εγκατασταθεί μόλις κλείσεις την εφαρμογή. Αν θέλεις, γίνεται και τώρα.',
      buttons: ['Εγκατάσταση τώρα', 'Αργότερα'],
      defaultId: 0,
      cancelId: 1
    }).then(r => { if (r.response === 0) setImmediate(() => autoUpdater.quitAndInstall()); });
  });
  // no internet or GitHub unreachable: the next check tries again
  autoUpdater.on('error', e => sendUpd({ state: 'error', message: friendly(e) }));
  // looked at every hour: a check is made only when one is due
  const tick = () => {
    const p = readPolicy(), every = EVERY[p.every];
    if (!every || Date.now() - (p.last || 0) < every) return;
    writePolicy({ every: p.every, last: Date.now() });
    autoUpdater.checkForUpdates().catch(() => {});
  };
  tick();
  setInterval(tick, 3600 * 1000);
}
// ---- how often the app looks for a new version by itself (a small file with the app's data)
const EVERY = { day: 24 * 3600e3, week: 7 * 24 * 3600e3, month: 30 * 24 * 3600e3, manual: 0 };
const policyFile = () => path.join(app.getPath('userData'), 'update-policy.json');
function readPolicy() {
  try {
    const p = JSON.parse(fs.readFileSync(policyFile(), 'utf8'));
    return { every: p.every in EVERY ? p.every : 'month', last: Number(p.last) || 0 };
  } catch (e) { return { every: 'month', last: 0 }; }
}
function writePolicy(p) { try { fs.writeFileSync(policyFile(), JSON.stringify(p)); } catch (e) { /* read-only disk: the default stays */ } }
ipcMain.handle('upd:policy', (_e, every) => {
  const p = readPolicy();
  if (typeof every === 'string' && every in EVERY && every !== p.every) writePolicy({ every, last: p.last });
  return readPolicy().every;
});
function friendly(e) {
  const m = String((e && e.message) || e || '');
  if (/ERR_INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED|ERR_NETWORK_CHANGED/i.test(m)) return 'δεν υπάρχει σύνδεση στο internet.';
  if (/ETIMEDOUT|ERR_TIMED_OUT|ERR_CONNECTION/i.test(m)) return 'δεν απάντησε ο server των ενημερώσεων. Δοκίμασε ξανά σε λίγο.';
  return m.split('\n')[0].slice(0, 160) || 'άγνωστο σφάλμα';
}
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('upd:check', async () => {
  if (!updater) return { state: 'dev' };
  if (['available', 'downloading', 'ready'].includes(upd.state)) return upd;
  manual = true;
  writePolicy({ every: readPolicy().every, last: Date.now() });
  try { await updater.checkForUpdates(); }
  catch (e) { sendUpd({ state: 'error', message: friendly(e) }); }
  return upd;
});
ipcMain.handle('upd:install', () => {
  if (PORTABLE) {
    if (upd.state === 'portable' && /^[\w.-]+$/.test(upd.version || '')) shell.openExternal(`https://github.com/claudeprojectflou-stack/nomothesia/releases/download/v${upd.version}/Nomothesia-Portable-${upd.version}.exe`);
    return;
  }
  if (updater && upd.state === 'ready') setImmediate(() => updater.quitAndInstall());
});

// ---- updating from a file the administrator picks (a computer without internet, or a chosen version).
// Only a «Nomothesia-Setup-….exe» of this app is accepted: its version information (in the first part of the
// file) must name this product, and it says which version it is. The installer runs silently, over the current
// installation, and starts the app again, exactly as the automatic updates do.
const PRODUCT = require('./package.json').productName;
let picked = null;
function inspectInstaller(file) {
  // the portable edition carries the same product name, but it is not an installer
  if (/portable/i.test(path.basename(file))) return { ok: false, reason: 'είναι η φορητή έκδοση (portable), όχι πρόγραμμα εγκατάστασης. Διάλεξε το Nomothesia-Setup-….exe.' };
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(2 * 1024 * 1024);
    const n = fs.readSync(fd, head, 0, head.length, 0);
    const h = head.subarray(0, n);
    if (n < 64 || h[0] !== 0x4d || h[1] !== 0x5a) return { ok: false, reason: 'δεν είναι πρόγραμμα εγκατάστασης των Windows.' };
    const val = key => {
      const k = Buffer.from(key + '\0', 'utf16le');
      const i = h.indexOf(k);
      if (i < 0) return '';
      let j = i + k.length;
      while (j % 4) j++;
      let e = j;
      while (e + 1 < h.length && (h[e] || h[e + 1])) e += 2;
      return h.subarray(j, e).toString('utf16le');
    };
    const product = val('ProductName'), version = val('ProductVersion') || val('FileVersion');
    if (product !== PRODUCT) return { ok: false, reason: `δεν είναι αρχείο εγκατάστασης της «${PRODUCT}».` };
    if (!/^\d+\.\d+\.\d+/.test(version)) return { ok: false, reason: 'δεν γράφει ποια έκδοση είναι.' };
    return { ok: true, version };
  } finally { fs.closeSync(fd); }
}
const verCmp = (a, b) => {
  const x = String(a).split(/[.-]/).map(n => parseInt(n, 10) || 0), y = String(b).split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};
ipcMain.handle('upd:pick', async () => {
  if (PORTABLE) return null;
  const r = await dialog.showOpenDialog(win, {
    title: 'Αρχείο ενημέρωσης', buttonLabel: 'Επιλογή',
    filters: [{ name: 'Εγκατάσταση της Νομοθεσίας (Nomothesia-Setup-….exe)', extensions: ['exe'] }],
    properties: ['openFile', 'dontAddToRecent']
  });
  picked = null;
  if (r.canceled || !r.filePaths.length) return null;
  const file = r.filePaths[0];
  let info;
  try { info = inspectInstaller(file); } catch (e) { info = { ok: false, reason: 'δεν διαβάζεται.' }; }
  if (info.ok) picked = file;
  return { name: path.basename(file), size: fs.statSync(file).size, current: app.getVersion(), ...info, newer: info.ok && verCmp(info.version, app.getVersion()) > 0 };
});
// Starts the installer the way electron-updater does: silently, over the current installation, and it opens the app
// again at the end. An installation «for all users» needs administrator rights: then through elevate.exe (Windows asks).
async function startInstaller(file, env = process.env) {
  const info = inspectInstaller(file);   // again: the file may have changed since it was picked
  if (!info.ok) throw new Error('Το αρχείο ' + info.reason);
  const args = ['--updated', '/S', '--force-run'];
  const run = (cmd, a) => new Promise((res, rej) => {
    const p = spawn(cmd, a, { detached: true, stdio: 'ignore', env });
    p.once('error', rej);
    p.once('spawn', () => { p.unref(); res(); });
  });
  try {
    await run(file, args);
  } catch (e) {
    const elevate = path.join(process.resourcesPath, 'elevate.exe');
    if (!['EACCES', 'UNKNOWN', 'EPERM'].includes(e.code) || !fs.existsSync(elevate)) throw new Error('Η εγκατάσταση δεν ξεκίνησε: ' + e.message);
    await run(elevate, [file, ...args]).catch(e2 => { throw new Error('Η εγκατάσταση δεν ξεκίνησε: ' + e2.message); });
  }
  return info;
}
ipcMain.handle('upd:file', async () => {
  if (PORTABLE || !picked) throw new Error('Διάλεξε πρώτα το αρχείο.');
  if (process.platform !== 'win32') throw new Error('Η εγκατάσταση από αρχείο γίνεται μόνο στα Windows.');
  await startInstaller(picked);
  picked = null;
  // the installer replaces the app's files, so the app steps aside; it is started again when it is done. An automatic
  // update already downloaded must not install as well on the way out.
  if (updater) updater.autoInstallOnAppQuit = false;
  setTimeout(() => app.quit(), 400);
  return true;
});

// ---------------------------------------------------------------- reading aloud with the Windows voices
// Electron only sees the old SAPI voices, and Windows has no Greek one there. The Greek voice of Windows 10/11
// (Microsoft Stefanos) is a «OneCore» voice, reachable through Windows.Media.SpeechSynthesis: tts.ps1 asks it,
// in one PowerShell that stays open while the app runs.
let tts = null;
function ttsProc() {
  if (process.platform !== 'win32') throw new Error('Η φωνή των Windows υπάρχει μόνο στα Windows.');
  if (tts && tts.alive) return tts;
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = fs.readFileSync(path.join(__dirname, 'tts.ps1'), 'utf8');
  const p = spawn(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const t = { p, alive: true, seq: 0, wait: new Map(), buf: '' };
  const fail = msg => {
    t.alive = false;
    for (const w of t.wait.values()) w.rej(new Error(msg));
    t.wait.clear();
    if (tts === t) tts = null;
  };
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => {
    t.buf += d;
    for (let k; (k = t.buf.indexOf('\n')) >= 0;) {
      const line = t.buf.slice(0, k).trim();
      t.buf = t.buf.slice(k + 1);
      let m;
      try { m = JSON.parse(line); } catch (e) { continue; }
      const w = t.wait.get(m.id);
      if (!w) continue;
      t.wait.delete(m.id);
      if (m.ok) w.res(m); else w.rej(new Error(m.error === 'novoice' ? 'Δεν υπάρχει ελληνική φωνή στα Windows.' : m.error || 'Η φωνή των Windows δεν απάντησε.'));
    }
  });
  p.stderr.on('data', () => {});
  p.on('error', () => fail('Η φωνή των Windows δεν ξεκίνησε.'));
  p.on('exit', () => fail('Η φωνή των Windows σταμάτησε.'));
  tts = t;
  return t;
}
function ttsAsk(req, ms) {
  const t = ttsProc();
  const id = ++t.seq;
  return new Promise((res, rej) => {
    const timer = setTimeout(() => { t.wait.delete(id); rej(new Error('Η φωνή των Windows δεν απάντησε.')); }, ms);
    t.wait.set(id, { res: v => { clearTimeout(timer); res(v); }, rej: e => { clearTimeout(timer); rej(e); } });
    t.p.stdin.write(JSON.stringify({ id, ...req }) + '\n');
  });
}
ipcMain.handle('tts:voices', async () => {
  try { return (await ttsAsk({ op: 'voices' }, 30000)).voices || []; } catch (e) { return []; }
});
ipcMain.handle('tts:speak', async (_e, text) => {
  const r = await ttsAsk({ op: 'speak', lang: 'el', text: Buffer.from(String(text).slice(0, 4000), 'utf8').toString('base64') }, 60000);
  return Buffer.from(r.wav, 'base64');
});
ipcMain.handle('tts:settings', () => shell.openExternal('ms-settings:speech'));

// ---------------------------------------------------------------- searching by voice (Greek Whisper on the computer)
// The model (about 295 MB) comes from the «ai-voice» pre-release of the project, the first time the microphone is
// used, and every file is checked against the SHA-256 that this build carries in voice.json.
const VOICE = require('./voice.json');
const VOICE_TOTAL = VOICE.files.reduce((a, f) => a + f.size, 0);
const voiceDir = () => path.join(app.getPath('userData'), 'voice', VOICE.version);
let whisper = null, voiceDl = null;
function voiceReady() {
  const d = voiceDir();
  return VOICE.files.every(f => { try { return fs.statSync(path.join(d, f.name)).size === f.size; } catch (e) { return false; } });
}
async function voiceDownload(progress) {
  if (voiceReady()) return true;
  if (voiceDl) return voiceDl.p;
  const ctrl = new AbortController();
  voiceDl = { ctrl, p: (async () => {
    const d = voiceDir();
    fs.mkdirSync(d, { recursive: true });
    let done = 0;
    for (const f of VOICE.files) {
      const dest = path.join(d, f.name);
      try { if (fs.statSync(dest).size === f.size) { done += f.size; continue; } } catch (e) { /* not yet */ }
      const part = dest + '.part';
      const r = await net.fetch(VOICE.base + f.name, { signal: ctrl.signal });
      if (!r.ok) throw new Error(`ο server απάντησε ${r.status}`);
      const hash = crypto.createHash('sha256'), out = fs.createWriteStream(part);
      let got = 0, last = 0;
      try {
        for await (const chunk of r.body) {
          const b = Buffer.from(chunk);
          hash.update(b);
          got += b.length;
          if (!out.write(b)) await new Promise(res => out.once('drain', res));
          if (Date.now() - last > 200) { last = Date.now(); progress({ got: done + got, total: VOICE_TOTAL }); }
        }
      } finally { await new Promise(res => out.end(res)); }
      if (got !== f.size || hash.digest('hex') !== f.sha256) { fs.rmSync(part, { force: true }); throw new Error('το αρχείο ήρθε χαλασμένο. Δοκίμασε ξανά.'); }
      fs.renameSync(part, dest);
      done += f.size;
      progress({ got: done, total: VOICE_TOTAL });
    }
    // older versions of the model are no longer needed
    for (const v of fs.readdirSync(path.dirname(d))) if (v !== VOICE.version) fs.rmSync(path.join(path.dirname(d), v), { recursive: true, force: true });
    return true;
  })() };
  try { return await voiceDl.p; }
  catch (e) { throw new Error(ctrl.signal.aborted ? 'ακυρώθηκε.' : friendly(e)); }
  finally { voiceDl = null; }
}
function asr() {
  if (!whisper) {
    const { Whisper } = require('./asr.js');
    whisper = new Whisper(voiceDir());
  }
  return whisper;
}
ipcMain.handle('asr:state', () => ({ ready: voiceReady(), bytes: VOICE_TOTAL }));
ipcMain.handle('asr:download', e => voiceDownload(p => { if (!e.sender.isDestroyed()) e.sender.send('asr:progress', p); }));
ipcMain.handle('asr:cancel', () => { if (voiceDl) voiceDl.ctrl.abort(); });
ipcMain.handle('asr:transcribe', async (_e, pcm) => {
  if (!voiceReady()) throw new Error('το μοντέλο φωνής δεν έχει κατέβει.');
  const x = pcm instanceof Float32Array ? pcm : Float32Array.from(pcm || []);
  if (x.length < 1600) return '';
  return asr().transcribe(x.length > 16000 * 30 ? x.subarray(0, 16000 * 30) : x);
});

// ---------------------------------------------------------------- the page
async function serve(req) {
  const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep)) return new Response('Δεν βρέθηκε', { status: 404 });
  const res = await net.fetch(pathToFileURL(file).toString());
  const type = MIME[path.extname(file).toLowerCase()];
  if (!res.ok || !type) return res;
  return new Response(res.body, { status: res.status, headers: { 'content-type': type } });
}

function page(js) {
  if (!win) return;
  win.show();
  win.webContents.executeJavaScript(js).catch(() => {});
}

function menu() {
  const sep = { type: 'separator' };
  return Menu.buildFromTemplate([
    { label: 'Αρχείο', submenu: [{ role: 'quit', label: 'Έξοδος' }] },
    {
      label: 'Επεξεργασία',
      submenu: [
        { role: 'undo', label: 'Αναίρεση' }, { role: 'redo', label: 'Επανάληψη' }, sep,
        { role: 'cut', label: 'Αποκοπή' }, { role: 'copy', label: 'Αντιγραφή' }, { role: 'paste', label: 'Επικόλληση' },
        { role: 'selectAll', label: 'Επιλογή όλων' }
      ]
    },
    {
      label: 'Προβολή',
      submenu: [
        { label: 'Αρχική σελίδα', accelerator: 'Alt+Home', click: () => win && win.loadURL(HOME) },
        { role: 'reload', label: 'Ανανέωση' }, sep,
        { role: 'resetZoom', label: 'Κανονικό μέγεθος' }, { role: 'zoomIn', label: 'Μεγέθυνση' },
        { role: 'zoomOut', label: 'Σμίκρυνση' }, sep,
        { role: 'togglefullscreen', label: 'Πλήρης οθόνη' }
      ]
    },
    {
      label: 'Λογαριασμός',
      submenu: [
        { label: 'Ρυθμίσεις διαχειριστή…', click: () => page('window.nomoAuth && window.nomoAuth.admin()') },
        { label: 'Αλλαγή κωδικού…', click: () => page('window.nomoAuth && window.nomoAuth.change()') },
        { label: 'Αποσύνδεση', click: () => page('window.nomoAuth && window.nomoAuth.logout()') }
      ]
    },
    {
      label: 'Βοήθεια',
      submenu: [
        { label: 'Έλεγχος για ενημερώσεις', click: () => page("document.getElementById('updb') && document.getElementById('updb').click()") },
        { label: `Έκδοση ${app.getVersion()}${PORTABLE ? ' (portable)' : ''}`, enabled: false }
      ]
    }
  ]);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 360,
    minHeight: 560,
    title: 'Νομοθεσία ανά επάγγελμα',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#000000',   // the page is black unless the administrator picks the light look
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js'), additionalArguments: PORTABLE ? ['--nomo-portable'] : [] }
  });
  win.once('ready-to-show', () => win.show());
  // links to PDFs and other sites open in the normal browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    // a PDF kept on this computer (the page hands over a blob: address of its own) opens in a window of the app, with
    // the built-in PDF viewer: no connection and no browser needed
    if (url.startsWith('blob:app://nomothesia/')) {
      return { action: 'allow', overrideBrowserWindowOptions: { width: 1000, height: 800, autoHideMenuBar: true, title: 'PDF', webPreferences: { plugins: true, sandbox: true, contextIsolation: true, nodeIntegration: false } } };
    }
    if (isWeb(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // such a window shows the PDF and nothing else: it neither opens windows nor goes anywhere
  win.webContents.on('did-create-window', child => {
    child.setMenuBarVisibility(false);
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    child.webContents.on('will-navigate', e => e.preventDefault());
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith('app://nomothesia/')) return;
    e.preventDefault();
    if (isWeb(url)) shell.openExternal(url);
  });
  win.webContents.on('did-finish-load', () => { if (upd.state !== 'idle') sendUpd(upd); });
  win.on('closed', () => { win = null; });
  win.loadURL(HOME);
}

// ---------------------------------------------------------------- self-test for the Windows build check (CI only)
// NOMO_SELFTEST=<out.json> runs the native parts without a window: onnxruntime-node from the packaged app, the
// Windows voices through PowerShell and, with NOMO_SELFTEST_VOICE=<model dir>, one Greek transcription.
async function selftest(out) {
  const res = { version: app.getVersion(), packaged: app.isPackaged, portable: PORTABLE, userData: app.getPath('userData') };
  // NOMO_SELFTEST_INSTALL=<Nomothesia-Setup-….exe>: what «Εγκατάσταση και επανεκκίνηση» does, on the installed app.
  // The installer and the app it opens again get no NOMO_SELFTEST variables, so they run normally.
  if (process.env.NOMO_SELFTEST_INSTALL) {
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (/^NOMO_SELFTEST/i.test(k)) delete env[k];
    try { res.install = await startInstaller(process.env.NOMO_SELFTEST_INSTALL, env); } catch (e) { res.installError = String(e && e.message || e); }
    fs.writeFileSync(out, JSON.stringify(res, null, 1));
    app.exit(0);
    return;
  }
  try { res.ort = typeof require('onnxruntime-node').InferenceSession; } catch (e) { res.ortError = String(e && e.stack || e); }
  try { res.voices = await (async () => (await ttsAsk({ op: 'voices' }, 90000)).voices || [])(); } catch (e) { res.ttsError = String(e && e.message || e); }
  try {
    const el = (res.voices || []).some(v => /^el/i.test(v.lang));
    const r = await ttsAsk({ op: 'speak', lang: el ? 'el' : 'en', text: Buffer.from(el ? 'Δοκιμή ελληνικής φωνής.' : 'Voice test.', 'utf8').toString('base64') }, 90000);
    const wav = Buffer.from(r.wav, 'base64');
    res.speak = { lang: el ? 'el' : 'en', bytes: wav.length, riff: wav.subarray(0, 4).toString('latin1') };
  } catch (e) { res.speakError = String(e && e.message || e); }
  if (process.env.NOMO_SELFTEST_SETUP) {
    try { res.setup = inspectInstaller(process.env.NOMO_SELFTEST_SETUP); } catch (e) { res.setupError = String(e && e.message || e); }
  }
  const dir = process.env.NOMO_SELFTEST_VOICE;
  if (dir) {
    try {
      const { Whisper } = require('./asr.js');
      const b = fs.readFileSync(path.join(dir, 's4.pcm16'));
      const pcm = Float32Array.from(new Int16Array(b.buffer, b.byteOffset, b.length / 2), v => v / 32768);
      const w = new Whisper(dir);
      for (const k of ['first', 'second']) {
        const t0 = Date.now();
        let tm = null;
        const text = await w.transcribe(pcm, { timing: t => { tm = t; } });
        res['asr_' + k] = { text, ms: Date.now() - t0, timing: tm };
      }
    } catch (e) { res.asrError = String(e && e.stack || e); }
  }
  fs.writeFileSync(out, JSON.stringify(res, null, 1));
  if (tts) { try { tts.p.kill(); } catch (e) { /* gone */ } }
  app.exit(0);
}

// NOMO_SELFTEST_DOC=<out.json>: the document analysis inside the app, in a hidden window of app://: pdf.js with its module
// worker, the OCR worker with its WebAssembly and the Greek and English data, the QR reader, and the camera permission.
const QR_TEST = 'iVBORw0KGgoAAAANSUhEUgAAAKQAAACkAQAAAAAxzrjsAAABRElEQVR42u2XsW3FQAxDn4L01AbefyxvQE3AFOePFEkVKN0/wDCkQpB5FEVX+Hnmg9/OO/unbFV10VPNUFW9UZdEiaIE+wm88xXVzF0EGqpXcPg8r07KF9Nb+D51KUuzfJsx6KKdnGChboUCfY8ayLPChySRYmSfyEs8EyDZxLDDM5I4tkCJHbPVLwlEPo+9hgMKkixLi/hCnnblM8xemYsMaa70zYtzO3p2Td0GEJaKLT1zghWDrCV8P+CmWnIhuKjZ6jckMlhmjb8VetCkEJ6D8o4+oAQ5scDx1r7wPRW6G5OrWOODbGEZWdrThxiMHQlHm3WNgdjynk7iYCm81HKr32df6BgJ7enZWRaOJeGtOVbC3YjCWKz5KCQIQXkucs0NRpO2SzDLLrPpOQZl0U/akl/kWOQDORqpeGcu6v3f8q/ZLxz8Nv2h5PzsAAAAAElFTkSuQmCC';
async function docSelftest(out) {
  const res = { version: app.getVersion(), packaged: app.isPackaged };
  const w = new BrowserWindow({ show: false, width: 1200, height: 800, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') } });
  try {
    await w.loadURL(HOME);
    let timer;
    res.doc = await Promise.race([
      w.webContents.executeJavaScript(`(${docProbe.toString()})(${JSON.stringify(QR_TEST)})`, true),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('no answer in 240 s')), 240000); })
    ]);
    clearTimeout(timer);
  } catch (e) { res.docError = String(e && e.stack || e); }
  fs.writeFileSync(out, JSON.stringify(res, null, 1));
  app.exit(0);
}
// runs in the page (as text): each part of the document reader once
async function docProbe(qrPng) {
  const out = { secure: isSecureContext };
  const now = () => performance.now();
  let t0 = now();
  const R = await import('./doc/read.mjs');
  out.importMs = Math.round(now() - t0);
  const tx = 'Law 4495/2017 on the control and protection of the built environment and other provisions';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const st = `BT /F1 14 Tf 40 700 Td (${tx}) Tj ET`;
  objs.push(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`);
  let pdf = '%PDF-1.4\n';
  const offs = objs.map((o, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  t0 = now();
  try {
    const r = await R.read(new File([pdf], 'test.pdf', { type: 'application/pdf' }));
    out.pdf = { text: r.pages.map(p => p.text).join(' '), how: r.pages.map(p => p.how).join(','), ms: Math.round(now() - t0) };
  } catch (e) { out.pdfError = String(e && e.stack || e); }
  const cv = document.createElement('canvas');
  cv.width = 1600;
  cv.height = 260;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#111';
  g.font = '56px Arial, sans-serif';
  g.fillText('ΑΠΟΦΑΣΗ: Τις διατάξεις του ν. 4495/2017', 40, 110);
  g.fillText('για τα αυθαίρετα και τη μεταβίβαση', 40, 200);
  const png = await new Promise(r => cv.toBlob(r, 'image/png'));
  t0 = now();
  try {
    const r = await R.read(new File([png], 'test.png', { type: 'image/png' }));
    out.ocr = { text: r.pages[0].text, conf: r.pages[0].conf, ms: Math.round(now() - t0) };
  } catch (e) { out.ocrError = String(e && e.stack || e); }
  try {
    const bm = await createImageBitmap(new Blob([Uint8Array.from(atob(qrPng), c => c.charCodeAt(0))], { type: 'image/png' }));
    out.qr = await R.findQR(bm, 1600);
    out.qrWith = self.BarcodeDetector ? 'BarcodeDetector' : 'jsQR';
  } catch (e) { out.qrError = String(e && e.stack || e); }
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    out.camera = s.getVideoTracks().map(x => x.label || 'camera');
    s.getTracks().forEach(x => x.stop());
  } catch (e) { out.cameraError = `${e.name}: ${e.message}`; }
  return out;
}

app.whenReady().then(() => {
  if (process.env.NOMO_SELFTEST && !process.env.NOMO_SELFTEST_DOC) { selftest(process.env.NOMO_SELFTEST); return; }
  protocol.handle('app', serve);
  // the page may copy text and, only for the app's own page, use the microphone (search by voice), the camera
  // (document analysis, QR codes) and show notifications (the deadline reminders of the «ΕΣΠΑ» screen, which the user
  // switches on there); location and the rest are refused
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, d) => {
    const own = /^app:\/\/nomothesia(\/|$)/.test(String((d && (d.requestingUrl || d.securityOrigin)) || (wc && wc.getURL()) || ''));
    cb(perm === 'clipboard-sanitized-write' || (own && perm === 'notifications') || (perm === 'media' && own && !!d && Array.isArray(d.mediaTypes) && d.mediaTypes.length > 0 && d.mediaTypes.every(t => t === 'audio' || t === 'video')));
  });
  session.defaultSession.setSpellCheckerEnabled(false);  // no dictionary downloads: the app works offline
  // the page's own origin is app://nomothesia; make sure the Claude API answers it (CORS), whatever it sends back
  session.defaultSession.webRequest.onHeadersReceived({ urls: ['https://api.anthropic.com/*'] }, (d, cb) => {
    const h = {};
    for (const [k, v] of Object.entries(d.responseHeaders || {})) if (!/^access-control-allow-(origin|headers|methods)$/i.test(k)) h[k] = v;
    h['Access-Control-Allow-Origin'] = ['*'];
    h['Access-Control-Allow-Headers'] = ['*'];
    h['Access-Control-Allow-Methods'] = ['GET, POST, OPTIONS'];
    cb({ responseHeaders: h, statusLine: d.method === 'OPTIONS' ? 'HTTP/1.1 204 No Content' : d.statusLine });
  });
  if (process.env.NOMO_SELFTEST_DOC) { docSelftest(process.env.NOMO_SELFTEST_DOC); return; }
  Menu.setApplicationMenu(menu());
  createWindow();
  updates();
});

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { if (tts) { try { tts.p.kill(); } catch (e) { /* gone */ } } });
