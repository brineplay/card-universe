/* One owner-scoped snapshot, with optimistic concurrency. No writes for unchanged data. */
(()=>{'use strict';const META='cu-cloud-sync-v1',PREF=new Set(['cu-economy-v1','cu-profile','card-universe-app-language','card-universe-rules-language','card-universe-hand-layout','card-motion-mode']);const allowed=k=>PREF.has(k)||/^card-universe-score-v1:[a-z0-9-]+:[a-z0-9-]*:[2-6]$/i.test(k);const canonical=a=>JSON.stringify(a.slice().sort((x,y)=>x.k.localeCompare(y.k)));function valid(a){return Array.isArray(a)&&a.length<=250&&JSON.stringify(a).length<=180000&&a.every(x=>x&&typeof x.k==='string'&&allowed(x.k)&&typeof x.v==='string')&&new Set(a.map(x=>x.k)).size===a.length}function snapshot(){let a=[];for(let i=0;i<localStorage.length;i++){let k=localStorage.key(i);if(allowed(k)){let v=localStorage.getItem(k);if(v!==null)a.push({k,v})}}if(!valid(a))throw Error('Local save exceeds allowed size.');return a.sort((x,y)=>x.k.localeCompare(y.k))}function replace(a){if(!valid(a))throw Error('Invalid cloud save.');let old=snapshot();try{for(let x of old)localStorage.removeItem(x.k);for(let x of a)localStorage.setItem(x.k,x.v)}catch(e){for(let x of a)localStorage.removeItem(x.k);for(let x of old)localStorage.setItem(x.k,x.v);throw e}}function meta(){try{return JSON.parse(localStorage.getItem(META)||'null')}catch(e){return null}}function record(uid,base){localStorage.setItem(META,JSON.stringify({uid,base}))}let sdk=null,user=null,working=false,ready=false,state={kind:'loading'},generation=0,lastCheck=0;function emit(kind,detail=''){state={kind,detail};window.dispatchEvent(new CustomEvent('cu-cloud-status',{detail:state}));}const ref=u=>sdk.F.doc(sdk.db,'players',u.uid);function remote(s){if(!s.exists())return null;let d=s.data();if(d.version!==1||!valid(d.items))throw Error('Invalid remote save.');return canonical(d.items)}function same(u,g){return user?.uid===u.uid&&sdk.auth.currentUser?.uid===u.uid&&generation===g}function failure(e){emit(e.code==='permission-denied'?'denied':'offline',e.message||'');}async function inspect(){if(!user?.emailVerified||working)return;const u=user,g=generation;working=true;try{let m=meta(),local=canonical(snapshot());if(m&&(m.uid!==u.uid||m.conflict)){emit('conflict');return}if(m&&m.uid===u.uid&&(typeof m.base==='string'||m.base===null)){emit(local===m.base?'saved':'pending');return}let r=remote(await sdk.F.getDocFromServer(ref(u)));if(!same(u,g))return;if(r!==null&&r!==local){emit('conflict');return}record(u.uid,r);emit(r===local?'saved':'pending')}catch(e){if(same(u,g))failure(e)}finally{working=false}}async function tick(force=false){if(!ready||!user?.emailVerified||working||(!force&&state.kind==='conflict'))return false;const u=user,g=generation;let m=meta();if(!force&&(!m||m.uid!==u.uid)){await inspect();m=meta();if(!m||m.uid!==u.uid)return false}if(!same(u,g))return false;working=true;try{let items=snapshot(),next=canonical(items);if(!force&&m.base===next){emit('saved');return true}emit('saving');await sdk.F.runTransaction(sdk.db,async tx=>{if(!same(u,g))throw Error('Account changed.');let old=remote(await tx.get(ref(u)));if(!same(u,g))throw Error('Account changed.');if(!force&&old!==m.base){if(old===next)return;let e=Error('Another device has different progress.');e.code='cu/conflict';throw e}tx.set(ref(u),{version:1,items,savedAt:sdk.F.serverTimestamp()})});if(!same(u,g))return false;record(u.uid,next);emit(canonical(snapshot())===next?'saved':'pending');return true}catch(e){if(same(u,g)){if(e.code==='cu/conflict'){localStorage.setItem(META,JSON.stringify({uid:u.uid,base:m?.base??null,conflict:true}));emit('conflict')}else failure(e)}return false}finally{working=false}}// Admin personal changes use the same owner-scoped Firestore document, but
// remain uncommitted until a verified administrator's transaction succeeds.
async function adminOwnChange(op){
 if(!ready||!user?.emailVerified||!sdk?.auth.currentUser)return {ok:false,message:'Sign in with the verified administrator account.'};
 if(working)return {ok:false,message:'Account save in progress. Wait a moment and try again.'};
 const u=user,g=generation;
 if(state.kind==='conflict')return {ok:false,message:'Cloud and device progress differ. Resolve this in Account before granting anything.'};
 let m=meta();
 if(!m||m.uid!==u.uid){await inspect();m=meta()}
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
   if(old!==m.base){let e=Error('Another device has different progress. Restore or resolve the conflict in Account first.');e.code='cu/conflict';throw e}
   tx.set(ref(u),{version:1,items,savedAt:sdk.F.serverTimestamp()});
  });
  committed=true;
  if(!same(u,g))return {ok:true,appliedLocally:false,added:change.added,label:change.label,message:'Saved to the administrator account. Sign back in to view the updated progress.'};
  if(canonical(snapshot())!==before){
   localStorage.setItem(META,JSON.stringify({uid:u.uid,base:next,conflict:true}));emit('conflict');
   return {ok:true,appliedLocally:false,added:change.added,label:change.label,message:'Saved to your account, but this device changed during the save. Restore from Account to see the new balance.'};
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
 }finally{working=false}
}
async function restore(){if(!user?.emailVerified||working)return false;const u=user,g=generation;working=true;try{let snap=await sdk.F.getDocFromServer(ref(u));if(!same(u,g))return false;let b=remote(snap);if(b===null){emit('no-save');return false}replace(snap.data().items);record(u.uid,b);emit('saved');return true}catch(e){if(same(u,g))failure(e);return false}finally{working=false}}async function refreshUser(){if(!sdk?.auth.currentUser)return;await sdk.A.reload(sdk.auth.currentUser);await sdk.A.getIdToken(sdk.auth.currentUser,true);user=sdk.auth.currentUser;generation++;if(user.emailVerified)await inspect();else emit('verify')}
async function publicPolicy(){try{const k="cu-public-policy-v1";let cached=JSON.parse(localStorage.getItem(k)||"null");if(cached&&Date.now()-cached.checked<900000)return;let x=await sdk.F.getDocFromServer(sdk.F.doc(sdk.db,"publicConfig","game"));localStorage.setItem(k,JSON.stringify({checked:Date.now(),data:x.exists()?x.data():{}}));window.dispatchEvent(new CustomEvent("cu-policy-change"))}catch(_){}}const start=async()=>{try{let cfg=window.CARD_UNIVERSE_FIREBASE;if(!cfg?.apiKey)throw Error('No Firebase configuration');let base='https://www.gstatic.com/firebasejs/12.0.0/';let [C,A,F]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);let app=C.getApps().length?C.getApp():C.initializeApp(cfg),auth=A.getAuth(app),db=F.getFirestore(app);sdk={A,F,auth,db};publicPolicy();await A.setPersistence(auth,A.browserLocalPersistence);ready=true;A.onAuthStateChanged(auth,async u=>{user=u;generation++;if(!u){emit('guest');return}if(!u.emailVerified){emit('verify');return}await inspect()});return sdk}catch(e){failure(e);return null}};const connection=start();setTimeout(()=>{if(state.kind==='loading')emit('offline','Account connection is taking longer than expected. Local play is available.')},12000);window.CUCloud={connection,snapshot,valid,adminOwnChange,save:()=>tick(true),restore,refreshUser,get state(){return state},get user(){return user},check:()=>tick(false)};setInterval(()=>{if(document.visibilityState!=='hidden'){lastCheck=Date.now();tick(false)}},10000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-lastCheck>=10000){lastCheck=Date.now();tick(false)}});window.addEventListener('online',()=>tick(false));})();
