// kevinGPT desktop app: opens the window, starts his server, and keeps everything else out.
const { app, BrowserWindow, Menu, ipcMain, session, shell, safeStorage, systemPreferences, screen } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.quit();
app.enableSandbox();

const TEST = process.argv.includes('--smoke-test');   // used by the automatic builds
// Windows sometimes decides a window is covered when it isn't, and then it stops drawing him
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
if (TEST) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'kevingpt-')));
const DATA = app.getPath('userData'), CFG = path.join(DATA, 'config.json'), KEYF = path.join(DATA, 'key.bin');
const TOKEN = crypto.randomBytes(32).toString('hex');
const OLLAMA = 'http://127.0.0.1:11434';
let win = null, setup = null, server = null, origin = null, quitting = false;

// ---------- settings ----------
const readCfg = () => { try { return JSON.parse(fs.readFileSync(CFG, 'utf8')); } catch { return null; } };
const writeCfg = c => fs.writeFileSync(CFG, JSON.stringify(c, null, 1), { mode: 0o600 });
// the AI key is locked with the computer's own password store (Keychain on Mac, DPAPI on Windows)
const readKey = () => { try { return safeStorage.decryptString(fs.readFileSync(KEYF)); } catch { return ''; } };
function writeKey(k) {
  if (!k) { fs.rmSync(KEYF, { force: true }); return; }
  if (!safeStorage.isEncryptionAvailable()) throw new Error('This computer has no safe place to keep the key.');
  fs.writeFileSync(KEYF, safeStorage.encryptString(k), { mode: 0o600 });
}

// ---------- his server ----------
function startServer() {
  stopServer();
  const env = { ...process.env, KEVIN_DATA: DATA, KEVIN_TOKEN: TOKEN, KEVIN_KEY: readKey(), KEVIN_PARENT: String(process.pid), PYTHONUNBUFFERED: '1', PYTHONUTF8: '1' };
  const exe = path.join(process.resourcesPath, 'server', process.platform === 'win32' ? 'kevin-server.exe' : 'kevin-server');
  const [cmd, args] = app.isPackaged ? [exe, []] : [process.env.KEVIN_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), [path.join(__dirname, '..', 'server', 'server.py')]];
  return new Promise((ok, no) => {
    const s = server = spawn(cmd, args, { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const late = setTimeout(() => no(new Error('Kevin took too long to wake up.')), 120000);
    let buf = '';
    s.stdout.on('data', d => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        const m = /^KEVIN-READY (\d+)$/.exec(line);
        if (m) { clearTimeout(late); origin = `http://127.0.0.1:${m[1]}`; ok(); }
        else if (line === 'KEVIN-SETTINGS') openSetup();
        else if (line) console.log('kevin:', line);
      }
    });
    s.stderr.on('data', d => console.error('kevin:', String(d).trim()));
    s.on('error', e => { clearTimeout(late); no(e); });
    s.on('exit', c => { clearTimeout(late); if (server === s) server = null; if (!quitting) no(new Error('Kevin stopped (' + c + ').')); });
  });
}
function stopServer() { const s = server; server = null; if (s) { s.removeAllListeners('exit'); s.kill(); } }

