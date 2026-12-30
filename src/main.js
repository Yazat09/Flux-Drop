const path = require("path");
const fs = require("fs");
const os = require("os");
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  shell,
  ipcMain,
  nativeImage,
  Notification,
  clipboard,
} = require("electron");
const { startFluxDropServer } = require("./server");

let mainWindow = null;
let tray = null;
let serverCtx = null;
let isQuitting = false;

const ICON_PNG = path.join(__dirname, "..", "build", "icon.png");
const ICON_ICO = path.join(__dirname, "..", "build", "icon.ico");

const THEME_OVERLAY = {
  midnight: { color: "#111318", symbolColor: "#f8fafc" },
  slate: { color: "#181c24", symbolColor: "#f8fafc" },
  studio: { color: "#ffffff", symbolColor: "#0f172a" },
};

function getSettingsPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

function loadSavedFolder() {
  const defaultDir = path.join(app.getPath("downloads"), "FluxDrop");
  try {
    const raw = fs.readFileSync(getSettingsPath(), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && parsed.saveDir) {
      fs.mkdirSync(parsed.saveDir, { recursive: true });
      return parsed.saveDir;
    }
  } catch (e) {}
  fs.mkdirSync(defaultDir, { recursive: true });
  return defaultDir;
}

function persistSavedFolder(folderPath) {
  try {
    fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
    fs.writeFileSync(getSettingsPath(), JSON.stringify({ saveDir: folderPath }, null, 2), "utf8");
  } catch (e) {}
}

async function openNativeFolderPicker() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Select FluxDrop Auto-Save Folder",
    defaultPath: serverCtx ? serverCtx.state.saveDir : app.getPath("downloads"),
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || !result.filePaths || !result.filePaths.length) return null;
  const chosen = result.filePaths[0];
  serverCtx.state.setSaveDir(chosen);
  persistSavedFolder(chosen);
  return chosen;
}

function notifyArrival(fileName) {
  try {
    if (Notification.isSupported()) {
      const n = new Notification({
        title: "FluxDrop — File Auto-Saved",
        body: fileName,
        icon: fs.existsSync(ICON_PNG) ? ICON_PNG : undefined,
        silent: true,
      });
      n.on("click", () => {
        if (mainWindow) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      });
      n.show();
    }
  } catch (e) {}
}

function createWindow(url) {
  const isWin = process.platform === "win32";
  const isMac = process.platform === "darwin";

  const winOpts = {
    width: 1200,
    height: 790,
    minWidth: 880,
    minHeight: 620,
    title: "FluxDrop v6.0 — by Yajat Bhavsar",
    backgroundColor: "#0b0d12",
    icon: fs.existsSync(isWin ? ICON_ICO : ICON_PNG) ? (isWin ? ICON_ICO : ICON_PNG) : undefined,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  };

  if (isWin) {
    winOpts.titleBarStyle = "hidden";
    winOpts.titleBarOverlay = { color: "#111318", symbolColor: "#f8fafc", height: 48 };
  } else if (isMac) {
    winOpts.titleBarStyle = "hiddenInset";
  }

  mainWindow = new BrowserWindow(winOpts);

  if (isWin || process.platform === "linux") {
    Menu.setApplicationMenu(null);
  }

  mainWindow.loadURL(url);

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  mainWindow.on("close", (e) => {
    if (!isQuitting && tray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function createTray() {
  try {
    const img = nativeImage.createFromPath(ICON_PNG);
    if (img.isEmpty()) return;
    const trayIcon = img.resize({ width: 16, height: 16 });
    tray = new Tray(trayIcon);
    tray.setToolTip("FluxDrop v6.0 — Instant Wi-Fi Transfer by Yajat Bhavsar");

    const buildMenu = () =>
      Menu.buildFromTemplate([
        {
          label: "Open FluxDrop",
          click: () => {
            if (mainWindow) {
              mainWindow.show();
              mainWindow.focus();
            }
          },
        },
        {
          label: "Open Auto-Save Folder",
          click: () => {
            if (serverCtx) shell.openPath(serverCtx.state.saveDir);
          },
        },
        {
          label: "Open Wi-Fi Site in Browser",
          click: () => {
            if (serverCtx) shell.openExternal(serverCtx.state.hostUrl);
          },
        },
        {
          label: "Copy Wi-Fi Link",
          click: () => {
            if (serverCtx) clipboard.writeText(serverCtx.state.hostUrl);
          },
        },
        { type: "separator" },
        {
          label: "Quit FluxDrop",
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ]);

    tray.setContextMenu(buildMenu());
    tray.on("click", () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible()) mainWindow.focus();
      else mainWindow.show();
    });
  } catch (e) {}
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId("com.yajatbhavsar.fluxdrop");

    const saveDir = loadSavedFolder();
    const outboundDir = path.join(app.getPath("userData"), "outbound_cache");
    fs.mkdirSync(outboundDir, { recursive: true });

    serverCtx = await startFluxDropServer({
      startPort: 8787,
      saveDir,
      outboundDir,
      iconPngPath: ICON_PNG,
      iconIcoPath: ICON_ICO,
      uiHtmlPath: path.join(__dirname, "ui", "index.html"),
      onSaveDirChanged: (p) => persistSavedFolder(p),
      onPickFolder: () => openNativeFolderPicker(),
      onOpenFolder: (p) => shell.openPath(p),
      onRevealFile: (p) => shell.showItemInFolder(p),
      onPhoneFileArrived: (name) => notifyArrival(name),
    });

    ipcMain.on("set-titlebar-theme", (_ev, theme) => {
      if (mainWindow && process.platform === "win32" && mainWindow.setTitleBarOverlay) {
        const cfg = THEME_OVERLAY[theme] || THEME_OVERLAY.midnight;
        try {
          mainWindow.setTitleBarOverlay({ color: cfg.color, symbolColor: cfg.symbolColor, height: 48 });
        } catch (e) {}
      }
    });

    ipcMain.handle("pick-folder", async () => openNativeFolderPicker());
    ipcMain.handle("open-folder", async () => {
      if (serverCtx) await shell.openPath(serverCtx.state.saveDir);
      return true;
    });
    ipcMain.handle("open-external-url", async (_ev, targetUrl) => {
      try {
        const parsed = new URL(String(targetUrl || ""));
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          await shell.openExternal(parsed.toString());
          return true;
        }
      } catch (e) {}
      return false;
    });
    ipcMain.handle("reveal-file", async (_ev, fid) => {
      const item = serverCtx && serverCtx.state.getFile(fid);
      if (item && fs.existsSync(item.path)) {
        shell.showItemInFolder(item.path);
        return true;
      }
      return false;
    });

    createTray();
    createWindow(`http://127.0.0.1:${serverCtx.port}/`);

    app.on("activate", () => {
      if (mainWindow) mainWindow.show();
      else if (serverCtx) createWindow(`http://127.0.0.1:${serverCtx.port}/`);
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
    if (serverCtx && serverCtx.server) {
      try { serverCtx.server.close(); } catch (e) {}
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      isQuitting = true;
      app.quit();
    }
  });
}
