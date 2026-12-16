'use strict';

// Minimal Electron shell around the OCI Console / Cloud Shell.
// Plain HTTPS to Oracle through the system proxy and trust store; no TLS or
// proxy overrides of any kind.

const { app, BrowserWindow, Menu, session, shell, ipcMain, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { DEFAULT_CONFIG, normalizeConfig, validateConfig, buildStartUrl } = require('./config');
const {
  primaryModifier,
  shortcutMatches,
  chromeUserAgent,
  hideApplication,
  hasNoSandboxSwitch,
} = require('./platform');
const { buildMenuTemplate } = require('./menu');

const ROOT = path.join(__dirname, '..');
const PARTITION = 'persist:oci';
const STATE_FILE = () => path.join(app.getPath('userData'), 'state.json');
const CONFIG_FILE = () => path.join(app.getPath('userData'), 'config.json');
const BUNDLED_CONFIG_FILE = path.join(ROOT, 'config.json');
const LAYOUT_DUMP_FILE = () => path.join(app.getPath('userData'), 'layout-dump.json');

// ---------------------------------------------------------------------------
// Config: bundled defaults plus one writable user config under userData
// ---------------------------------------------------------------------------

function readText(name) {
  try {
    return fs.readFileSync(path.join(ROOT, name), 'utf8');
  } catch {
    return '';
  }
}

function readJsonFile(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function asConfigObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function readBundledConfig() {
  try {
    return asConfigObject(readJsonFile(BUNDLED_CONFIG_FILE));
  } catch (err) {
    if (err.code !== 'ENOENT') console.error(`Bundled config is invalid, ignoring it:`, err.message);
    return {};
  }
}

function loadConfig() {
  const bundled = readBundledConfig();
  let user = {};
  try {
    user = asConfigObject(readJsonFile(CONFIG_FILE()));
  } catch (err) {
    if (err.code !== 'ENOENT') console.error(`User config is invalid, ignoring it:`, err.message);
  }
  return normalizeConfig({ ...DEFAULT_CONFIG, ...bundled, ...user });
}

function writeConfigAtomic(config) {
  const file = CONFIG_FILE();
  const temp = `${file}.tmp-${process.pid}`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(temp, `${JSON.stringify(config, null, 2)}\n`);
    fs.renameSync(temp, file);
  } finally {
    try {
      fs.unlinkSync(temp);
    } catch {
      /* already renamed or never created */
    }
  }
}

function ensureConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE())) return;
    writeConfigAtomic(normalizeConfig(readBundledConfig()));
  } catch (err) {
    console.error('Could not create user config:', err.message);
  }
}

function openConfig() {
  ensureConfig();
  shell
    .openPath(CONFIG_FILE())
    .then((error) => {
      if (error) shell.showItemInFolder(CONFIG_FILE());
    })
    .catch(() => shell.showItemInFolder(CONFIG_FILE()));
}

async function reloadConfig(win) {
  try {
    const bundled = readBundledConfig();
    const user = readJsonFile(CONFIG_FILE());
    validateConfig(user);
    validateConfig({ ...DEFAULT_CONFIG, ...bundled, ...user });
  } catch (err) {
    dialog.showErrorBox('Could not reload config', err.message);
    return;
  }
  goHome(win);
}

async function resetConfig(win) {
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Reset', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    message: 'Reset application settings?',
    detail: 'This restores the bundled defaults. Your zoom, Terminal Only state, and login session are left unchanged.',
  });
  if (response !== 0) return;
  try {
    writeConfigAtomic(normalizeConfig(readBundledConfig()));
  } catch (err) {
    dialog.showErrorBox('Could not reset config', err.message);
    return;
  }
  goHome(win);
}

function isAllowedUrl(raw, config = loadConfig()) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  return config.allowedHostSuffixes.some((s) => host === s || host.endsWith('.' + s));
}

function openExternally(url) {
  try {
    const { protocol } = new URL(url);
    if (protocol === 'https:' || protocol === 'http:') shell.openExternal(url);
  } catch {
    /* ignore malformed URLs */
  }
}

// ---------------------------------------------------------------------------
// Persisted UI state (zoom only)
// ---------------------------------------------------------------------------

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE(), 'utf8'));
  } catch {
    return {};
  }
}