// ---------- windows ----------
const safe = preload => ({ preload: path.join(__dirname, preload), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, backgroundThrottling: false, devTools: !app.isPackaged });
function lock(w) {
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.webContents.on('will-attach-webview', e => e.preventDefault());
}
function openKevin() {
  const a = screen.getPrimaryDisplay().workAreaSize, k = Math.min(1, (a.width - 40) / 1280, (a.height - 80) / 720);
  win = new BrowserWindow({ width: Math.round(1280 * k), height: Math.round(720 * k), useContentSize: true, minWidth: 640, minHeight: 360, backgroundColor: '#000000', title: 'kevinGPT', autoHideMenuBar: true, webPreferences: safe('preload-main.js') });
  win.setAspectRatio(16 / 9); lock(win);
  win.on('closed', () => { win = null; });
  watch(win);
  return win.loadURL(origin + '/');
}
// is he past the intro? 'no answer' also counts as no
const awake = w => Promise.race([w.webContents.executeJavaScript('!!window.__k&&!window.__k.booting').catch(() => false), new Promise(r => setTimeout(r, 4000, false))]);
function watch(w) {   // if he freezes or crashes while waking up, wake him up again by himself
  let tries = 0, since = Date.now();
  const again = () => { if (w.isDestroyed() || tries++ >= 2) return; since = Date.now(); console.log('waking him up again'); w.webContents.reload(); };
  w.webContents.on('render-process-gone', (e, d) => { if (!quitting && d.reason !== 'clean-exit') setTimeout(again, 500); });
  const t = setInterval(async () => {
    if (w.isDestroyed()) return clearInterval(t);
    if (await awake(w).catch(() => false)) return clearInterval(t);
    if (!w.isDestroyed() && Date.now() - since > 90000) { since = Date.now(); w.webContents.forcefullyCrashRenderer(); }
  }, 5000);
}
function openSetup() {
  if (setup) { setup.focus(); return; }
  const room = screen.getPrimaryDisplay().workAreaSize.height - 60;
  setup = new BrowserWindow({ width: 640, height: Math.min(980, room), useContentSize: true, resizable: false, maximizable: false, fullscreenable: false, backgroundColor: '#000000', title: 'kevinGPT settings', autoHideMenuBar: true, webPreferences: safe('preload-setup.js') });
  lock(setup); setup.on('closed', () => { setup = null; if (pulling) pulling.abort(); if (getting) getting.abort(); if (!win && !quitting && !starting) app.quit(); });
  return setup.loadFile(path.join(__dirname, 'setup.html'));
}
const popup = () => Menu.buildFromTemplate([
  { label: 'Settings…', click: openSetup },
  { label: 'Full screen', click: () => win && win.setFullScreen(!win.isFullScreen()) },
  { type: 'separator' }, { label: 'Quit kevinGPT', click: () => app.quit() }]);
function menu() {
  const mac = process.platform === 'darwin', set = { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: openSetup };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'kevinGPT', submenu: [...(mac ? [{ role: 'about' }, { type: 'separator' }] : []), set, { type: 'separator' }, { role: 'quit' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'togglefullscreen', accelerator: mac ? 'Ctrl+Cmd+F' : 'F11' }] }]));
}

