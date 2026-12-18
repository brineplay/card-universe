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
 // Keep 6 copies. Routine merge copies are dropped before a copy made at sign-in or an
 // account switch, so frequent merges never push out another account's or a guest's progress.
 const list=[{owner,reason,at:new Date().toISOString(),items},...all];
 while(list.length>6){let i=list.length-1;while(i>0&&!/concurrent-progress$/.test(list[i].reason))i--;list.splice(i>0?i:list.length-1,1)}
 try{localStorage.setItem(RECOVERY,JSON.stringify(list))}
 catch(e){let err=Error('Could not keep a local recovery copy. Free browser storage and sync again.');err.code='cu/recovery';throw err}
}
let rewardBusy=false,rewardPhase='',cancelBackgroundRead=null;
let sdk=null,user=null,working=false,ready=false,state={kind:'loading'},generation=0,initial=true,needsPull=true,unsub=null,listening=false,scheduled=null,applying=false,lastCheck=0;
function emit(kind,detail=''){if(state.kind===kind&&state.detail===detail)return;state={kind,detail};window.dispatchEvent(new CustomEvent('cu-cloud-status',{detail:state}))}
const ref=u=>sdk.F.doc(sdk.db,'players',u.uid);
function remote(s){if(!s.exists())return null;let d=s.data();if(d.version!==1||!valid(d.items))throw Error('Invalid remote save.');return canonical(d.items)}
function same(u,g){return user?.uid===u.uid&&sdk.auth.currentUser?.uid===u.uid&&generation===g}
function failure(e){emit(e.code==='permission-denied'?'denied':e.code==='cu/recovery'?'conflict':'offline',e.message||'')}
function applied(items,u,b){applying=true;try{replace(items);record(u.uid,b);window.dispatchEvent(new CustomEvent('cu-cloud-applied'));window.dispatchEvent(new CustomEvent('cu-economy-change'))}finally{applying=false}}
function schedule(ms=300){if(scheduled!==null)clearTimeout(scheduled);scheduled=setTimeout(()=>{scheduled=null;tick()},ms)}
function finish(g){working=false;if(rewardBusy)return;if(g!==generation||state.kind==='pending'||needsPull&&state.kind!=='offline'&&state.kind!=='denied'&&state.kind!=='conflict')schedule(0)}
function repairMatchingRewards(u,prior,known,base){
 const E=window.CUEconomy;if(!E?.recoverRewardReceipts)return;
 const candidates=[...(known?[prior]:[]),...recoveries().filter(x=>x.owner===u.uid).map(x=>x.items)];
 let current=localStorage.getItem(E.KEY);
 if(!current)return;
 let repaired=current;
 // A matching account's previous server-acknowledged snapshot is proof of a
 // prior payout even if the player has spent or earned more coins since then.
 if(known&&typeof base==='string')try{
  const paid=JSON.parse(base).find(x=>x.k===E.KEY)?.v;
  if(paid)repaired=E.recoverRewardReceipts(repaired,paid,true)||repaired;
 }catch(_){}
 for(const items of candidates){
  const old=items.find(x=>x.k===E.KEY)?.v;if(!old)continue;
  repaired=E.recoverRewardReceipts(repaired,old)||repaired;
 }
 if(repaired!==current){localStorage.setItem(E.KEY,repaired);window.dispatchEvent(new CustomEvent('cu-economy-change'))}
}
/* Three-way merge for one account played on two devices at once (base = the
   save both devices last agreed on). What this device added since then
   (coins earned or spent, purchases, match history, achievement and quest
   progress, profile stats, coach progress, scoreboards, equipment, avatar) is
   carried over on top of the other device's save. Reward claims, gifts and
   chip purchases are committed to the cloud directly, so the cloud copy is
   already right for them. Returns null when a safe merge is impossible; the
   caller then keeps the cloud copy, and a recovery copy as before. */
