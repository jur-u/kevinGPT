// Kevin's face: real footage kept as smooth shading, morphed and lip-synced, pixelated last.
async function makeKevin(D,RAW,DICT){
const C=D.cols,R=D.rows,N=C*R,FPS=D.fps,nap=()=>new Promise(r=>setTimeout(r,0)),began=performance.now(),
// small bites keep the intro smooth. if it's taking a while, this computer is busy: take bigger bites so he isn't stuck on the logo
bite=()=>{const s=performance.now()-began;return s<2000?7:s<4000?40:120;};
const b64=b=>{const t=atob(b),o=new Uint8Array(t.length);for(let i=0;i<t.length;i++)o[i]=t.charCodeAt(i);return o;};
const DW=C>>2,DH=R>>2,DN=DW*DH,S={};let tick=performance.now();
for(const[k,c]of Object.entries(D.clips)){const f=[],d=[],sm=c.i;
 for(let i=0;i<c.n;i++){const o=RAW.subarray((c.o+i)*N,(c.o+i+1)*N);if(i){const p=f[i-1];for(let j=0;j<N;j++)o[j]=o[j]+p[j];}f.push(o);
  const q=new Uint8Array(DN);for(let y=0;y<DH;y++)for(let x=0;x<DW;x++){let t=0;for(let v=0;v<4;v++){const b=(y*4+v)*C+x*4;t+=o[b]+o[b+1]+o[b+2]+o[b+3];}q[y*DW+x]=t>>4;}d.push(q);
  if(performance.now()-tick>bite()){await nap();tick=performance.now();}}
 S[k]={f,d,n:c.n,a:c.a,b:c.b,p:c.p,info:p=>{p=Math.max(0,Math.min(c.n-1,p));const i=p|0,t=p-i,j=i*12,k=Math.min(c.n-1,i+1)*12,r=new Array(12);for(let q=0;q<12;q++)r[q]=(sm[j+q]+(sm[k+q]-sm[j+q])*t)/10;return r;}};}
const VIS={},VMASK={},VNOSE={},VCHIN={};D.vis.names.forEach((n,i)=>{VIS[n]=Float32Array.from(b64(D.vis.f[i]),v=>v*16+16);VMASK[n]=Float32Array.from(b64(D.vis.m[i]),v=>v/255);VNOSE[n]=D.vis.nose[i];VCHIN[n]=D.vis.chin[i];});
// what the page draws: 0 is see-through, then five shades
const px=new Uint8Array(N),LV=new Uint8Array(N),HASH=new Float32Array(N),EDGE=new Uint8Array(N);
const BAY=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
{let h=7;for(let i=0;i<N;i++){h=(h*16807)%2147483647;HASH[i]=h/2147483647;}
 // shoulders dissolve into loose pixels instead of ending in a hard edge
 for(let y=0;y<R;y++)for(let x=0;x<C;x++){const side=Math.min(1,Math.min(x,C-1-x)/15),bot=Math.min(1,(R-1-y)/19),k=y<56?1:Math.min(side,bot)*(.35+.65*Math.max(side,bot));EDGE[y*C+x]=k*17>BAY[(y&3)*4+(x&3)]+.5?1:0;}}
let fresh=true,reveal=0,topM=44,topH=0,sideK=0;
function draw(T){for(let i=0;i<N;i++){const t=T[i]/16;let l=LV[i];if(fresh||t>l+.64||t<l-.64){l=t<.5?0:t>4.5?5:Math.round(t);LV[i]=l;}px[i]=EDGE[i]&&(reveal>=1||HASH[i]<reveal)?l:0;}fresh=false;
 // hair that leaves the frame melts into loose pixels instead of being cut flat
 let a=C,b=-1,ns=0;for(let x=0;x<C;x++)if(LV[x+2*C]&&LV[x+3*C]){if(x<a)a=x;b=x;}for(let y=0;y<56;y++){if(LV[y*C])ns++;if(LV[y*C+C-1])ns++;}
 // a flat top gets rounded into a head of hair
 if(b>=0){const m=(a+b)/2,h=(b-a)/2;topM+=(m-topM)*(topH<1?1:.25);topH+=(h-topH)*.25;}else topH*=.75;
 if(topH>1){const w=topH+5,d=Math.min(13,topH*.42);for(let x=0;x<C;x++){const u=(x-topM)/w,z=u*u>=1?1:1-Math.sqrt(1-u*u),Y=2+d*z*1.25-.6;for(let y=0;y<Math.min(R,Y);y++)if(y<Y-1||HASH[y*C+x]<.5)px[y*C+x]=0;}}
 sideK+=((ns>8?1:ns/8)-sideK)*.12;
 if(sideK>.03)for(let y=0;y<56;y++)for(let x=0;x<11;x++){const q=(1-sideK*(1-(x+.6)/11))*17;if(q<BAY[(y&3)*4+(x&3)]+.5)px[y*C+x]=0;const z=C-1-x;if(q<BAY[(y&3)*4+(z&3)]+.5)px[y*C+z]=0;}}
// ---------- motion matching: how alike are two frames ----------
const DWT=new Uint8Array(DN);for(let y=0;y<DH;y++)for(let x=0;x<DW;x++)DWT[y*DW+x]=(y>=6&&y<=18&&x>=3&&x<=18)?3:1;
function dist(a,b){let t=0;for(let i=0;i<DN;i++){const e=a[i]-b[i];t+=e*e*DWT[i];}return Math.sqrt(t/DN);}
function best(desc,name,lo,hi,step,bias){const d=S[name].d;let bi=lo,bv=1e9;for(let i=lo;i<=hi;i+=step){const v=dist(desc,d[i])*.7+dist(desc,d[Math.min(d.length-1,i+7)])*.3+(bias?bias(i):0);if(v<bv){bv=v;bi=i;}}return[bi,bv];}
// ---------- flow: where does every point of face A sit in face B ----------
function blur(a,w,h,r){const t=new Float32Array(w*h),o=new Float32Array(w*h),k=1/(2*r+1);
 for(let y=0;y<h;y++){let s=0;for(let x=-r;x<=r;x++)s+=a[y*w+Math.max(0,Math.min(w-1,x))];for(let x=0;x<w;x++){t[y*w+x]=s*k;s+=a[y*w+Math.min(w-1,x+r+1)]-a[y*w+Math.max(0,x-r)];}}
 for(let x=0;x<w;x++){let s=0;for(let y=-r;y<=r;y++)s+=t[Math.max(0,Math.min(h-1,y))*w+x];for(let y=0;y<h;y++){o[y*w+x]=s*k;s+=t[Math.min(h-1,y+r+1)*w+x]-t[Math.max(0,y-r)*w+x];}}return o;}
function half(a,w,h){const W=w>>1,H=h>>1,o=new Float32Array(W*H);for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*2*w+x*2;o[y*W+x]=(a[i]+a[i+1]+a[i+w]+a[i+w+1])/4;}return o;}
function samp(a,w,h,x,y){x=x<0?0:x>w-1.001?w-1.001:x;y=y<0?0:y>h-1.001?h-1.001:y;const X=x|0,Y=y|0,u=x-X,v=y-Y,i=Y*w+X;return(a[i]*(1-u)+a[i+1]*u)*(1-v)+(a[i+w]*(1-u)+a[i+w+1]*u)*v;}
function flow(A,B,IU,IV){let a=blur(A,C,R,1),b=blur(B,C,R,1);const py=[[a,b,C,R]];for(let l=0;l<2;l++){const[p,q,w,h]=py[l];py.push([half(p,w,h),half(q,w,h),w>>1,h>>1]);}
 let U=null,V=null,pw=0,ph=0;if(IU){U=blur(IU,C,R,2);V=blur(IV,C,R,2);let w=C,h=R;for(let l=0;l<3;l++){U=half(U,w,h).map(z=>z/2);V=half(V,w,h).map(z=>z/2);w>>=1;h>>=1;}pw=w;ph=h;}
 for(let l=2;l>=0;l--){const[p,q,w,h]=py[l],n=w*h;let u=new Float32Array(n),v=new Float32Array(n);
  if(U)for(let y=0;y<h;y++)for(let x=0;x<w;x++){u[y*w+x]=2*samp(U,pw,ph,(x-.5)/2,(y-.5)/2);v[y*w+x]=2*samp(V,pw,ph,(x-.5)/2,(y-.5)/2);}
  const wp=new Float32Array(n),al=l===0?260:200,warps=l===0?1:4,its=l===0?6:26;
  for(let k=0;k<warps;k++){for(let y=0;y<h;y++)for(let x=0;x<w;x++)wp[y*w+x]=samp(q,w,h,x+u[y*w+x],y+v[y*w+x]);
   const gx=new Float32Array(n),gy=new Float32Array(n),gt=new Float32Array(n);
   for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;gx[i]=(wp[i+1]-wp[i-1]+p[i+1]-p[i-1])/4;gy[i]=(wp[i+w]-wp[i-w]+p[i+w]-p[i-w])/4;gt[i]=wp[i]-p[i]-gx[i]*u[i]-gy[i]*v[i];}
   for(let t=0;t<its;t++){const ub=blur(u,w,h,1),vb=blur(v,w,h,1);for(let i=0;i<n;i++){const m=(gx[i]*ub[i]+gy[i]*vb[i]+gt[i])/(al+gx[i]*gx[i]+gy[i]*gy[i]);u[i]=ub[i]-gx[i]*m;v[i]=vb[i]-gy[i]*m;}}
  }U=u;V=v;pw=w;ph=h;}
 return[blur(U,C,R,2),blur(V,C,R,2)];}
