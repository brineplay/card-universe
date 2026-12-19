// Card Universe: moving to the game's own address.
// Browsers keep each address's saved data apart, so when the game moves (for
// example from brineplay.github.io/card-universe/ to carduniverse.app) a guest
// who never signed in would start from zero. This script runs first on every
// page, before the game reads anything:
//  - On the old address (account-config.js names a different "home"), it sends
//    this device's saved data once to the account server, then opens the same
//    page on the new address with a one-time code. If the server cannot be
//    reached, the game simply keeps working here and tries again next time.
//  - On the new address, it takes that data and puts it in place before the game
//    starts. If this browser already has progress on the new address, that is
//    kept and the moved data becomes a recovery copy instead (see cloud-sync.js).
// Nothing is moved for players who have no saved data; they are just sent on.
(()=>{'use strict';
const C=window.CARD_UNIVERSE_API||{},API=String(C.url||'').trim().replace(/\/+$/,'');
const MOVED='cu-moved-pending-v1',HAS=['cu-economy-v1','cu-cloud-sync-v1'];
const script=document.currentScript;
const ls={get(k){try{return localStorage.getItem(k)}catch(_){return null}},set(k,v){try{localStorage.setItem(k,v);return true}catch(_){return false}}};
function cover(text){
 const s=document.createElement('style');s.id='cuMoveCover';
 s.textContent='html{background:#10231b}body{visibility:hidden}html::after{content:'+JSON.stringify(text)+';position:fixed;inset:0;display:grid;place-items:center;color:#f4ecd8;font:600 18px system-ui,sans-serif;visibility:visible}';
 document.documentElement.append(s);
 return ()=>s.remove();
}
async function post(path,body,ms){
 const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),ms);
 try{
  const r=await fetch(API+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'omit',signal:ctl.signal});
  const d=await r.json().catch(()=>null);
  if(!r.ok)throw Object.assign(Error(d?.message||'Request failed'),{status:r.status});
  return d;
 }finally{clearTimeout(t)}
}

// ---- New address: take what the old address handed over. ----
const code=/(?:^#|&)cu-move=([0-9a-f]{64})(?:&|$)/.exec(location.hash);
if(code){
 const rest=location.hash.slice(1).split('&').filter(p=>!p.startsWith('cu-move=')).join('&');
 const clean=location.pathname+location.search+(rest?'#'+rest:'');
 const done=()=>{try{history.replaceState(null,'',clean)}catch(_){}location.reload()};
 if(!API){try{history.replaceState(null,'',clean)}catch(_){}return}
 // Decide now, before the game's own scripts create their first data.
 const playsHere=HAS.some(k=>ls.get(k)!==null);
 const uncover=cover('Moving your progress…');
 post('/v1/handoff/take',{id:code[1]},15000).then(({items})=>{
  const list=Array.isArray(items)?items.filter(x=>x&&typeof x.k==='string'&&typeof x.v==='string'):[];
  if(playsHere){
   // This browser already plays here: keep that, and keep the moved data as a recovery copy.
   ls.set(MOVED,JSON.stringify({at:new Date().toISOString(),items:list}));
  }else{
   try{localStorage.clear()}catch(_){}
   for(const {k,v} of list)ls.set(k,v);
  }
  done();
 }).catch(()=>{uncover();try{history.replaceState(null,'',clean)}catch(_){}});
 return;
}

// ---- Old address: hand this device's data over, then go to the new address. ----
let home=null;
try{if(C.home)home=new URL(String(C.home))}catch(_){}
if(!home||(home.protocol!=='https:'&&!/^(localhost|127\.0\.0\.1)$/.test(home.hostname))||home.origin===location.origin||!API)return;
let base;
try{base=new URL('.',script?.src||location.href)}catch(_){return}
const rel=location.pathname.startsWith(base.pathname)?location.pathname.slice(base.pathname.length):'';
const target=new URL(rel+location.search,home);
const extra=location.hash.replace(/^#/,'');
function items(dropRecovery){
 const out=[];
 for(let i=0;i<localStorage.length;i++){
  const k=localStorage.key(i);
  if(!k||k.startsWith('firebase:')||(dropRecovery&&k==='cu-cloud-recovery-v1'))continue;
  const v=localStorage.getItem(k);if(typeof v==='string')out.push({k,v});
 }
 return out;
}
let list;
try{list=items(false);if(JSON.stringify(list).length>1900000)list=items(true);if(JSON.stringify(list).length>1900000)return}catch(_){return}
const go=id=>location.replace(target.href.replace(/#.*$/,'')+(id||extra?'#'+[id?'cu-move='+id:'',extra].filter(Boolean).join('&'):''));
if(!HAS.some(k=>ls.get(k)!==null)&&!list.some(x=>x.k.startsWith('card-universe-')||x.k.startsWith('cu-'))){go('');return}
const uncover=cover('Card Universe has moved to '+home.host+'. Taking your progress there…');
post('/v1/handoff',{items:list},15000).then(({id})=>go(id)).catch(()=>uncover());
})();
