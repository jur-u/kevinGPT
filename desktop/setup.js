const $ = id => document.getElementById(id), GB = n => (n / 1e9).toFixed(1);
let S, brain = 'ollama', have = [], on = false, busy = false, loaded = '', picked = '';
const msg = t => { $('err').textContent = t || ''; }, why = e => String(e.message || e).replace(/^Error invoking remote method '\w+': (Error: )?/, '');
const SIZE = { 'gemma4:12b': '7.6 GB', 'gemma4:e2b': '7.2 GB' };
function opts(el, L, v) { el.replaceChildren(...L.map(m => { const o = document.createElement('option'); o.value = o.textContent = m; return o; })); if (v && L.includes(v)) el.value = v; }
function tab(b) {
  brain = b; document.querySelectorAll('[data-b]').forEach(x => x.setAttribute('aria-pressed', x.dataset.b === (b === 'ollama' ? 'ollama' : 'key')));
  $('free').hidden = b !== 'ollama'; $('paid').hidden = b === 'ollama'; msg(); ready();
}
const ready = () => { $('go').disabled = busy || vbusy || (brain === 'ollama' ? !(on && $('local').value) : !$('cloud').value); };
async function look() {
  if (busy) return; const r = await kevin.ollama(); if (busy) return; const same = r.on === on && r.models.join() === have.join() && $('say').textContent; on = r.on; have = r.models; if (same) return;
  $('local').hidden = !have.length; if (have.length) opts($('local'), have, $('local').value || (have.includes(S.model) ? S.model : have.find(m => m.startsWith('gemma4')) || have[0]));
  $('act').hidden = on && have.length > 0;
  if (!on) { $('say').textContent = 'He thinks with a free app called Ollama. Get it, open it, then come back here.'; $('act').textContent = 'Get Ollama'; }
  else if (!have.length) { $('say').textContent = `Ollama is running. Now he needs a brain. This one fits your computer (${S.gb} GB of memory).`; $('act').textContent = `Download brain (${SIZE[S.best]})`; }
  else $('say').textContent = 'Runs on this computer. Nothing you say leaves it.';
  ready();
}
$('act').onclick = async () => {
  msg(); if (!on) { kevin.getOllama(); return; }
  busy = true; $('act').disabled = true; $('prog').hidden = false; ready();
  try { await kevin.pull(S.best); } catch (e) { msg(why(e)); }
  busy = false; $('act').disabled = false; $('prog').hidden = true; have = ['?']; look();
};
kevin.onPull(d => { if (d.total) { $('prog').firstElementChild.style.width = 100 * d.done / d.total + '%'; $('act').textContent = `${GB(d.done)} of ${GB(d.total)} GB`; } });
async function cloud() {
  const k = $('key').value.trim(), w = $('who').value; if (!k && !(S.hasKey && w === S.brain)) { $('cloud').hidden = true; $('cloud').replaceChildren(); ready(); return; }
  if (loaded === w + k && $('cloud').value) return; msg('Checking your key…');
  try { const r = await kevin.models(w, k); if ($('key').value.trim() !== k || $('who').value !== w) return; loaded = w + k; opts($('cloud'), r.models, r.models.includes(S.model) ? S.model : r.best); $('cloud').hidden = false; msg(); }
  catch (e) { $('cloud').hidden = true; $('cloud').replaceChildren(); loaded = ''; msg(why(e)); } ready();
}
// ---------- his voice ----------
let V = null, vox = 'real', vbusy = false, vnote = '';
function sound() {
  document.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === vox));
  const b = $('vact'); b.hidden = true; if (vbusy) { b.hidden = false; return; }
  if (vox === 'plain') $('vsay').textContent = 'A regular computer voice. Fast, works everywhere, sounds nothing like him.';
  else if (!V) $('vsay').textContent = 'Checking your graphics card…';
  else if (V.have) { $('vsay').textContent = vnote || 'Sounds like the real Kevin. Made on this computer.'; b.textContent = `Delete his voice (${GB(V.size)} GB)`; b.hidden = false; }
  else if (!V.ok) $('vsay').textContent = 'This computer can\'t run his real voice, so he uses the simple one. It needs a graphics card with 6 GB of memory, or a Mac with 16 GB.';
  else { $('vsay').textContent = 'Sounds like the real Kevin. Your computer can run it. Until you download it, he uses the simple one.'; b.textContent = `Download his voice (${GB(V.size)} GB)`; b.hidden = false; }
}
document.querySelectorAll('[data-v]').forEach(x => { x.onclick = () => { if (!vbusy) { vox = x.dataset.v; sound(); } }; });
$('vact').onclick = async () => {
  msg(); vbusy = true; $('vact').disabled = true; ready(); const drop = V.have;
  try {
    if (drop) { $('vact').textContent = 'Deleting…'; await kevin.dropVoice(); vox = 'plain'; vnote = ''; }
    else {
      $('vprog').hidden = false; $('vsay').textContent = 'Keep this window open. If it stops, it picks up where it left off.'; const r = await kevin.getVoice();
      vnote = r.slow ? `It works, but this computer is slow at it: about ${Math.round(r.took)} seconds for a short sentence. The simple voice might be better here.` : `Ready. A short sentence takes about ${Math.max(1, Math.round(r.took))} second${Math.round(r.took) > 1 ? 's' : ''} to make. Click ${$('go').textContent}.`;
    }
  } catch (e) { msg(why(e)); }
  vbusy = false; $('vact').disabled = false; $('vprog').hidden = true; V = await kevin.voice(); sound(); ready();
};
kevin.onVoice(d => { if (d.step) $('vact').textContent = d.step; else { $('vprog').firstElementChild.style.width = 100 * d.done / d.total + '%'; $('vact').textContent = `${GB(d.done)} of ${GB(d.total)} GB`; } });
let t; $('key').oninput = () => { clearTimeout(t); t = setTimeout(cloud, 500); }; $('who').onchange = () => { brain = $('who').value; cloud(); }; $('local').onchange = $('cloud').onchange = ready;
document.querySelectorAll('[data-b]').forEach(x => { x.onclick = () => { tab(x.dataset.b === 'ollama' ? 'ollama' : $('who').value); if (brain !== 'ollama') cloud(); }; });
$('go').onclick = async () => {
  busy = true; ready(); msg('Waking him up…');
  try { await kevin.save({ name: $('name').value, city: $('city').value, brain, model: brain === 'ollama' ? $('local').value : $('cloud').value, key: brain === 'ollama' ? '' : $('key').value, mic: $('mic').value, speaker: $('spk').value, voice: vox }); }
  catch (e) { msg(why(e)); busy = false; ready(); }
};
// ---------- microphone and speaker ----------
const md = navigator.mediaDevices; let stream = null, ctx = null, an = null, turn = 0;
async function devices() {
  await meter();   // the names only show once the microphone is allowed
  const L = await md.enumerateDevices().catch(() => []);
  for (const [id, kind, saved] of [['mic', 'audioinput', S.mic], ['spk', 'audiooutput', S.speaker]]) {
    const el = $(id), now = el.dataset.set ? el.value : saved, names = [...new Set(L.filter(d => d.kind === kind && d.label && !['default', 'communications'].includes(d.deviceId)).map(d => d.label))];
    if (now && !names.includes(now)) names.push(now);
    el.replaceChildren(...['', ...names].map(n => { const o = document.createElement('option'); o.value = n; o.textContent = n || 'Computer\'s default'; return o; })); el.value = now; el.dataset.set = 1;
  }
}
const find = async (kind, label) => label ? ((await md.enumerateDevices()).find(d => d.kind === kind && d.label === label) || {}).deviceId || '' : '';
async function meter() {
  const my = ++turn; if (stream) stream.getTracks().forEach(t => t.stop()); stream = an = null;
  try {
    const id = await find('audioinput', $('mic').dataset.set ? $('mic').value : S.mic), s = await md.getUserMedia({ audio: id ? { deviceId: { exact: id } } : true });
    if (my !== turn) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s; ctx = ctx || new AudioContext(); an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(s).connect(an);
  } catch (e) { stream = null; }
}
const wave = new Float32Array(1024);
setInterval(() => { let v = 0; if (an) { an.getFloatTimeDomainData(wave); v = Math.sqrt(wave.reduce((a, x) => a + x * x, 0) / 1024); } $('lvl').firstElementChild.style.width = Math.min(100, 100 * Math.sqrt(v * 6)) + '%'; }, 60);
$('mic').onchange = meter; md.addEventListener('devicechange', devices);
const hello = new Audio('hello.mp3');
$('try').onclick = async () => { try { await hello.setSinkId(await find('audiooutput', $('spk').value)); hello.currentTime = 0; await hello.play(); msg(); } catch (e) { msg('That speaker didn\'t work. Try another one.'); } };
kevin.state().then(s => { S = s; vox = s.voice; sound(); kevin.voice().then(v => { V = v; if (!vbusy) sound(); }); $('name').value = s.name; $('city').value = s.city; devices(); $('go').textContent = s.first ? 'Wake him up' : 'Save'; if (s.brain !== 'ollama') { $('who').value = s.brain; $('key').placeholder = 'Your key is saved'; } tab(s.brain); if (s.brain !== 'ollama') cloud(); look(); setInterval(look, 3000); });
