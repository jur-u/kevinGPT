(async()=>{
const $=id=>document.getElementById(id),W=320,H=180,T0=performance.now(),body=document.body,stage=$('stage');body.classList.add('boot');
const store={get(k,d){try{return JSON.parse(localStorage.getItem('kgpt.'+k))??d;}catch(e){return d;}},set(k,v){try{localStorage.setItem('kgpt.'+k,JSON.stringify(v));}catch(e){}}};
const lerp=(a,b,t)=>a+(b-a)*t,cl=(x,a=0,b=1)=>x<a?a:x>b?b:x,ss=(a,b,x)=>{x=cl((x-a)/(b-a));return x*x*(3-2*x);},rnd=a=>a[Math.random()*a.length|0],wait=ms=>new Promise(r=>setTimeout(r,ms)),esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function fit(){const s=Math.min(innerWidth/1280,innerHeight/720);stage.style.transform=`scale(${s}) translate(-50%,-50%)`;}fit();addEventListener('resize',fit);
const grab=async u=>{for(let i=0;;i++)try{const r=await fetch(u);if(!r.ok)throw new Error(u);return r;}catch(e){if(i>=7)throw e;await new Promise(r=>setTimeout(r,250*(i+1)));}};   // a busy computer can drop a request: ask again
const j=u=>grab(u).then(r=>r.json()),SAY=await j('lines.json'),CLIPS=await j('clips.json').catch(()=>({}));
const clean=s=>String(s).replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/[\u2013\u2014]/g,'-').replace(/\u2026/g,'...').normalize('NFD').replace(/[^\x20-\x7e]/g,'');
// little pixel pictures
const dots=(m,p=5,r=2.1,x0=0,y0=0)=>m.map((l,y)=>[...l].map((c,x)=>c==='#'?`<rect x="${x0+x*p}" y="${y0+y*p}" width="${p+.05}" height="${p+.05}"/>`:'').join('')).join(''),dotSvg=m=>`<svg viewBox="0 0 ${m[0].length*5} ${m.length*5}">${dots(m)}</svg>`;
// ================= sound: tiny square-wave blips =================
const snd={ctx:null,out:null,vol:store.get('vol',.8),ui:true,voice:true,an:null,buf:null};
// which microphone and speaker to use, picked in the settings. empty or unplugged = whatever the computer uses
const DEV=fetch('/api/devices').then(r=>r.json()).catch(()=>({}));
async function devId(kind,label){if(!label)return'';try{return((await navigator.mediaDevices.enumerateDevices()).find(d=>d.kind===kind&&d.label===label)||{}).deviceId||'';}catch(e){return'';}}
async function openMic(){const id=await devId('audioinput',(await DEV).mic);return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,...(id?{deviceId:{exact:id}}:{})}});}
async function setOut(){if(!snd.ctx||!snd.ctx.setSinkId)return;const id=await devId('audiooutput',(await DEV).speaker);try{if((snd.ctx.sinkId||'')!==id)await snd.ctx.setSinkId(id);}catch(e){}}
if(navigator.mediaDevices)navigator.mediaDevices.addEventListener('devicechange',setOut);
function audio(){if(!snd.ctx){try{snd.ctx=new AudioContext();}catch(e){return null;}const c=snd.ctx;snd.out=c.createGain();snd.out.gain.value=snd.vol;const cp=c.createDynamicsCompressor();snd.out.connect(cp).connect(c.destination);
  snd.fx=c.createBiquadFilter();snd.fx.type='lowpass';snd.fx.frequency.value=5200;snd.fx.connect(snd.out);const d=c.createDelay(.5),f=c.createGain(),e=c.createGain();d.delayTime.value=.135;f.gain.value=.38;e.gain.value=.4;snd.echo=e;e.connect(d);d.connect(f).connect(d);d.connect(snd.out);
  snd.an=c.createAnalyser();snd.an.fftSize=512;snd.buf=new Uint8Array(512);snd.an.connect(snd.out);setOut();}
 if(snd.ctx.state==='suspended')snd.ctx.resume();return snd.ctx;}
function bip(f,t,d,g=.03,o={}){const c=snd.ctx,s=c.createOscillator(),a=c.createGain(),at=c.currentTime+t;s.type=o.w||'square';s.frequency.setValueAtTime(f,at);if(o.to)s.frequency.exponentialRampToValueAtTime(o.to,at+d);a.gain.setValueAtTime(o.a?0.0001:g,at);if(o.a)a.gain.linearRampToValueAtTime(g,at+o.a);a.gain.setValueAtTime(g,at+Math.max(o.a||0,d*.6));a.gain.linearRampToValueAtTime(.0001,at+d);s.connect(a);a.connect(snd.fx);if(o.e)a.connect(snd.echo);s.start(at);s.stop(at+d+.02);}
const fx=f=>()=>{if(audio()&&snd.ui)f();},sfx={
 word:fx(()=>bip(1500+Math.random()*500,0,.014,.007)),
 boot:fx(()=>{[[110,.2],[164.8,.35],[220,.5],[277.2,.65]].forEach(([f,t])=>bip(f,t,2.9-t*.4,.045,{w:'triangle',a:.9,e:1}));for(let i=0;i<14;i++)bip([220,277.2,329.6,440,554.4][i%5]*(1+(i/5|0)),.85+i*.075,.05,.006+i*.0011,{e:1});[[880,2.05],[1108.7,2.17],[1318.5,2.29],[1760,2.41]].forEach(([f,t],i)=>bip(f,t,i>2?.4:.09,.028,{e:1}));bip(660,3.05,.3,.02,{to:165});for(let i=0;i<9;i++)bip(200+i*70,3.4+i*.09,.03,.012);}),
 tap:fx(()=>bip(990,0,.025,.022)),ok:fx(()=>{bip(660,0,.05,.028);bip(990,.05,.07,.028);}),back:fx(()=>{bip(660,0,.05,.026);bip(440,.05,.07,.026);}),
 up:fx(()=>bip(330,0,.09,.026,{to:880})),down:fx(()=>bip(880,0,.09,.026,{to:330})),mic:fx(()=>{bip(523.3,0,.05,.03);bip(784,.05,.05,.03);bip(1046.5,.1,.09,.03,{e:1});}),off:fx(()=>{bip(784,0,.05,.028);bip(523.3,.05,.09,.028);}),
 send:fx(()=>[523.3,659.3,784,1046.5].forEach((f,i)=>bip(f,i*.035,.04,.026))),poke:fx(()=>bip(180+Math.random()*340,0,.09,.035,{to:90+Math.random()*900})),pop:fx(()=>{bip(1400,0,.03,.022);bip(1900,.03,.05,.022,{e:1});}),bub:fx(()=>bip(500+Math.random()*300,0,.035,.012)),err:fx(()=>{bip(196,0,.12,.035);bip(147,.12,.18,.035);}),z:fx(()=>bip(130,0,.25,.008,{w:'triangle',to:98}))};
// ================= a light bit crush, on everything he says =================
const CRUSH={rate:12000,bits:7,mix:.45},crushed=new WeakSet();
function crush(buf){if(crushed.has(buf))return buf;crushed.add(buf);const x=buf.getChannelData(0),sr=buf.sampleRate,n=Math.max(2,Math.round(sr/CRUSH.rate)),N=x.length,h=n*6,k=[];let S=0,pk=.01,a=0,b=0;
 for(let i=-h;i<=h;i++){const u=i/n,w=(i?Math.sin(Math.PI*u)/(Math.PI*u):1)*(.5+.5*Math.cos(Math.PI*i/(h+1)));k.push(w);S+=w;}
 for(let i=0;i<N;i++)pk=Math.max(pk,Math.abs(x[i]));const g=.9/pk,q=2**(CRUSH.bits-1),m=CRUSH.mix,y=new Float32Array(N);
 for(let i=0;i<N;i+=n){let s=0;for(let j=Math.max(0,h-i),e=Math.min(2*h,h+N-1-i);j<=e;j++)s+=x[i+j-h]*k[j];s=Math.round(s/S*g*q)/q/g;for(let j=i;j<i+n&&j<N;j++)y[j]=x[j]*(1-m)+s*m;}
 for(let i=0;i<N;i++){a+=x[i]*x[i];b+=y[i]*y[i];}const r=Math.min(Math.sqrt(a/(b||1)),1.5);for(let i=0;i<N;i++)x[i]=Math.max(-1,Math.min(1,y[i]*r));return buf;}
