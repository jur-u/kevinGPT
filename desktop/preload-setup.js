const { contextBridge, ipcRenderer } = require('electron');
const call = n => (...a) => ipcRenderer.invoke(n, ...a);
contextBridge.exposeInMainWorld('kevin', {
  state: call('state'), ollama: call('ollama'), getOllama: call('get-ollama'), pull: call('pull'), models: call('models'), save: call('save'), voice: call('voice'), getVoice: call('get-voice'), dropVoice: call('drop-voice'),
  onVoice: f => ipcRenderer.on('voice', (_, d) => f(d)),
  onPull: f => ipcRenderer.on('pull', (_, d) => f(d)),
});
