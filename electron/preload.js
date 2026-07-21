const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("yuexinAPI", {
  status: () => ipcRenderer.invoke("manager:status"),
  apply: (themeId) => ipcRenderer.invoke("manager:apply", themeId),
  pause: (paused) => ipcRenderer.invoke("manager:pause", paused),
  restore: () => ipcRenderer.invoke("manager:restore"),
  verify: () => ipcRenderer.invoke("manager:verify"),
  chooseImage: () => ipcRenderer.invoke("manager:choose-image"),
  analyzeImagePalette: (filePath) => ipcRenderer.invoke("manager:analyze-image-palette", filePath),
  createTheme: (payload) => ipcRenderer.invoke("manager:create-theme", payload),
  importTheme: () => ipcRenderer.invoke("manager:import-theme"),
  exportTheme: (themeId, themeName) => ipcRenderer.invoke("manager:export-theme", themeId, themeName),
  renameTheme: (themeId, name) => ipcRenderer.invoke("manager:rename-theme", themeId, name),
  deleteTheme: (themeId, themeName) => ipcRenderer.invoke("manager:delete-theme", themeId, themeName),
  openFolder: (kind) => ipcRenderer.invoke("manager:open-folder", kind),
  setAutoStart: (enabled) => ipcRenderer.invoke("manager:set-auto-start", enabled),
  openSource: () => ipcRenderer.invoke("manager:open-source"),
});