// ================= state =================
let kev=null,boot=0,booting=true,amp=0,micLvl=0,busy=false,demo=false,net=null,lastSay='',playing=false,miming=false,src=null,rec=null,chunks=[],stream=null,ma=null,mb=null,stopT=0,hearing=false;
let hist=store.get('hist',[]),YOU=null,KT=null,mode='live',moodI=0,moodT=0,hOff=0,hVel=0,hT=0,press=null,val='',shift=true,sym=false;
const parts=[],ky=11;
function burst(x,y,n,v=1,sp=46){for(let i=0;i<n;i++){const a=Math.random()*6.283,s=sp*(.3+Math.random()*.9);parts.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-14,t:0,d:.35+Math.random()*.45,v});}}
// one place decides what is on screen: live, menu, kb, moods, hist
function setMode(m){mode=m;for(const k of['menu','kb','moods','hist','colors'])body.classList.toggle('m-'+k,k===m);}
// ================= words: beside him: yours small and slanted, his big =================
const me=$('me'),himBox=$('him'),himT=$('himt');
function clearYou(){YOU=null;me.className='gone';}
function clearHim(){KT=null;$('tile').className='gone';himBox.classList.add('gone');}
function you(s){YOU={t:performance.now(),end:0};me.textContent=clean(s);me.className='up';}
function him(s,o={}){s=clean(s);const ws=s.split(/\s+/).filter(Boolean);himT.innerHTML=ws.map(w=>`<span style="--n:${w.length};--d:${Math.min(260,60+w.length*26)}ms">${esc(w)}</span>`).join(' ');himT.style.transform='';himBox.className=o.v?'soft':'';const sp=[...himT.children],top=sp.length?sp[0].offsetTop:0;KT={sp,pg:sp.map(e=>Math.round((e.offsetTop-top)/60)/4|0),n:0,p:0,count:sp.length,at:null,end:0,len:s.length};return KT;}
function showAll(K,hold){if(!K)return;while(K.n<K.count)K.sp[K.n++].className='s';if(K.count)page(K,K.pg[K.count-1]);K.at=null;K.end=performance.now()+(hold||cl(1800+K.len*28,2600,6500));}
function page(K,p){if(K.p===p||KT!==K)return;K.p=p;himT.style.transform=`translateY(${-p*240}px)`;}
function words(now){if(YOU&&YOU.end&&now>YOU.end)clearYou();const K=KT;if(!K)return;
 if(K.at)while(K.n<K.count&&now>=K.at(K.n)){page(K,K.pg[K.n]);K.sp[K.n++].className='s';if(playing)sfx.word();}
 if(K.n&&YOU&&!YOU.end)YOU.end=me.offsetHeight>999?now:now+60000;if(K.end&&now>K.end){clearHim();clearYou();}}
