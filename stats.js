// Card Universe anonymous usage statistics.
// Counts page views, visits, visitors and matches into the game's own Firestore,
// and keeps a small "last seen" record per device for the admin Statistics page.
// No email address, IP address or cookie is stored. The region is the device's time zone.
// Players can switch it off in Settings (stored in localStorage 'cu-stats-optout').
(()=>{'use strict';
if(window.CUStats)return;
const OPT='cu-stats-optout',VID='cu-stats-vid',NEW='cu-stats-new',DAYK='cu-stats-day',LAST='cu-stats-last';
const HEARTBEAT=90000,IDLE=10*60000,SESSION=30*60000;
const ls={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
const file=(location.pathname.split('/').pop()||'index.html').toLowerCase();
const page=(file.replace(/\.html?$/,'')||'index').replace(/[^a-z0-9-]/g,'').slice(0,24)||'index';
const query=new URLSearchParams(location.search);
const optedOut=()=>ls.get(OPT)==='1'||navigator.globalPrivacyControl===true;
const today=()=>new Date().toISOString().slice(0,10);
const clean=(v,n)=>String(v==null?'':v).replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,n);
const key=(v,n=40)=>clean(v,n).replace(/[^A-Za-z0-9_/+.-]/g,'_')||'unknown';
function newId(){const a=new Uint8Array(20),c='abcdefghijklmnopqrstuvwxyz0123456789';crypto.getRandomValues(a);return Array.from(a,x=>c[x%36]).join('')}
function visitorId(){let v=ls.get(VID);if(!/^[a-z0-9]{20}$/.test(v||'')){v=newId();ls.set(VID,v);ls.set(NEW,'1')}return v}
function device(){
 const ua=navigator.userAgent||'',touch=(navigator.maxTouchPoints||0)>1,w=Math.min(screen.width||0,screen.height||0);
 if(/iPad|Tablet/i.test(ua)||(/Macintosh/.test(ua)&&touch)||(/Android/i.test(ua)&&!/Mobile/i.test(ua)))return 'tablet';
 if(/Mobi|iPhone|iPod|Android/i.test(ua)||(touch&&w&&w<600))return 'phone';
 return 'desktop';
}
const installed=()=>matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
const zone=()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'unknown'}catch(e){return 'unknown'}};
function language(){return key(window.CardLocales?.get?.()||document.documentElement.lang||navigator.language||'unknown',16)}
function referrer(){
 let r=document.referrer;if(!r)return 'direct';
 try{let h=new URL(r).hostname.replace(/^www\./,'');if(h===location.hostname)return 'internal';
  if(/(^|\.)(google|bing|yandex|duckduckgo|seznam|yahoo|baidu|ecosia)\./.test(h))return 'search';
  if(/(^|\.)(facebook|instagram|t\.co|twitter|x\.com|tiktok|youtube|reddit|vk\.com|discord|whatsapp|telegram|t\.me|snapchat|linkedin)/.test(h))return 'social';
  return key(h,40)}catch(e){return 'other'}
}
function visible(id){const e=document.getElementById(id);return !!e&&!e.hidden&&e.style.display!=='none'&&!e.closest('[hidden]')}
// Which game the player is in right now, or '' when browsing menus.
function playing(){
 try{
  if(page==='party'){const s=document.querySelector('.party-app')?.dataset.screen;if(s==='match'||visible('spectatorScreen'))return key('party-'+(query.get('game')||'room'),24);if(visible('room'))return 'party-lobby';return ''}
  if(page==='arena')return visible('arMatch')?'arena':'';
  if(page==='poker')return visible('pkGame')?'poker':'';
  if(page==='uno'||page==='library')return visible('game')?(page==='uno'?'uno':'classic'):'';
  if(page==='friend')return visible('match')||visible('handover')?'durak-2p':'';
  if(page==='solitaire')return 'solitaire';
  if(page==='tutorial')return visible('practiceArea')?'tutorial':'';
 }catch(e){}
 return '';
}
function profileName(){try{return clean(JSON.parse(ls.get('cu-profile')||'{}').name,24)}catch(e){return ''}}
function coins(){try{const n=window.CUEconomy?.state?.().coins;return Number.isSafeInteger(n)&&n>=0?n:0}catch(e){return 0}}

const vid=optedOut()?null:visitorId();
let sdk=null,lastBeat=0,lastInput=Date.now(),current='',beatTimer=0,sending=Promise.resolve(),pendingMatches=0;
const one=F=>F.increment(1);
// Day counters: ints add one; maps add one to a single entry named in 'k' (the rules check it).
function counters(F,ints,maps){const d={k:{}};for(const n of ints)d[n]=one(F);for(const [m,k] of Object.entries(maps)){d[m]={[k]:one(F)};d.k[m]=k}return d}

async function connection(){
 if(sdk)return sdk;
 try{const s=await window.CUCloud?.connection;if(s?.F&&s.db){sdk=s;return s}}catch(e){}
 return null;
}
async function visitorDoc(s,extra={}){
 const F=s.F,u=window.CUCloud?.user,isNew=ls.get(NEW)==='1';
 const d={seen:F.serverTimestamp(),page,playing:current,tz:key(zone(),48),lang:language(),device:device(),app:!!installed(),
  name:profileName(),coins:coins(),account:!!(u&&u.emailVerified),...extra};
 if(isNew)d.first=F.serverTimestamp();
 try{await F.setDoc(F.doc(s.db,'statsVisitors',vid),d,{merge:true})}
 // A missing record (never created, or removed by the admin) must be created with 'first'; an existing one must not change it.
 catch(e){if(e?.code==='permission-denied'){if(isNew)ls.del(NEW);else ls.set(NEW,'1')}throw e}
 if(isNew)ls.del(NEW);
}
function queue(job){sending=sending.then(job).catch(()=>{});return sending}

