'use strict';
// Νομοθεσία ανά επάγγελμα: the search page and all its data run from inside the app, without internet.
// The page is served over an app:// scheme because fetch() cannot read file:// URLs.
// Only the AI answers go online, straight to the Claude API with the user's own key.
const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, net, protocol, session, shell } = require('electron');
const path = require('node:path');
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

if (!app.requestSingleInstanceLock()) app.quit();
if (process.platform === 'win32') app.setAppUserModelId('gr.nomothesia.desktop');

let win = null;

// ---------------------------------------------------------------- updates
// Weekly releases on GitHub carry the newest laws. The app checks at start and every 6 hours, downloads in the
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
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => sendUpd({ state: 'checking' }));
  autoUpdater.on('update-available', info => sendUpd({ state: 'available', version: info.version, percent: 0 }));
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
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 6 * 3600 * 1000);
}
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
  try { await updater.checkForUpdates(); }
  catch (e) { sendUpd({ state: 'error', message: friendly(e) }); }
  return upd;
});
ipcMain.handle('upd:install', () => {
  if (updater && upd.state === 'ready') setImmediate(() => updater.quitAndInstall());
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
      label: 'Βοήθεια',
      submenu: [
        { label: 'Έλεγχος για ενημερώσεις', click: () => { if (!win) return; win.show(); win.webContents.executeJavaScript("document.getElementById('updb') && document.getElementById('updb').click()").catch(() => {}); } },
        { label: `Έκδοση ${app.getVersion()}`, enabled: false }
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
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e1319' : '#ffffff',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') }
  });
  win.once('ready-to-show', () => win.show());
  // links to PDFs and other sites open in the normal browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isWeb(url)) shell.openExternal(url);
    return { action: 'deny' };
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

app.whenReady().then(() => {
  protocol.handle('app', serve);
  // the page only needs to copy text; refuse camera, location, notifications and the rest
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'clipboard-sanitized-write'));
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
