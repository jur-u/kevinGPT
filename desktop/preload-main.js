// right click opens a small menu. the page itself gets no powers at all
const { ipcRenderer } = require('electron');
window.addEventListener('contextmenu', () => ipcRenderer.send('menu'), true);