// ---------- what the settings window may ask for ----------
let pulling = null, starting = false;
const fromSetup = e => setup && e.sender === setup.webContents;
const only = f => (e, ...a) => { if (!fromSetup(e)) throw new Error('no'); return f(...a); };
const str = (s, n) => String(s ?? '').trim().slice(0, n);
async function json(url, opt = {}, ms = 15000) {
  const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(ms) });
  if (!r.ok) { const e = new Error(r.status === 401 || r.status === 403 ? 'That key didn\'t work.' : 'They said no (' + r.status + ').'); throw e; }
  return r.json();
}
ipcMain.handle('state', only(() => {
  const c = readCfg() || {}, gb = Math.round(os.totalmem() / 2 ** 30);
  return { name: c.name || '', city: c.city || '', brain: c.brain || 'ollama', model: c.model || '', mic: c.mic || '', speaker: c.speaker || '', voice: c.voice || 'real', hasKey: !!readKey(), gb, best: gb >= 15 ? 'gemma4:12b' : 'gemma4:e2b', first: !readCfg() };
}));
ipcMain.handle('ollama', only(async () => {
  try { return { on: true, models: (await json(OLLAMA + '/api/tags', {}, 2500)).models.map(m => m.name) }; } catch { return { on: false, models: [] }; }
}));
ipcMain.handle('get-ollama', only(() => shell.openExternal('https://ollama.com/download')));
ipcMain.handle('pull', only(async name => {
  if (!/^[\w.:/-]{2,80}$/.test(name)) throw new Error('That isn\'t a model name.');
  pulling = new AbortController();
  try {
    const r = await fetch(OLLAMA + '/api/pull', { method: 'POST', body: JSON.stringify({ model: name }), signal: pulling.signal });
    if (!r.ok) throw new Error('Ollama said no (' + r.status + ').');
    let buf = ''; const dec = new TextDecoder(), parts = {};
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true }); let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue;
        const d = JSON.parse(line); if (d.error) throw new Error(d.error);
        if (d.digest && d.total) parts[d.digest] = [d.completed || 0, d.total];
        const v = Object.values(parts), t = v.reduce((a, b) => a + b[1], 0);
        if (setup) setup.webContents.send('pull', { done: v.reduce((a, b) => a + b[0], 0), total: t });
      }
    }
    return true;
  } finally { pulling = null; }
}));
// ---------- Kevin's real voice: two model files, one exact version, checked after the download ----------
const VMODEL = 'https://huggingface.co/DennisHuang648/VoxCPM2-GGUF/resolve/169f64d8b98bbaab1761e4ca3a83e6af653456cc/';
const VFILES = [['base.gguf', 'VoxCPM2-BaseLM-Q8_0.gguf', 1727309920, '0113177abd11303503bf0b705e1613ec5f0a8508cc74a7dfd0f99312b962a962'], ['acoustic.gguf', 'VoxCPM2-Acoustic-F16.gguf', 1825096352, '5bde898488ad635ff55d24da53543768fa33d5e5cdc538ce190e5ef831038e85']];
const VDIR = path.join(DATA, 'voice'), VALL = VFILES.reduce((a, f) => a + f[2], 0), size = p => { try { return fs.statSync(p).size; } catch { return 0; } };
const inside = (...p) => app.isPackaged ? path.join(process.resourcesPath, 'server', '_internal', ...p) : path.join(__dirname, '..', ...p);
const ENGINE = inside('engine', process.platform === 'win32' ? 'kevin-voice.exe' : 'kevin-voice');
const gotVoice = () => VFILES.every(f => size(path.join(VDIR, f[0])) === f[2]);
let getting = null, card = null;
function run(args, ms, opt = {}, input = '') {   // runs the voice program once and gives back what it said
  return new Promise((ok, no) => {
    const p = spawn(ENGINE, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], ...opt }), out = [], at = []; let n = 0;
    const t = setTimeout(() => p.kill(), ms);
    p.stdout.on('data', d => { out.push(d); n += d.length; at.push([n, Date.now()]); }); p.stdin.on('error', () => {});
    p.on('error', e => { clearTimeout(t); no(e); }); p.on('close', () => { clearTimeout(t); ok({ out: Buffer.concat(out), at }); }); p.stdin.end(input);
  });
}
async function graphics() {
  if (card) return card;
  let m = null; try { m = /^GPU (\d+) (own|shared) (.*)$/m.exec((await run(['--gpu'], 30000)).out.toString()); } catch {}
  return card = m ? { gb: Math.round(m[1] / 1024), ok: +m[1] >= (m[2] === 'own' ? 5800 : 7000), name: m[3].trim().slice(0, 60) } : { ok: false, name: '' };
}
ipcMain.handle('voice', only(async () => ({ ...await graphics(), have: gotVoice(), size: VALL })));
ipcMain.handle('get-voice', only(() => getVoice()));
async function getVoice(extra) {
  if (getting) throw new Error('Already on it.');
  getting = new AbortController(); const tell = d => { if (setup) setup.webContents.send('voice', d); };
  try {
    fs.mkdirSync(VDIR, { recursive: true }); let before = 0;
    const need = VALL - VFILES.reduce((a, f) => a + Math.min(f[2], size(path.join(VDIR, f[0])) || size(path.join(VDIR, f[0] + '.part'))), 0), disk = fs.statfsSync(VDIR);
    if (disk.bavail * disk.bsize < need + 1e9) throw new Error('Not enough space on this computer. It needs about 5 GB free.');
    for (const [name, far, total, want] of VFILES) {
      const file = path.join(VDIR, name), part = file + '.part';
      if (size(file) !== total) {
        for (let turn = 0; size(part) < total; turn++) {   // picks up where it stopped if the internet drops
          const from = size(part);
          try {
            const r = await fetch(VMODEL + far, { headers: from ? { Range: `bytes=${from}-` } : {}, signal: getting.signal });
            if (!r.ok) throw new Error('The download site said no (' + r.status + ').');
            const f = fs.createWriteStream(part, { flags: from && r.status === 206 ? 'a' : 'w' }); let n = r.status === 206 ? from : 0, last = 0;
            try {
              for await (const b of r.body) {
                if (!f.write(b)) await new Promise((ok, no) => { const end = e => { f.off('drain', end); f.off('error', end); e ? no(e) : ok(); }; f.on('drain', end); f.on('error', end); });
                n += b.length; if (n > total) throw new Error('That isn\'t the right file.'); if (Date.now() - last > 200) { last = Date.now(); tell({ done: before + n, total: VALL }); }
              }
            } finally { await new Promise(ok => { f.on('close', ok); f.on('error', ok); f.end(); }); }
          } catch (e) { if (getting.signal.aborted || turn > 5) throw e; await new Promise(r => setTimeout(r, 3000)); }
        }
        tell({ step: 'Checking the file…' });
        const h = crypto.createHash('sha256'); for await (const b of fs.createReadStream(part, { highWaterMark: 1 << 22 })) h.update(b);
        if (h.digest('hex') !== want) { fs.rmSync(part, { force: true }); throw new Error('The download got damaged. Try again.'); }
        fs.renameSync(part, file);
      }
      before += total;
    }
    tell({ step: 'Trying it out…' }); return await tryVoice(extra);
  } finally { getting = null; }
}
async function tryVoice(extra = []) {   // says two lines and times the second one. the first one includes warming up
  fs.copyFileSync(inside('voice', 'kevin.voice'), path.join(VDIR, 'kevin.voice'));
  const r = await run(['base.gguf', 'acoustic.gguf', 'kevin.voice', ...extra], 600000, { cwd: VDIR }, '1\tYo, what is good?\n1\tBro, it is three in the morning. Go to sleep, dog.\n');
  let i = 0; const line = () => { const e = r.out.indexOf(10, i), s = r.out.toString('latin1', i, e); i = e + 1; return s; }, when = n => (r.at.find(a => a[0] >= n) || [0, 0])[1];
  const ready = line(); if (!ready.startsWith('READY')) throw new Error('His voice won\'t start on this computer, so he keeps the simple one.');
  const S = []; for (let k = 0; k < 2; k++) { const m = /^WAV (\d+) (\d+)$/.exec(line()); if (!m) throw new Error('His voice won\'t start on this computer, so he keeps the simple one.'); i += m[1] * 2; S.push([when(i), m[1] / m[2]]); }
  const took = (S[1][0] - S[0][0]) / 1000; return { took: +took.toFixed(1), slow: took / S[1][1] > 2.5, on: ready.slice(6), secs: +S[1][1].toFixed(1) };
}
ipcMain.handle('drop-voice', only(async () => {
  const c = readCfg(); starting = true;
  try {
    if (c) stopServer(); await new Promise(r => setTimeout(r, 800));
    if (c) writeCfg({ ...c, voice: 'plain' });
    fs.rmSync(VDIR, { recursive: true, force: true, maxRetries: 10, retryDelay: 400 }); if (c) await launch(); if (setup) setup.focus();
  } finally { starting = false; }
}));
ipcMain.handle('models', only(async (kind, key) => {
  key = str(key, 400) || readKey(); if (!key) throw new Error('Paste your key first.');
  if (kind === 'anthropic') {
    const d = (await json('https://api.anthropic.com/v1/models?limit=100', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } })).data.map(m => m.id);
    return { models: d, best: d.find(m => /haiku/.test(m)) || d[0] };
  }
  const d = (await json('https://api.openai.com/v1/models', { headers: { Authorization: 'Bearer ' + key } })).data
    .filter(m => /^gpt-/.test(m.id) && !/audio|realtime|image|tts|transcribe|search|instruct|codex|moderation|embedding/.test(m.id)).sort((a, b) => b.created - a.created).map(m => m.id);
  return { models: d, best: d.find(m => /mini|luna/.test(m)) || d[0] };
}));
ipcMain.handle('save', only(async s => {
  const old = readCfg() || {}, c = { name: str(s.name, 40), city: str(s.city, 80), brain: ['ollama', 'anthropic', 'openai'].includes(s.brain) ? s.brain : 'ollama', model: str(s.model, 80), mic: str(s.mic, 200), speaker: str(s.speaker, 200), voice: s.voice === 'real' ? 'real' : 'plain' };
  if (!c.model) throw new Error('Pick a brain first.');
  if (c.city && c.city === old.city && old.lat != null) Object.assign(c, { lat: old.lat, lon: old.lon, units: old.units });
  else if (c.city) {
    const [q, ...rest] = c.city.split(',').map(x => x.trim().toLowerCase());
    const hits = (await json('https://geocoding-api.open-meteo.com/v1/search?count=10&name=' + encodeURIComponent(q))).results || [];
    const g = hits.find(h => rest.every(x => [h.admin1, h.country, h.country_code].some(y => (y || '').toLowerCase().startsWith(x)))) || hits[0];
    if (!g) throw new Error('I can\'t find that city.');
    Object.assign(c, { city: [g.name, g.admin1, g.country_code].filter(Boolean).join(', '), lat: +g.latitude.toFixed(2), lon: +g.longitude.toFixed(2), units: g.country_code === 'US' ? 'f' : 'c' });
  }
  if (c.brain === 'ollama') writeKey('');
  else if (str(s.key, 400)) writeKey(str(s.key, 400));
  else if (!readKey() || old.brain !== c.brain) throw new Error('Paste your key first.');
  writeCfg(c); starting = true;
  try { await launch(); if (setup) setup.close(); if (win) { win.show(); win.moveTop(); win.focus(); } } finally { starting = false; }
}));
ipcMain.on('menu', e => { if (win && e.sender === win.webContents) popup().popup({ window: win }); });