let TILE=null;
// ================= talking =================
const flag=()=>body.classList.toggle('busy',busy||hearing);
function hush(){run++;if(src){try{src.onended=null;src.stop();}catch(e){}src=null;}playing=miming=false;if(kev)kev.hush();if(KT)showAll(KT,900);}
// words from a reply, how long each sound lasts -> when each word starts
function wordTimes(ph){const ws=[];let t=0,open=false;for(const[p,ms]of ph){if(/^[\s$^_]$/.test(p))open=false;else if(!open&&!/^[.,!?;:"'-]$/.test(p)){ws.push(t);open=true;}t+=ms;}return ws;}
const pick2=(ws,n,i)=>ws[ws.length===n?i:Math.min(ws.length-1,Math.floor(i*ws.length/n))]||0;
let run=0,clipEnd=0;
function play(buf,ph,at){const t0=performance.now()+(at-snd.ctx.currentTime)*1000+(snd.ctx.outputLatency||0)*1000;src=snd.ctx.createBufferSource();src.buffer=crush(buf);src.connect(snd.an);src.start(at);const my=run;setTimeout(()=>{if(my===run)kev.speak(ph,t0-35);},Math.max(0,t0-performance.now()-60));return t0;}
// a real recording of Kevin
let lastClip={};async function clip(k,quiet){const L=CLIPS[k];if(!L||!L.length||!snd.voice||!audio())return false;const c=rnd(L.length>1?L.filter(x=>x!==lastClip[k]):L);lastClip[k]=c;
 try{if(!c.b)c.b=await snd.ctx.decodeAudioData(await(await fetch('clips/'+c.f)).arrayBuffer());}catch(e){return false;}
 if(playing||miming||(quiet&&!busy))return false;run++;const K=him(c.t),at=snd.ctx.currentTime+(bub?.22:.06),ws=wordTimes(c.ph),t0=play(c.b,c.ph,at);playing=true;clipEnd=at+c.b.duration;K.at=i=>t0+pick2(ws,K.count,i)-40;
 const me=src;me.onended=()=>{if(src!==me)return;playing=false;src=null;kev.hush();if(KT===K)showAll(K,1500);};return true;}
async function real(k){if(!await clip(k)&&SAY[k])mutterText(line(k));}
const cut=s=>{const L=(s.match(/[^.!?]+[.!?]+["']?|[^.!?]+$/g)||[s]).map(x=>x.trim()).filter(Boolean),o=[];for(const x of L){if(o.length&&(o[o.length-1].length<14||x.length<9))o[o.length-1]+=' '+x;else o.push(x);}return o;};
async function say(s,mood,special){lastSay=s;let K=null;const my=++run,open=()=>{if(busy){busy=false;flag();think(false);}};
 if(special&&await clip(special)){open();return;}
 if(snd.voice&&!demo&&audio())try{const C=cut(clean(s)),get=t=>fetch('/api/say',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:t,timing:true})}).then(r=>{if(!r.ok)throw 0;return r.json();}).then(async d=>{const b=atob(d.wav),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return{ph:d.ph,buf:await snd.ctx.decodeAudioData(u.buffer)};});
  let nx=get(C[0]),end=0,w0=0;K=null;const W0=[];
  for(let i=0;i<C.length;i++){const d=await nx;if(my!==run&&K)return;if(i+1<C.length){nx=get(C[i+1]);nx.catch(()=>{});}
   if(!K){while(playing)await wait(60);open();run=my;K=him(C.join(' '));if(TILE){tile(TILE);TILE=null;}K.at=j=>W0[j]??Infinity;K.cur=true;}
   if(KT!==K)return;const at=Math.max(snd.ctx.currentTime+(i?.07:.2),end+.1),n=C[i].split(/\s+/).filter(Boolean).length,ws=wordTimes(d.ph),t0=play(d.buf,d.ph,at);playing=true;for(let j=0;j<n;j++)W0[w0+j]=t0+pick2(ws,n,j)-40;w0+=n;end=at+d.buf.duration;
   const last=i===C.length-1,me=src;if(last)me.onended=()=>{if(my!==run)return;playing=false;src=null;kev.hush();if(KT===K)showAll(K);idleReset();if(mood&&kev.S[mood])setTimeout(()=>{if(!busy&&!playing&&!miming)kev.mood(mood);},250);};}
  return;}catch(e){console.warn('voice',e);if(K)return;}
 open();K=him(s);if(TILE){tile(TILE);TILE=null;}mouth(s,K,()=>{playing=miming=false;kev.hush();if(KT===K)showAll(K);idleReset();if(mood&&kev.S[mood])setTimeout(()=>{if(!busy&&!playing&&!miming)kev.mood(mood);},250);});}
function mouth(s,K,done){const t0=performance.now()+200,m=kev.mime(s,t0);miming=true;K.at=i=>m.at[Math.min(i,m.at.length-1)];setTimeout(()=>{if(miming&&KT===K)done();},m.end-performance.now()+150);}
// said to himself: words and lips, no voice
function mumble(s,mood){if(busy||playing||miming||rec)return;const K=him(s,{v:205});K.cur=true;mouth(s,K,()=>{miming=false;kev.hush();showAll(K);if(mood)setTimeout(()=>{if(!busy&&!playing)kev.mood(mood);},200);});}
function mutterText(s){const K=him(s,{v:205}),t=performance.now();K.at=i=>t+i*110;setTimeout(()=>{if(KT===K)showAll(K,1500);},K.count*110+60);}
const used={};function line(k){const a=SAY[k],u=used[k]=used[k]||[];let c=a.filter(x=>!u.includes(x));if(!c.length){u.length=0;c=a;}const s=rnd(c);u.push(s);return s.replace('{t}',new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}).toLowerCase());}
const DEMO=[['yo, what\'s good? this is just the preview, my real brain lives on your pc.','smirk_a'],['bro, that\'s actually kind of fire.','big_smile'],['nah, no way. you\'re lying.','laugh'],['okay okay, i see you.','proud']];let di=0;
async function send(q){q=q.trim();if(!q||busy)return;hush();clearHim();busy=true;flag();sfx.send();you(q);hist.push({role:'user',content:q});think(true);if(Math.random()<.4)setTimeout(()=>{if(busy)clip('think',1);},650);let d;const t=performance.now();
 try{if(demo){await wait(3200);const[r,m]=DEMO[di++%DEMO.length];d={reply:r,mood:m};}else d=await(await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({history:hist.slice(-12)})})).json();if(!demo)brain(!d.offline);}catch(e){d={reply:'something broke on my end. try me again.',offline:true};}
 const s=d.reply||'...';if(!d.offline)hist.push({role:'assistant',content:s});else hist.pop();hist=hist.slice(-40);store.set('hist',hist);if(performance.now()-t<700)await wait(500);say(s,d.mood,d.offline&&!demo?'offline':0);if('look'in d)art(d.look);if(d.tile)TILE=d.tile;if(d.mine)timers();}
// ================= thinking =================
const IC={burger:['..#######..','.#########.','##.#.#.#.##','###########','...........','###########','.#.##.##.#.','###########','.#########.'],pizza:['###########','##.......##','.#.##....#.','.##.....##.','..#...##.#.','..##..##...','...#...#...','...##.##...','....###....','.....#.....'],what:['..#####..','.##...##.','......##.','.....##..','....##...','....##...','.........','....##...','....##...'],pad:['...........','.#########.','##.###.#.##','#...##...##','##.###.#.##','###########','###.....###','##.......##'],cat:['#.......#..','##.....##..','#########..','#.##.##.#..','#########..','####.####..','.#######..#','..#####..##'],cd:['...#####...','.##.....##.','.#...#...#.','#...###...#','#..##.##..#','#...###...#','.#...#...#.','.##.....##.','...#####...'],fish:['.....###...#','..#######.##','.##.########','############','.###########','..#######.##','.....###...#'],zap:['.....##','....##.','...##..','..#####','.#####.','...##..','..##...','.##....','##.....'],sock:['.#####..','.#...#..','.#####..','.#####..','.#####..','.######.','.#######','..######'],yes:['##','##','##','##','##','..','##','##']};
const CLOUD=[[66,82,32],[98,52,38],[142,48,36],[170,78,32],[132,92,30],[92,94,28]];let bub=null,tk=0,ti=0;
$('cloud').innerHTML=CLOUD.map(([x,y,r])=>`<circle class="o" cx="${x}" cy="${y}" r="${r}"/>`).join('')+CLOUD.map(([x,y,r])=>`<circle class="n" cx="${x}" cy="${y}" r="${r-3.5}"/>`).join('')+'<g fill="#fff" id="ic"></g>';
function pic(k){const g=$('ic'),n=g.cloneNode(false),s=IC[k];n.innerHTML=s?dots(s,5,2.2,118-s[0].length*2.5,70-s.length*2.5):[0,1,2].map(i=>`<rect class="w${i+1}" x="${90+i*24}" y="66" width="10" height="10"/>`).join('');g.replaceWith(n);}
function think(v){const n=performance.now(),b=$('bub');if(v){bub={ic:null,next:n+1700,end:0};tk=0;ti=0;b.className='';void b.offsetWidth;pic(null);b.className='on';body.classList.add('thk');}else{body.classList.remove('thk');if(bub){b.classList.add('bye');burst(178,72,22,.9,60);sfx.pop();bub=null;setTimeout(()=>{if(!bub)b.className='';},150);}}}
function drawThink(now){if(!bub)return;{if(kev&&!kev.mo&&now>tk){kev.mood(['look_up','look_b','thinking','look_up','look_a','hmm'][ti++%6]);tk=now+1900+Math.random()*700;}
  if(now>bub.next){let k;do k=rnd(Object.keys(IC));while(k===bub.ic||k==='yes');bub.ic=Math.random()<.25?null:k;pic(bub.ic);bub.next=now+1000+Math.random()*500;sfx.bub();}}
}
// ================= microphone =================
const trail=[];
async function mic(){if(busy||hearing)return;if(rec){rec.stop();return;}hush();audio();
 try{stream=stream||await openMic();}catch(e){sfx.err();mutterText(line('nomic'));return;}
 if(!ma){ma=snd.ctx.createAnalyser();ma.fftSize=1024;mb=new Uint8Array(1024);snd.ctx.createMediaStreamSource(stream).connect(ma);}
 clearHim();clearYou();trail.length=0;chunks=[];rec=new MediaRecorder(stream,{mimeType:'audio/webm;codecs=opus'});rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};let heard=false,quiet=0,lastT=0;const t0=performance.now();
 rec.onstop=async()=>{clearTimeout(stopT);rec=null;micLvl=0;ring(0);body.classList.remove('listening');sfx.off();idleReset();const b=new Blob(chunks,{type:'audio/webm'});if(asleep)return;if(!heard||b.size<3000){kev.mood('brow_one');real('quiet');return;}
  hearing=true;flag();try{const d=demo?{text:'(the mic works on the pi)'}:await(await fetch('/api/stt',{method:'POST',headers:{'Content-Type':'audio/webm'},body:b})).json();hearing=false;flag();if(asleep)return;if(d.text)send(d.text);else{kev.mood('tilt_a');real('quiet');}}catch(e){hearing=false;flag();if(asleep)return;sfx.err();kev.mood('tilt_a');mutterText('couldn\'t make that out. say it again.');}};
 sfx.mic();rec.start(250);body.classList.add('listening');stopT=setTimeout(()=>rec&&rec.stop(),15000);
 (function watch(){if(!rec)return;ma.getByteTimeDomainData(mb);let s=0;for(const v of mb){const x=(v-128)/128;s+=x*x;}const l=Math.sqrt(s/1024),n=performance.now();micLvl=cl((l-.012)*9);ring(micLvl);if(n-lastT>45){lastT=n;trail.push(micLvl);if(trail.length>40)trail.shift();}
  if(l>.04&&n-t0>350){heard=true;quiet=0;}else if(heard){quiet=quiet||n;if(n-quiet>1400){rec.stop();return;}}if(!heard&&n-t0>7000){rec.stop();return;}requestAnimationFrame(watch);})();}
