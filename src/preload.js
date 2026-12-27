const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("fluxNative", {
  platform: process.platform,
  appVersion: "5.0.0",
  setTitleBarTheme: (theme) => ipcRenderer.send("set-titlebar-theme", theme),
  pickFolder: () => ipcRenderer.invoke("pick-folder"),
  openFolder: () => ipcRenderer.invoke("open-folder"),
  revealFile: (fileId) => ipcRenderer.invoke("reveal-file", fileId),
});
