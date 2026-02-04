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

  // Voice conversation IPC
  voice: {
    toggle: (enabled) => ipcRenderer.send('voice:toggle', { enabled }),
    sendAudioChunk: (audioData) => ipcRenderer.send('voice:audio-chunk', audioData),
    sendTtsText: (text, isFinal) => ipcRenderer.send('voice:tts-text', { text, isFinal }),
    interrupt: () => ipcRenderer.send('voice:interrupt'),
    updateConfig: (config) => ipcRenderer.send('voice:config-update', config),
    getConfig: () => ipcRenderer.invoke('voice:get-config'),
    onState: (callback) => ipcRenderer.on('voice:state', (_event, data) => callback(data)),
    onTranscript: (callback) => ipcRenderer.on('voice:transcript', (_event, data) => callback(data)),
    onAudioPlayback: (callback) => ipcRenderer.on('voice:audio-playback', (_event, data) => callback(data)),
    onAudioFlush: (callback) => ipcRenderer.on('voice:audio-flush', () => callback()),
    onError: (callback) => ipcRenderer.on('voice:error', (_event, data) => callback(data)),
    onToggleShortcut: (callback) => ipcRenderer.on('voice:toggle-shortcut', () => callback()),
  },
});
