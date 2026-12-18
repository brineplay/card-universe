// Admin Statistics page: reads the counters written by stats.js. Only the verified administrator can read them.
(()=>{'use strict';
const $=id=>document.getElementById(id),ADMIN='brineplaychannel@gmail.com',LIVE_MS=3*60000;
let sdk,epoch=0,authorized=false,range=30,metric='visitors',days=[],liveTimer=0,loading=false;
const nf=new Intl.NumberFormat();
const fmt=n=>Number.isFinite(n)?nf.format(Math.round(n)):'—';
const fmt1=n=>Number.isFinite(n)?n.toLocaleString(undefined,{maximumFractionDigits:1}):'—';
function status(t){$('status').hidden=!t;$('status').textContent=t}
function gate(title,text){authorized=false;clearInterval(liveTimer);$('controls').hidden=true;$('gate').hidden=false;$('gateTitle').textContent=title;$('gateText').textContent=text;$('stRefresh').disabled=true}
function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined&&text!==null)e.textContent=String(text);if(cls)e.className=cls;return e}
const dayId=d=>d.toISOString().slice(0,10);
const PAGES={index:'Home',library:'Cards (classic games)',uno:'UNO',party:'Party',club:'Quests & shop',profile:'Profile',settings:'Settings',account:'Account',admin:'Admin panel',stats:'Statistics',arena:'Arena',poker:'Poker',solitaire:'Solitaire',friend:'Durak for two',tutorial:'Learn with Max'};
const DOING={'party-lobby':'Party room (waiting)',arena:'Arena match',poker:'Poker',solitaire:'Solitaire',uno:'UNO','classic':'Classic card game','durak-2p':'Durak for two',tutorial:'Lesson with Max'};
const REFS={direct:'Direct or app',internal:'Inside the game',search:'Search engines',social:'Social apps',other:'Other'};
const DEVICES={phone:'📱 Phone',tablet:'📟 Tablet',desktop:'💻 Computer'};
// Device cell: icon always, name hidden on narrow screens.
function deviceCell(d){const td=el('td'),[icon,...name]=(DEVICES[d]||('? '+d)).split(' ');td.title=name.join(' ');td.append(el('span',icon),el('span',' '+name.join(' '),'st-hide-sm'));return td}
function gameName(g){
 if(!g)return '';if(DOING[g])return DOING[g];
 if(g.startsWith('party-')){const x=g.slice(6);return 'Party · '+(x==='room'?'match':pretty(x))}
 return pretty(g);
}
function pretty(g){try{const p=window.CUEconomy?.pretty?.(g);if(p&&p!==g)return p}catch(e){}return g.replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase())}
function region(tz){if(!tz||tz==='unknown')return 'Unknown';const p=tz.split('/');if(p.length<2)return tz;return p[p.length-1].replace(/_/g,' ')+' · '+p[0].replace(/_/g,' ')}
function language(l){try{return new Intl.DisplayNames(['en'],{type:'language'}).of(l)||l}catch(e){return l}}
function ago(ms){const s=Math.max(0,Math.round((Date.now()-ms)/1000));if(s<60)return s+'s ago';const m=Math.round(s/60);if(m<60)return m+' min ago';const h=Math.round(m/60);if(h<48)return h+' h ago';return Math.round(h/24)+' days ago'}
const when=t=>t?.toMillis?.()||0;
const shortDate=ms=>ms?new Date(ms).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'2-digit'}):'—';

// ---------- live ----------
function who(d){const td=el('td',undefined,'st-who');td.append(el('span',d.name||'Guest'));if(d.account)td.append(el('span',' ✓'));return td}
function doing(d){const td=el('td');if(d.playing)td.append(el('span','🎮 '+gameName(d.playing),'st-tag play'));else td.append(el('span',PAGES[d.page]||d.page||'—','st-tag'));return td}
async function loadLive(g=epoch){
 const F=sdk.F,since=F.Timestamp.fromMillis(Date.now()-LIVE_MS);
 const snap=await F.getDocsFromServer(F.query(F.collection(sdk.db,'statsVisitors'),F.where('seen','>=',since),F.orderBy('seen','desc'),F.limit(300)));
 if(g!==epoch||!authorized)return;
 const rows=snap.docs.map(d=>d.data()),playingN=rows.filter(r=>r.playing&&r.playing!=='party-lobby').length;
 $('liveOnline').textContent=fmt(rows.length)+(snap.size>=300?'+':'');$('livePlaying').textContent=fmt(playingN);$('liveBrowsing').textContent=fmt(rows.length-playingN);$('liveAccounts').textContent=fmt(rows.filter(r=>r.account).length);
 const body=$('liveTable').tBodies[0];body.replaceChildren();
 for(const r of rows){const tr=el('tr');tr.append(who(r),doing(r),el('td',region(r.tz)),deviceCell(r.device),el('td',fmt(r.coins),'st-num'),el('td',ago(when(r.seen)),'st-num'));body.append(tr)}
 $('liveEmpty').hidden=rows.length>0;$('liveTable').hidden=!rows.length;
 $('liveUpdated').textContent='Updated '+new Date().toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit',second:'2-digit'});
}