function writeState(patch) {
  try {
    fs.writeFileSync(STATE_FILE(), JSON.stringify({ ...readState(), ...patch }, null, 2));
  } catch (err) {
    console.error('Could not save state:', err.message);
  }
}

// ---------------------------------------------------------------------------
// Session hardening
// ---------------------------------------------------------------------------

const ALLOWED_PERMISSIONS = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);

function setupSession() {
  const ses = session.fromPartition(PARTITION);
  ses.setUserAgent(chromeUserAgent(process.versions.chrome.split('.')[0]));

  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    callback(ALLOWED_PERMISSIONS.has(permission) && isAllowedUrl(details.requestingUrl));
  });
  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
    return ALLOWED_PERMISSIONS.has(permission) && isAllowedUrl(requestingOrigin);
  });
  return ses;
}

// ---------------------------------------------------------------------------
// Preload IPC: one read-only channel that hands each frame its CSS + settings
// ---------------------------------------------------------------------------

ipcMain.on('oci-app:frame-config', (event) => {
  const config = loadConfig();
  const frame = event.senderFrame;
  const origin = frame && (frame.origin && frame.origin !== 'null' ? frame.origin : frame.url);
  if (!origin || !isAllowedUrl(origin, config)) {
    event.returnValue = null;
    return;
  }
  event.returnValue = {
    fontCss: readText('fonts.css'),
    customCss: readText('layout.css') + '\n' + readText('custom.css'),
    terminalOnly: readState().terminalOnly !== false,
    fontFamily: config.fontFamily,
    autoClick: Array.isArray(config.autoClick) ? config.autoClick.filter((s) => typeof s === 'string') : [],
    autoClickTimeoutMs: Number(config.autoClickTimeoutMs) || DEFAULT_CONFIG.autoClickTimeoutMs,
  };
});

// ---------------------------------------------------------------------------
// Navigation policy for every webContents (main window and any popups)
// ---------------------------------------------------------------------------

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (e) => e.preventDefault());

  const guardMainFrame = (e, legacyUrl) => {
    const url = e.url || legacyUrl;
    const isMainFrame = e.isMainFrame !== undefined ? e.isMainFrame : true;
    if (isMainFrame && !isAllowedUrl(url)) {
      e.preventDefault();
      console.log('Blocked navigation, opening in default browser:', url);
      openExternally(url);
    }
  };
  contents.on('will-navigate', guardMainFrame);
  contents.on('will-redirect', guardMainFrame);

  contents.setWindowOpenHandler(({ url }) => {
    if (isAllowedUrl(url)) return { action: 'allow' }; // inherits partition + webPreferences
    openExternally(url);
    return { action: 'deny' };
  });

  // Cloud Shell registers a beforeunload guard. Electron silently cancels
  // quit/close/reload when that fires, so ask explicitly instead.
  contents.on('will-prevent-unload', (event) => {
    const win = BrowserWindow.fromWebContents(contents);
    const options = {
      type: 'question',
      buttons: ['Leave', 'Stay'],
      defaultId: 0,
      cancelId: 1,
      message: 'Leave this page?',
      detail: 'The OCI Console asked to confirm. An open Cloud Shell session will be disconnected.',
    };
    const choice = win ? dialog.showMessageBoxSync(win, options) : dialog.showMessageBoxSync(options);
    if (choice === 0) event.preventDefault(); // proceed with the unload
  });

  // Handle app shortcuts before the page sees them; the terminal and console
  // otherwise swallow them. Clipboard/edit keys are left to the page.
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const primary = primaryModifier();
    if (input[primary]) {
      // Primary-modifier combos only, never plain typing.
      console.log(`[oci-app] key ${input.code} ${primary} alt=${input.alt} ctrl=${input.control} shift=${input.shift}`);
    }
    const win = BrowserWindow.fromWebContents(contents);
    if (!win) return; // e.g. DevTools: let the menu handle it
    const shortcut = SHORTCUTS.find((s) => shortcutMatches(s, input));
    if (!shortcut) return;
    event.preventDefault();
    shortcut.run(win);
  });
});

