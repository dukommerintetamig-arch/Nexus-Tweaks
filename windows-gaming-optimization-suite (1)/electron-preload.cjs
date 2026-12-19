const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("nexus", Object.freeze({
  runTweaks: (action) => ipcRenderer.invoke("nexus:run-tweaks", action),
}));