const MIC=['..###..','..###..','..###..','..###..','#.###.#','#.###.#','#.###.#','.#...#.','..###..','...#...','...#...','.#####.'];$('mic').querySelector('em').innerHTML=dotSvg(MIC);
const ringEl=$('mic').querySelector('s');function ring(v){ringEl.style.transform=v?`scale(${1+Math.min(1,v)*.25})`:'';}
// ================= swipe up: nine pixel icons on the glass =================
const VOL=[0,.3,.55,.8,1],MO={smile:'smile',big_smile:'big smile',laugh:'laugh',smirk_a:'smirk',side_eye:'side eye',eye_roll:'eye roll',brow_one:'really?',surprised:'surprised',shocked:'shocked',tilt_a:'confused',thinking:'thinking',hmm:'hmm',unimpressed:'unimpressed',annoyed:'annoyed',sad:'sad',angry:'angry',disgusted:'ew',cringe:'cringe',nervous:'nervous',hyped:'hyped',proud:'proud',wink:'wink',yawn:'yawn',scared:'scared',cheeks:'phew',whistle:'whistle',sing:'sing',thumbs:'thumbs up'},MK=Object.keys(MO);
// ================= color wheel: one accent for the whole screen =================
const COLORS=[['lime green','#b8ff2e'],['green','#22d65b'],['mint','#7dffc8'],['teal','#19d3d3'],['sky','#6cc8ff'],['blue','#3b74ff'],['purple','#9a6bff'],['lilac','#d3b0ff'],['pink','#ff8fc7'],['hot pink','#ff3d9a'],['red','#ff3b3b'],['orange','#ff8a1f'],['yellow','#ffe12e'],['white','#ffffff'],['silver','#c3c7ce'],['gray','#7c7c84'],['black','#000000']];
const CN=COLORS.length,CH=23,mod=(a,n)=>((a%n)+n)%n;let INK='#b8ff2e',colI=Math.max(0,COLORS.findIndex(c=>c[0]===store.get('color','sky'))),cPos=colI,cVel=0,cGo=null,cT=0;
function paintColor(){const h=COLORS[colI][1],v=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),blk=h==='#000000',S=body.style;INK=blk?'#ffffff':h;S.setProperty('--acc',h);S.setProperty('--on',blk||v[0]*.3+v[1]*.59+v[2]*.11<118?'#fff':'#0a0a0b');S.setProperty('--ink',INK);S.setProperty('--edge',blk?'#fff':'transparent');}
paintColor();const WH=$('wheel');WH.innerHTML=COLORS.map(([n,h])=>`<div><i style="background:${h}${h==='#000000'?';box-shadow:inset 0 0 0 4px #fff':''}"></i>${n}</div>`).join('');
function turn(){[...WH.children].forEach((e,i)=>{let d=mod(i-cPos+CN/2,CN)-CN/2;const a=Math.abs(d);if(a>3.2){e.style.visibility='hidden';return;}const t=d*.42;e.style.visibility='';e.style.transform=`translateY(${Math.sin(t)*225}px) scale(${Math.max(.3,Math.cos(t)**1.3)})`;e.style.opacity=Math.max(0,1-a*.27);});}
function openColors(){clearYou();clearHim();cPos=colI;cVel=0;cGo=null;cT=performance.now();setMode('colors');turn();}
function spin(now,dt){if(!press){if(cGo==null)cGo=Math.round(cPos);cPos=lerp(cPos,cGo,1-Math.exp(-dt*11));if(Math.abs(cPos-cGo)<.002)cPos=cGo;}turn();const i=mod(Math.round(cPos),CN);if(i!==colI){colI=i;paintColor();store.set('color',COLORS[i][0]);sfx.tap();}if(now-cT>9000&&!press)setMode('live');}
const PIC={modes:['.......##..','......####.','.....######','....##.####','...##...##.','..##...##..','.##...##...','.#...##....','##..##.....','#####......','###........'],settings:['..###......','###.#######','..###......','...........','......###..','#######.###','......###..','...........','.###.......','##.########','.###.......'],home:['.....#.....','....###....','...##.##...','..##...##..','.##.....##.','##.......##','.#.......#.','.#..###..#.','.#..#.#..#.','.#..#.#..#.','.####.####.'],nap:['...####....','..###......','.###.......','.##........','###........','###........','###.......#','.###.....##','.####...##.','..#######..','....###....'],'hey kevinGPT':['...........','.....#...#.','....##..#.#','..####...#.','######.#.#.','######..#..','######.#.#.','..####...#.','....##..#.#','.....#...#.','...........'],volume:['.........##','.........##','.........##','......##.##','......##.##','......##.##','...##.##.##','...##.##.##','##.##.##.##','##.##.##.##','##.##.##.##'],type:['...........','...........','###########','#.........#','#.#.#.#.#.#','#.........#','#.#.#.#.#.#','#.........#','#..#####..#','###########','...........'],moods:['...#####...','.##.....##.','.#.......#.','#..#...#..#','#..#...#..#','#.........#','#.#.....#.#','#..#####..#','.#.......#.','.##.....##.','...#####...'],again:['....####..#','..##....###','.##.....###','.#.....####','##.........','##.........','##.........','.#.......#.','.##.....##.','..##...##..','....###....'],'new chat':['###########','#.........#','#....#....#','#....#....#','#..#####..#','#....#....#','#....#....#','#.........#','####.######','..#.#......','..##.......'],color:['.....#.....','....###....','....###....','...#####...','..#######..','.#########.','.#.#######.','.#.#######.','.##..#####.','..#######..','....###....']};
const MENU=[['settings',()=>'mic, speaker',()=>{close(1);fetch('/api/settings',{method:'POST'}).catch(()=>{});}],['nap',()=>'lights out',()=>{close(1);clip('nap').then(ok=>setTimeout(nod,ok?1900:0));}],['hey kevinGPT',()=>hey?'on':'off',()=>{hey=!hey;store.set('hey',hey);if(hey)listen();else stop();}],
 ['volume',()=>Math.round(snd.vol*100)+'%',()=>{snd.vol=VOL[(VOL.findIndex(v=>v>=snd.vol-.01)+1)%5];store.set('vol',snd.vol);if(snd.out)snd.out.gain.value=snd.vol;}],['modes',()=>ART||'drawings',()=>openPick(1)],
 ['moods',()=>'make a face',()=>openPick(0)],['again',()=>'say it again',()=>{close(1);if(lastSay)say(lastSay);else mutterText(line('empty'));}],
 ['new chat',()=>'forget it all',()=>{close(1);hist=[];store.set('hist',hist);lastSay='';clearYou();mutterText(line('fresh'));kev.mood('surprised');}],['color',()=>COLORS[colI][0],()=>openColors()]];
