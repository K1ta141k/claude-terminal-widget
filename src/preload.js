const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  sendInput: (data) => ipcRenderer.send('terminal:input', data),
  onData: (callback) => ipcRenderer.on('terminal:data', (_event, data) => callback(data)),
  onExit: (callback) => ipcRenderer.on('terminal:exit', (_event, code) => callback(code)),
  sendResize: (cols, rows) => ipcRenderer.send('terminal:resize', { cols, rows }),
  minimize: () => ipcRenderer.send('window:minimize'),
  close: () => ipcRenderer.send('window:close'),
  togglePin: () => ipcRenderer.send('window:toggle-pin'),
  onPinChanged: (callback) => ipcRenderer.on('window:pin-changed', (_event, pinned) => callback(pinned)),
});