const mergeArr=x=>Array.isArray(x)?x:[],mergeNum=x=>Number.isSafeInteger(x)&&x>=0?x:0;
const mergeAdd=(r,l,b)=>mergeNum(r)+Math.max(0,mergeNum(l)-mergeNum(b));
function mergeJSON(v){try{const x=JSON.parse(v);return x&&typeof x==='object'&&!Array.isArray(x)?x:null}catch(_){return null}}
function mergeEconomy(bRaw,lRaw,rRaw){
 const b=mergeJSON(bRaw),l=mergeJSON(lRaw),r=mergeJSON(rRaw);
 if(![b,l,r].every(x=>x&&x.version===1&&Number.isSafeInteger(x.coins)))return null;
 const m=JSON.parse(JSON.stringify(r));
 const baseIds=new Set(mergeArr(b.history).map(e=>e&&e.id)),remoteIds=new Set(mergeArr(r.history).map(e=>e&&e.id));
 const added=mergeArr(l.history).filter(e=>e&&!baseIds.has(e.id));
 // If the cloud already holds a match this device added, the cloud already
 // contains this device's changes (a save that landed without confirmation).
 if(added.some(e=>remoteIds.has(e.id)))return null;
 m.coins=r.coins+(l.coins-b.coins);
 if(!Number.isSafeInteger(m.coins)||m.coins<0)return null;
 if(added.length){const cutoff=new Date(Date.now()-35*86400000).toISOString().slice(0,10);m.history=[...mergeArr(r.history),...added].filter(e=>!e||!e.date||e.date>=cutoff).sort((x,y)=>String(x?.date).localeCompare(String(y?.date))).slice(-700)}
 const baseOwned=new Set(mergeArr(b.owned));
 m.owned=[...new Set([...mergeArr(r.owned),...mergeArr(l.owned).filter(id=>!baseOwned.has(id))])];
 if(l.equip&&b.equip){m.equip={...(r.equip||{})};for(const k of Object.keys(l.equip))if(l.equip[k]!==b.equip[k])m.equip[k]=l.equip[k]}
 if(JSON.stringify(l.avatar)!==JSON.stringify(b.avatar))m.avatar=l.avatar;
 // Achievement progress: counters add up, best streaks keep the higher one.
 const la=l.achievements,ba=b.achievements,ra=m.achievements;
 if(la?.counts&&ra?.counts&&typeof ra.counts==='object'){
  const bc=ba?.counts||{};
  for(const k of Object.keys(la.counts)){
   if(k==='winStreak'||k.startsWith('streak:')||k==='activeDays')ra.counts[k]=Math.max(mergeNum(ra.counts[k]),mergeNum(la.counts[k]));
   else ra.counts[k]=mergeAdd(ra.counts[k],la.counts[k],bc[k]);
  }
  if(typeof la.lastDay==='string'&&(!ra.lastDay||la.lastDay>ra.lastDay))ra.lastDay=la.lastDay;
 }
 // Endless quest: add this device's progress when both are on the same step.
 const lc=l.chain,bc=b.chain,rc=m.chain;
 if(lc&&bc&&rc&&lc.level===bc.level&&rc.level===bc.level&&Number.isSafeInteger(rc.target)){
  rc.progress=Math.min(rc.target-1,mergeAdd(rc.progress,lc.progress,bc.progress));
  rc.seen=[...new Set([...mergeArr(rc.seen),...mergeArr(lc.seen)])].slice(0,Math.max(0,rc.target-1));
 }
 // Poker: chips move only through cloud-confirmed saves; practice stats are local.
 const lp=l.poker?.practice,bp=b.poker?.practice,rp=m.poker?.practice;
 if(lp&&rp){for(const k of ['hands','wins','holdem','draw'])rp[k]=mergeAdd(rp[k],lp[k],bp?.[k]);rp.lessons=[...new Set([...mergeArr(rp.lessons),...mergeArr(lp.lessons)])]}
 return JSON.stringify(m);
}
function mergeProfile(bRaw,lRaw,rRaw){
 const b=bRaw===undefined?{}:mergeJSON(bRaw),l=mergeJSON(lRaw),r=mergeJSON(rRaw);
 if(!b||!l||!r)return null;
 const m={...r};
 for(const k of ['games','wins'])m[k]=mergeAdd(r[k],l[k],b[k]);
 for(const k of Object.keys(l))if(!['games','wins','seen','coach'].includes(k)&&JSON.stringify(l[k])!==JSON.stringify(b[k]))m[k]=l[k];
 if(Array.isArray(l.seen)||Array.isArray(r.seen))m.seen=[...new Set([...mergeArr(r.seen),...mergeArr(l.seen)])].slice(-200);
 if(l.coach||r.coach){const c={...(r.coach||{})};for(const k of ['seen','completed','practiced','guidedWins'])c[k]=[...new Set([...mergeArr(r.coach?.[k]),...mergeArr(l.coach?.[k])])];m.coach=c}
 return JSON.stringify(m);
}
function mergeScore(bRaw,lRaw,rRaw){
 const l=mergeJSON(lRaw),r=mergeJSON(rRaw),b=bRaw===undefined?{}:mergeJSON(bRaw);
 if(!l||!r||!b||!Array.isArray(l.wins)||!Array.isArray(r.wins)||l.wins.length!==r.wins.length)return null;
 return JSON.stringify({...r,rounds:mergeAdd(r.rounds,l.rounds,b.rounds),draws:mergeAdd(r.draws,l.draws,b.draws),wins:r.wins.map((v,i)=>mergeAdd(v,l.wins[i],b.wins?.[i]))});
}
function merge3(baseCanonical,local,remoteItems){
 const E=window.CUEconomy;let base;
 try{base=JSON.parse(baseCanonical)}catch(_){return null}
 if(!Array.isArray(base))return null;
 const map=a=>new Map(a.map(x=>[x.k,x.v])),B=map(base),L=map(local),R=map(remoteItems),out=[];
 for(const k of new Set([...B.keys(),...L.keys(),...R.keys()])){
  const b=B.get(k),l=L.get(k),r=R.get(k);let v;
  if(l===r)v=l;
  else if(l===b)v=r;
  else if(r===b)v=l;
  else if(l===undefined||r===undefined)v=r;
  else if(E&&k===E.KEY){if(b===undefined)return null;v=mergeEconomy(b,l,r);if(v===null)return null}
  else if(k==='cu-profile')v=mergeProfile(b,l,r)??r;
  else if(k.startsWith('card-universe-score-v1:'))v=mergeScore(b,l,r)??r;
  else v=r;
  if(v!==undefined)out.push({k,v});
 }
 out.sort((x,y)=>x.k.localeCompare(y.k));
 return valid(out)?out:null;
}
function reconcile(s,u,force=false){
 const r=remote(s),m=meta(),items=snapshot(),local=canonical(items),own=m?.uid===u.uid,known=own&&(typeof m.base==='string'||m.base===null);
 if(r!==null){
  if(known&&!m.conflict&&!force&&local!==m.base&&r===m.base){emit('pending');return true}
  if(local!==r){
   if(known&&!m.conflict&&!force&&typeof m.base==='string'&&local!==m.base){
    // Both this device and another one changed the save since the last sync:
    // keep a recovery copy, then merge instead of dropping this device's progress.
    backup(items,u.uid,'concurrent-progress');
    const merged=merge3(m.base,items,s.data().items);
    if(merged){applied(merged,u,r);repairMatchingRewards(u,items,known,m.base);emit(canonical(snapshot())===r?'saved':'pending');return true}
    applied(s.data().items,u,r);
   }else{
    if(!known||m.conflict||local!==m.base)backup(items,m?.uid||u.uid,!known?'account-sign-in':'concurrent-progress');
    applied(s.data().items,u,r);
   }
  }else record(u.uid,r);
  repairMatchingRewards(u,items,known,m?.base);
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
// A slow server read must never monopolize the write lock. A reward can
// cancel our wait for a background read; no late read is applied to local data.
function rewardStatus(phase){rewardPhase=phase;window.dispatchEvent(new CustomEvent('cu-reward-status',{detail:{phase}}))}
async function pull(u,g,force=false,interruptible=true){
 let timer,interrupt;
 const timeout=new Promise((_,reject)=>{
  interrupt=()=>{const e=Error('Background read yielded to reward claim.');e.code='cu/reward-priority';reject(e)};
  timer=setTimeout(()=>{const e=Error('Cloud read is taking too long. Reconnecting automatically.');e.code='unavailable';reject(e)},15000);
 });
 if(interruptible)cancelBackgroundRead=interrupt;
 try{
  const doc=await Promise.race([sdk.F.getDocFromServer(ref(u)),timeout]);
  if(!same(u,g))return false;
  const ok=reconcile(doc,u,force);initial=false;return ok;
 }finally{clearTimeout(timer);if(cancelBackgroundRead===interrupt)cancelBackgroundRead=null}
}
function syncFailure(e,u,g){if(same(u,g)){needsPull=true;if(e.code!=='cu/reward-priority')failure(e)}}
async function inspect(){
 if(!ready||!user?.emailVerified||working||rewardBusy)return false;
 const u=user,g=generation;working=true;needsPull=false;
 try{emit('loading');return await pull(u,g)}catch(e){syncFailure(e,u,g);return false}finally{finish(g)}
}
async function tick(forcePull=false){
 if(!ready||!user?.emailVerified||working||rewardBusy)return false;
 const u=user,g=generation;working=true;
 try{
  let m=meta();
  if(initial||needsPull||forcePull||!m||m.uid!==u.uid||m.conflict||!listening&&state.kind!=='saved'){
   needsPull=false;if(!await pull(u,g))return false;if(!same(u,g))return false;m=meta();
  }
  if(rewardBusy){needsPull=true;return false}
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
 }catch(e){syncFailure(e,u,g);return false}finally{finish(g)}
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
// A signed-in claim is acknowledged only after Firestore atomically stores
// the new coin balance and the receipt in the same owner-scoped save document.
async function claimReward(op){
 const E=window.CUEconomy,P=op?.type==='poker'?window.CUPokerWallet:null;
 if(op?.type==='poker'&&!P)return {ok:false,message:'Open the Poker page first.'};
 const prepare=P?P.prepare:E?.prepareRewardClaim,local=P?P.local:E?.claimRewardLocal;
 if(!prepare)return {ok:false,message:'Update Card Universe before claiming rewards.'};
 if(rewardBusy)return {ok:false,message:'A reward request is already in progress.'};
 if(!user){
  if(state.kind==='guest'||state.kind==='offline'&&!meta()?.uid)return local(op);
  return {ok:false,message:'Your account is still connecting. Wait for the cloud save, then try again.'};
 }
 if(!user.emailVerified)return {ok:false,message:'Verify your account before claiming cloud rewards.'};
 if(!ready||sdk?.auth.currentUser?.uid!==user.uid)return {ok:false,message:'Your account is not ready. Open Account to reconnect.'};
 const u=user,g=generation;rewardBusy=true;let locked=false,committed=null;
 try{
  // Reserve priority before waiting, so timers, gifts and admin writes cannot
  // jump ahead. Cancel only an outstanding read, never an in-flight write.
  rewardStatus('waiting');cancelBackgroundRead?.();
  const deadline=Date.now()+60000;
  while(working&&same(u,g)&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,100));
  if(!same(u,g))throw Error('The account changed before the reward was submitted.');
  if(working)throw Error('A previous cloud write has not finished. No new reward was submitted. Reconnect and try again.');
  working=true;locked=true;rewardStatus('saving');emit('saving');
  // The reward itself performs the server read. Save pending local changes and
  // the receipt together when the server still matches our last known version.
  // When another device changed the document, reconcile outside the transaction
  // (never mutate local state inside a retryable Firestore callback), then retry.
  for(let attempt=0;attempt<4;attempt++){
   if(!same(u,g))throw Error('Account changed.');
   E.state();
   const m=meta(),beforeItems=snapshot(),before=canonical(beforeItems);
   let result=null,items=null,divergentDoc=null,needsReconcile=false;
   await sdk.F.runTransaction(sdk.db,async tx=>{
    result=null;items=null;divergentDoc=null;needsReconcile=false;
    if(!same(u,g))throw Error('Account changed.');
    const doc=await tx.get(ref(u)),old=remote(doc);
    if(!same(u,g))throw Error('Account changed.');
    const known=m?.uid===u.uid&&!m.conflict&&(typeof m.base==='string'||m.base===null);
    // Unknown owner, missing server document, or concurrent change must go
    // through the established reconciliation/backup rules before any payout.
    if(!known||old!==m.base&&old!==before||old===null&&typeof m.base==='string'){
     divergentDoc=doc;needsReconcile=true;return;
    }
    const authoritative=beforeItems;
    let raw=authoritative.find(x=>x.k===E.KEY)?.v??null;
    const paid=doc.exists()?doc.data().items.find(x=>x.k===E.KEY)?.v:null;
    if(raw&&paid)raw=E.recoverRewardReceipts(raw,paid,true)||raw;
    result=prepare(op,raw);
    if(!result.ok)return;
    items=authoritative.filter(x=>x.k!==E.KEY);
    items.push({k:E.KEY,v:JSON.stringify(result.state)});items.sort((a,b)=>a.k.localeCompare(b.k));
    if(!valid(items))throw Error('Reward save exceeds the account size limit.');
    tx.set(ref(u),{version:1,items,savedAt:sdk.F.serverTimestamp()});
   });
   if(!same(u,g)){if(result?.ok&&items)return {ok:true,count:result.count,reward:result.reward,cloud:true,message:'Reward saved to the account you were using.'};throw Error('Account changed.')}
   if(needsReconcile){
    if(!reconcile(divergentDoc,u))return {ok:false,message:'Your cloud progress needs reconciliation. Check Account before claiming.'};
    initial=false;continue;
   }
   if(!result?.ok||!items){
    needsPull=true;emit('pending');
    return {ok:false,message:result?.message||'Reward already claimed or not available.'};
   }
   committed={ok:true,count:result.count,reward:result.reward,cloud:true};
   const next=canonical(items);
   if(canonical(snapshot())!==before)backup(snapshot(),u.uid,'reward-concurrent-progress');
   applied(items,u,next);initial=false;E.notifyReward(result.achievement);
   emit(canonical(snapshot())===next?'saved':'pending');return committed;
  }
  needsPull=true;emit('pending');return {ok:false,message:'Your account changed several times on another device. No duplicate reward was paid. Please try again.'};
 }catch(e){
  if(same(u,g)){
   if(committed){needsPull=true;emit('pending');return {...committed,message:'Reward saved to your account. Local synchronization will recover it.'}}
   needsPull=true;if(state.kind==='saving'||e.code==='permission-denied'||e.code==='unavailable')failure(e);
  }
  return {ok:false,message:e?.code==='permission-denied'?'Cloud access denied. Check Account verification and Firestore rules.': ['unavailable','deadline-exceeded','auth/network-request-failed'].includes(e?.code)?'Cloud connection interrupted. Reward not confirmed. Stay online and retry; any saved reward will not be paid twice.':e?.message||'Could not save the reward. Try again when connected.'};
 }finally{
  rewardBusy=false;rewardStatus('');
  if(locked){finish(g);if(needsPull&&state.kind!=='offline'&&state.kind!=='denied'&&state.kind!=='conflict')schedule(0)}
  else if(!working&&needsPull)schedule(0);
 }
}

// Admin personal changes use the same owner-scoped Firestore document, but
// remain uncommitted until a verified administrator's transaction succeeds.
async function adminOwnChange(op){
 if(!ready||!user?.emailVerified||!sdk?.auth.currentUser)return {ok:false,message:'Sign in with the verified administrator account.'};
 if(working||rewardBusy)return {ok:false,message:'Account save in progress. Wait a moment and try again.'};
 const u=user,g=generation;
 if(state.kind==='conflict')return {ok:false,message:'Cloud and device progress differ. Sync in Account before granting anything.'};
 let m=meta();
 if(initial||!m||m.uid!==u.uid){await inspect();m=meta()}
 if(!same(u,g)||working||rewardBusy||!m||m.uid!==u.uid||m.conflict||state.kind==='conflict'||!(typeof m.base==='string'||m.base===null))return {ok:false,message:'Your account save is not ready. Open Account to check synchronization.'};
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
 if(!user?.emailVerified||working||rewardBusy)return false;
 const u=user,g=generation;working=true;needsPull=false;
 try{return await pull(u,g,true,false)}catch(e){if(same(u,g))failure(e);return false}finally{finish(g)}
}
async function refreshUser(){if(!sdk?.auth.currentUser)return;const u=sdk.auth.currentUser;await sdk.A.reload(u);await sdk.A.getIdToken(u,true);if(sdk.auth.currentUser?.uid===u.uid)await connectUser(sdk.auth.currentUser)}
function resume(){if(!ready){ensureConnection();return}if(!user?.emailVerified)return;needsPull=true;if(!unsub)listen(user,generation);schedule(0)}
function recovery(){const uid=user?.uid;return uid?recoveries().find(x=>x.owner===uid)||null:null}
// Party gifts are account-bound, immutable except for one atomic recipient claim.
// The existing client-managed economy remains the source of the account balance.
const GIFT_KEY='cu-economy-v1',GIFT_LIMIT=1000000;
const verified=()=>ready&&user?.emailVerified&&sdk?.auth.currentUser?.uid===user.uid;
const tokenPattern=/^[a-f0-9-]{36}$/;
function giftBalance(items){
 const e=items.find(x=>x.k===GIFT_KEY);
 let s=e?JSON.parse(e.v):{version:1,coins:300};
 if(s.version!==1||!Number.isSafeInteger(s.coins)||s.coins<0)throw Error('Invalid coin balance. Check your account save.');
 return s.coins;
}
function giftItems(items,delta){
 let coins=giftBalance(items)+delta;
 if(!Number.isSafeInteger(coins)||coins<0)throw Error(delta<0?'Not enough coins.':'Coin balance is too large.');
 const existing=items.find(x=>x.k===GIFT_KEY);
 let value=existing?JSON.parse(existing.v):{version:1};
 let next=items.filter(x=>x.k!==GIFT_KEY);
 next.push({k:GIFT_KEY,v:JSON.stringify({...value,coins})});next.sort((a,b)=>a.k.localeCompare(b.k));
 if(!valid(next))throw Error('Account save exceeds the supported size.');
 return next;
}
const giftRef=id=>sdk.F.doc(sdk.db,'coinGifts',id);
const linkRef=id=>sdk.F.doc(sdk.db,'partyGiftLinks',id);
const accountRef=u=>ref(u);
function giftError(e){return e?.code==='permission-denied'?'Gift permissions denied. Update the Firestore rules and verify your email.':e?.message||'Could not connect to coin gifting.'}
async function giftLink(room,seat,name){
 if(!verified())throw Error('Sign in with a verified email to receive coins.');
 const u=user,g=generation;
 if(!/^\d{8}$/.test(room)||typeof seat!=='string'||seat.length<1||seat.length>128)throw Error('Invalid party.');
 const id=crypto.randomUUID();
 await sdk.F.setDoc(linkRef(id),{uid:u.uid,room,seat,name:String(name).slice(0,24),createdAt:sdk.F.serverTimestamp()});
 if(!same(u,g))throw Error('Account changed.');
 return id;
}
async function giftTarget(id,room,seat){
 if(!verified()||!tokenPattern.test(id))throw Error('This player has not linked a verified account.');
 let u=user,g=generation,doc=await sdk.F.getDocFromServer(linkRef(id));
 if(!same(u,g)||!doc.exists())throw Error('This player’s gift link expired.');
 const d=doc.data();
 if(d.room!==room||d.seat!==seat||d.uid===u.uid)throw Error('This gift link does not match the selected player.');
 return d;
}
let giftPolling=false;
// Serialize with autosave. A mirror of the current balance is written only for gifts,
// keeping older saves and the pre-update sync format compatible.
async function giftOperation(op){
 if(!verified())throw Error('Sign in with a verified email first.');
 const u=user,g=generation;
 if(working||rewardBusy)throw Error('Cloud save in progress. Try again in a moment.');
 if(!await tick(true)||!same(u,g)||working||rewardBusy||state.kind!=='saved')throw Error('Wait for your account to finish syncing, then try again.');
 let m=meta(),beforeItems=snapshot(),before=canonical(beforeItems);
 if(!m||m.uid!==u.uid||m.base!==before)throw Error('Your account is still syncing.');
 working=true;
 try{
  const F=sdk.F,P=accountRef(u),balance=giftBalance(beforeItems);
  let admin=false;
  if(op.mode==='admin'){
   const t=await sdk.A.getIdTokenResult(u,true);
   admin=t.claims.email==='brineplaychannel@gmail.com'&&t.claims.email_verified===true;
   if(!admin)throw Error('Administrator access denied.');
  }
  // Old account documents have no structured balance. Initialize it without changing any items.
  if(!admin)await F.runTransaction(sdk.db,async tx=>{
   const old=await tx.get(P);
   if(!same(u,g)||remote(old)!==before)throw Error('Account changed on another device. Try again after sync.');
   if(old.data().coinBalance!==balance)tx.set(P,{version:1,items:beforeItems,coinBalance:balance,savedAt:F.serverTimestamp()});
  });
  if(!same(u,g))throw Error('Account changed.');
  let result=null;
  await F.runTransaction(sdk.db,async tx=>{
   result=null;
   const G=giftRef(op.id),existing=await tx.get(G);
   if(!same(u,g))throw Error('Account changed.');
   if(op.mode==='claim'){
    if(!existing.exists())return;
    const gift=existing.data();
    if(gift.to!==u.uid||gift.claimedAt!==null)return;
    const old=await tx.get(P);
    if(!same(u,g)||remote(old)!==before||old.data().coinBalance!==balance)throw Error('Your account changed. Gift will be retried.');
    if(!Number.isSafeInteger(gift.amount)||gift.amount<1||gift.amount>GIFT_LIMIT)throw Error('Invalid gift.');
    const items=giftItems(beforeItems,gift.amount);
    tx.set(P,{version:1,items,coinBalance:giftBalance(items),lastGift:op.id,savedAt:F.serverTimestamp()});
    tx.update(G,{claimedAt:F.serverTimestamp()});
    result={items,received:gift.amount,name:gift.fromName};
    return;
   }
   if(existing.exists()){
    const d=existing.data();
    if(d.from!==u.uid||d.amount!==op.amount||d.mode!==op.mode||d.link!==op.link)throw Error('Gift request already used.');
    result={sent:true,replayed:true};return;
   }
   const L=await tx.get(linkRef(op.link));
   if(!L.exists())throw Error('This player’s gift link expired.');
   const target=L.data();
   if(!same(u,g)||target.room!==op.room||target.seat!==op.seat||target.uid!==op.to||target.uid===u.uid)throw Error('This gift link does not match the selected player.');
   if(!admin){
    const old=await tx.get(P);
    if(!same(u,g)||remote(old)!==before||old.data().coinBalance!==balance)throw Error('Your account changed. Try again after sync.');
    if(balance<op.amount)throw Error('Not enough coins.');
    const items=giftItems(beforeItems,-op.amount);
    tx.set(P,{version:1,items,coinBalance:giftBalance(items),lastGift:op.id,savedAt:F.serverTimestamp()});
    result={items,sent:true};
   }else result={sent:true};
   tx.set(G,{from:u.uid,to:target.uid,amount:op.amount,mode:op.mode,link:op.link,room:op.room,seat:op.seat,fromName:String(op.name||'Player').slice(0,24),createdAt:F.serverTimestamp(),claimedAt:null});
  });
  if(result?.items&&same(u,g)){
   const next=canonical(result.items);
   if(canonical(snapshot())===before)applied(result.items,u,next);
   else{
    // Keep any local changes as a recovery copy; never overwrite a committed gift with stale balance.
    backup(snapshot(),u.uid,'gift-concurrent-progress');
    localStorage.setItem(META,JSON.stringify({uid:u.uid,base:next,conflict:true}));needsPull=true;emit('conflict');
   }
  }
  if(result?.received&&same(u,g))window.dispatchEvent(new CustomEvent('cu-coin-gift',{detail:{amount:result.received,name:result.name}}));
  return result;
 }finally{finish(g);if(needsPull)schedule(0)}
}
async function giftStatus(id){
 if(!verified()||typeof id!=='string'||!id.startsWith(user.uid+'_')||!tokenPattern.test(id.slice(user.uid.length+1)))throw Error('Gift request belongs to another account.');
 const u=user,g=generation,doc=await sdk.F.getDocFromServer(giftRef(id));
 if(!same(u,g))throw Error('Account changed.');
 return doc.exists()?doc.data():null;
}
async function sendCoinGift(op){
 if(!verified())throw Error('Sign in with a verified email to gift coins.');
 if(!op||!Number.isSafeInteger(op.amount)||op.amount<1||op.amount>GIFT_LIMIT||!['transfer','admin'].includes(op.mode)||!tokenPattern.test(op.link)||typeof op.id!=='string'||!op.id.startsWith(user.uid+'_')||!tokenPattern.test(op.id.slice(user.uid.length+1)))throw Error('Enter a whole coin amount from 1 to 1,000,000.');
 return giftOperation(op);
}
async function pollGifts(){
 if(giftPolling||working||rewardBusy||!verified()||!sdk.F.getDocsFromServer||state.kind!=='saved')return;
 giftPolling=true;const u=user,g=generation;
 try{
  const F=sdk.F,q=F.query(F.collection(sdk.db,'coinGifts'),F.where('to','==',u.uid),F.where('claimedAt','==',null),F.limit(10));
  const gifts=await F.getDocsFromServer(q);
  for(const gift of gifts.docs){if(!same(u,g)||working||rewardBusy)break;await giftOperation({mode:'claim',id:gift.id})}
 }catch(e){/* Missing gift rules, offline, or another device won the claim: retry independently of autosave. */}
 finally{giftPolling=false}
}
window.addEventListener('cu-coin-gift',e=>{
 if(!document.body||!e.detail)return;
 const toast=document.createElement('div');toast.setAttribute('role','status');
 toast.textContent='🪙 +'+e.detail.amount.toLocaleString()+' coins from '+(e.detail.name||'a party player');
 Object.assign(toast.style,{position:'fixed',top:'max(12px,env(safe-area-inset-top))',left:'50%',transform:'translateX(-50%)',maxWidth:'90vw',width:'max-content',padding:'14px 20px',border:'1px solid #eace84',borderRadius:'14px',background:'#243e30',color:'#ffe5a0',boxShadow:'0 8px 30px #0008',zIndex:99999,fontWeight:'800',pointerEvents:'none'});
 document.body.append(toast);setTimeout(()=>toast.remove(),5000);
});
setInterval(()=>{if(document.visibilityState!=='hidden')pollGifts()},10000);

const start=async()=>{
 try{
  let cfg=window.CARD_UNIVERSE_FIREBASE;if(!cfg?.apiKey)throw Error('No Firebase configuration');
  let base='https://www.gstatic.com/firebasejs/12.0.0/';
  let [C,A,F]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
  // Keep the existing default Firebase app and its remembered sign-in across releases.
  // Choose durable persistence at initialization, rather than migrating it on every page.
  let app=C.getApps().length?C.getApp():C.initializeApp(cfg),auth;
  try{auth=A.initializeAuth(app,{persistence:[A.browserLocalPersistence,A.indexedDBLocalPersistence],popupRedirectResolver:A.browserPopupRedirectResolver})}
  catch(e){if(e.code!=='auth/already-initialized')throw e;auth=A.getAuth(app)}
  const db=F.getFirestore(app);
  // Never show the guest state before Firebase has finished restoring its session.
  await auth.authStateReady();
  sdk={A,F,auth,db};ready=true;
  A.onAuthStateChanged(auth,connectUser,failure);publicPolicy();return sdk;
 }catch(e){failure(e);return null}
};
const connection=start();
let activeConnection=connection,connecting=true,lastConnectAttempt=Date.now();
function trackAuthConnection(p){
 activeConnection=p;connecting=true;lastConnectAttempt=Date.now();
 p.then(result=>{
  if(activeConnection!==p)return;
  connecting=false;
  if(result)window.dispatchEvent(new CustomEvent('cu-auth-connection',{detail:{ready:true}}));
 });
 return p;
}
trackAuthConnection(connection);
function ensureConnection(force=false){
 if(ready||connecting)return activeConnection;
 if(!force&&Date.now()-lastConnectAttempt<3000)return activeConnection;
 emit('loading','Restoring your saved sign-in…');
 return trackAuthConnection(start());
}
setTimeout(()=>{if(!ready&&state.kind==='loading')emit('offline','Account connection is taking longer than expected. Your saved sign-in has not been cleared.')},12000);
window.CUCloud={get connection(){return activeConnection},ensureConnection:()=>ensureConnection(true),get authReady(){return ready},get rewardPhase(){return rewardPhase},snapshot,valid,claimReward,adminOwnChange,recovery,giftLink,giftTarget,sendCoinGift,pollGifts,giftError,giftStatus,save:()=>tick(true),restore,refreshUser,get state(){return state},get user(){return user},check:()=>tick(false),_merge3:merge3};
setInterval(()=>{if(document.visibilityState!=='hidden'){lastCheck=Date.now();if(!ready){ensureConnection();return}if(!listening){needsPull=true;if(!unsub&&user?.emailVerified)listen(user,generation)}tick(false)}},10000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){lastCheck=Date.now();resume()}else tick(false)});
window.addEventListener('online',resume);window.addEventListener('offline',()=>{if(user?.emailVerified){needsPull=true;listening=false;emit('offline','Local progress is kept until internet returns.')}});
window.addEventListener('pageshow',resume);
window.addEventListener('storage',e=>{if(e.key===META||allowed(e.key)){if(e.key===META)needsPull=true;schedule()}});
window.addEventListener('cu-economy-change',()=>{if(!applying&&user?.emailVerified)schedule(750)});
})();