let sel=4;const RL=$('rail');
// the same row of words does both: faces he can make, and the drawings his friends did of him
let drw=0,modeI=0;const WHO=['normal','bella','christian','kevin','julian','jennezza'];
const pn=()=>drw?WHO.length:MK.length,pi=()=>drw?modeI:moodI,show=()=>{if(drw)art(modeI?WHO[modeI]:'');else kev.mood(MK[moodI]);};
function openPick(d){drw=d;clearYou();clearHim();if(d)modeI=Math.max(0,WHO.indexOf(ART));else art('');setMode('moods');moodT=performance.now();rail();if(!d)show();}
function rail(){const mm=mode==='moods';RL.innerHTML=mm?(drw?WHO:MK.map(k=>MO[k])).map((k,i)=>`<div class="it" data-z="r${i}"><span>${k}</span></div>`).join(''):MENU.map(([n,s],i)=>`<div class="it" data-z="r${i}">${dotSvg(PIC[n])}<span>${n}</span><small>${s()}</small></div>`).join('');place();}
function place(){const mm=mode==='moods',s=mm?pi():sel,p=236,n=RL.children.length;[...RL.children].forEach((e,i)=>{if(!mm){e.classList.toggle('on',i===s);e.querySelector('small').textContent=MENU[i][1]();return;}let d=i-s;if(mm){if(d>n/2)d-=n;if(d<-n/2)d+=n;}const a=Math.abs(d);e.style.transform=`translateX(${d*p}px)`;e.style.opacity=mm&&a>1?0:1;e.style.visibility=mm&&a>2?'hidden':'';e.classList.toggle('on',!d);});}
function step(d){if(mode==='moods'){const i=(pi()+d+pn())%pn();if(drw)modeI=i;else moodI=i;moodT=performance.now();sfx.tap();hush();show();}else{const s=cl(sel+d,0,MENU.length-1);if(s===sel)return;sel=s;sfx.tap();}place();}
// tapping the one in the middle: a face plays again, a drawing gets kept and he says something about it
function chose(){moodT=performance.now();if(!drw)return show();setMode('live');sfx.ok();send(modeI?`go ${WHO[modeI]} mode`:'go back to normal mode');}
function pick(i){if(mode==='moods'){const n=pn();let d=i-pi();if(d>n/2)d-=n;if(d<-n/2)d+=n;if(d)step(d);else chose();return;}const far=i!==sel;sel=i;sfx.ok();place();const run=()=>{if(mode==='menu'){MENU[i][2]();if(mode==='menu')place();}};setTimeout(run,far?150:60);}
function openMenu(){if(rec)rec.stop();sel=4;setMode('menu');rail();sfx.up();status();if(!busy&&!playing&&!miming)kev.mood('look_down');}
function close(q){if(mode!=='menu'&&mode!=='kb')return;setMode('live');if(!q)sfx.down();}
// ================= keyboard =================
const L1=['qwertyuiop','asdfghjkl','zxcvbnm'],S1=['1234567890','-/:;()$&@"','.,?!\'#%'];
function keys(){const k=(z,t,c='')=>`<div class="k ${c}" data-k="${esc(z)}">${esc(t)}</div>`;$('kb').innerHTML=`<div id="txt"><span></span></div>`+(sym?S1:L1).map((r,i)=>'<div class="r">'+(i===2&&!sym?k('shift','shift','w'+(shift?' on':'')):'')+[...r].map(c=>{c=!sym&&shift?c.toUpperCase():c;return k('c'+c,c);}).join('')+(i===2?k('bs','delete','w'):'')+'</div>').join('')+'<div class="r">'+k('hide','close','w')+k('sym',sym?'abc':'123','w')+k('sp','space','sp w')+k('go','send','w on')+'</div>';paint();}
function paint(){const t=$('txt');if(t)t.firstChild.innerHTML=esc(val)+'<i></i>';}
function openKb(){clearHim();shift=!val;sym=false;keys();setMode('kb');sfx.ok();if(!busy&&!playing&&!miming)kev.mood('look_down');}
function key(k){if(k!=='go'&&k!=='hide')sfx.tap();if(k[0]==='c'&&k.length===2){val+=k[1];if(shift&&!sym){shift=false;keys();}}else if(k==='sp')val+=' ';else if(k==='bs')val=val.slice(0,-1);else if(k==='shift'){shift=!shift;keys();}else if(k==='sym'){sym=!sym;keys();}else if(k==='hide')close();else if(k==='go'){const q=val;if(!q.trim())return;val='';close(1);send(q);}paint();}
// ================= swipe down: old messages =================
let hMax=0;const moveHist=()=>{$('ht').style.transform=`translateY(${hOff*4}px)`;};
function openHist(){if(!hist.length){mutterText(line('empty'));kev.mood('tilt_a');return false;}if(rec)rec.stop();$('ht').innerHTML=hist.map(m=>`<p class="${m.role==='user'?'q':'a'}">${esc(clean(m.content))}</p>`).join('');hMax=Math.max(0,($('ht').offsetHeight-590)/4);hOff=hVel=0;hT=performance.now();moveHist();setMode('hist');sfx.tap();return true;}
// ================= idle life =================
let idleT=0,nextM=0,yawned=false,asleep=false,nextD=0,zt=0;const zs=[];
function idleReset(){idleT=performance.now();nextM=idleT+38000+Math.random()*30000;yawned=false;}
function nod(){if(rec)rec.stop();hush();clearYou();clearHim();setMode('live');asleep=true;body.classList.add('asleep');kev.sleep();nextD=performance.now()+60000;}
function wake(){asleep=false;body.classList.remove('asleep');zs.length=0;kev.wake();sfx.up();idleReset();setTimeout(()=>{if(!busy&&!rec&&!asleep&&!KT)real('wake');},900);}
function life(now){if(booting||!kev)return;if(asleep){if(now>zt&&kev.tr.kind==='sleep'&&kev.tr.wave){zt=now+1500;zs.push({t:now,k:Math.random()});sfx.z();}if(now>nextD){nextD=now+150000+Math.random()*200000;mutterText(line('dream'));}return;}
 if(busy||rec||hearing||playing||miming||mode!=='live')return;const q=now-idleT;
 if(q>300000){nod();return;}if(q>255000&&!yawned){yawned=true;nextM=now+1e9;kev.mood('yawn');setTimeout(()=>{if(!busy&&!rec&&!KT&&yawned)mumble(line('bored'));},4600);return;}
 if(now>nextM&&!KT&&q>20000){nextM=now+55000+Math.random()*60000;const h=new Date().getHours(),k=h<5&&Math.random()<.35?'late':h>=5&&h<9&&Math.random()<.3?'morning':'mutter';mumble(line(k),rnd(['smirk_a','hmm','side_eye',null,'look_up','brow_one']));}}
let recent=[];function poke(x,y){sfx.poke();burst(x,y,14,252,52);if(busy||rec||hearing)return;if(playing||miming)hush();let k;do k=rnd(MK);while(recent.includes(k));recent.push(k);if(recent.length>12)recent.shift();kev.mood(k);clearYou();clearHim();if(Math.random()<.6)real('poke');idleReset();}
// ================= background: silk for the intro, then plain black =================
const bg=$('bg'),gl=bg.getContext('webgl',{antialias:false,alpha:false,powerPreference:'low-power'});let U=null;
if(gl){const V='attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}',F=`precision highp float;varying vec2 v;uniform float t,amp,on,lit,mid,mixb;
float hash(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}
float sheet(vec2 q,float k,out float edge){float y=mid+.10*sin(q.x*2.1+t*.21+k*1.7)+.055*sin(q.x*4.3-t*.33+k*2.9)+k*.045;y=mix(.5,y,on);
 float z=.063+.06*sin(q.x*1.7+t*.27+k*4.1)+amp*.07*sin(q.x*9.+t*2.6+k*2.);float h=(.022+.5*(z+sqrt(z*z+.0016)))*on+.0015;float d=(q.y-y)/h;edge=exp(-pow(abs(d-1.)*h*170.,1.1))+.5*exp(-pow(abs(d+1.)*h*210.,1.1));
 float in_=smoothstep(1.,.92,abs(d));float th=.5+.5*sin((d*7.+q.x*3.+k)*3.1416);return in_*(.10+.20*th*th)*(.55+.45*d);}
float silk(){float c=0.;for(int i=0;i<3;i++){float k=float(i),e;float s=sheet(v,k,e);c+=s*.42+e*(.42+amp*.5);}
 c*=lit*(.55+.45*smoothstep(0.,.5,v.x)*smoothstep(1.,.5,v.x));
 float line=exp(-pow(abs(v.y-.5)*260.,1.2))*smoothstep(0.,.35,on)*(1.-smoothstep(.45,.95,on))*smoothstep(on*1.6+.02,on*1.6-.1,abs(v.x-.5));
 return c*smoothstep(.35,1.,on)+line;}
void main(){float c=silk()*(1.-mixb);
 float r=hash(gl_FragCoord.xy);c+=(r-.5)*.012*step(.004,c);gl_FragColor=vec4(vec3(c),1.);}`;
 const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))console.error(gl.getShaderInfoLog(o));return o;},P=gl.createProgram();gl.attachShader(P,sh(gl.VERTEX_SHADER,V));gl.attachShader(P,sh(gl.FRAGMENT_SHADER,F));gl.linkProgram(P);gl.useProgram(P);
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);const l=gl.getAttribLocation(P,'p');gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,2,gl.FLOAT,false,0,0);U={};for(const n of['t','amp','on','lit','mid','mixb'])U[n]=gl.getUniformLocation(P,n);gl.viewport(0,0,640,360);}
let frames=0,ft=performance.now();let on=0,lit=1,mid=.46,wt=0,mixb=0;let still=false;
function wave(dt){wt+=dt*(1+amp*1.6);const L=booting?1:asleep?.3:mode==='kb'||mode==='hist'?.7:1;lit=lerp(lit,L,1-Math.exp(-dt*2.6));mixb=booting?ss(3.1,4.3,boot):1;if(!gl||still)return;still=mixb>=1;
 gl.uniform1f(U.t,wt);gl.uniform1f(U.amp,amp);gl.uniform1f(U.on,on);gl.uniform1f(U.lit,lit);gl.uniform1f(U.mid,mid);gl.uniform1f(U.mixb,mixb);gl.drawArrays(gl.TRIANGLES,0,3);}