function defaultZoomLevel() {
  return Number(loadConfig().defaultZoomLevel) || 0;
}

// delta 0 resets to the configured default size.
function zoomBy(win, delta) {
  applyZoom(win, delta === 0 ? defaultZoomLevel() : win.webContents.getZoomLevel() + delta);
}

function goHome(win) {
  const config = loadConfig();
  const url = buildStartUrl(config);
  if (!isAllowedUrl(url, config)) {
    dialog.showErrorBox('Invalid Cloud Shell URL', 'The configured allowedHostSuffixes do not permit cloud.oracle.com.');
    return;
  }
  win.loadURL(url);
}

// Matched on physical key codes, because Option changes input.key on macOS.
const SHORTCUTS = [
  { code: 'KeyQ', primary: true, run: () => app.quit() },
  { code: 'KeyW', primary: true, run: (win) => win.close() },
  { code: 'KeyM', primary: true, run: (win) => win.minimize() },
  { code: 'KeyH', primary: true, run: (win) => hideApplication(app, win) },
  { code: 'KeyR', primary: true, run: (win) => win.webContents.reload() },
  { code: 'KeyR', primary: true, shift: true, run: (win) => win.webContents.reloadIgnoringCache() },
  { code: 'KeyI', primary: true, alt: true, run: (win) => win.webContents.toggleDevTools() },
  { code: 'KeyL', primary: true, alt: true, run: (win) => dumpLayout(win) },
  { code: 'KeyD', primary: true, shift: true, run: (win) => dumpLayout(win) },
  { code: 'Enter', primary: true, shift: true, run: (win) => toggleTerminalOnly(win) },
  { code: 'Equal', primary: true, anyShift: true, run: (win) => zoomBy(win, 0.5) },
  { code: 'Minus', primary: true, run: (win) => zoomBy(win, -0.5) },
  { code: 'Digit0', primary: true, run: (win) => zoomBy(win, 0) },
  { code: 'KeyF', primary: true, control: true, platforms: ['darwin'], run: (win) => win.setFullScreen(!win.isFullScreen()) },
  { code: 'F11', platforms: ['win32', 'linux'], run: (win) => win.setFullScreen(!win.isFullScreen()) },
  { code: 'KeyH', primary: true, shift: true, run: goHome },
  { code: 'Comma', primary: true, run: openConfig },
];

// ---------------------------------------------------------------------------
// Window + menu
// ---------------------------------------------------------------------------

let mainWindow = null;

function applyZoom(win, level) {
  win.webContents.setZoomLevel(level);
  writeState({ zoomLevel: level });
}

// Read-only snapshot of layout-relevant elements in every frame, so selectors
// for custom.css / autoClick can be chosen without hand-inspecting DevTools.
const LAYOUT_PROBE = `(() => {
  const rect = (el) => { const r = el.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height].map(Math.round).join(','); };
  const describe = (el) => {
    const out = { tag: el.tagName.toLowerCase(), rect: rect(el) };
    for (const a of el.attributes)
      if (/^(id|class|role|aria-label|title|name|type|data-[\\w-]+)$/.test(a.name)) out[a.name] = a.value.slice(0, 160);
    return out;
  };
  const chain = (el) => { const out = [];
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) out.push(describe(e));
    return out; };
  const re = /cloud\\s*shell|maximi|minimi|restore|full\\s*screen|close|developer|terminal|code editor/i;
  const label = (el) => [el.getAttribute('aria-label'), el.getAttribute('title'), el.textContent].join(' ').slice(0, 300);
  const controls = [...document.querySelectorAll('button,[role=button],a,[role=menuitem],[role=tab]')]
    .filter((el) => re.test(label(el))).slice(0, 80)
    .map((el) => ({ ...describe(el), text: el.textContent.trim().slice(0, 60) }));
  const xterm = document.querySelector('.xterm');
  return {
    url: location.href.slice(0, 200), title: document.title, viewport: innerWidth + 'x' + innerHeight,
    headers: [...document.querySelectorAll('header,[role=banner],nav')].slice(0, 10).map(describe),
    iframes: [...document.querySelectorAll('iframe')].map((f) => ({ src: (f.src || '').slice(0, 200), chain: chain(f) })),
    controls,
    xtermChain: xterm ? chain(xterm) : null,
  };
})()`;

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms)),
  ]);
}