// ---------- player ----------
const shown=new Float32Array(N),bufA=new Float32Array(N),bufB=new Float32Array(N),out=new Float32Array(N);
let tr=null,mo=null,label='idle',mode='idle',busy=false,nextMove=0,info=[44,57,34,61,55,67,44,82,29,45,59,45];
const rnd=a=>a[Math.floor(Math.random()*a.length)];
function track(name,pos){return{name,pos,rate:1,wave:null};}
function readTrack(T,o){const f=S[T.name].f,n=f.length,p=Math.max(0,Math.min(n-1,T.pos)),i=Math.floor(p),j=Math.min(n-1,i+1),t=p-i,a=f[i],b=f[j];
 if(t<.01)for(let k=0;k<N;k++)o[k]=a[k];else for(let k=0;k<N;k++)o[k]=a[k]+(b[k]-a[k])*t;return S[T.name].info(p);}
function curDesc(){if(!mo&&tr)return S[tr.name].d[Math.max(0,Math.min(S[tr.name].n-1,Math.round(tr.pos)))];
 const q=new Uint8Array(DN);for(let y=0;y<DH;y++)for(let x=0;x<DW;x++){let t=0;for(let v=0;v<4;v++)for(let u=0;u<4;u++)t+=clean[(y*4+v)*C+x*4+u];q[y*DW+x]=t>>2;}return q;}