// ---------- go ----------
async function launch() {
  if (win) { win.destroy(); win = null; }
  await startServer(); await openKevin();
}
app.whenReady().then(async () => {
  const S = session.defaultSession;
  // only his own page and the settings window get the microphone and speaker, nothing else gets anything
  const mic = (wc, p, o) => ['media', 'speaker-selection'].includes(p) && !!wc && ((!!win && wc === win.webContents && String(o || '').startsWith(origin || 'none')) || (!!setup && wc === setup.webContents && String(o || '').startsWith('file:')));
  S.setPermissionRequestHandler((wc, p, cb, d) => cb(mic(wc, p, d.requestingUrl) && !(d.mediaTypes || []).includes('video')));
  S.setPermissionCheckHandler((wc, p, o) => mic(wc, p, o));
  S.webRequest.onBeforeSendHeaders({ urls: ['http://127.0.0.1:*/*'] }, (d, cb) => {
    if (origin && d.url.startsWith(origin + '/')) d.requestHeaders['X-Kevin'] = TOKEN;
    cb({ requestHeaders: d.requestHeaders });
  });
  // the windows may only load his own files. everything online goes through the code above
  S.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !(d.url.startsWith('file://') || d.url.startsWith('blob:') || d.url.startsWith('data:') || d.url.startsWith('devtools:') || (origin && d.url.startsWith(origin + '/'))) }));
  menu();
  if (process.argv.includes('--voice-test')) return voiceTest();
  if (TEST) return smoke();
  try {
    if (process.platform === 'darwin') systemPreferences.askForMediaAccess('microphone').catch(() => {});
    if (readCfg()) await launch(); else await openSetup();
  } catch (e) { const { dialog } = require('electron'); dialog.showErrorBox('kevinGPT', String(e.message || e)); app.quit(); }
});
app.on('second-instance', () => { const w = win || setup; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on('window-all-closed', () => { if (!starting) app.quit(); });
app.on('before-quit', () => { quitting = true; stopServer(); });

async function voiceTest() {   // used by the automatic builds: download his voice for real and make him say something
  try {
    const v = require('child_process').spawnSync(ENGINE, ['--gpu'], { encoding: 'utf8' }); console.log('voice program', v.status === null ? v.error || v.signal : '0x' + (v.status >>> 0).toString(16), v.stdout, v.stderr);
    console.log('card', JSON.stringify(await graphics()));
    let r = null; if (card.name) r = await getVoice().catch(e => { console.log('graphics card:', e.message); return null; });
    if (!r && !gotVoice()) await getVoice(['--cpu']).catch(e => console.log('processor:', e.message));
    if (!r) { const p = require('child_process').spawnSync(ENGINE, ['base.gguf', 'acoustic.gguf', 'kevin.voice', ...(card.name ? [] : ['--cpu'])], { cwd: VDIR, input: '1\tYo.\n', env: { ...process.env, KV_VERBOSE: '1' }, timeout: 300000, maxBuffer: 1e8 }); if (p.status) console.log('why:', p.status, p.signal, String(p.stderr).split('\n').filter(l => l.trim()).slice(-25).join('\nVOICE-LOG ')); }
    if (r) console.log('on the graphics card', JSON.stringify(r));
    else console.log('on the processor', JSON.stringify(await getVoice(['--cpu'])));
    console.log('VOICE-OK', VDIR, r ? 'gpu' : 'cpu'); app.exit(0);
  } catch (e) { console.error('VOICE failed', e); app.exit(1); }
}
async function smoke() {   // opens both windows, takes a picture of each, checks strangers get turned away
  const out = process.env.SMOKE_OUT || '.', wait = ms => new Promise(r => setTimeout(r, ms));
  let at = 'start'; const done = c => { stopServer(); app.exit(c); }, step = s => { at = s; console.log('at', s); };
  setTimeout(() => { console.error('SMOKE stuck at', at); done(1); }, 280000);
  try {
    step('setup window'); await openSetup(); await wait(2500); fs.writeFileSync(path.join(out, 'setup.png'), (await setup.webContents.capturePage()).toPNG());
    step('server'); writeCfg({ name: '', brain: 'ollama', model: 'gemma4:12b' }); starting = true; await launch(); setup.destroy(); win.show(); win.moveTop(); win.focus();
    step('intro');
    for (let i = 0; i < 120 && !(await awake(win)); i++) await wait(1000);   // slow machines need longer for the intro
    await wait(2500);
    fs.writeFileSync(path.join(out, 'kevin.png'), (await win.webContents.capturePage()).toPNG());
    const n = await win.webContents.executeJavaScript('new Promise(r=>{let n=0;const t=performance.now();(function f(){n++;performance.now()-t<2000?requestAnimationFrame(f):r([n,document.visibilityState])})()})'); console.log('face took', await win.webContents.executeJavaScript("window.__k?window.__k.load:'FAILED '+(document.getElementById('himt')||{}).textContent"), 'ms; drew', (n[0] / 2).toFixed(1), 'pictures a second,', n[1]);
    step('talking'); const up = await awake(win);
    const stranger = (await fetch(origin + '/')).status;
    const say = await win.webContents.executeJavaScript('fetch("/api/say",{method:"POST",body:JSON.stringify({text:"yo, it works",timing:true})}).then(r=>r.json()).then(d=>[d.wav.length,d.ph.length])');
    console.log('SMOKE', JSON.stringify({ up, stranger, say }));
    done(up && stranger === 403 && say[0] > 10000 && say[1] > 5 ? 0 : 1);
  } catch (e) { console.error('SMOKE failed', e); done(1); }
}