// One write per page view to the shared day document, plus the visitor's own record.
function pageView(){
 if(!vid)return;
 queue(async()=>{
  const s=await connection();if(!s)return;
  const F=s.F,now=Date.now(),day=today(),last=Number(ls.get(LAST))||0;
  const newVisit=now-last>SESSION,firstToday=ls.get(DAYK)!==day,isNew=ls.get(NEW)==='1';
  const hour='h'+String(new Date().getUTCHours()).padStart(2,'0');
  const ints=['views'],maps={pages:page,hours:hour};
  if(newVisit){ints.push('visits');maps.refs=referrer()}
  if(firstToday){ints.push('visitors');Object.assign(maps,{devices:device(),apps:installed()?'app':'browser',langs:language(),regions:key(zone(),48)})}
  if(isNew&&firstToday)ints.push('newVisitors');
  const inc=counters(F,ints,maps);
  try{
   await visitorDoc(s,{views:one(F),visits:F.increment(newVisit?1:0),days:F.increment(firstToday?1:0)});
   ls.set(LAST,String(now));lastBeat=now;
   await F.setDoc(F.doc(s.db,'statsDays',day),inc,{merge:true});
   if(firstToday)ls.set(DAYK,day);
  }catch(e){/* Offline or rules not published yet: nothing is lost from the game. */}
 });
}
function heartbeat(force=false){
 if(!vid||document.visibilityState==='hidden')return;
 const now=Date.now();if(!force&&(now-lastInput>IDLE||now-lastBeat<HEARTBEAT-2000))return;
 if(force&&now-lastBeat<15000)return;
 lastBeat=now;
 queue(async()=>{const s=await connection();if(!s)return;try{await visitorDoc(s);ls.set(LAST,String(Date.now()))}catch(e){}});
}
function gameStarted(game){
 queue(async()=>{const s=await connection();if(!s)return;try{await s.F.setDoc(s.F.doc(s.db,'statsDays',today()),counters(s.F,[],{starts:key(game,24)}),{merge:true})}catch(e){}});
}
function matchFinished(game,won){
 queue(async()=>{
  const s=await connection();if(!s)return;const F=s.F;
  try{await visitorDoc(s,{matches:one(F)});lastBeat=Date.now();await F.setDoc(F.doc(s.db,'statsDays',today()),counters(F,won?['matches','wins']:['matches'],{games:key(game,24)}),{merge:true})}catch(e){}
 });
}
function watchPlaying(){
 const next=playing();if(next===current)return;
 const started=next&&!current;current=next;
 if(started&&next!=='party-lobby')gameStarted(next);
 heartbeat(true);
}
// Count each finished match once, using the same record call that pays match coins.
function hookEconomy(){
 const E=window.CUEconomy;if(!E||E.__cuStats||typeof E.record!=='function')return;
 const record=E.record;E.__cuStats=true;
 E.record=function(game,won,id,legacy){const ok=record.apply(this,arguments);try{if(ok&&!legacy&&vid)matchFinished(String(game).startsWith('durak')?'durak':String(game),!!won)}catch(e){}return ok};
}
// Settings page: an on/off row under Preferences.
function settingsRow(){
 if(page!=='settings')return;const group=document.querySelectorAll('.cu-settings-group')[1];if(!group||document.getElementById('cuStatsRow'))return;
 const row=document.createElement('div');row.className='cu-setting-row';row.id='cuStatsRow';
 row.innerHTML='<span class="cu-setting-icon">📊</span><div class="cu-setting-copy"><strong>Anonymous statistics</strong><small>Helps count players and visits. No email or IP address.</small></div><button id="cuStatsToggle" type="button"></button>';
 group.append(row);
 const b=row.querySelector('button'),draw=()=>{const off=optedOut();b.textContent=off?'Off':'On';b.setAttribute('aria-pressed',String(!off))};
 b.onclick=()=>{if(navigator.globalPrivacyControl===true&&ls.get(OPT)!=='1'){draw();return}if(ls.get(OPT)==='1')ls.del(OPT);else ls.set(OPT,'1');draw();if(!optedOut()&&!ls.get(VID))location.reload()};
 draw();
}

window.CUStats={get visitor(){return vid},get playing(){return current},optedOut,page};
const ready=()=>{settingsRow();if(!vid)return;hookEconomy();current=playing();pageView();if(current&&current!=='party-lobby')gameStarted(current);
 const obs=new MutationObserver(()=>{if(!watchPlaying.t)watchPlaying.t=setTimeout(()=>{watchPlaying.t=0;watchPlaying()},500)});
 obs.observe(document.body,{subtree:true,attributes:true,attributeFilter:['hidden','data-screen','style']});
 beatTimer=setInterval(()=>{watchPlaying();heartbeat()},15000);
};
for(const e of ['pointerdown','keydown','scroll','touchstart'])addEventListener(e,()=>{const idle=Date.now()-lastInput>IDLE;lastInput=Date.now();if(idle)heartbeat(true)},{passive:true,capture:true});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){lastInput=Date.now();heartbeat(true)}});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready);else ready();
})();