const clean=new Float32Array(N);let cleanInfo=info.slice();
// head pose from eyes, nose and chin: exact affine map between two poses
const pts=q=>[[q[8],q[9]],[q[10],q[11]],[q[0],q[1]],[q[6],q[7]]];
function affine(P,Q){let n=4,mx=0,my=0,qx=0,qy=0;for(let i=0;i<4;i++){mx+=P[i][0]/n;my+=P[i][1]/n;qx+=Q[i][0]/n;qy+=Q[i][1]/n;}
 let a=0,b=0,c=0,ux=0,uy=0,vx=0,vy=0;for(let i=0;i<4;i++){const x=P[i][0]-mx,y=P[i][1]-my,X=Q[i][0]-qx,Y=Q[i][1]-qy;a+=x*x;b+=x*y;c+=y*y;ux+=x*X;uy+=y*X;vx+=x*Y;vy+=y*Y;}
 const d=a*c-b*b,m=(ux*c-uy*b)/d,k=(uy*a-ux*b)/d,p=(vx*c-vy*b)/d,r=(vy*a-vx*b)/d;return[m,k,qx-m*mx-k*my,p,r,qy-p*mx-r*my];}
const ss=(a,b,x)=>{x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);};
const HX=new Float32Array(C),HY=new Float32Array(R);
// how much a point belongs to the head (1) or to the shoulders (0)
function headW(q){const cx=q[0],ch=q[7];for(let x=0;x<C;x++)HX[x]=1-ss(27,40,Math.abs(x-cx));for(let y=0;y<R;y++)HY[y]=1-ss(ch-2,ch+15,y);}
// switch takes: both keep moving while one face is bent into the other
function cut(name,from,o={}){const nx=track(name,from);
 if(!tr){tr=nx;mo=null;fresh=true;return;}
 const A=mo?{frozen:clean.slice(),info:cleanInfo.slice()}:{tr};
 const ia=A.frozen?A.info:readTrack(tr,bufA),a=A.frozen||bufA,ib=readTrack(nx,bufB),b=bufB;
 headW(ia);const M=affine(pts(ia),pts(ib)),iu=new Float32Array(N),iv=new Float32Array(N);
 for(let y=0,i=0;y<R;y++)for(let x=0;x<C;x++,i++){const w=HY[y]*(y>ia[1]?HX[x]:1);iu[i]=w*(M[0]*x+M[1]*y+M[2]-x);iv[i]=w*(M[3]*x+M[4]*y+M[5]-y);}
 const[u,v]=flow(a,b,iu,iv);let e=0;for(let i=0;i<N;i+=3){const g=samp(b,C,R,i%C+u[i],((i/C)|0)+v[i])-a[i];e+=g*g;}e=Math.sqrt(e/(N/3));
 let mv=0;for(let i=0;i<N;i++){u[i]-=iu[i];v[i]-=iv[i];}for(let i=0;i<4;i++)mv=Math.max(mv,Math.hypot(pts(ia)[i][0]-pts(ib)[i][0],pts(ia)[i][1]-pts(ib)[i][1]));
 mo={A,u,v,t0:performance.now(),dur:o.dur??Math.max(300,Math.min(620,230+e*14+mv*28))};tr=nx;tr.err=e;tr.mv=mv;}