// ================= loose light: drifting specks, sparks, voice level, z's =================
const fxc=$('fx').getContext('2d'),dirty=[];const mark=(x,y,w,h)=>dirty.push([x-2,y-2,w+4,h+4]);
function speck(x,y,s,a){fxc.globalAlpha=a;fxc.fillRect(x,y,s,s);mark(x,y,s,s);}
const dust=[];for(let i=0;i<0;i++)dust.push({x:Math.random()*1280,y:Math.random()*720,v:4+Math.random()*16,s:Math.random()*6.283,g:.05+Math.random()*.16,z:Math.random()<.3?5:4});
function drawFx(now,dt){for(const d of dirty)fxc.clearRect(...d);dirty.length=0;fxc.fillStyle='#fff';
 for(const p of dust){p.y-=p.v*dt*(1+amp*7);if(p.y<-6){p.y=726;p.x=Math.random()*1280;}const x=p.x+Math.sin(now/3800+p.s)*16;if(x<44||x>1236||p.y<44||p.y>676||(x>70&&x<530&&p.y>110))continue;speck(x|0,p.y|0,p.z,cl(p.g*(.7+.3*Math.sin(now/900+p.s*3))*(1+amp*1.3)));}
 fxc.fillStyle=INK;for(let i=parts.length-1;i>=0;i--){const p=parts[i];p.t+=dt;if(p.t>p.d){parts.splice(i,1);continue;}p.vy+=90*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;speck(p.x*4|0,p.y*4|0,5,p.v*(1-p.t/p.d));}
 if(rec||hearing)for(let i=0;i<32;i++){const v=trail[trail.length-1-i],n=v==null||hearing?1:1+Math.round(v*7),x=974-i*11;for(let q=0;q<n;q++){const y=618-(n-1)*4.5+q*9;fxc.globalAlpha=hearing?.25+.65*Math.max(0,Math.sin(i*.35+now/170)):.75;fxc.fillRect(x-3,y-3,6,6);mark(x-4,y-4,8,8);}}
 fxc.fillStyle='#fff';for(let i=zs.length-1;i>=0;i--){const z=zs[i],a=(now-z.t)/3800;if(a>=1){zs.splice(i,1);continue;}const s=30+a*34,x=520+a*80+Math.sin(a*8+z.k*6)*10,y=230-a*130;fxc.globalAlpha=Math.min(1,a*6)*(1-ss(.55,1,a));fxc.font=`500 ${s*.8|0}px T`;fxc.fillText('z',x,y);mark(x-4,y-s,s,s*1.4);}
 fxc.globalAlpha=1;}
// ================= intro: light finds the name, then the name finds its corner =================
const NAME=new Path2D($('name').querySelector('path').getAttribute('d')),BS=1.18,SS=.34,bits=[],NW=583*BS,bY=36+108*SS;
Promise.race([document.fonts.load('36px T','kevin'),wait(1500)]).then(()=>{const o=document.createElement('canvas');o.width=900;o.height=240;const x=o.getContext('2d',{willReadFrequently:true});x.setTransform(BS,0,0,BS,0,170-104*BS);x.fill(NAME);const d=x.getImageData(0,0,900,240).data,q=6;
 for(let v=0;v<240;v+=q)for(let w=0;w<900;w+=q){let s=0;for(let a=0;a<q;a+=2)for(let i=0;i<q;i+=2)s+=d[((v+a)*900+w+i)*4+3]||0;if(s/9>110){const a=Math.random()*6.283,l=430+Math.random()*620;bits.push({tx:w,ty:v-170,sx:640+Math.cos(a)*l,sy:360+Math.sin(a)*l*.6,d:Math.random()*.55,c:(Math.random()-.5)*340});}}});
function wordmark(){fxc.clearRect(0,0,1280,720);const b=boot,fly=ss(3.05,3.85,b),s=lerp(BS,SS,fly),X=lerp(640-NW/2,44,fly),Y=lerp(396,bY,fly),solid=ss(2.15,2.7,b);fxc.fillStyle='#fff';
 if(b<2.8&&b>=.7)for(const p of bits){const k=ss(.8+p.d,1.85+p.d,b),e=1-(1-k)**2,x=lerp(p.sx,X+p.tx,e)+Math.sin(e*3.14)*p.c,y=lerp(p.sy,Y+p.ty,e)-Math.sin(e*3.14)*Math.abs(p.c)*.35;fxc.globalAlpha=ss(.7,1.3,b)*(.3+.7*k)*(1-solid);fxc.beginPath();fxc.arc(x+3,y+3,lerp(1.6,2.7,e),0,6.283);fxc.fill();}
 if(solid>0){fxc.globalAlpha=solid;fxc.shadowColor='rgba(255,255,255,.55)';fxc.shadowBlur=s*30+18*Math.max(0,1-Math.abs(b-2.75)/.35);let f='#fff';if(b<3.6){const q=(b-2.45)/.7,G=fxc.createLinearGradient(X,0,X+NW*s/BS,s*60);G.addColorStop(0,'#fff');G.addColorStop(cl(q-.18),'#fff');G.addColorStop(cl(q),'#6d6d72');G.addColorStop(cl(q+.18),'#fff');G.addColorStop(1,'#fff');f=G;}fxc.fillStyle=f;fxc.save();fxc.translate(X,Y-104*s);fxc.scale(s,s);fxc.fill(NAME);fxc.restore();fxc.shadowBlur=0;}fxc.globalAlpha=1;}
// ================= one frame =================
const PAL=[0,0xff363434,0xff5f5c5c,0xff8e8a8a,0xffcbc8c8,0xfffcfafa],kc=$('kev').getContext('2d'),kim=kc.createImageData(88,104),kp=new Uint32Array(kim.data.buffer);let prev=T0;
function loop(now){frames++;const work=performance.now();const gap=Math.max(0,(now-prev)/1000),dt=Math.min(.05,gap);prev=now;
 if(booting){boot+=Math.min(.3,gap);if(boot>3.2&&!kev)boot=3.2;on=Math.max(on,ss(.2,2.4,boot));if(kev)kev.reveal=ss(3.35,4.35,boot)*1.02;wordmark();
  if(boot>3.95)body.classList.remove('boot');if(boot>4.5){booting=false;on=1;kev.reveal=1;fxc.clearRect(0,0,1280,720);$('name').style.opacity=1;idleReset();const n=store.get('boots',0);store.set('boots',n+1);if(n<4)mutterText(n%2?SAY.hello[1]:SAY.hello[0]);}}
 let lv=0;if(playing&&snd.an){snd.an.getByteTimeDomainData(snd.buf);let s=0;for(const v of snd.buf){const x=(v-128)/128;s+=x*x;}lv=cl(Math.sqrt(s/512)*4.5);}else if(miming)lv=.12+.1*Math.sin(now/90);lv=Math.max(lv,micLvl);amp=lerp(amp,lv,1-Math.exp(-dt*(lv>amp?12:4)));
 if(mode==='hist'&&!press){const o=hOff,e=1-Math.exp(-dt*13);hOff+=hVel*dt;hVel*=Math.exp(-dt*3.2);if(hOff>hMax)hOff=lerp(hOff,hMax,e);if(hOff<0)hOff=lerp(hOff,0,e);if(Math.abs(o-hOff)>.02)moveHist();if(now-hT>9000)setMode('live');}
 if(mode==='moods'&&now-moodT>9000)setMode('live');if(mode==='colors')spin(now,dt);life(now);wave(dt);
 if(kev){kev.frame(now);const A=kev.px;for(let i=0;i<A.length;i++)kp[i]=PAL[A[i]];kc.putImageData(kim,0,0);}
 if(!booting){drawFx(now,dt);words(now);drawThink(now);}
 // leave room for everything else: the logo holds still while his face loads, and a slow computer needs a breath between pictures
 const rest=booting&&!kev&&boot>=3.2?90:performance.now()-work>14?6:0;rest?setTimeout(()=>requestAnimationFrame(loop),rest):requestAnimationFrame(loop);}
