const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('companion', {
  onEvent: (callback) => {
    const handler = (_evt, payload) => callback(payload);
    ipcRenderer.on('companion-event', handler);
    return () => ipcRenderer.off('companion-event', handler);
  },
  getModel: () => ipcRenderer.invoke('companion-get-model'),
  getPose: () => ipcRenderer.invoke('companion-get-pose'),
  sendAnswer: (payload) => ipcRenderer.send('companion-answer', payload),
  resize: ({ width, height, animate }) => ipcRenderer.send('companion-resize', { width, height, animate }),
  openTerminal: () => ipcRenderer.send('companion-open-terminal'),
  showContextMenu: () => ipcRenderer.send('companion-context-menu'),
});
