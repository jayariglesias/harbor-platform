const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('harborPlatform', {
  status: () => ipcRenderer.invoke('status'),
  live: () => ipcRenderer.invoke('live'),
  inspect: (name) => ipcRenderer.invoke('inspect', name),
  action: (action, name) => ipcRenderer.invoke('action', action, name),
  distros: {
    online: () => ipcRenderer.invoke('distros:online'),
    add: (payload) => ipcRenderer.invoke('distros:add', payload),
    export: (payload) => ipcRenderer.invoke('distros:export', payload),
    move: (payload) => ipcRenderer.invoke('distros:move', payload),
  },
  dialog: {
    file: (filters) => ipcRenderer.invoke('dialog:file', filters),
    folder: () => ipcRenderer.invoke('dialog:folder'),
    save: (options) => ipcRenderer.invoke('dialog:save', options),
  },
  settings: {
    get: (target) => ipcRenderer.invoke('settings:get', target),
    set: (next) => ipcRenderer.invoke('settings:set', next),
  },
  clipboard: {
    read: () => ipcRenderer.invoke('clipboard:read'),
    write: (text) => ipcRenderer.invoke('clipboard:write', text),
  },
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  about: {
    info: () => ipcRenderer.invoke('about:info'),
    update: () => ipcRenderer.invoke('about:update'),
  },
  onResume: (callback) => {
    ipcRenderer.on('harbor:resume', () => callback());
  },
  titleBar: {
    setOverlay: (color) => ipcRenderer.send('titlebar:overlay', color),
  },
  menu: {
    setState: (state) => ipcRenderer.send('menu:state', state),
    getModel: () => ipcRenderer.invoke('menu:model'),
    run: (command) => ipcRenderer.send('menu:run', command),
    onCommand: (callback) => {
      ipcRenderer.on('harbor:menu', (_event, command) => callback(command));
    },
    onModel: (callback) => {
      ipcRenderer.on('harbor:menu-model', (_event, model) => callback(model));
    },
  },
  terminal: {
    open: (id, cols, rows) =>
      ipcRenderer.invoke('terminal:open', id, cols, rows),
    write: (id, data) => ipcRenderer.invoke('terminal:write', id, data),
    resize: (id, cols, rows) =>
      ipcRenderer.send('terminal:resize', id, cols, rows),
    close: (id) => ipcRenderer.invoke('terminal:close', id),
    closeMissing: (ids) => ipcRenderer.invoke('terminal:close-missing', ids),
    onData: (callback) => {
      ipcRenderer.on('terminal:data', (_event, payload) => callback(payload));
    },
    onExit: (callback) => {
      ipcRenderer.on('terminal:exit', (_event, payload) => callback(payload));
    },
  },
});