// ================= touch =================
const at=e=>{const r=stage.getBoundingClientRect();return[(e.clientX-r.left)/r.width*W,(e.clientY-r.top)/r.height*H];};
let dn=null;const down=e=>{if(dn)dn.classList.remove('dn');dn=e;if(e)e.classList.add('dn');};
addEventListener('pointerdown',e=>{e.preventDefault();audio();if(booting){if(kev&&boot>.6&&boot<2.9){boot=3;on=1;}return;}if(ringing){quiet();hush();press=null;return;}if(asleep){wake();return;}
 const[x,y]=at(e),n=performance.now(),K=e.target.closest('.k'),Z=e.target.closest('[data-z]');let z=Z?Z.dataset.z:'';if(!z&&!K){if(mode==='hist')z='hist';else if(mode==='menu')z='out';else if(mode==='colors')z=e.target.closest('#wheel')?'wheel':'out';else if(mode==='kb')z=e.target.closest('#kb')?'':'out';else if(x>14&&x<142&&y>26&&y<178)z='kev';}
 if(mode==='colors'){cVel=0;cGo=null;cT=n;}press={x,y,z,c:cPos,wz:z==='wheel',k:!!K,ly:y,lt:n,mv:false,off:hOff};if(K){const kk=K.dataset.k;key(kk);down([...$('kb').querySelectorAll('.k')].find(q=>q.dataset.k.toLowerCase()===kk.toLowerCase())||null);}else down(z==='mic'?$('mic'):z==='type'?$('typ'):null);if(mode==='hist'){hVel=0;hT=n;}if(mode==='moods')moodT=n;idleT=n;});
addEventListener('pointermove',e=>{if(!press||press.k)return;const[x,y]=at(e),dy=y-press.y,dx=x-press.x,n=performance.now(),vert=Math.abs(dy)>Math.abs(dx);
 if(!press.mv&&Math.hypot(dx,dy)>7){press.mv=true;press.z='';down(null);if(mode==='live'&&dy>0&&vert){if(openHist()){press.y=y;press.off=0;}else press=null;return;}}
 if(!press.mv)return;if(mode==='colors'){if(!press.wz)return;cPos=press.c-dy/CH;cVel=lerp(cVel,-(y-press.ly)/CH/Math.max(1,n-press.lt)*1000,.5);cT=n;}
 else if(mode==='hist'){hOff=cl(press.off+y-press.y,-20,hMax+20);moveHist();hVel=lerp(hVel,(y-press.ly)/Math.max(1,n-press.lt)*1000,.5);hT=n;}
 else if((mode==='live'||mode==='moods')&&dy<-14&&vert){press=null;openMenu();return;}else if((mode==='menu'||mode==='moods')&&!vert&&Math.abs(dx)>(mode==='menu'?24:34)){step(dx<0?1:-1);press.x=x;press.y=y;return;}
 else if(mode!=='live'&&dy>16&&vert){press=null;if(mode==='moods'){setMode('live');sfx.down();}else close();return;}press.ly=y;press.lt=n;});
addEventListener('pointerup',()=>{const p=press;press=null;down(null);if(!p)return;const n=performance.now();if(p.mv){if(mode==='colors'&&p.wz){if(n-p.lt>90)cVel=0;cGo=Math.round(cPos+cl(cVel*.22,-6,6));cT=n;}if(mode==='hist'){if(n-p.lt>90)hVel=0;if(hOff<-6){setMode('live');sfx.tap();}}return;}
 if(p.z==='type'){if(mode==='moods'||mode==='colors')setMode('live');openKb();}else if(p.z==='mic'){if(mode==='moods'||mode==='colors')setMode('live');mic();}else if(p.z==='kev'){if(mode==='moods')chose();else poke(p.x,p.y);}else if(p.z==='wheel'){const d=Math.round((p.y-92.5)/CH);if(d)cGo=Math.round(cPos)+cl(d,-2,2);else{setMode('live');sfx.ok();}}else if(p.z==='out')mode==='colors'?(setMode('live'),sfx.ok()):close();else if(p.z==='hist'){setMode('live');sfx.back();}else if(p.z[0]==='r')pick(+p.z.slice(1));});
addEventListener('pointercancel',()=>{press=null;down(null);});addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('wheel',e=>{if(booting||asleep)return;if(mode==='colors'){cGo=(cGo??Math.round(cPos))+Math.sign(e.deltaY);cT=performance.now();}else if(mode==='live'&&e.deltaY<0)openHist();else if(mode==='hist'){hOff=cl(hOff-e.deltaY*.25,-8,hMax);moveHist();hT=performance.now();if(hOff<-6)setMode('live');}},{passive:true});
addEventListener('keydown',e=>{audio();if(booting||!kev)return;if(asleep){wake();return;}idleT=performance.now();if(e.ctrlKey||e.metaKey||e.altKey)return;const row=mode==='menu'||mode==='moods';
 if(e.key==='Escape')mode==='live'?openMenu():mode==='menu'||mode==='kb'?close():setMode('live');else if(row&&/^Arrow(Left|Right)$/.test(e.key))step(e.key==='ArrowRight'?1:-1);else if(e.key==='Enter'){if(mode==='menu')pick(sel);else if(mode==='moods')chose();else if(val.trim()){const q=val;val='';close(1);send(q);}}else if(e.key==='Backspace'){val=val.slice(0,-1);paint();}else if(e.key.length===1){if(mode!=='kb'){if(e.key===' '){if(mode==='live')mic();return;}openKb();}val+=e.key;if(shift){shift=false;keys();}paint();}});
// ================= the brain on the PC =================
function brain(ok){net=ok;$('dot').className=ok?'':'off';$('net').textContent=demo?'preview':ok?'PC on':'PC off';}
function clock(){$('clk').textContent=new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});}clock();setInterval(clock,4000);
async function status(){try{const r=await fetch('/api/status?fps='+Math.round(frames*1000/Math.max(1,performance.now()-ft)));if(!r.ok)throw 0;const d=await r.json();demo=false;brain(d.brain);$('tmp').textContent=d.temp==null?'':d.temp+'\u00b0';frames=0;ft=performance.now();}catch(e){brain(false);}}
fetch('/api/warm',{method:'POST'}).catch(()=>{});status();setInterval(status,30000);
// ================= weather picture and number =================
const WX={sun:['.....#.....','.#...#...#.','..#.....#..','....###....','...#####...','##.#####.##','...#####...','....###....','..#.....#..','.#...#...#.','.....#.....'],moon:['...####....','..###......','.###.......','.##........','###........','###........','###.......#','.###.....##','.####...##.','..#######..','....###....'],
 part:['...#.......','.#...#.....','...##......','..####.....','#.##..###..','..#..#####.','...########','.##########','###########','.#########.','...........'],cloud:['...........','....###....','...#####...','..#######..','.########..','.#########.','###########','###########','.#########.','...........','...........'],
 rain:['....###....','...#####...','..#######..','.#########.','###########','.#########.','...........','.#..#..#...','.#..#..#...','...#..#..#.','...#..#..#.'],storm:['....###....','...#####...','..#######..','.#########.','###########','.#########.','.....##....','....##.....','...#####...','.....##....','....##.....'],
 fog:['...........','.########..','...........','..#########','...........','#########..','...........','..########.','...........','.########..','...........'],snow:['....###....','...#####...','..#######..','.#########.','###########','.#########.','...........','.#...#...#.','...........','...#...#...','...........']};
