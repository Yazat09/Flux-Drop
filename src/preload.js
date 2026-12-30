const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("fluxNative", {
  platform: process.platform,
  appVersion: "6.0.0",
  setTitleBarTheme: (theme) => ipcRenderer.send("set-titlebar-theme", theme),
  pickFolder: () => ipcRenderer.invoke("pick-folder"),
  openFolder: () => ipcRenderer.invoke("open-folder"),
  openExternalUrl: (url) => ipcRenderer.invoke("open-external-url", url),
  revealFile: (fileId) => ipcRenderer.invoke("reveal-file", fileId),
});