async function dumpLayout(win) {
  const file = LAYOUT_DUMP_FILE();
  try {
    const frames = win.webContents.mainFrame.framesInSubtree;
    console.log(`[oci-app] dumping layout of ${frames.length} frame(s)`);
    const results = await Promise.all(
      frames.map(async (frame) => {
        try {
          return await withTimeout(frame.executeJavaScript(LAYOUT_PROBE), 3000);
        } catch (err) {
          console.log(`[oci-app]   ${frame.url}: ${err.message}`);
          return { url: frame.url, error: String(err.message || err) };
        }
      }),
    );
    fs.writeFileSync(file, JSON.stringify(results, null, 2));
    console.log(`[oci-app] wrote ${file}`);
    dialog.showMessageBox(win, { message: `Layout info for ${results.length} frame(s) saved`, detail: file });
  } catch (err) {
    console.error('[oci-app] layout dump failed:', err);
    dialog.showErrorBox('Layout dump failed', String(err && err.stack ? err.stack : err));
  }
}

// Terminal Only: layout.css rules keyed on <html data-oci-app-terminal-only>.
// The preload sets the attribute on load; this flips it live in every frame.
async function toggleTerminalOnly(win) {
  const on = readState().terminalOnly === false;
  writeState({ terminalOnly: on });
  const item = Menu.getApplicationMenu()?.getMenuItemById('terminal-only');
  if (item) item.checked = on;
  const js = `document.documentElement.toggleAttribute('data-oci-app-terminal-only', ${on});
    window.dispatchEvent(new Event('resize'));`;
  await Promise.all(
    win.webContents.mainFrame.framesInSubtree.map((frame) =>
      withTimeout(frame.executeJavaScript(js), 2000).catch(() => {}),
    ),
  );
}

function buildMenu() {
  // Accelerators here are mostly for display; SHORTCUTS handles the keys while
  // the page has focus. Menu clicks go through the same functions.
  const focused = () => BrowserWindow.getFocusedWindow() || mainWindow;
  const template = buildMenuTemplate({
    platform: process.platform,
    terminalOnly: readState().terminalOnly !== false,
    actions: {
      getFocusedWindow: focused,
      openConfig,
      reloadConfig,
      resetConfig,
      dumpLayout,
      zoomBy,
      toggleTerminalOnly,
      goHome,
      quit: () => app.quit(),
    },
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const config = loadConfig();
  const startUrl = buildStartUrl(config);
  if (!isAllowedUrl(startUrl, config)) {
    dialog.showErrorBox('Invalid Cloud Shell URL', 'The configured allowedHostSuffixes do not permit cloud.oracle.com.');
    return;
  }
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    show: false,
    backgroundColor: '#000000',
    title: 'OCI Cloudshell Desktop',
    icon: path.join(ROOT, 'build', 'icon.png'),
    webPreferences: {
      partition: PARTITION,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: true, // runs the (sandboxed) preload in iframes too; Node stays off
      webSecurity: true,
      spellcheck: false,
    },
  });

  mainWindow.webContents.on('did-finish-load', () => {
    const { zoomLevel } = readState();
    mainWindow?.webContents.setZoomLevel(typeof zoomLevel === 'number' ? zoomLevel : defaultZoomLevel());
  });
  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize();
    mainWindow.show();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(startUrl);
}

app.userAgentFallback = chromeUserAgent(process.versions.chrome.split('.')[0]);

// One instance only: a second launch just focuses the existing window.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
}

app.whenReady().then(() => {
  if (!gotLock) return;
  if (app.commandLine.hasSwitch('no-sandbox') || hasNoSandboxSwitch(process.argv)) {
    dialog.showErrorBox(
      'Electron sandbox unavailable',
      'This app refuses to run with --no-sandbox because the window holds an authenticated OCI Console session. Enable the Electron sandbox and launch again. On Linux this requires a supported sandbox configuration, normally unprivileged user namespaces.',
    );
    app.quit();
    return;
  }
  ensureConfig();
  setupSession();
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (!mainWindow) createWindow();
  });
});

app.on('window-all-closed', () => app.quit());