function tile(t){if(!t){$('tile').className='gone';return;}$('tile').innerHTML=dotSvg(WX[t.i]||WX.cloud)+`<b>${esc(t.big)}</b><span>${esc(t.small)}</span>`;clearYou();$('tile').className='up';}
// ================= timers: the list lives in the server, the screen counts down and rings =================
let TM=[],off=0,ringing=null;const post=(u,d)=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d||{})}).then(r=>r.json());
async function timers(){try{const d=await(await fetch('/api/timers')).json();TM=d.timers;off=d.now-Date.now()/1000;}catch(e){}count();}
const left=x=>x.due-Date.now()/1000-off,two=n=>String(n).padStart(2,'0');
function count(){const x=TM.find(x=>x.kind==='timer'&&left(x)<36e2*3),e=$('tim');e.hidden=!x;if(x){const s=Math.max(0,Math.ceil(left(x))),h=s/3600|0;e.textContent=(h?h+':'+two(s%3600/60|0):s/60|0)+':'+two(s%60);}
 const d=TM.find(x=>left(x)<=0);if(d&&!ringing&&!booting&&!busy&&!rec&&!hearing&&!playing&&!miming)ringIt(d);}
const chime=()=>{if(audio())[[784,0],[1046.5,.12],[1318.5,.24],[1046.5,.42],[1318.5,.54]].forEach(([f,t])=>bip(f,t,.1,.07,{e:1}));};
async function ringIt(d){const R=ringing={end:performance.now()+(d.kind==='timer'?120000:45000),spoke:false};let r;try{r=await post('/api/ring',{id:d.id});}catch(e){ringing=null;return;}TM=TM.filter(x=>x.id!==d.id);
 if(asleep){asleep=false;body.classList.remove('asleep');zs.length=0;kev.wake();}if(mode!=='live')setMode('live');tile(null);idleReset();chime();$('mic').classList.add('ring');await wait(1100);if(ringing!==R)return;you('tap to stop');say(r.text,'surprised');
 while(ringing===R&&performance.now()<R.end){await wait(4200);if(ringing===R&&!playing&&!miming&&!busy){idleReset();chime();if(!YOU)you('tap to stop');}}if(ringing===R)quiet();}
function quiet(){ringing=null;$('mic').classList.remove('ring');clearYou();}
setInterval(count,250);setInterval(timers,15000);timers();
// ================= "hey kevin": listens for speech, the server on this computer checks if it was his name. the sound never leaves the computer =================
let hey=store.get('hey',true),ear=null,earBusy=false,earT=0;const canHear=()=>hey&&!booting&&!busy&&!rec&&!hearing&&!playing&&!miming;
async function listen(){if(ear||!hey||demo)return;try{stream=stream||await openMic();}catch(e){ear=null;setTimeout(listen,60000);return;}
 if(ear||!audio())return;const c=snd.ctx,s=c.createMediaStreamSource(stream),n=c.createScriptProcessor(4096,1,1),z=c.createGain(),k=c.sampleRate/16000;z.gain.value=0;s.connect(n);n.connect(z).connect(c.destination);
 let pre=[],cur=null,q=0,loud=0,floor=.006;ear={s,n,z};stream.getTracks()[0].onended=()=>{stop();stream=null;ma=null;setTimeout(listen,5000);};
 n.onaudioprocess=e=>{const x=e.inputBuffer.getChannelData(0),N=Math.floor(x.length/k),y=new Float32Array(N);let S=0;for(let i=0;i<N;i++){let a=0,b=Math.floor((i+1)*k),j=Math.floor(i*k),m=b-j;for(;j<b;j++)a+=x[j];y[i]=a/m;S+=y[i]*y[i];}
  const l=Math.sqrt(S/N),sec=N/16000;if(!canHear()||performance.now()<earT){pre=[];cur=null;if(!canHear())earT=performance.now()+350;return;}
  const on=l>Math.max(.008,floor*2.6);if(!on)floor=Math.min(.05,floor*.97+l*.03);else floor*=1.004;
  if(!cur){pre.push(y);if(pre.length>5)pre.shift();if(on){cur=pre.slice();q=0;loud=sec;}return;}
  cur.push(y);if(on){loud+=sec;q=0;}else q+=sec;const len=cur.length*sec;
  if(q>.95||len>11){const g=cur;cur=null;pre=[];if(loud>.3&&!earBusy)heardIt(g);}};}
function stop(){if(!ear)return;try{ear.n.onaudioprocess=null;ear.s.disconnect();ear.n.disconnect();ear.z.disconnect();}catch(e){}ear=null;}
function wav(g){const n=g.reduce((a,b)=>a+b.length,0),b=new ArrayBuffer(44+n*2),d=new DataView(b),w=(o,s)=>[...s].forEach((c,i)=>d.setUint8(o+i,c.charCodeAt(0)));w(0,'RIFF');d.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,16000,true);d.setUint32(28,32000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);w(36,'data');d.setUint32(40,n*2,true);let o=44;for(const y of g)for(const v of y){d.setInt16(o,cl(v,-1,1)*32767,true);o+=2;}return b;}
async function heardIt(g){earBusy=true;let d=null;try{d=await(await fetch('/api/wake',{method:'POST',headers:{'Content-Type':'audio/wav'},body:wav(g)})).json();}catch(e){}earBusy=false;if(!d||!d.wake||!canHear())return;called(d.text);}
function called(t){if(ringing){quiet();if(!t)return;}if(asleep){asleep=false;body.classList.remove('asleep');zs.length=0;kev.wake();}if(mode!=='live')setMode('live');idleReset();tile(null);if(t){sfx.ok();send(t);}else mic();}

// ================= secret drawings: "go bella mode" and friends, "go back to normal mode" =================
let ART='';const ARTS=['bella','christian','kevin','julian','jennezza'];
function art(k){if(k&&!ARTS.includes(k))return;ART=k;if(k){const i=new Image();i.onload=()=>{if(ART!==k)return;$('art').firstElementChild.style.backgroundImage=`url(${i.src})`;body.classList.add('art');};i.src=`d_${k}.png`;}else body.classList.remove('art');}
setTimeout(()=>ARTS.forEach(k=>{new Image().src=`d_${k}.png`;}),9000);
setInterval(()=>body.classList.toggle('arttalk',!!ART&&(playing||miming)),120);
$('typ').innerHTML=dotSvg(PIC.type);requestAnimationFrame(loop);setTimeout(()=>sfx.boot(),60);
try{const[D,DICT]=await Promise.all([j('face.json'),j('dict.json')]);let z;if(D.gz){const t=atob(D.gz);z=new Uint8Array(t.length);for(let i=0;i<t.length;i++)z[i]=t.charCodeAt(i);D.gz=null;z=new Blob([z]);}else z=await(await grab('face.bin')).blob();
 const RAW=new Uint8Array(await new Response(z.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());kev=await makeKevin(D,RAW,DICT);}catch(e){console.error(e);him('my face didn\'t load. open me again.');showAll(KT,1e9);boot=5;booting=false;body.classList.remove('boot');$('name').style.opacity=1;fxc.clearRect(0,0,1280,720);return;}
listen();window.__k={called,art,get ART(){return ART;},openColors,get color(){return COLORS[colI][0];},tile,timers,wav,heardIt,get TM(){return TM;},get ear(){return ear;},get ringing(){return ringing;},kev,send,say,mumble,mutterText,line,openMenu,openKb,openHist,close,poke,nod,wake,think,mic,snd,step,get mode(){return mode;},setMode,get boot(){return boot;},get booting(){return booting;},get playing(){return playing;},get miming(){return miming;},get busy(){return busy;},get KT(){return KT;},get hist(){return hist;},get hOff(){return hOff;},get asleep(){return asleep;},load:Math.round(performance.now()-T0)};
})();
