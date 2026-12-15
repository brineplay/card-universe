/* Live, owner-scoped cloud saves. Only changed snapshots are written; conflicting local copies are retained on the device. */
(()=>{
'use strict';
const META='cu-cloud-sync-v1',RECOVERY='cu-cloud-recovery-v1';
const PREF=new Set(['cu-economy-v1','cu-profile','card-universe-app-language','card-universe-rules-language','card-universe-hand-layout','card-motion-mode']);
const allowed=k=>PREF.has(k)||/^card-universe-score-v1:[a-z0-9-]+:[a-z0-9-]*:[2-6]$/i.test(k);
const canonical=a=>JSON.stringify(a.slice().sort((x,y)=>x.k.localeCompare(y.k)));
function valid(a){return Array.isArray(a)&&a.length<=250&&JSON.stringify(a).length<=180000&&a.every(x=>x&&typeof x.k==='string'&&allowed(x.k)&&typeof x.v==='string')&&new Set(a.map(x=>x.k)).size===a.length}
function snapshot(){let a=[];for(let i=0;i<localStorage.length;i++){let k=localStorage.key(i);if(allowed(k)){let v=localStorage.getItem(k);if(v!==null)a.push({k,v})}}if(!valid(a))throw Error('Local save exceeds allowed size.');return a.sort((x,y)=>x.k.localeCompare(y.k))}
function replace(a){if(!valid(a))throw Error('Invalid cloud save.');let old=snapshot();try{for(let x of old)localStorage.removeItem(x.k);for(let x of a)localStorage.setItem(x.k,x.v)}catch(e){for(let x of a)localStorage.removeItem(x.k);for(let x of old)localStorage.setItem(x.k,x.v);throw e}}
function meta(){try{return JSON.parse(localStorage.getItem(META)||'null')}catch(e){return null}}
function record(uid,base){localStorage.setItem(META,JSON.stringify({uid,base}))}
function recoveries(){try{let a=JSON.parse(localStorage.getItem(RECOVERY)||'[]');return Array.isArray(a)?a.filter(x=>x&&valid(x.items)):[]}catch(e){return []}}
function backup(items,owner,reason){
 if(!items.length)return;
 const all=recoveries(),key=canonical(items);
 if(all.some(x=>x.owner===owner&&canonical(x.items)===key))return;
 // Never replace progress if the browser cannot keep a recovery copy.
 try{localStorage.setItem(RECOVERY,JSON.stringify([{owner,reason,at:new Date().toISOString(),items},...all].slice(0,6)))}
 catch(e){let err=Error('Could not keep a local recovery copy. Free browser storage and sync again.');err.code='cu/recovery';throw err}
}
let sdk=null,user=null,working=false,ready=false,state={kind:'loading'},generation=0,initial=true,needsPull=true,unsub=null,listening=false,scheduled=null,applying=false,lastCheck=0;
function emit(kind,detail=''){if(state.kind===kind&&state.detail===detail)return;state={kind,detail};window.dispatchEvent(new CustomEvent('cu-cloud-status',{detail:state}))}
const ref=u=>sdk.F.doc(sdk.db,'players',u.uid);
function remote(s){if(!s.exists())return null;let d=s.data();if(d.version!==1||!valid(d.items))throw Error('Invalid remote save.');return canonical(d.items)}
function same(u,g){return user?.uid===u.uid&&sdk.auth.currentUser?.uid===u.uid&&generation===g}
function failure(e){emit(e.code==='permission-denied'?'denied':e.code==='cu/recovery'?'conflict':'offline',e.message||'')}
function applied(items,u,b){applying=true;try{replace(items);record(u.uid,b);window.dispatchEvent(new CustomEvent('cu-cloud-applied'));window.dispatchEvent(new CustomEvent('cu-economy-change'))}finally{applying=false}}
function schedule(ms=300){if(scheduled!==null)clearTimeout(scheduled);scheduled=setTimeout(()=>{scheduled=null;tick()},ms)}
function finish(g){working=false;if(g!==generation||needsPull&&state.kind!=='offline'&&state.kind!=='denied'&&state.kind!=='conflict')schedule(0)}
function reconcile(s,u,force=false){
 const r=remote(s),m=meta(),items=snapshot(),local=canonical(items),own=m?.uid===u.uid,known=own&&(typeof m.base==='string'||m.base===null);
 if(r!==null){
  if(known&&!m.conflict&&!force&&local!==m.base&&r===m.base){emit('pending');return true}
  if(local!==r){
   if(!known||m.conflict||local!==m.base)backup(items,m?.uid||u.uid,!known?'account-sign-in':'concurrent-progress');
   applied(s.data().items,u,r);
  }else record(u.uid,r);
  emit(canonical(snapshot())===r?'saved':'pending');return true;
 }
 if(force){emit('no-save');return false}
 if(known&&typeof m.base==='string'){
  // A previously existing cloud save disappeared; never silently recreate it.
  emit('conflict','The cloud save is missing. Local progress is retained.');return false;
 }
 if(m?.uid&&m.uid!==u.uid){
  backup(items,m.uid,'account-switch');
  // Never seed a new account using another signed-in account's data.
  const previous=recoveries().find(x=>x.owner===u.uid);
  applied(previous?.items||[],u,null);
 }else record(u.uid,null);
 emit('pending');return true;
}
async function pull(u,g,force=false){
 const s=await sdk.F.getDocFromServer(ref(u));
 if(!same(u,g))return false;
 const ok=reconcile(s,u,force);initial=false;return ok;
}
async function inspect(){
 if(!ready||!user?.emailVerified||working)return false;
 const u=user,g=generation;working=true;needsPull=false;
 try{emit('loading');return await pull(u,g)}catch(e){if(same(u,g)){needsPull=true;failure(e)}return false}finally{finish(g)}
}
async function tick(forcePull=false){
 if(!ready||!user?.emailVerified||working)return false;
 const u=user,g=generation;working=true;
 try{
  let m=meta();
  if(initial||needsPull||forcePull||!m||m.uid!==u.uid||m.conflict||!listening&&state.kind!=='saved'){
   needsPull=false;if(!await pull(u,g))return false;if(!same(u,g))return false;m=meta();
  }
  if(!m||m.uid!==u.uid||m.conflict||state.kind==='conflict')return false;
  const items=snapshot(),next=canonical(items);
  if(m.base===next){emit('saved');return true}
  emit('saving');
  let divergent=false;
  await sdk.F.runTransaction(sdk.db,async tx=>{
   if(!same(u,g))throw Error('Account changed.');
   const old=remote(await tx.get(ref(u)));
   if(!same(u,g))throw Error('Account changed.');
   divergent=old!==m.base&&old!==next;
   if(divergent||old===next)return;
   tx.set(ref(u),{version:1,items,savedAt:sdk.F.serverTimestamp()});
  });
  if(!same(u,g))return false;
  if(divergent){needsPull=false;return await pull(u,g)}
  record(u.uid,next);
  emit(canonical(snapshot())===next?'saved':'pending');
  return true;
 }catch(e){if(same(u,g)){needsPull=true;failure(e)}return false}finally{finish(g)}
}
function stopListener(){try{unsub?.()}catch(_){}unsub=null;listening=false}
function listen(u,g){
 if(!same(u,g)||!sdk.F.onSnapshot)return;
 stopListener();
 try{unsub=sdk.F.onSnapshot(ref(u),{includeMetadataChanges:true},s=>{
  if(!same(u,g)||s.metadata?.fromCache||s.metadata?.hasPendingWrites)return;
  listening=true;
  try{const r=remote(s),m=meta();if(initial||m?.uid!==u.uid||m?.conflict||r!==m?.base){needsPull=true;schedule(0)}}catch(e){failure(e)}
 },e=>{if(same(u,g)){listening=false;unsub=null;needsPull=true;failure(e)}})}catch(e){needsPull=true}
}
async function connectUser(u){
 stopListener();user=u;generation++;initial=true;needsPull=true;
 if(!u){emit('guest');return}
 if(!u.emailVerified){emit('verify');return}
 const g=generation;emit('loading');await inspect();
 if(same(u,g)){listen(u,g);schedule(0)}
}
// Admin personal changes use the same owner-scoped Firestore document, but
// remain uncommitted until a verified administrator's transaction succeeds.
async function adminOwnChange(op){
 if(!ready||!user?.emailVerified||!sdk?.auth.currentUser)return {ok:false,message:'Sign in with the verified administrator account.'};
 if(working)return {ok:false,message:'Account save in progress. Wait a moment and try again.'};
 const u=user,g=generation;
 if(state.kind==='conflict')return {ok:false,message:'Cloud and device progress differ. Sync in Account before granting anything.'};
 let m=meta();
 if(initial||!m||m.uid!==u.uid){await inspect();m=meta()}
 if(!same(u,g)||working||!m||m.uid!==u.uid||m.conflict||state.kind==='conflict'||!(typeof m.base==='string'||m.base===null))return {ok:false,message:'Your account save is not ready. Open Account to check synchronization.'};
 working=true;let committed=false;
 try{
  const token=await sdk.A.getIdTokenResult(u,true);
  if(!same(u,g)||token.claims.email!=='brineplaychannel@gmail.com'||token.claims.email_verified!==true)return {ok:false,message:'Administrator access denied.'};
  const before=canonical(snapshot()),E=window.CUEconomy;
  if(!E?.prepareAdminChange)throw Error('Update the app to the latest version.');
  const change=E.prepareAdminChange(op),items=snapshot().filter(x=>x.k!==E.KEY);
  items.push({k:E.KEY,v:JSON.stringify(change.state)});items.sort((a,b)=>a.k.localeCompare(b.k));
  if(!valid(items))throw Error('Account save exceeds the supported size.');
  const next=canonical(items);
  emit('saving');
  await sdk.F.runTransaction(sdk.db,async tx=>{
   if(!same(u,g))throw Error('Account changed.');
   const old=remote(await tx.get(ref(u)));
   if(!same(u,g))throw Error('Account changed.');
   if(old!==m.base){let e=Error('Another device has different progress. Wait for the automatic cloud sync and try again.');e.code='cu/conflict';throw e}
   tx.set(ref(u),{version:1,items,savedAt:sdk.F.serverTimestamp()});
  });
  committed=true;
  if(!same(u,g))return {ok:true,appliedLocally:false,added:change.added,label:change.label,message:'Saved to the administrator account. Sign back in to view the updated progress.'};
  if(canonical(snapshot())!==before){
   localStorage.setItem(META,JSON.stringify({uid:u.uid,base:next,conflict:true}));emit('conflict');
   return {ok:true,appliedLocally:false,added:change.added,label:change.label,message:'Saved to your account, but this device changed during the save. Your account will sync to this device automatically; a recovery copy is kept if needed.'};
  }
  localStorage.setItem(E.KEY,JSON.stringify(change.state));record(u.uid,next);
  window.dispatchEvent(new CustomEvent('cu-economy-change'));emit('saved');
  return {ok:true,appliedLocally:true,added:change.added,label:change.label};
 }catch(e){
  if(same(u,g)){
   if(e.code==='cu/conflict'||committed){localStorage.setItem(META,JSON.stringify({uid:u.uid,base:m.base,conflict:true}));emit('conflict')}
   else if(e.code==='permission-denied'||e.code==='unavailable'||e.code==='unauthenticated')failure(e);
   else if(state.kind==='saving')emit('offline',e.message||'');
  }
  return {ok:committed,appliedLocally:false,message:committed?'Saved to your account, but local sync failed. Restore from Account.':(e.code==='permission-denied'?'Permission denied. Publish the v5.5 Firestore rules and verify your account.':e.message||'Could not confirm the save. Check Account before retrying.')};
 }finally{if(state.kind==='conflict')needsPull=true;finish(g);if(needsPull&&state.kind==='conflict')schedule(0)}
}
async function publicPolicy(){try{const k="cu-public-policy-v1";let cached=JSON.parse(localStorage.getItem(k)||"null");if(cached&&Date.now()-cached.checked<900000)return;let x=await sdk.F.getDocFromServer(sdk.F.doc(sdk.db,"publicConfig","game"));localStorage.setItem(k,JSON.stringify({checked:Date.now(),data:x.exists()?x.data():{}}));window.dispatchEvent(new CustomEvent("cu-policy-change"))}catch(_){}}async function restore(){
 if(!user?.emailVerified||working)return false;
 const u=user,g=generation;working=true;needsPull=false;
 try{return await pull(u,g,true)}catch(e){if(same(u,g))failure(e);return false}finally{finish(g)}
}
async function refreshUser(){if(!sdk?.auth.currentUser)return;const u=sdk.auth.currentUser;await sdk.A.reload(u);await sdk.A.getIdToken(u,true);if(sdk.auth.currentUser?.uid===u.uid)await connectUser(sdk.auth.currentUser)}
function resume(){if(!user?.emailVerified)return;needsPull=true;if(!unsub)listen(user,generation);schedule(0)}
function recovery(){const uid=user?.uid;return uid?recoveries().find(x=>x.owner===uid)||null:null}
const start=async()=>{
 try{
  let cfg=window.CARD_UNIVERSE_FIREBASE;if(!cfg?.apiKey)throw Error('No Firebase configuration');
  let base='https://www.gstatic.com/firebasejs/12.0.0/';
  let [C,A,F]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
  let app=C.getApps().length?C.getApp():C.initializeApp(cfg),auth=A.getAuth(app),db=F.getFirestore(app);
  sdk={A,F,auth,db};publicPolicy();await A.setPersistence(auth,A.browserLocalPersistence);
  ready=true;A.onAuthStateChanged(auth,connectUser);return sdk;
 }catch(e){failure(e);return null}
};
const connection=start();
setTimeout(()=>{if(state.kind==='loading')emit('offline','Account connection is taking longer than expected. Local play is available.')},12000);
window.CUCloud={connection,snapshot,valid,adminOwnChange,recovery,save:()=>tick(true),restore,refreshUser,get state(){return state},get user(){return user},check:()=>tick(false)};
setInterval(()=>{if(document.visibilityState!=='hidden'){lastCheck=Date.now();if(!listening){needsPull=true;if(!unsub&&user?.emailVerified)listen(user,generation)}tick(false)}},10000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){lastCheck=Date.now();resume()}else tick(false)});
window.addEventListener('online',resume);window.addEventListener('offline',()=>{if(user?.emailVerified){needsPull=true;listening=false;emit('offline','Local progress is kept until internet returns.')}});
window.addEventListener('pageshow',resume);
window.addEventListener('storage',e=>{if(e.key===META||allowed(e.key)){if(e.key===META)needsPull=true;schedule()}});
window.addEventListener('cu-economy-change',()=>{if(!applying&&user?.emailVerified)schedule(750)});
})();