function render(now){let inf;
 if(mo){const s=Math.min(1,(now-mo.t0)/mo.dur),e=s*s*(3-2*s),ia=mo.A.frozen?mo.A.info:readTrack(mo.A.tr,bufA),a=mo.A.frozen||bufA,ib=readTrack(tr,bufB);
  inf=ia.map((z,k)=>z+(ib[k]-z)*e);const P=pts(inf),F=affine(P,pts(ia)),G=affine(P,pts(ib)),u=mo.u,v=mo.v,q=1-e,k=ss(.3,.7,s);headW(inf);
  for(let y=0,i=0;y<R;y++)for(let x=0;x<C;x++,i++){const w=HY[y]*(y>inf[1]?HX[x]:1);
   const p=k<1?samp(a,C,R,x+w*(F[0]*x+F[1]*y+F[2]-x)-e*u[i],y+w*(F[3]*x+F[4]*y+F[5]-y)-e*v[i]):0,r=k>0?samp(bufB,C,R,x+w*(G[0]*x+G[1]*y+G[2]-x)+q*u[i],y+w*(G[3]*x+G[4]*y+G[5]-y)+q*v[i]):0;clean[i]=p+(r-p)*k;}
  if(s>=1)mo=null;}
 else inf=readTrack(tr,clean);
 cleanInfo=inf;out.set(clean);return inf;}
