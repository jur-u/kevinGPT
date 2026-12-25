const { contextBridge, ipcRenderer } = require('electron');
const call = n => (...a) => ipcRenderer.invoke(n, ...a);
contextBridge.exposeInMainWorld('kevin', {
  state: call('state'), ollama: call('ollama'), getOllama: call('get-ollama'), pull: call('pull'), models: call('models'), save: call('save'),
  onPull: f => ipcRenderer.on('pull', (_, d) => f(d)),
});