// ---------- totals ----------
async function count(q){try{return (await sdk.F.getCountFromServer(q)).data().count}catch(e){return NaN}}
async function loadTotals(g=epoch){
 const F=sdk.F,V=F.collection(sdk.db,'statsVisitors'),ts=ms=>F.Timestamp.fromMillis(ms),now=Date.now();
 const midnight=new Date();midnight.setUTCHours(0,0,0,0);
 const ids=['tAccounts','tVisitors','tToday','tWeek','tMonth','tNew','tReturning'];
 const values=await Promise.all([
  count(F.collection(sdk.db,'players')),count(V),
  count(F.query(V,F.where('seen','>=',ts(midnight.getTime())))),
  count(F.query(V,F.where('seen','>=',ts(now-7*864e5)))),
  count(F.query(V,F.where('seen','>=',ts(now-30*864e5)))),
  count(F.query(V,F.where('first','>=',ts(now-7*864e5)))),
  count(F.query(V,F.where('visits','>=',2))),
 ]);
 if(g!==epoch||!authorized)return;
 ids.forEach((id,i)=>$(id).textContent=fmt(values[i]));
 if(Number.isNaN(values[0]))status('Accounts could not be counted. Publish the Firestore rules from this update.');
}

// ---------- range ----------
async function loadDays(g=epoch){
 const F=sdk.F,start=new Date();start.setUTCHours(0,0,0,0);start.setUTCDate(start.getUTCDate()-(range-1));
 const snap=await F.getDocsFromServer(F.query(F.collection(sdk.db,'statsDays'),F.where(F.documentId(),'>=',dayId(start)),F.orderBy(F.documentId())));
 if(g!==epoch||!authorized)return;
 const byId=new Map(snap.docs.map(d=>[d.id,d.data()]));days=[];
 for(let i=0;i<range;i++){const d=new Date(start);d.setUTCDate(start.getUTCDate()+i);const id=dayId(d);days.push({id,...(byId.get(id)||{})})}
 renderRange();
}
const sum=(k)=>days.reduce((a,d)=>a+(Number(d[k])||0),0);
function merge(k){const m={};for(const d of days)for(const [n,v] of Object.entries(d[k]||{}))m[n]=(m[n]||0)+(Number(v)||0);return m}
function bars(id,map,label=x=>x,limit=12){
 const box=$(id);box.replaceChildren();const list=Object.entries(map).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);
 if(!list.length){box.append(el('p','No data yet for this range.','quiet'));return}
 const total=list.reduce((a,[,v])=>a+v,0),max=list[0][1];
 let shown=list.slice(0,limit);if(list.length>limit){const rest=list.slice(limit).reduce((a,[,v])=>a+v,0);shown=[...shown,['__other',rest]]}
 for(const [k,v] of shown){
  const row=el('div',undefined,'st-bar'),name=el('span',k==='__other'?'Other ('+(list.length-limit)+')':label(k),'name'),track=el('span',undefined,'track'),fill=el('span',undefined,'fill'),val=el('span',fmt(v),'val');
  name.title=name.textContent;fill.style.width=(v/max*100).toFixed(1)+'%';track.append(fill);val.append(el('small',Math.round(v/total*100)+'%'));row.append(name,track,val);box.append(row);
 }
}
function renderRange(){
 const views=sum('views'),visits=sum('visits'),visitorDays=sum('visitors');
 $('rViews').textContent=fmt(views);$('rVisits').textContent=fmt(visits);$('rDaily').textContent=fmt1(visitorDays/range);
 $('rDepth').textContent=visits?fmt1(views/visits):'—';$('rMatches').textContent=fmt(sum('matches'));
 $('rStarts').textContent=fmt(Object.values(merge('starts')).reduce((a,b)=>a+b,0));
 renderChart();
 bars('bPages',merge('pages'),k=>PAGES[k]||k);
 bars('bGames',merge('games'),gameName);
 bars('bStarts',merge('starts'),gameName);
 bars('bRegions',merge('regions'),region,15);
 bars('bLangs',merge('langs'),language);
 bars('bDevices',merge('devices'),k=>DEVICES[k]||k);
 bars('bApps',merge('apps'),k=>k==='app'?'Installed app':'Browser');
 bars('bRefs',merge('refs'),k=>REFS[k]||k);
 renderHours(merge('hours'));
}
const LABELS={visitors:'Visitors per day',views:'Page views per day',visits:'Visits per day',matches:'Matches finished per day'};
function niceMax(v){if(v<=4)return 4;const p=10**Math.floor(Math.log10(v)),f=v/p;return (f<=1?1:f<=2?2:f<=5?5:10)*p}
function renderChart(){
 $('chartTitle').textContent=LABELS[metric];
 const box=$('chart'),W=Math.max(320,box.clientWidth||600),H=box.clientHeight||220,L=34,R=6,T=8,B=22,ns='http://www.w3.org/2000/svg';
 const vals=days.map(d=>Number(d[metric])||0),max=niceMax(Math.max(1,...vals)),n=days.length,slot=(W-L-R)/n,bw=Math.max(1,slot-2);
 const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.setAttribute('role','img');
 svg.setAttribute('aria-label',`${LABELS[metric]}, last ${n} days. Total ${fmt(vals.reduce((a,b)=>a+b,0))}, highest ${fmt(Math.max(...vals))}.`);
 const y=v=>T+(H-T-B)*(1-v/max),add=(tag,attrs,text)=>{const e=document.createElementNS(ns,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);if(text!==undefined)e.textContent=text;svg.append(e);return e};
 for(const f of [0.5,1]){add('line',{x1:L,x2:W-R,y1:y(max*f),y2:y(max*f),class:'grid'});add('text',{x:L-6,y:y(max*f)+4,'text-anchor':'end'},fmt(max*f))}
 add('line',{x1:L,x2:W-R,y1:y(0),y2:y(0),class:'base'});add('text',{x:L-6,y:y(0)+4,'text-anchor':'end'},'0');
 days.forEach((d,i)=>{
  const v=vals[i],x=L+i*slot+1,h=Math.max(v?2:1,y(0)-y(v)),g=document.createElementNS(ns,'g');
  const r=Math.min(4,bw/2,h),top=y(0)-h,path=`M${x},${y(0)}V${top+r}Q${x},${top} ${x+r},${top}H${x+bw-r}Q${x+bw},${top} ${x+bw},${top+r}V${y(0)}Z`;
  const bar=document.createElementNS(ns,'path');bar.setAttribute('d',path);bar.setAttribute('class','bar'+(v?'':' zero'));
  const hit=document.createElementNS(ns,'rect');Object.entries({x:L+i*slot,y:T,width:slot,height:H-T-B,class:'hit',tabindex:'0'}).forEach(([k,a])=>hit.setAttribute(k,a));
  const label=new Date(d.id+'T12:00:00Z').toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'});
  hit.setAttribute('aria-label',`${label}: ${fmt(v)}`);
  const show=e=>tip(e,label,v),hide=()=>{$('tip').hidden=true};
  hit.addEventListener('pointerenter',show);hit.addEventListener('pointermove',show);hit.addEventListener('pointerleave',hide);hit.addEventListener('focus',show);hit.addEventListener('blur',hide);
  g.append(bar,hit);svg.append(g);
 });
 const lab=i=>new Date(days[i].id+'T12:00:00Z').toLocaleDateString(undefined,{day:'numeric',month:'short'});
 add('text',{x:L,y:H-6},lab(0));add('text',{x:W-R,y:H-6,'text-anchor':'end'},lab(n-1));
 box.replaceChildren(svg);
}
function tip(e,label,v){
 const t=$('tip');t.replaceChildren(el('span',label+' · '),el('b',fmt(v)+' '+({visitors:'visitors',views:'page views',visits:'visits',matches:'matches'})[metric]));t.hidden=false;
 const r=e.target.getBoundingClientRect(),x=e.clientX??(r.left+r.width/2),yy=e.clientY??r.top;
 const w=t.offsetWidth;t.style.left=Math.min(innerWidth-w-8,Math.max(8,x-w/2))+'px';t.style.top=Math.max(8,yy-44)+'px';
}
function renderHours(map){
 // Stored by UTC hour; shown in this device's local time.
 const off=-new Date().getTimezoneOffset()/60,local=Array(24).fill(0);
 for(let h=0;h<24;h++){const v=Number(map['h'+String(h).padStart(2,'0')])||0;local[((h+Math.round(off))%24+24)%24]+=v}
 const max=Math.max(1,...local),box=$('bHours');box.replaceChildren();
 local.forEach((v,h)=>{const d=el('div',undefined,v?'':'zero');d.style.height=Math.max(2,v/max*100)+'%';d.title=`${String(h).padStart(2,'0')}:00 – ${fmt(v)} page views`;if(h%6===0)d.append(el('span',String(h).padStart(2,'0')));box.append(d)});
 box.setAttribute('role','img');box.setAttribute('aria-label','Page views by hour of day. Busiest hour '+String(local.indexOf(Math.max(...local))).padStart(2,'0')+':00.');
 $('hoursNote').textContent='Page views by hour, in your time zone ('+(Intl.DateTimeFormat().resolvedOptions().timeZone||'local')+').';
}