// ---- idle: always leave and enter on frames that already look alike ----
const LEN=k=>S[k].n;
// parts of the footage shown lately cost more, so he keeps wandering through all of it instead of looping
const seen={};for(const k of D.idle)seen[k]=new Float32Array(LEN(k));
function idleSpot(desc,avoid){let bk=null,bi=0,bv=1e9,br=0;for(const k of D.idle){if(k===avoid)continue;const w=seen[k],[i,v]=best(desc,k,2,Math.max(2,LEN(k)-72),2,i=>(w[i]+w[Math.min(LEN(k)-1,i+30)]+w[Math.min(LEN(k)-1,i+60)])*3);if(v<bv){bv=v;bk=k;bi=i;}}br=dist(desc,S[bk].d[bi]);return[bk,bi,br];}
function toIdle(o={}){busy=false;if(!sp.on)label=mode==='talk'?'chatting':'idle';const[k,i]=idleSpot(tr?curDesc():S.i1.d[20],o.avoid);cut(k,i,o);tr.kind='idle';}
let want=null; // an automatic glance waiting for a good moment
function mood(k,lab,auto){if(!S[k])return;const s=S[k],lead=Math.max(4,s.a??s.p),[i,v]=best(curDesc(),k,0,lead,1,auto?null:i=>Math.max(0,lead-i-20)*.12);
 if(auto&&v>auto)return false;busy=true;label=lab||'idle';cut(k,i);tr.kind='mood';return true;}
// he really nods off (to frame 326) and really wakes up (326 to 388) in one unbroken take
const SL=13,SLW=1.3,SE=326,WK=388;
function sleep(){busy=true;label='sleeping';const[i]=best(curDesc(),'sleep',0,60,1);cut('sleep',i);tr.kind='sleep';}
function wake(){if(!tr||tr.kind!=='sleep'||tr.pos<110){toIdle();return;}busy=true;label='waking up';
 if(tr.pos<298){const[i]=best(curDesc(),'sleep',326,352,1);cut('sleep',i);}
 tr.wave=null;tr.kind='wake';tr.rate=1.25;}
function step(now,dt){if(!tr)return;
 if(tr.kind==='idle'){for(const k in seen){const w=seen[k];for(let i=(now|0)%8;i<w.length;i+=8)w[i]*=Math.exp(-dt*8/60);}const w=seen[tr.name],i=Math.round(tr.pos);if(i<w.length)w[i]=1;}
 for(const T of mo&&mo.A.tr?[mo.A.tr,tr]:[tr]){
  if(T.wave){T.wave.t+=dt;const w=T.wave;T.pos=w.c+w.r*Math.cos(w.t*w.w);}
  else T.pos=Math.min(LEN(T.name)-1,T.pos+dt*FPS*T.rate);}
 if(mo)return;const L=LEN(tr.name),left=L-1-tr.pos;
 if(tr.kind==='idle'){if(left<54){const[k,i,v]=idleSpot(curDesc(),tr.name);if(v<5+Math.max(0,40-left)*.5||left<9){cut(k,i);tr.kind='idle';}}}
 else if(tr.kind==='mood'){const b=S[tr.name].b??L-20;if(tr.pos>b){const[,,v]=idleSpot(curDesc());if(v<7+Math.max(0,tr.pos-b)*.5||left<9)mode==='sleep'?sleep():toIdle();}}
 else if(tr.kind==='sleep'&&tr.pos>=SE&&!tr.wave){label='asleep';tr.wave={c:SE-SL,r:SL,w:SLW,t:0};}
 else if(tr.kind==='wake'&&tr.pos>=WK){mood('surprised','awake');}
}
// ---------- speech: words -> sounds -> mouth shapes ----------
const CODES=DICT.codes,WD=DICT.dict,CI={};CODES.forEach((p,i)=>CI[i<26?String.fromCharCode(65+i):String.fromCharCode(97+i-26)]=p);
const P2V={AA:['AA'],AE:['AA'],AH:['EH'],AO:['OW'],AW:['AA','UW'],AY:['AA','IY'],EH:['EH'],ER:['RW'],EY:['EH','IY'],IH:['L'],IY:['IY'],OW:['OW','UW'],OY:['OW','IY'],UH:['RW'],UW:['UW'],
 B:['MBP'],M:['MBP'],P:['MBP'],F:['FV'],V:['FV'],TH:['TH'],DH:['TH'],T:['TD'],D:['TD'],N:['TD'],S:['TD'],Z:['TD'],L:['L'],K:['KG'],G:['KG'],NG:['KG'],HH:['KG'],Y:['IY'],W:['UW'],R:['RW'],SH:['SH'],ZH:['SH'],CH:['SH'],JH:['SH']};
