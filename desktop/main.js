'use strict';
// Νομοθεσία ανά επάγγελμα: the search page and all its data run from inside the app, without internet.
// The page is served over an app:// scheme because fetch() cannot read file:// URLs.
const { app, BrowserWindow, Menu, dialog, nativeTheme, net, protocol, session, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, 'app');
const HOME = 'app://nomothesia/index.html';
const isWeb = url => /^https?:\/\//i.test(url);

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }
]);

if (!app.requestSingleInstanceLock()) app.quit();
if (process.platform === 'win32') app.setAppUserModelId('gr.nomothesia.desktop');

let win = null;

// Weekly releases on GitHub carry the newest laws. The app checks at start and every 6 hours, downloads in the
// background and installs when it is closed (or at once, if the user agrees).
function updates() {
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  let asked = false;
  autoUpdater.on('update-downloaded', info => {
    if (asked || !win) return;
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
  autoUpdater.on('error', () => {});  // no internet or GitHub unreachable: the next check tries again
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 6 * 3600 * 1000);
}

function serve(req) {
  const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep)) return new Response('Δεν βρέθηκε', { status: 404 });
  return net.fetch(pathToFileURL(file).toString());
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
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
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
  win.on('closed', () => { win = null; });
  win.loadURL(HOME);
}

app.whenReady().then(() => {
  protocol.handle('app', serve);
  // the page only needs to copy text; refuse camera, location, notifications and the rest
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'clipboard-sanitized-write'));
  session.defaultSession.setSpellCheckerEnabled(false);  // no dictionary downloads: the app works offline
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