// ---------- recent players ----------
async function loadRecent(g=epoch){
 const F=sdk.F,snap=await F.getDocsFromServer(F.query(F.collection(sdk.db,'statsVisitors'),F.orderBy('seen','desc'),F.limit(100)));
 if(g!==epoch||!authorized)return;
 const body=$('recentTable').tBodies[0];body.replaceChildren();
 for(const doc of snap.docs){const r=doc.data(),tr=el('tr'),seen=when(r.seen),online=Date.now()-seen<LIVE_MS;
  const last=el('td',online?'🟢 Online':ago(seen));if(online&&r.playing)last.append(el('small',gameName(r.playing)));
  tr.append(who(r),last,el('td',region(r.tz)),deviceCell(r.device),el('td',fmt(r.coins),'st-num'),el('td',fmt(r.visits||0),'st-num'),el('td',fmt(r.views||0),'st-num'),el('td',fmt(r.matches||0),'st-num'),el('td',shortDate(when(r.first))));body.append(tr)}
 if(!snap.size){const tr=el('tr'),td=el('td','No players recorded yet.');td.colSpan=9;tr.append(td);body.append(tr)}
}

function csv(){
 const cols=['date','visitors','newVisitors','visits','views','matches','wins'];
 const lines=[cols.join(',')].concat(days.map(d=>[d.id,...cols.slice(1).map(k=>Number(d[k])||0)].join(',')));
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([lines.join('\n')+'\n'],{type:'text/csv'}));a.download=`card-universe-stats-${days[0]?.id}-to-${days[days.length-1]?.id}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

async function loadAll(){
 if(!authorized||loading)return;loading=true;const g=epoch;$('stRefresh').disabled=true;status('');
 const fail=e=>{if(g===epoch)status(e?.code==='permission-denied'?'Permission denied. Publish the Firestore rules from this update, then refresh.':'Could not load statistics: '+(e?.message||e))};
 try{await Promise.all([loadLive(g).catch(fail),loadTotals(g).catch(fail),loadDays(g).catch(fail),loadRecent(g).catch(fail)])}
 finally{loading=false;if(g===epoch)$('stRefresh').disabled=false}
}
async function identity(u){
 const g=++epoch;gate('Checking administrator…','Verifying Firebase identity.');status('');
 if(!u){gate('Sign in required','Sign in with the authorized Google account.');return}
 try{
  const token=await sdk.A.getIdTokenResult(u,true);if(g!==epoch)return;
  if(token.claims.email!==ADMIN||token.claims.email_verified!==true){gate('Access denied','This account is not the verified administrator.');return}
  authorized=true;$('gate').hidden=true;$('controls').hidden=false;
  await loadAll();
  clearInterval(liveTimer);liveTimer=setInterval(()=>{if(authorized&&document.visibilityState!=='hidden')loadLive().catch(()=>{})},20000);
 }catch(e){if(g===epoch){gate('Cannot verify administrator','Check your connection and sign in again.');status(e.message)}}
}
function press(sel,attr,val){document.querySelectorAll(sel).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[attr]===String(val))))}
document.querySelectorAll('[data-range]').forEach(b=>b.onclick=()=>{range=Number(b.dataset.range);press('[data-range]','range',range);if(authorized)loadDays().catch(e=>status(e.message))});
document.querySelectorAll('[data-metric]').forEach(b=>b.onclick=()=>{metric=b.dataset.metric;press('[data-metric]','metric',metric);if(days.length)renderChart()});
$('stRefresh').onclick=loadAll;$('csv').onclick=()=>{if(days.length)csv()};
let resizeT=0;addEventListener('resize',()=>{clearTimeout(resizeT);resizeT=setTimeout(()=>{if(days.length)renderChart()},150)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&authorized)loadLive().catch(()=>{})});
let watching=false;
async function connect(){if(watching)return;const s=await CUCloud.connection;if(watching)return;if(!s){gate('Connection unavailable','Statistics need an internet connection. Retrying when online.');return}watching=true;sdk=s;sdk.A.onAuthStateChanged(sdk.auth,identity)}
addEventListener('cu-auth-connection',connect);connect();
})();