const DUR={vowel:115,diph:[95,75],stop:58,nasal:70,fric:88,affr:92,liquid:66,hh:48};
const VOW=new Set(['AA','AE','AH','AO','EH','ER','IH','IY','UH','UW']),DIPH=new Set(['AW','AY','EY','OW','OY']),STOP=new Set(['B','P','D','T','K','G']),NAS=new Set(['M','N','NG']),FRIC=new Set(['F','V','TH','DH','S','Z','SH','ZH']),AFF=new Set(['CH','JH']);
const DIG=['zero','one','two','three','four','five','six','seven','eight','nine'];
function g2p(w){w=w.toLowerCase().replace(/[^a-z0-9']/g,'');if(!w)return null;
 if(/^\d+$/.test(w))return [].concat(...[...w].map(d=>g2p(DIG[+d])||[]));
 const e=WD[w]||WD[w.replace(/'/g,'')]||(w.endsWith("'s")&&WD[w.slice(0,-2)]&&WD[w.slice(0,-2)]+'Z');
 if(e)return [...e].map(c=>CI[c]);return rules(w);}
function rules(w){const DI=[['tion',['SH','AH','N']],['ough',['OW']],['igh',['AY']],['oo',['UW']],['ou',['AW']],['ow',['OW']],['oa',['OW']],['oi',['OY']],['oy',['OY']],['ee',['IY']],['ea',['IY']],['ai',['EY']],['ay',['EY']],['th',['TH']],['sh',['SH']],['ch',['CH']],['ph',['F']],['qu',['K','W']],['wh',['W']],['ng',['NG']],['ck',['K']],['gh',[]]];
 const SI={a:'AE',e:'EH',i:'IH',o:'AA',u:'AH',y:'IY',b:'B',c:'K',d:'D',f:'F',g:'G',h:'HH',j:'JH',k:'K',l:'L',m:'M',n:'N',p:'P',q:'K',r:'R',s:'S',t:'T',v:'V',w:'W',x:'K',z:'Z'};
 if(w.length>3&&w.endsWith('e')&&!/[aeiou]e$/.test(w))w=w.slice(0,-1);
 const out=[];let i=0;while(i<w.length){let hit=null;for(const[d,p]of DI)if(w.startsWith(d,i)){hit=[d.length,p];break;}
  if(hit){out.push(...hit[1]);i+=hit[0];}else{if(SI[w[i]])out.push(SI[w[i]]);i++;}}return out;}
function plan(word){const ph=g2p(word)||[];const items=[];
 for(const p of ph){const v=P2V[p];if(!v)continue;
  if(DIPH.has(p)){items.push({v:v[0],d:DUR.diph[0],p});items.push({v:v[1],d:DUR.diph[1],p});continue;}
  const d=VOW.has(p)?DUR.vowel:STOP.has(p)?DUR.stop:NAS.has(p)?DUR.nasal:FRIC.has(p)?DUR.fric:AFF.has(p)?DUR.affr:p==='HH'?DUR.hh:DUR.liquid;
  items.push({v:v[0],d,p});}
 if(!items.length)items.push({v:'TD',d:120,p:'?'});
 const tot=items.reduce((a,b)=>a+b.d,0);return {items,tot};}
const sp={on:false,tl:[],timers:[],amt:0,speed:1};
function pauseAfter(w){return /[,;:]$/.test(w)?240:/[.!?]$/.test(w)?440:35;}
// timeline entry: {t0,t1,items,word}
function shapeAt(now){
 for(let k=0;k<sp.tl.length;k++){const e=sp.tl[k];if(now<e.t0||now>=e.t1)continue;
  const scale=(e.t1-e.t0)/e.plan.tot;let x=now-e.t0;const it=e.plan.items;
  for(let j=0;j<it.length;j++){const d=it[j].d*scale;if(x<d){const u=x/d;const nxt=it[j+1]?it[j+1].v:(sp.tl[k+1]&&sp.tl[k+1].t0-e.t1<80?sp.tl[k+1].plan.items[0].v:'sil');
    return {a:it[j].v,b:nxt,t:u>0.6?(u-0.6)/0.4:0,p:it[j].p};}x-=d;}}
 return {a:'sil',b:'sil',t:0,p:''};}
let ox=0,oy=0,jaw=0,moved=false;
// lips go in while the picture is still smooth shading: only lip cells are replaced, and Kevin's own chin and beard follow the jaw
function overlay(T,inf,now,dt){
 sp.amt+=((sp.on?1:0)-sp.amt)*(1-Math.exp(-dt*18));if(sp.amt<.01){sp.amt=0;jaw=0;moved=false;return;}
 const sh=shapeAt(now),t=sh.t<=0||sh.a===sh.b?0:sh.t*sh.t*(3-2*sh.t),A=VIS[sh.a],B=VIS[sh.b],MA=VMASK[sh.a],MB=VMASK[sh.b],na=VNOSE[sh.a],nb=VNOSE[sh.b];
 const nx=na[0]+(nb[0]-na[0])*t,ny=na[1]+(nb[1]-na[1])*t;
 const tx=inf[0]-VNOSE.sil[0],ty=inf[1]-VNOSE.sil[1];if(!moved||Math.abs(tx-ox)>.7)ox=Math.round(tx);if(!moved||Math.abs(ty-oy)>.7)oy=Math.round(ty);moved=true;
 // jaw drop relative to a closed mouth
 const jt=(VCHIN[sh.a]+(VCHIN[sh.b]-VCHIN[sh.a])*t)-VCHIN.sil;jaw+=(Math.max(-1,Math.min(4,jt))-jaw)*(1-Math.exp(-dt*26));const J=jaw*sp.amt;
 const lx=(inf[2]+inf[4])/2,ly=(inf[3]+inf[5])/2,chin=Math.max(ly+8,inf[7]);
 if(Math.abs(J)>.05){const y0=Math.max(1,Math.floor(ly)),y1=Math.min(R-2,Math.ceil(chin+15));
  for(let x=Math.max(0,Math.floor(lx-25));x<=Math.min(C-1,Math.ceil(lx+25));x++){const h=1-((x-lx)/25)**2;if(h<=0)continue;
   for(let y=y0;y<=y1;y++){const d=J*h*(y<chin?ss(ly,chin-3,y):1-ss(chin+1,chin+15,y));const yy=y-d,Y=Math.floor(yy),f=yy-Y;out[y*C+x]=clean[Y*C+x]*(1-f)+clean[Math.min(R-1,Y+1)*C+x]*f;}}}
 const rx=(inf[4]-inf[2])/2+2.6,ry=(inf[5]-inf[3])/2+2.2;
 for(let y=48;y<Math.min(R,88);y++)for(let x=18;x<74;x++){
  const sx=x-ox,sy=y-oy;if(sx<0||sx>=C||sy<0||sy>=R)continue;const j=sy*C+sx,i=y*C+x;
  const m=MA[j]+(MB[j]-MA[j])*t,e=Math.sqrt(((x-lx)/rx)**2+((y-ly)/ry)**2),o=ss(1.12,.72,e),w=Math.min(1,m+o-m*o)*sp.amt;if(w<.01)continue;
  const q=A[j]+(B[j]-A[j])*t;T[i]+=(q-T[i])*w;}
}

// ---------- exact sounds from the voice engine (IPA) -> mouth shapes ----------
const IPA={a:'AA','æ':'AA','ɑ':'AA','ɐ':'EH','ʌ':'EH','ə':'EH','ɔ':'OW',o:'OW','ʊ':'UW',u:'UW',i:'IY','ɪ':'L','ᵻ':'L',e:'EH','ɛ':'EH','ɜ':'RW','ɝ':'RW','ɚ':'RW','ɹ':'RW',r:'RW','ɾ':'TD',b:'MBP',m:'MBP',p:'MBP',f:'FV',v:'FV','θ':'TH','ð':'TH',t:'TD',d:'TD',n:'TD',s:'TD',z:'TD',l:'L','ɫ':'L',k:'KG',g:'KG','ɡ':'KG','ŋ':'KG',h:'KG',j:'IY',w:'UW','ʃ':'SH','ʒ':'SH'};
function fromPhonemes(ph){const it=[];const add=(v,d,p)=>{const l=it[it.length-1];if(l&&l.v===v)l.d+=d;else it.push({v,d,p});};
 let carry=0;for(const[p,ms]of ph){const cs=[...p].filter(c=>IPA[c]);
  if(!cs.length){if(p==='ː'&&it.length)it[it.length-1].d+=ms;else if(p==='ˈ'||p==='ˌ')carry+=ms;else if(ms>=85||/[.,!?;:$^]/.test(p))add('sil',ms+carry,''),carry=0;else if(it.length)it[it.length-1].d+=ms;else add('sil',ms,'');continue;}
  const d=(ms+carry)/cs.length;carry=0;cs.forEach((c,i)=>add(i&&c==='ɪ'?'IY':IPA[c],d,c));}
 // lips must visibly close for b, m, p: borrow a little time from the neighbours
 for(let i=0;i<it.length;i++)if((it[i].v==='MBP'||it[i].v==='FV')&&it[i].d<62){for(const n of[it[i-1],it[i+1]]){if(!n)continue;const g=Math.min((62-it[i].d),n.d*.3);n.d-=g;it[i].d+=g;}}
 return it;}
function open(){if(mode==='sleep')mode='idle';sp.on=true;if(!tr||tr.kind!=='idle')toIdle();busy=true;label='talking';}
// ---------- main loop, driven by the page ----------
let last=performance.now();const GL=['look_a','look_b','look_up','look_down'],QK=['smirk_a','smile','hmm','unimpressed','smirk_b','eye_roll'];
function frame(now){const dt=Math.min(.1,Math.max(0,now-last)/1000);last=now;step(now,dt);const inf=render(now);overlay(out,inf,now,dt);draw(out);
 if(mode==='idle'&&!busy&&!sp.on&&!mo&&tr.kind==='idle'&&now>nextMove){want=want||{k:Math.random()<.6?rnd(GL):rnd(QK),t:now};if(mood(want.k,'idle',5+(now-want.t)/400)){want=null;nextMove=now+7000+Math.random()*7000;}}}
cut('i1',12);tr.kind='idle';nextMove=performance.now()+9000;
return{frame,px,C,R,S,get info(){return cleanInfo;},
 set reveal(v){reveal=v;},get reveal(){return reveal;},get label(){return label;},get mode(){return mode;},get tr(){return tr;},get mo(){return mo;},shape:()=>shapeAt(performance.now()),
 mood(k){if(sp.on)return;if(mode==='sleep')mode='idle';mood(k,k);},
 sleep(){if(mode==='sleep')return;mode='sleep';sleep();},wake(){if(mode!=='sleep')return;mode='idle';wake();},
 // exact: phonemes [[ipa,ms]...] starting at performance time t0
 speak(ph,t0){open();const items=fromPhonemes(ph),tot=items.reduce((a,b)=>a+b.d,0);sp.tl=[{t0,t1:t0+tot,plan:{items,tot}}];return items;},
 // no voice: mouth the words at talking speed, returns [[word start ms]...]
 mime(text,t0){open();let t=t0;sp.tl=[];const at=[];for(const w of text.trim().split(/\s+/).filter(Boolean)){const p=plan(w);at.push(t);sp.tl.push({t0:t,t1:t+p.tot,plan:p});t+=p.tot+pauseAfter(w);}return{at,end:t};},
 hush(){sp.on=false;busy=false;label='idle';nextMove=performance.now()+6000;}};
}
