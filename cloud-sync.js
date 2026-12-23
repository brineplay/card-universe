/* Live, owner-scoped cloud saves on the Card Universe API (PostgreSQL, row-level security).
   Only changed snapshots are written, with compare-and-swap on the save revision.
   Conflicting local copies are merged when safe and always kept as a recovery copy. */
(()=>{
'use strict';
const META='cu-cloud-sync-v1',RECOVERY='cu-cloud-recovery-v1';
const PREF=new Set(['cu-economy-v1','cu-profile','card-universe-app-language','card-universe-rules-language','card-universe-hand-layout','card-motion-mode']);
// Device preferences stay on the device across sign-in and sign-out.
const DEVICE=new Set(['card-universe-app-language','card-universe-rules-language','card-universe-hand-layout','card-motion-mode']);
const allowed=k=>PREF.has(k)||/^card-universe-score-v1:[a-z0-9-]+:[a-z0-9-]*:[2-6]$/i.test(k);
const canonical=a=>JSON.stringify(a.slice().sort((x,y)=>x.k.localeCompare(y.k)));
function valid(a){return Array.isArray(a)&&a.length<=250&&JSON.stringify(a).length<=180000&&a.every(x=>x&&typeof x.k==='string'&&allowed(x.k)&&typeof x.v==='string')&&new Set(a.map(x=>x.k)).size===a.length}
function snapshot(){let a=[];for(let i=0;i<localStorage.length;i++){let k=localStorage.key(i);if(allowed(k)){let v=localStorage.getItem(k);if(v!==null)a.push({k,v})}}if(!valid(a))throw Error('Local save exceeds allowed size.');return a.sort((x,y)=>x.k.localeCompare(y.k))}
function replace(a){if(!valid(a))throw Error('Invalid cloud save.');let old=snapshot();try{for(let x of old)localStorage.removeItem(x.k);for(let x of a)localStorage.setItem(x.k,x.v)}catch(e){for(let x of a)localStorage.removeItem(x.k);for(let x of old)localStorage.setItem(x.k,x.v);throw e}}
function meta(){try{return JSON.parse(localStorage.getItem(META)||'null')}catch(e){return null}}
// base: canonical items the server last acknowledged; rev: that save's server revision.
function record(uid,base,rev){localStorage.setItem(META,JSON.stringify({uid,base,rev:Number.isSafeInteger(rev)?rev:null}))}
// A save whose answer never arrived (closed tab, dropped connection) may still
// have landed. Its fingerprint is kept so the next sync recognises it as this
// device's own save instead of merging the same change in twice.
function fingerprint(str){let h=0x811c9dc5;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,0x01000193)}return (h>>>0).toString(36)+':'+str.length}
function sending(uid,next){const m=meta();if(m?.uid===uid)localStorage.setItem(META,JSON.stringify({...m,inflight:fingerprint(next)}))}
function withDevicePrefs(items,local){const keys=new Set(items.map(x=>x.k));const out=items.concat(local.filter(x=>DEVICE.has(x.k)&&!keys.has(x.k)));return valid(out)?out.sort((x,y)=>x.k.localeCompare(y.k)):items}
function recoveries(){try{let a=JSON.parse(localStorage.getItem(RECOVERY)||'[]');return Array.isArray(a)?a.filter(x=>x&&valid(x.items)):[]}catch(e){return []}}
function backup(items,owner,reason,extra){
 if(!items.length)return;
 const all=recoveries(),key=canonical(items);
 if(all.some(x=>x.owner===owner&&canonical(x.items)===key))return;
 // Never replace progress if the browser cannot keep a recovery copy.
 // Keep 6 copies. Routine merge copies are dropped before a copy made at sign-in or an
 // account switch, so frequent merges never push out another account's or a guest's progress.
 const list=[{owner,reason,at:new Date().toISOString(),items,...(extra||{})},...all];
 while(list.length>6){let i=list.length-1;while(i>0&&!/concurrent-progress$/.test(list[i].reason))i--;list.splice(i>0?i:list.length-1,1)}
 try{localStorage.setItem(RECOVERY,JSON.stringify(list))}
 catch(e){let err=Error('Could not keep a local recovery copy. Free browser storage and sync again.');err.code='cu/recovery';throw err}
}
// Progress moved from the game's old address into a browser that already had
// progress here (move-home.js) is kept as a recovery copy, never mixed in.
(()=>{try{const raw=localStorage.getItem('cu-moved-pending-v1');if(!raw)return;const p=JSON.parse(raw),all=Array.isArray(p?.items)?p.items:[];
 const items=all.filter(x=>x&&typeof x.k==='string'&&typeof x.v==='string'&&allowed(x.k)).sort((x,y)=>x.k.localeCompare(y.k));
 let owner='guest';try{owner=JSON.parse(all.find(x=>x?.k===META)?.v||'null')?.uid||'guest'}catch(_){}
 if(items.length&&valid(items))backup(items,owner,'moved-from-old-address');
 if(!items.length||recoveries().some(x=>x.reason==='moved-from-old-address'&&canonical(x.items)===canonical(items)))localStorage.removeItem('cu-moved-pending-v1');
}catch(_){}})();
let rewardBusy=false,rewardPhase='',cancelBackgroundRead=null;
let sdk=null,user=null,working=false,ready=false,state={kind:'loading'},generation=0,initial=true,needsPull=true,unsub=null,listening=false,scheduled=null,applying=false,lastCheck=0;
function emit(kind,detail=''){if(state.kind===kind&&state.detail===detail)return;state={kind,detail};window.dispatchEvent(new CustomEvent('cu-cloud-status',{detail:state}))}
// The API's answer, shaped like the snapshot the rest of this file expects.
function snap(d){return {exists:()=>!!d.exists,data:()=>d.exists?{version:d.version,items:d.items}:undefined,revision:d.exists?d.revision:null}}
function remote(s){if(!s.exists())return null;let d=s.data();if(d.version!==1||!valid(d.items))throw Error('Invalid remote save.');return canonical(d.items)}
function same(u,g){return user?.uid===u.uid&&sdk.auth.currentUser?.uid===u.uid&&generation===g}
function failure(e){const c=e?.code||'';emit(c==='permission-denied'||c==='auth/unverified'?'denied':c==='cu/recovery'?'conflict':'offline',e?.message||'')}
function applied(items,u,b,rev){applying=true;try{replace(items);record(u.uid,b,rev);window.dispatchEvent(new CustomEvent('cu-cloud-applied'));window.dispatchEvent(new CustomEvent('cu-economy-change'))}finally{applying=false}}
function schedule(ms=300){if(scheduled!==null)clearTimeout(scheduled);scheduled=setTimeout(()=>{scheduled=null;tick()},ms)}
function finish(g){working=false;if(rewardBusy)return;if(g!==generation||state.kind==='pending'||needsPull&&state.kind!=='offline'&&state.kind!=='denied'&&state.kind!=='conflict')schedule(0)}
const isConflict=e=>e?.code==='cu/conflict'||e?.status===409;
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
 // 7.11.0 infinite lesson hearts (coach-path.js): bought on both devices since the base was paid twice by the coin sum above; this device's payment is given back.
 if(!baseOwned.has('perk:lesson-hearts')&&mergeArr(l.owned).includes('perk:lesson-hearts')&&mergeArr(r.owned).includes('perk:lesson-hearts'))m.coins+=100000;
 // Box openings (7.5.1) this device made since the base: their counts, log entries and the ids of offline
 // openings the server still has to confirm (boxes.pending) are kept on top of the cloud copy.
 const obj0=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
 const bb=obj0(b.boxes),lb=obj0(l.boxes);
 if(JSON.stringify(lb)!==JSON.stringify(bb)){
  const out={...obj0(r.boxes),v:1},bn=obj0(bb.n),ln=obj0(lb.n),n={...obj0(out.n)};
  for(const k of Object.keys(ln))n[k]=mergeAdd(n[k],ln[k],bn[k]);
  out.n=n;
  const key=e=>JSON.stringify(e),baseLog=new Set(mergeArr(bb.log).map(key)),cloudLog=mergeArr(out.log),cloudKeys=new Set(cloudLog.map(key));
  out.log=[...cloudLog,...mergeArr(lb.log).filter(e=>!baseLog.has(key(e))&&!cloudKeys.has(key(e)))].sort((x,y)=>(Number(x?.t)||0)-(Number(y?.t)||0)).slice(-12);
  const basePending=new Set(mergeArr(bb.pending)),pending=[...new Set([...mergeArr(out.pending),...mergeArr(lb.pending).filter(id=>!basePending.has(id))])];
  if(pending.length)out.pending=pending;else delete out.pending;
  m.boxes=out;
 }
 if(l.equip&&b.equip){m.equip={...(r.equip||{})};for(const k of Object.keys(l.equip))if(l.equip[k]!==b.equip[k])m.equip[k]=l.equip[k]}
 if(JSON.stringify(l.avatar)!==JSON.stringify(b.avatar))m.avatar=l.avatar;
 // 7.0 avatarKeep (economy.js keepAccessory) follows the avatar it belongs to.
 if(JSON.stringify(l.avatarKeep)!==JSON.stringify(b.avatarKeep)){if(l.avatarKeep===undefined)delete m.avatarKeep;else m.avatarKeep=l.avatarKeep}
 // 7.7.2 saved avatar slots follow this device when it changed them (the active one mirrors the avatar).
 if(JSON.stringify(l.avatarSlots)!==JSON.stringify(b.avatarSlots)){if(l.avatarSlots===undefined)delete m.avatarSlots;else m.avatarSlots=l.avatarSlots}
 // Achievement progress: counters add up, best streaks keep the higher one.
 const la=l.achievements,ba=b.achievements,ra=m.achievements;
 if(la?.counts&&ra?.counts&&typeof ra.counts==='object'){
  const bc=ba?.counts||{};
  for(const k of Object.keys(la.counts)){
   if(k==='winStreak'||k.startsWith('streak:')||k==='activeDays'||k==='puzzleStreak'||k.startsWith('club'))ra.counts[k]=Math.max(mergeNum(ra.counts[k]),mergeNum(la.counts[k]));
   else ra.counts[k]=mergeAdd(ra.counts[k],la.counts[k],bc[k]);
  }
  if(typeof la.lastDay==='string'&&(!ra.lastDay||la.lastDay>ra.lastDay))ra.lastDay=la.lastDay;
 }
 // Claimed badges and collection stages only ever grow: a claim on either device stays claimed (an older app
 // may also have dropped the ones it does not know), and a collection keeps the higher stage.
 const higher=(to,from)=>{if(!from||typeof from!=='object'||Array.isArray(from))return;for(const [id,v] of Object.entries(from)){const o=to[id];if(v&&typeof v==='object'&&Number.isSafeInteger(v.stage)&&(!o||typeof o!=='object'||!Number.isSafeInteger(o.stage)||v.stage>o.stage||v.stage===o.stage&&mergeNum(v.progress)>mergeNum(o.progress)))to[id]={...v}}};
 const obj=(x,k)=>x[k]&&typeof x[k]==='object'&&!Array.isArray(x[k])?x[k]:(x[k]={});
 if(la&&typeof la==='object'){
  if(!ra||typeof ra!=='object')m.achievements=JSON.parse(JSON.stringify(la));
  else{ra.claimed=[...new Set([...mergeArr(ra.claimed),...mergeArr(la.claimed)])];higher(obj(ra,'collections'),la.collections)}
 }
 const lr=l.rewardReceipts,rr=m.rewardReceipts;
 if(lr&&lr.schema===1&&rr&&typeof rr==='object'&&rr.schema===1){
  rr.badges=[...new Set([...mergeArr(rr.badges),...mergeArr(lr.badges)])];higher(obj(rr,'collections'),lr.collections);
  if(lr.ext&&typeof lr.ext==='object'){const re=obj(rr,'ext');re.badges=[...new Set([...mergeArr(re.badges),...mergeArr(lr.ext.badges)])];higher(obj(re,'collections'),lr.ext.collections)}
 }else if(lr&&lr.schema===1&&!rr)m.rewardReceipts=JSON.parse(JSON.stringify(lr));
 // 7.5.2: rewards are also claimed without internet, on this device's save. A reward claimed on both sides since
 // the base (here offline, on another device online) was paid twice by the coin sum above: this device's copy is
 // taken back. A quest claimed only here stays claimed in the merged save, so it can't be claimed again.
 {
  const A=window.CUEconomy?.Achievements,take=n=>{if(Number.isSafeInteger(n)&&n>0)m.coins=Math.max(0,m.coins-n)};
  const bl=b.login||{},ll=l.login||{},rl=r.login||{};
  if(typeof ll.last==='string'&&ll.last===rl.last&&ll.last!==bl.last)take(ll.got);
  const bClaimed=new Set(mergeArr(b.achievements?.claimed)),rClaimed=new Set(mergeArr(r.achievements?.claimed));
  const badgeReward=id=>(A?.badges||[]).find(x=>x.id===id)?.reward;
  for(const id of new Set(mergeArr(l.achievements?.claimed)))if(!bClaimed.has(id)&&rClaimed.has(id))take(badgeReward(id));
  const bCol=obj0(b.achievements?.collections),rCol=obj0(r.achievements?.collections);
  for(const id of Object.keys(obj0(l.achievements?.collections)))if(!bCol[id]&&rCol[id]){const x=(A?.sets||[]).find(x=>x.id===id);if(x&&A.setReward)take(A.setReward(x))}
  for(const p of ['day','week']){
   const lp=l[p],bp=b[p],rp=m[p];
   if(!lp||!rp||lp.id!==rp.id||!Array.isArray(lp.quests)||!Array.isArray(rp.quests))continue;
   const was=new Set(bp&&bp.id===lp.id&&Array.isArray(bp.quests)?bp.quests.filter(q=>q&&q.claimed).map(q=>q.id):[]);
   for(const q of lp.quests){
    if(!q||!q.claimed||was.has(q.id))continue;
    const rq=rp.quests.find(x=>x&&x.id===q.id);if(!rq)continue;
    if(rq.claimed)take(q.reward);else rq.claimed=true;
   }
  }
  if(typeof l.lastDaily==='string'&&l.lastDaily!==b.lastDaily){
   if(l.lastDaily===r.lastDaily)take(50);
   else if(!(typeof r.lastDaily==='string'&&r.lastDaily>l.lastDaily)){m.lastDaily=l.lastDaily;if(Number.isSafeInteger(l.streak))m.streak=l.streak}
  }
 }
 // Daily login reward: keep the most recent claim (the coins already merged above).
 if(l.login&&typeof l.login==='object'&&typeof l.login.last==='string'&&(!m.login||!(m.login.last>=l.login.last)))m.login=l.login;
 // App tour: once seen on any device, it stays seen.
 if(l.tour&&typeof l.tour.done==='string'&&!(m.tour&&typeof m.tour.done==='string'))m.tour=l.tour;
 // Endless quest: add this device's progress when both are on the same step.
 const lc=l.chain,bc=b.chain,rc=m.chain;
 if(lc&&bc&&rc&&lc.level===bc.level&&rc.level===bc.level&&Number.isSafeInteger(rc.target)){
  rc.progress=Math.min(rc.target-1,mergeAdd(rc.progress,lc.progress,bc.progress));
  rc.seen=[...new Set([...mergeArr(rc.seen),...mergeArr(lc.seen)])].slice(0,Math.max(0,rc.target-1));
 }
 // Poker: chips move only through cloud-confirmed saves; practice stats are local.
 const lp=l.poker?.practice,bp=b.poker?.practice,rp=m.poker?.practice;
 if(lp&&rp){for(const k of ['hands','wins','holdem','draw'])rp[k]=mergeAdd(rp[k],lp[k],bp?.[k]);rp.lessons=[...new Set([...mergeArr(rp.lessons),...mergeArr(lp.lessons)])]}
    // 7.0 Daily puzzles {v:1, days:{date:{b|i|a|e:[hints,tries,seconds]}}, older:{to,n,clean,tries,b,i,a,e,run,runTo}, best}
    // (contract in puzzle-core.js): keep every puzzle solved on either device (the cloud entry wins for the
    // same puzzle). A puzzle paid on both devices since the last sync is paid once: this device's coins and
    // achievement counts for it are taken back. `older` covers trimmed days: the copy that reaches the later
    // `to` wins, the same `to` keeps the higher counters. best keeps the higher.
    const lz=l.puzzles,bz=b.puzzles&&b.puzzles.v===1?b.puzzles:{};
    if(lz&&typeof lz==='object'&&lz.v===1){const rz=m.puzzles&&m.puzzles.v===1?m.puzzles:(m.puzzles={v:1,days:{},older:{},best:0});const days=rz.days&&typeof rz.days==='object'&&!Array.isArray(rz.days)?rz.days:(rz.days={});
     const bd=bz.days&&typeof bz.days==='object'?bz.days:{},pay={b:20,i:30,a:45,e:60},rc=m.achievements&&m.achievements.counts&&typeof m.achievements.counts==='object'?m.achievements.counts:null,less=(k)=>{if(rc&&mergeNum(rc[k])>0)rc[k]--};
     for(const [d,x] of Object.entries(lz.days&&typeof lz.days==='object'?lz.days:{}))if(/^\d{4}-\d{2}-\d{2}$/.test(d)&&x&&typeof x==='object'&&!Array.isArray(x)){
      const rd=days[d]&&typeof days[d]==='object'?days[d]:{};
      for(const k of Object.keys(x))if(pay[k]&&rd[k]&&!(bd[d]&&bd[d][k])){m.coins=Math.max(0,m.coins-pay[k]);less('puzzleSolve');if(k==='e')less('puzzleExpert');if(Array.isArray(x[k])&&x[k][0]===0)less('puzzleClean')}
      days[d]={...x,...rd}}
     const lo=lz.older&&typeof lz.older==='object'?lz.older:{},ro=rz.older&&typeof rz.older==='object'?rz.older:(rz.older={}),lt=String(lo.to||''),rt=String(ro.to||'');
     if(lt>rt)rz.older={...lo};else if(lt===rt&&lt)for(const k of Object.keys(lo))if(k!=='to'&&k!=='runTo')ro[k]=Math.max(mergeNum(ro[k]),mergeNum(lo[k]));
     rz.best=Math.max(mergeNum(rz.best),mergeNum(lz.best))}
    // 7.9 Career {v:1, won:{stage:[seconds, stars]}} (career-core.js): a stage won on either device stays won, with the
    // earlier time and the higher stars. A stage first won on both devices since the last sync paid its coins twice:
    // this device's copy is taken back (boss items are owned once anyway).
    {const lc=l.career,bc=b.career&&b.career.v===1&&b.career.won&&typeof b.career.won==='object'?b.career.won:{};
     if(lc&&typeof lc==='object'&&lc.v===1&&lc.won&&typeof lc.won==='object'&&!Array.isArray(lc.won)){
      const rc=m.career&&m.career.v===1&&m.career.won&&typeof m.career.won==='object'&&!Array.isArray(m.career.won)?m.career:(m.career={v:1,won:{}}),ok=x=>Array.isArray(x)&&Number.isSafeInteger(x[0]);
      for(const [id,x] of Object.entries(lc.won)){if(!/^[1-9]-[123b]$/.test(id)||!ok(x))continue;const y=rc.won[id];
       if(ok(y)){if(!ok(bc[id])){const n=window.CUCareer?.coinsFor?.(id);if(Number.isSafeInteger(n)&&n>0)m.coins=Math.max(0,m.coins-n)}rc.won[id]=[Math.min(x[0],y[0]),Math.max(Number(x[1])||1,Number(y[1])||1)]}
       else rc.won[id]=[x[0],Number(x[1])||1]}}}
    // 7.0 Season pass: merged season by season in mergePass (below).
    const mp=mergePass(b.pass,l.pass,m.pass);if(mp)m.pass=mp;
    // 7.9 Winter Festival (holiday.js): opened doors and claimed track steps are united, snowflakes add up.
    const mh=mergeHoliday(b.holiday,l.holiday,m.holiday);if(mh)m.holiday=mh;
    // 7.9 Daily challenges, the card album and weekly modes (challenges-core.js): finished challenges, paid goals and sets
    // are united, a reward paid on both devices since the base is paid once, cards keep the higher count.
    if(window.CUChallenges&&typeof window.CUChallenges.merge==='function')window.CUChallenges.merge(b,l,r,m);
    // 7.10 Lounge and pets (lounge-core.js): pet XP adds up, a level reward paid on both devices is paid once, the
    // lounge layout changed on this device wins.
    if(window.CULounge&&typeof window.CULounge.merge==='function')window.CULounge.merge(b,l,r,m);
    // 7.9 Coach Max's World Tour (story-core.js): lessons and stamps from either device are kept, gold stays gold,
    // and coins paid on both devices for the same lesson or chapter since the base are paid once.
    if(window.CUStory&&typeof window.CUStory.merge==='function')window.CUStory.merge(b,l,r,m);
 return JSON.stringify(m);
}
// 7.9 Winter Festival (shape in holiday.js): {v:1, got:[door days], snow, track:[steps], day:{id, n}}. A door or a
// track step opened on either device stays opened (its coins and item were already merged with the wallet and
// owned); snowflakes earned on this device since the base are added to the cloud value, and so is today's count.
function mergeHoliday(bh,lh,rh){
 const ok=h=>!!h&&typeof h==='object'&&!Array.isArray(h)&&h.v===1;
 if(!ok(lh))return null;
 if(!ok(rh))return lh;
 const B=ok(bh)?bh:{},out={...rh,v:1};
 out.got=[...new Set([...mergeArr(rh.got),...mergeArr(lh.got)])].filter(d=>typeof d==='string').sort();
 out.track=[...new Set([...mergeArr(rh.track),...mergeArr(lh.track)])].filter(n=>Number.isSafeInteger(n)).sort((a,b)=>a-b);
 out.snow=mergeAdd(rh.snow,lh.snow,B.snow);
 const day=h=>h&&h.day&&typeof h.day==='object'&&typeof h.day.id==='string'?h.day:null,ld=day(lh),rd=day(rh),bd=day(B);
 if(ld&&(!rd||ld.id>rd.id))out.day={id:ld.id,n:mergeNum(ld.n)};
 else if(ld&&rd&&ld.id===rd.id)out.day={id:rd.id,n:mergeAdd(rd.n,ld.n,bd&&bd.id===ld.id?bd.n:0)};
 return out;
}
// 7.0 Season pass (shape in pass-core.js): {v:1, season, xp, done:[challenge ids], prog:{id: n | [dates|games]},
// claimed:[levels], day:{id, m, g}, log:[…], past:{<season>: {xp, done, claimed}}}. Every season, current or
// past, is merged on its own: XP adds up (what this device earned since the base is added to the cloud value),
// finished challenges and claimed levels are united. The newest season is the current one and every other
// season goes to past, so a device that was offline across a season boundary keeps the XP it earned in the old
// season. Open challenge progress and today's soft-cap counters add up the same way; the XP log is united.
function mergePass(bq,lq,rq){
 const ok=q=>!!q&&typeof q==='object'&&q.v===1&&Number.isSafeInteger(q.season)&&q.season>=0,obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
 if(!ok(lq))return null;
 if(!ok(rq))return lq;
 const B=ok(bq)?bq:null,unite=(...a)=>[...new Set(a.flatMap(mergeArr))];
 const view=q=>{const o={};for(const [k,v] of Object.entries(obj(q.past)))if(/^\d{1,4}$/.test(k)&&v&&typeof v==='object')o[k]=v;o[q.season]={xp:q.xp,done:q.done,claimed:q.claimed};return o};
 const vb=B?view(B):{},vl=view(lq),vr=view(rq),season=Math.max(lq.season,rq.season),seasons={};
 for(const k of new Set([...Object.keys(vl),...Object.keys(vr)])){
  const x=vl[k],y=vr[k],z=vb[k],one=x||y;
  // A season the base had but one side no longer has was folded into another season there (see below): only
  // what the other side added since the base is still new.
  seasons[k]={xp:x&&y?mergeAdd(y.xp,x.xp,z?z.xp:0):z?Math.max(0,mergeNum(one.xp)-mergeNum(z.xp)):mergeNum(one.xp),done:x&&y||!z?unite(y&&y.done,x&&x.done).filter(v=>typeof v==='string'):mergeArr(one.done).filter(v=>typeof v==='string'&&!mergeArr(z.done).includes(v)),claimed:unite(y&&y.claimed,x&&x.claimed).filter(Number.isSafeInteger).sort((p,q)=>p-q)};
 }
 const cur=seasons[season]||{xp:0,done:[],claimed:[]};delete seasons[season];
 const L=lq.season===season?lq:null,R=rq.season===season?rq:null,S=B&&B.season===season?B:null;
 const out={...(R||L),v:1,season,xp:cur.xp,done:cur.done,claimed:cur.claimed,past:seasons};
 if(L&&R){
  const lp=obj(L.prog),rp=obj(R.prog),bp=S?obj(S.prog):{},prog={};
  for(const k of new Set([...Object.keys(lp),...Object.keys(rp)])){const a=lp[k],c=rp[k];prog[k]=Array.isArray(a)||Array.isArray(c)?unite(c,a):mergeAdd(c,a,bp[k])}
  out.prog=prog;
  const ld=obj(L.day),rd=obj(R.day),bd=S?obj(S.day):{},same=bd.id&&bd.id===ld.id;
  if(ld.id&&ld.id===rd.id){const g={...obj(rd.g)};for(const k of Object.keys(obj(ld.g)))g[k]=mergeAdd(obj(rd.g)[k],ld.g[k],same?obj(bd.g)[k]:0);out.day={id:ld.id,m:mergeAdd(rd.m,ld.m,same?bd.m:0),g}}
  else out.day=String(ld.id||'')>String(rd.id||'')?L.day:R.day;
  const seen=new Set(),log=[];for(const e of [...mergeArr(R.log),...mergeArr(L.log)])if(e&&typeof e==='object'&&!seen.has(e.t+'|'+e.k+'|'+e.g+'|'+e.x)){seen.add(e.t+'|'+e.k+'|'+e.g+'|'+e.x);log.push(e)}
  out.log=log.sort((p,q)=>p.t-q.t).slice(-12);
 }
 const keys=Object.keys(out.past).map(Number).sort((p,q)=>q-p).slice(0,24).sort((p,q)=>p-q);
 out.past=Object.fromEntries(keys.map(k=>[k,out.past[k]]));
 // Never adopt a season later than the clock allows (a device whose clock ran ahead): fold it back into the
 // current season by the server-corrected clock (pass-core.js).
 const P=window.CUPass;
 return P&&typeof P.fold==='function'?P.fold(out)||out:out;
}
// 7.4 play hub (play-hub.js): favorites keep each game's newest change (a removal is a negative time),
// recent games and matches are joined by id, newest first, and capped; c is when the history was last cleared.
function mergeHub(b,l,r){const o=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{},L=o(l),R=o(r),f={...o(R.f)};for(const [k,v] of Object.entries(o(L.f)))if(Number.isFinite(v)&&Math.abs(v)>Math.abs(Number(f[k])||0))f[k]=v;const join=(a,c,key,n)=>{const seen=new Set(),out=[];for(const x of [...mergeArr(a),...mergeArr(c)].filter(x=>x&&typeof x==='object'&&Number.isFinite(x.t)).sort((x,y)=>y.t-x.t)){const k=key(x);if(seen.has(k))continue;seen.add(k);out.push(x)}return out.slice(0,n)};const c=Math.max(Number(L.c)||0,Number(R.c)||0);return {f,r:join(L.r,R.r,x=>x.g+'|'+x.n,8),h:join(L.h,R.h,x=>x.i,25).filter(x=>x.t>c),...(c?{c}:{})}}
function mergeProfile(bRaw,lRaw,rRaw){
 const b=bRaw===undefined?{}:mergeJSON(bRaw),l=mergeJSON(lRaw),r=mergeJSON(rRaw);
 if(!b||!l||!r)return null;
 const m={...r};
 for(const k of ['games','wins'])m[k]=mergeAdd(r[k],l[k],b[k]);
 for(const k of Object.keys(l))if(!['games','wins','seen','coach','hub',...(window.CUMastery?['mastery']:[]),...(window.CUPath?['learn']:[]),...(window.CUCustom?['customGames']:[])].includes(k)&&JSON.stringify(l[k])!==JSON.stringify(b[k]))m[k]=l[k];if(l.hub||r.hub)m.hub=mergeHub(b.hub,l.hub,r.hub);
 if(Array.isArray(l.seen)||Array.isArray(r.seen))m.seen=[...new Set([...mergeArr(r.seen),...mergeArr(l.seen)])].slice(-200);
 if(window.CUMastery&&(l.mastery||r.mastery))m.mastery=CUMastery.merge(b.mastery,l.mastery,r.mastery);
 // 7.11 lesson path: stars per step and XP per day keep the higher value (coach-path.js merge).
 if(window.CUPath&&(l.learn||r.learn))m.learn=CUPath.merge(b.learn,l.learn,r.learn);
  // 7.4 custom game presets: per preset, the newest change (or delete) wins (custom-rules.js merge).
  if(window.CUCustom&&(l.customGames||r.customGames))m.customGames=CUCustom.merge(b.customGames,l.customGames,r.customGames);if(l.coach||r.coach){const c={...(r.coach||{})};for(const k of ['seen','completed','practiced','guidedWins'])c[k]=[...new Set([...mergeArr(r.coach?.[k]),...mergeArr(l.coach?.[k])])];m.coach=c}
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
 const r=remote(s),rev=s.revision,items=snapshot(),local=canonical(items);
 let m=meta();
 if(r!==null&&m?.uid===u.uid&&!m.conflict&&m.inflight&&m.inflight===fingerprint(r)){record(u.uid,r,rev);m=meta()}
 const own=m?.uid===u.uid,known=own&&(typeof m.base==='string'||m.base===null);
 if(r!==null){
  if(known&&!m.conflict&&!force&&local!==m.base&&r===m.base){emit('pending');return true}
  if(local!==r){
   if(!known){
    // Signing in on a device that holds someone else's (or guest) progress:
    // keep that progress as a recovery copy, then show only this account's data.
    backup(items,m?.uid||'guest','account-sign-in');
    applied(withDevicePrefs(s.data().items,items),u,r,rev);
    restoreSignedOutChanges(u,r,rev);
   }else if(!m.conflict&&!force&&typeof m.base==='string'&&local!==m.base){
    // Both this device and another one changed the save since the last sync.
    backup(items,u.uid,'concurrent-progress');
    const merged=merge3(m.base,items,s.data().items);
    if(merged){applied(merged,u,r,rev);emit(canonical(merged)===r?'saved':'pending');repairMatchingRewards(u,items,known,m.base);return true}
    applied(s.data().items,u,r,rev);
   }else{
    if(m.conflict||local!==m.base)backup(items,u.uid,'concurrent-progress');
    applied(s.data().items,u,r,rev);
   }
  }else record(u.uid,r,rev);
  repairMatchingRewards(u,items,known,m?.base);
  emit(canonical(snapshot())===r?'saved':'pending');return true;
 }
 if(force){emit('no-save');return false}
 if(known&&typeof m.base==='string'){
  // A previously existing cloud save disappeared; never silently recreate it.
  emit('conflict','The cloud save is missing. Local progress is retained.');return false;
 }
 if(!known){
  const previous=recoveries().find(x=>x.owner===u.uid&&x.reason!=='signed-out-unsynced');
  if(!m?.uid&&!previous){
   // A brand-new account created after playing as a guest on this device
   // keeps that guest progress; it is uploaded as the account's first save.
   backup(items,'guest','account-created');
   record(u.uid,null,null);
  }else{
   // Otherwise a new account starts from its own profile. Another account's
   // data on this device is kept only as a recovery copy.
   backup(items,m?.uid||'guest',m?.uid?'account-switch':'account-sign-in');
   applied(withDevicePrefs(previous?.items||[],items),u,null,null);
  }
 }
 emit('pending');return true;
}
// After a sign-out with changes that had not reached the cloud, bring them
// back when the same account signs in again and the cloud has not moved on.
function restoreSignedOutChanges(u,r,rev){
 const all=recoveries(),i=all.findIndex(x=>x.owner===u.uid&&x.reason==='signed-out-unsynced');
 if(i<0)return;
 const x=all[i];
 if(x.base!==r)return; // cloud changed meanwhile: keep the copy for download only
 applying=true;try{replace(x.items);record(u.uid,r,rev)}finally{applying=false}
 all.splice(i,1);try{localStorage.setItem(RECOVERY,JSON.stringify(all))}catch(_){}
 window.dispatchEvent(new CustomEvent('cu-cloud-applied'));window.dispatchEvent(new CustomEvent('cu-economy-change'));
}
// A slow server read must never monopolize the write lock. A reward can
// cancel our wait for a background read; no late read is applied to local data.
function rewardStatus(phase){rewardPhase=phase;window.dispatchEvent(new CustomEvent('cu-reward-status',{detail:{phase}}))}
async function readSave(){return snap(await sdk.api.getSave())}
async function pull(u,g,force=false,interruptible=true){
 let timer,interrupt;
 const timeout=new Promise((_,reject)=>{
  interrupt=()=>{const e=Error('Background read yielded to reward claim.');e.code='cu/reward-priority';reject(e)};
  timer=setTimeout(()=>{const e=Error('Cloud read is taking too long. Reconnecting automatically.');e.code='unavailable';reject(e)},15000);
 });
 if(interruptible)cancelBackgroundRead=interrupt;
 try{
  const doc=await Promise.race([readSave(),timeout]);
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
  // Compare-and-swap: the write only lands if the cloud is still at the
  // revision this device last saw. Otherwise reconcile first.
  const doc=await readSave();
  if(!same(u,g))return false;
  const old=remote(doc);
  if(old===next){record(u.uid,next,doc.revision);emit('saved');return true}
  if(old!==m.base){needsPull=false;return reconcile(doc,u)}
  let result;
  sending(u.uid,next);
  try{result=await sdk.api.putSave(items,doc.revision)}
  catch(e){if(isConflict(e)&&same(u,g)){needsPull=false;return await pull(u,g)}throw e}
  if(!same(u,g))return false;
  record(u.uid,next,result.revision);
  emit(canonical(snapshot())===next?'saved':'pending');
  return true;
 }catch(e){syncFailure(e,u,g);return false}finally{finish(g)}
}
function stopListener(){try{unsub?.()}catch(_){}unsub=null;listening=false}
function listen(u,g){
 if(!same(u,g))return;
 stopListener();
 unsub=sdk.api.events.subscribe(ev=>{
  if(!same(u,g))return;
  if(ev.t==='offline'){listening=false;return}
  if(ev.t==='resync'){listening=true;needsPull=true;schedule(0);return}
  if(ev.t==='save'){needsPull=true;schedule(0)}
  if(ev.t==='gift')setTimeout(pollGifts,250);
 });
}
async function connectUser(u){
 stopListener();user=u;generation++;initial=true;needsPull=true;
 if(!u){emit('guest');return}
 if(!u.emailVerified){emit('verify');return}
 const g=generation;emit('loading');await inspect();
 if(same(u,g)){listen(u,g);schedule(0)}
}
// 7.5.1: a reward claimed without internet (daily reward, quests, badges, collections, season pass, puzzles) was
// kept on this device and claimed for you as soon as the account is back online and synced (7.5.2: claimed on
// the device at once instead, see claimOffline; entries an older version queued are still claimed here). The claim then runs
// exactly like one made online, on top of the cloud copy and with the server's clock, so going offline can't pay
// a reward twice or early. Poker chips are never queued: they belong to a table that is open now.
const REWARD_QUEUE='cu-reward-queue-v1',QUEUE_TYPES=new Set(['login','quest','badge','collection','pass','puzzle','career','holiday','story']);
const QUEUED_MSG='No internet. This reward is claimed for you as soon as you’re back online.';
function rewardQueue(){const a=readJSON(REWARD_QUEUE,[]);return Array.isArray(a)?a.filter(x=>x&&typeof x.uid==='string'&&x.op&&QUEUE_TYPES.has(x.op.type)):[]}
function queueReward(op,uid){
 const key=JSON.stringify(op),list=rewardQueue();
 if(!list.some(x=>x.uid===uid&&JSON.stringify(x.op)===key))list.push({uid,op,at:Date.now()});
 try{localStorage.setItem(REWARD_QUEUE,JSON.stringify(list.slice(-60)))}catch(_){return {ok:false,message:'Could not save the reward. Try again when connected.'}}
 return {ok:false,queued:true,message:QUEUED_MSG};
}
// 7.5.2: the coins of a reward claimed without internet are yours at once: the claim is made on this device's
// save, like any other progress made offline, and synced with it when the connection is back (mergeEconomy
// takes back a reward that another device claimed too in the meantime). Rewards queued by 7.5.1 are still
// claimed by flushRewardQueue below.
function claimOffline(op,local){
 const r=local(op);
 return r&&r.ok?{...r,offline:true}:r;
}
let rewardFlushing=false;
async function flushRewardQueue(){
 if(rewardFlushing||rewardBusy||working||!verified()||state.kind!=='saved')return;
 const u=user,mine=rewardQueue().filter(x=>x.uid===u.uid);
 if(!mine.length)return;
 rewardFlushing=true;
 try{
  for(const x of mine){
   if(user?.uid!==u.uid||state.kind!=='saved')break;
   const key=JSON.stringify(x.op);
   try{localStorage.setItem(REWARD_QUEUE,JSON.stringify(rewardQueue().filter(y=>!(y.uid===u.uid&&JSON.stringify(y.op)===key))))}catch(_){}
   let r;try{r=await claimReward(x.op)}catch(_){r=null}
   if(r?.queued)break; // offline again: it is back in the queue
   if(r?.ok&&r.reward)window.dispatchEvent(new CustomEvent('cu-coin-gift',{detail:{amount:r.reward,name:'Reward claimed',reward:true,items:[]}}));
  }
 }finally{rewardFlushing=false}
}
// A signed-in claim is acknowledged only after the server atomically stores
// the new coin balance and the receipt in the same owner-scoped save.
async function claimReward(op){
 const E=window.CUEconomy,P=op?.type==='poker'?window.CUPokerWallet:null;
 if(op?.type==='poker'&&!P)return {ok:false,message:'Open the Poker page first.'};
 const prepare=P?P.prepare:E?.prepareRewardClaim,local=P?P.local:E?.claimRewardLocal;
 if(!prepare)return {ok:false,message:'Update Card Universe before claiming rewards.'};
 if(rewardBusy)return {ok:false,message:'A reward request is already in progress.'};
 const queueable=QUEUE_TYPES.has(op?.type),noNet=()=>navigator.onLine===false||state.kind==='offline';
 if(!user){
  if(state.kind==='guest'||state.kind==='offline'&&!meta()?.uid)return local(op);
  if(queueable&&noNet()&&meta()?.uid)return claimOffline(op,local);
  return {ok:false,message:'Your account is still connecting. Wait for the cloud save, then try again.'};
 }
 if(!user.emailVerified)return {ok:false,message:'Verify your account before claiming cloud rewards.'};
 if(queueable&&navigator.onLine===false)return claimOffline(op,local);
 if(!ready||sdk?.auth.currentUser?.uid!==user.uid)return queueable&&noNet()?claimOffline(op,local):{ok:false,message:'Your account is not ready. Open Account to reconnect.'};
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
  // Read the server copy, prepare the claim on top of it, then write with
  // compare-and-swap. If another device wrote in between, reconcile and retry.
  for(let attempt=0;attempt<4;attempt++){
   if(!same(u,g))throw Error('Account changed.');
   E.state();
   const m=meta(),beforeItems=snapshot(),before=canonical(beforeItems);
   const doc=await readSave(),old=remote(doc);
   if(!same(u,g))throw Error('Account changed.');
   const known=m?.uid===u.uid&&!m.conflict&&(typeof m.base==='string'||m.base===null);
   // Unknown owner, missing server document, or concurrent change must go
   // through the established reconciliation/backup rules before any payout.
   if(!known||old!==m.base&&old!==before||old===null&&typeof m.base==='string'){
    if(!reconcile(doc,u))return {ok:false,message:'Your cloud progress needs reconciliation. Check Account before claiming.'};
    initial=false;continue;
   }
   let raw=beforeItems.find(x=>x.k===E.KEY)?.v??null;
   const paid=doc.exists()?doc.data().items.find(x=>x.k===E.KEY)?.v:null;
   if(raw&&paid)raw=E.recoverRewardReceipts(raw,paid,true)||raw;
   const result=prepare(op,raw);
   if(!result.ok){needsPull=true;emit('pending');return {ok:false,message:result.message||'Reward already claimed or not available.'}}
   const items=beforeItems.filter(x=>x.k!==E.KEY);
   items.push({k:E.KEY,v:JSON.stringify(result.state)});items.sort((a,b)=>a.k.localeCompare(b.k));
   if(!valid(items))throw Error('Reward save exceeds the account size limit.');
   let saved;
   try{saved=await sdk.api.putSave(items,doc.revision)}
   catch(e){if(isConflict(e))continue;throw e}
   committed={ok:true,count:result.count,reward:result.reward,cloud:true};
   if(!same(u,g))return {...committed,message:'Reward saved to the account you were using.'};
   const next=canonical(items);
   if(canonical(snapshot())!==before)backup(snapshot(),u.uid,'reward-concurrent-progress');
   applied(items,u,next,saved.revision);initial=false;E.notifyReward(result.achievement);
   emit(canonical(snapshot())===next?'saved':'pending');return committed;
  }
  needsPull=true;emit('pending');return {ok:false,message:'Your account changed several times on another device. No duplicate reward was paid. Please try again.'};
 }catch(e){
  if(same(u,g)){
   if(committed){needsPull=true;emit('pending');return {...committed,message:'Reward saved to your account. Local synchronization will recover it.'}}
   needsPull=true;if(state.kind==='saving'||e.code==='permission-denied'||e.code==='unavailable')failure(e);
  }
  // No connection: keep it for later (if this write did land after all, the later claim finds it paid).
  if(e?.code==='unavailable'&&queueable&&same(u,g))return queueReward(op,u.uid);
  return {ok:false,message:e?.code==='permission-denied'?'Cloud access denied. Check Account verification.':e?.code==='unavailable'?'Cloud connection interrupted. Reward not confirmed. Stay online and retry; any saved reward will not be paid twice.':e?.message||'Could not save the reward. Try again when connected.'};
 }finally{
  rewardBusy=false;rewardStatus('');
  if(locked){finish(g);if(needsPull&&state.kind!=='offline'&&state.kind!=='denied'&&state.kind!=='conflict')schedule(0)}
  else if(!working&&needsPull)schedule(0);
 }
}

// Admin personal changes use the same owner-scoped save, but remain
// uncommitted until the administrator's compare-and-swap write succeeds.
async function adminOwnChange(op){
 if(adminOffline())return adminOfflineChange(op);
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
  if(!same(u,g)||!isAdminClaims(token.claims))return {ok:false,message:'Administrator access denied.'};
  const before=canonical(snapshot()),E=window.CUEconomy;
  if(!E?.prepareAdminChange)throw Error('Update the app to the latest version.');
  const change=E.prepareAdminChange(op),items=snapshot().filter(x=>x.k!==E.KEY);
  items.push({k:E.KEY,v:JSON.stringify(change.state)});items.sort((a,b)=>a.k.localeCompare(b.k));
  if(!valid(items))throw Error('Account save exceeds the supported size.');
  const next=canonical(items);
  emit('saving');
  const doc=await readSave();
  if(!same(u,g))throw Error('Account changed.');
  if(remote(doc)!==m.base){let e=Error('Another device has different progress. Wait for the automatic cloud sync and try again.');e.code='cu/conflict';throw e}
  let saved;
  try{saved=await sdk.api.putSave(items,doc.revision)}
  catch(e){if(isConflict(e)){let c=Error('Another device has different progress. Wait for the automatic cloud sync and try again.');c.code='cu/conflict';throw c}throw e}
  committed=true;
  if(!same(u,g))return {ok:true,appliedLocally:false,added:change.added,label:change.label,message:'Saved to the administrator account. Sign back in to view the updated progress.'};
  if(canonical(snapshot())!==before){
   localStorage.setItem(META,JSON.stringify({uid:u.uid,base:next,rev:saved.revision,conflict:true}));emit('conflict');
   return {ok:true,appliedLocally:false,added:change.added,label:change.label,message:'Saved to your account, but this device changed during the save. Your account will sync to this device automatically; a recovery copy is kept if needed.'};
  }
  localStorage.setItem(E.KEY,JSON.stringify(change.state));record(u.uid,next,saved.revision);
  window.dispatchEvent(new CustomEvent('cu-economy-change'));emit('saved');
  return {ok:true,appliedLocally:true,added:change.added,label:change.label};
 }catch(e){
  if(same(u,g)){
   if(e.code==='cu/conflict'||committed){localStorage.setItem(META,JSON.stringify({uid:u.uid,base:m.base,rev:m.rev??null,conflict:true}));emit('conflict')}
   else if(e.code==='permission-denied'||e.code==='unavailable'||e.code==='unauthenticated')failure(e);
   else if(state.kind==='saving')emit('offline',e.message||'');
  }
  return {ok:committed,appliedLocally:false,message:committed?'Saved to your account, but local sync failed. Restore from Account.':(e.code==='permission-denied'?'Permission denied. Verify this account.':e.message||'Could not confirm the save. Check Account before retrying.')};
 }finally{if(state.kind==='conflict')needsPull=true;finish(g);if(needsPull&&state.kind==='conflict')schedule(0)}
}
// Administrators are listed on the server; this only decides whether to show tools.
const ADMIN_EMAILS=['brineplaychannel@gmail.com'];
function isAdminClaims(c){return !!c&&c.email_verified===true&&ADMIN_EMAILS.includes(String(c.email||'').toLowerCase())}
// 7.6.1: the Admin panel without internet. On the device where the administrator last signed in online
// (admin-items.js keeps that account's id in cu-admin-v1), the administrator's own changes (coins, unlock
// everything, quests) are made on this device's save while there is no connection, like any progress made
// offline, and reach the account with the next sync once the connection is back.
const ADMIN_FLAG='cu-admin-v1';
function adminOffline(){
 if(!(navigator.onLine===false||state.kind==='offline'||!ready&&!connecting))return false;
 const uid=meta()?.uid;let flag=null;try{flag=localStorage.getItem(ADMIN_FLAG)}catch(_){}
 return !!uid&&!!flag&&(flag===uid||flag==='1')&&(!user||user.uid===uid);
}
function adminOfflineChange(op){
 const E=window.CUEconomy;
 if(!adminOffline())return {ok:false,message:'Connect to the internet to change the administrator account.'};
 if(!E?.prepareAdminChange)return {ok:false,message:'Update the app to the latest version.'};
 let change;try{change=E.prepareAdminChange(op)}catch(e){return {ok:false,message:e.message}}
 E.write(change.state);
 return {ok:true,offline:true,appliedLocally:true,added:change.added,label:change.label};
}
async function publicPolicy(){try{const k='cu-public-policy-v1';let cached=JSON.parse(localStorage.getItem(k)||'null');if(cached&&Date.now()-cached.checked<900000)return;let data=await sdk.api.getConfig();localStorage.setItem(k,JSON.stringify({checked:Date.now(),data:data||{}}));window.dispatchEvent(new CustomEvent('cu-policy-change'))}catch(_){}}
async function restore(){
 if(!user?.emailVerified||working||rewardBusy)return false;
 const u=user,g=generation;working=true;needsPull=false;
 try{return await pull(u,g,true,false)}catch(e){if(same(u,g))failure(e);return false}finally{finish(g)}
}
async function refreshUser(){if(!sdk?.auth.currentUser)return;const u=sdk.auth.currentUser;await sdk.A.reload(u);if(sdk.auth.currentUser?.uid===u.uid)await connectUser(sdk.auth.currentUser)}
function resume(){if(!ready){ensureConnection();return}if(!user?.emailVerified)return;needsPull=true;if(!unsub)listen(user,generation);schedule(0)}
function recovery(){const uid=user?.uid;return uid?recoveries().find(x=>x.owner===uid)||recoveries().find(x=>x.owner==='guest')||null:null}

// Sign out and leave this device with a clean guest profile. Progress is
// saved to the cloud first; anything that could not be saved stays on this
// device as a recovery copy and is restored at the next sign-in.
async function signOut(){
 if(!sdk)return {ok:false};
 const u=user;let unsynced=false;
 if(u?.emailVerified){
  let saved=false;
  try{saved=await Promise.race([tick(true),new Promise(r=>setTimeout(()=>r(false),8000))])}catch(_){}
  const m=meta();
  unsynced=!saved||!m||m.uid!==u.uid||canonical(snapshot())!==m.base;
  if(unsynced)backup(snapshot(),u.uid,'signed-out-unsynced',{base:m?.uid===u.uid?m.base:null});
 }
 await sdk.A.signOut(sdk.auth);
 applying=true;
 try{replace(snapshot().filter(x=>DEVICE.has(x.k)));localStorage.removeItem(META)}finally{applying=false}
 window.dispatchEvent(new CustomEvent('cu-cloud-applied'));window.dispatchEvent(new CustomEvent('cu-economy-change'));
 return {ok:true,unsynced};
}

// Party gifts are account-bound, immutable except for one atomic recipient
// claim. The server moves the coins inside the sender's or recipient's save.
const GIFT_LIMIT=1000000;
const verified=()=>ready&&user?.emailVerified&&sdk?.auth.currentUser?.uid===user.uid;
const tokenPattern=/^[a-f0-9-]{36}$/;
async function giftLink(room,seat,name){
 if(!verified())throw Error('Sign in with a verified email to receive coins.');
 const u=user,g=generation;
 if(!/^\d{8}$/.test(room)||typeof seat!=='string'||seat.length<1||seat.length>128)throw Error('Invalid party.');
 const r=await sdk.api.createGiftLink(room,seat,String(name).slice(0,24));
 if(!same(u,g))throw Error('Account changed.');
 return r.id;
}
async function giftTarget(id,room,seat){
 if(!verified()||!tokenPattern.test(id))throw Error('This player has not linked a verified account.');
 const u=user,g=generation;let d;
 try{d=await sdk.api.getGiftLink(id)}catch(e){if(['cu/expired','cu/mismatch'].includes(e.code))throw Error(e.code==='cu/expired'?'This player’s gift link expired.':'This gift link does not match the selected player.');throw e}
 if(!same(u,g))throw Error('This player’s gift link expired.');
 if(d.room!==room||d.seat!==seat)throw Error('This gift link does not match the selected player.');
 return d; // d.uid is a pseudonym for the recipient, not their account ID
}
let giftPolling=false;
// Serialized with autosave: the server checks the save revision this device
// last synced, so a gift never lands on top of unsynced or stale progress.
async function giftOperation(op){
 if(!verified())throw Error('Sign in with a verified email first.');
 const u=user,g=generation;
 if(working||rewardBusy)throw Error('Cloud save in progress. Try again in a moment.');
 if(!await tick(true)||!same(u,g)||working||rewardBusy||state.kind!=='saved')throw Error('Wait for your account to finish syncing, then try again.');
 let m=meta(),before=canonical(snapshot());
 if(!m||m.uid!==u.uid||m.base!==before||!Number.isSafeInteger(m.rev))throw Error('Your account is still syncing.');
 working=true;
 try{
  let result=null;
  try{
   if(op.mode==='claim'){
    const r=await sdk.api.claimGift(op.id,m.rev);
    if(r&&r.received)result={items:r.items,revision:r.revision,received:r.received,name:r.name};
   }else{
    const r=await sdk.api.sendGift({id:op.id,to:op.to,amount:op.amount,mode:op.mode,link:op.link,room:op.room,seat:op.seat,name:String(op.name||'Player').slice(0,24),expectedRevision:m.rev});
    result={sent:!!r.sent,replayed:!!r.replayed,...(r.items?{items:r.items,revision:r.revision}:{})};
   }
  }catch(e){
   if(isConflict(e)){needsPull=true;throw Error(op.mode==='claim'?'Your account changed. Gift will be retried.':'Your account changed on another device. Try again after sync.')}
   throw e;
  }
  if(result?.items&&same(u,g)){
   const next=canonical(result.items);
   if(canonical(snapshot())===before)applied(result.items,u,next,result.revision);
   else{
    // Keep any local changes as a recovery copy; never overwrite a committed gift with stale balance.
    backup(snapshot(),u.uid,'gift-concurrent-progress');
    localStorage.setItem(META,JSON.stringify({uid:u.uid,base:next,rev:result.revision,conflict:true}));needsPull=true;emit('conflict');
   }
  }
  if(result?.received&&same(u,g))window.dispatchEvent(new CustomEvent('cu-coin-gift',{detail:{amount:result.received,name:result.name,reward:!!result.reward,items:result.owned||[]}}));
  return result;
 }finally{finish(g);if(needsPull)schedule(0)}
}
function giftError(e){return e?.code==='permission-denied'||e?.code==='auth/unverified'?'Gift permissions denied. Verify your email.':e?.message||'Could not connect to coin gifting.'}
async function giftStatus(id){
 if(!verified()||typeof id!=='string'||!id.startsWith(user.uid+'_')||!tokenPattern.test(id.slice(user.uid.length+1)))throw Error('Gift request belongs to another account.');
 const u=user,g=generation,d=await sdk.api.giftStatus(id);
 if(!same(u,g))throw Error('Account changed.');
 return d.exists?d:null;
}
async function sendCoinGift(op){
 if(!verified())throw Error('Sign in with a verified email to gift coins.');
 if(!op||!Number.isSafeInteger(op.amount)||op.amount<1||op.amount>GIFT_LIMIT||!['transfer','admin'].includes(op.mode)||!tokenPattern.test(op.link)||typeof op.id!=='string'||!op.id.startsWith(user.uid+'_')||!tokenPattern.test(op.id.slice(user.uid.length+1)))throw Error('Enter a whole coin amount from 1 to 1,000,000.');
 return giftOperation(op);
}
let lastGiftPoll=0;
async function pollGifts(){
 if(giftPolling||working||rewardBusy||!verified()||state.kind!=='saved')return;
 giftPolling=true;lastGiftPoll=Date.now();const u=user,g=generation;
 try{
  const {ids}=await sdk.api.pendingGifts();
  for(const id of ids){if(!same(u,g)||working||rewardBusy)break;await giftOperation({mode:'claim',id})}
 }catch(e){/* offline or another device won the claim: retry independently of autosave. */}
 finally{giftPolling=false}
}
// Mystery boxes and card packs (boxes-core.js). A verified account opens on the server, which rolls and
// writes the coins and items into the cloud save in one step; like a gift it is serialized with autosave and
// only sent on top of the revision this device last synced. A request whose answer was lost is sent again
// with the same id and the server returns the same opening (nothing is paid twice). Guests and accounts that
// are not verified yet (their save stays on this device) get {local:true} and open on the device.
// 7.5.1: right after a page opens the saved sign-in is still being restored, and autosave or a cloud check
// often runs for a moment: opening now waits for them (it used to fail with "still connecting" or "cloud save
// in progress", which is why a box sometimes did not open). Without a connection a verified account opens with
// the next sealed draw the server gave this device (see "Offline openings" below).
let boxPending=null;
// crypto.randomUUID needs a secure page; getRandomValues works on plain-HTTP LAN pages too.
const uuid4=()=>{const b=crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;const h=[...b].map(x=>x.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20)};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const BOX_WAIT=20000;
async function openBox(box){
 // The saved sign-in is restored a moment after the page opens: wait for it instead of failing.
 const until=Date.now()+BOX_WAIT;
 while(!user&&state.kind==='loading'&&Date.now()<until)await sleep(100);
 if(!user){
  const owner=meta()?.uid;
  if(state.kind==='guest'||!owner)return {local:true};
  // The account could not be restored (no connection while the page loaded): open offline (7.5.2: always possible).
  if(boxDraws(owner).length||navigator.onLine===false||state.kind==='offline')return openOffline(box,owner);
  return {ok:false,message:'Your account is still connecting. Wait for the cloud save, then try again.'};
 }
 if(!user.emailVerified)return {local:true};
 const u=user,g=generation;
 if(!ready||sdk?.auth.currentUser?.uid!==u.uid||!sdk.api.openBox)return openOffline(box,u.uid);
 // Sync first: the box is opened on top of exactly the save the server has. Wait for a save, a cloud check or a
 // reward claim that is already running, then try a few times (progress made meanwhile is saved first).
 let m,before;
 for(let attempt=0;;attempt++){
  const deadline=Date.now()+BOX_WAIT;
  while((working||rewardBusy)&&same(u,g)&&Date.now()<deadline)await sleep(100);
  if(!same(u,g))return {ok:false,message:'The account changed. Try again.'};
  if(working||rewardBusy)return {ok:false,message:'Cloud save in progress. Try again in a moment.'};
  const ok=await tick(true);
  if(!same(u,g))return {ok:false,message:'The account changed. Try again.'};
  if(ok&&!working&&!rewardBusy&&state.kind==='saved'){
   m=meta();before=canonical(snapshot());
   if(m&&m.uid===u.uid&&m.base===before&&Number.isSafeInteger(m.rev))break;
  }
  if(!working&&!rewardBusy&&(state.kind==='offline'||navigator.onLine===false))return openOffline(box,u.uid);
  if(state.kind==='conflict')return {ok:false,message:'Your progress on this device and in the cloud need a look first. Open Account.'};
  if(state.kind==='denied')return {ok:false,message:'Your account is not ready. Open Account to reconnect.'};
  if(attempt>=3)return {ok:false,message:'Wait for your account to finish syncing, then try again.'};
  await sleep(250*(attempt+1));
 }
 if(!boxPending||boxPending.uid!==u.uid||boxPending.box!==box)boxPending={uid:u.uid,box,id:uuid4()};
 const id=boxPending.id;
 working=true;
 try{
  let r;
  try{r=await sdk.api.openBox(box,id,m.rev)}
  catch(e){
   if(isConflict(e)){needsPull=true;return {ok:false,message:'Your account changed on another device. Try again in a moment.'}}
   if(e?.status===400){boxPending=null;return {ok:false,message:e.message||'This box is not available.'}}
   needsPull=true;
   return {ok:false,message:e?.code==='unavailable'?'Connection interrupted. The box was not confirmed. Try again: you will not be charged twice.':e?.message||'Could not open the box. Try again.'};
  }
  boxPending=null;
  if(r?.items&&same(u,g)){
   const next=canonical(r.items);
   if(canonical(snapshot())===before)applied(r.items,u,next,r.revision);
   else{backup(snapshot(),u.uid,'box-concurrent-progress');localStorage.setItem(META,JSON.stringify({uid:u.uid,base:next,rev:r.revision,conflict:true}));needsPull=true;emit('conflict')}
  }
  return {ok:true,cloud:true,results:r.results,cost:r.cost,refund:r.refund,replayed:!!r.replayed};
 }finally{finish(g);if(needsPull)schedule(0)}
}

/* Offline openings (7.5.1). While online, a verified account keeps a few sealed draws per box on this device
   (BOX_DRAWS): the rarities of its next openings, rolled by the server. Offline, a box opens with the next
   unused draw of that box, so switching the connection off, closing the app or clearing it and signing in
   again never re-rolls anything: the server hands out the same unused draws until they are used, oldest first.
   Each offline opening is kept in BOX_OFFLINE (this device only, never replaced by a cloud copy) and its id in
   the save's boxes.pending. Back online, after the save is synced, every opening is sent to the server, which
   checks it against its draw and the box rules, makes sure the cloud save holds it exactly once (it applies it
   if a reloaded cloud copy dropped it) and records it. 7.5.2: there is no limit. Without sealed draws left (or
   before any were fetched), the device rolls the box itself with the box's odds (draw null). */
const BOX_DRAWS='cu-box-draws-v1',BOX_OFFLINE='cu-box-offline-v1';
function readJSON(k,d){try{const v=JSON.parse(localStorage.getItem(k)||'null');return v??d}catch(_){return d}}
function boxLedger(){const a=readJSON(BOX_OFFLINE,[]);return Array.isArray(a)?a.filter(x=>x&&typeof x.id==='string'&&typeof x.uid==='string'):[]}
function boxDraws(uid,box){
 const d=readJSON(BOX_DRAWS,null);
 if(!d||d.uid!==uid||!Array.isArray(d.draws))return [];
 const used=new Set(boxLedger().map(x=>x.draw));
 return d.draws.filter(x=>x&&typeof x.id==='string'&&!used.has(x.id)&&(!box||x.box===box)&&window.CUBoxData?.validDraw?.(x.box,x.rarities));
}
// Uniform whole number 0…n−1 from the browser's cryptographic source (no modulo bias).
function cryptoRand(n){const lim=Math.floor(0x100000000/n)*n,a=new Uint32Array(1);do crypto.getRandomValues(a);while(a[0]>=lim);return a[0]%n}
function openOffline(box,uid){
 const E=window.CUEconomy,D=window.CUBoxData;
 if(!E||!D?.open)return {ok:false,message:'Could not open the box. Try again.'};
 if(boxPending&&boxPending.uid===uid)return {ok:false,offline:true,message:'Your last box is still waiting for the connection. Connect to the internet to finish opening it.'};
 // 7.5.2: no limit. The sealed draws are used first; once they run out, this device rolls the box itself with
 // the box's odds (draw null), and the server accepts it back online if it is a possible outcome of the box.
 const next=boxDraws(uid,box)[0]||null;
 const id=uuid4(),at=Date.now(),r=D.open(E.state(),box,cryptoRand,at,next?{rarities:next.rarities,id}:{id});
 if(!r.ok)return {ok:false,message:r.message};
 r.state.boxes={...r.state.boxes,pending:[...(Array.isArray(r.state.boxes.pending)?r.state.boxes.pending:[]),id]};
 // Keep the opening on the device before the save shows it: if this fails, nothing was opened.
 const ledger=boxLedger();
 try{localStorage.setItem(BOX_OFFLINE,JSON.stringify([...ledger,{uid,id,draw:next?next.id:null,box,at,results:r.results}]))}
 catch(_){return {ok:false,message:'Free some storage on this device, then try again.'}}
 try{E.write(r.state)}catch(_){try{localStorage.setItem(BOX_OFFLINE,JSON.stringify(ledger))}catch(_){}return {ok:false,message:'Free some storage on this device, then try again.'}}
 return {ok:true,cloud:false,offline:true,results:r.results,cost:r.cost,refund:r.refund};
}
// How many of a box this device can still open without internet (null: not a signed-in account).
function offlineLeft(box){const uid=user?.emailVerified?user.uid:!user?meta()?.uid:null;return uid?boxDraws(uid,box).length:null}
let boxSyncing=false,lastDrawFetch=0;
async function syncOfflineBoxes(){
 if(boxSyncing||working||rewardBusy||!verified()||state.kind!=='saved'||!sdk.api.confirmBox)return;
 const u=user,g=generation;boxSyncing=true;
 try{
  let changed=false;
  for(const x of boxLedger().filter(x=>x.uid===u.uid)){
   if(!same(u,g)||working||rewardBusy||state.kind!=='saved')return;
   const m=meta(),before=canonical(snapshot());
   // Only on top of a fully synced save: autosave carries this device's progress first.
   if(!m||m.uid!==u.uid||m.conflict||m.base!==before||!Number.isSafeInteger(m.rev))return;
   working=true;
   try{
    let r;
    try{r=await sdk.api.confirmBox({id:x.id,draw:x.draw,box:x.box,at:x.at,results:x.results,expectedRevision:m.rev})}
    catch(e){
     if(isConflict(e)){needsPull=true;return}
     // Refused for good (a draw another device used first): the opening stays in the save as it is.
     if(e?.status===400){dropOffline(x.id);changed=true;continue}
     return;
    }
    dropOffline(x.id);changed=true;
    if(r?.items&&same(u,g)){
     if(canonical(snapshot())===before)applied(r.items,u,canonical(r.items),r.revision);else needsPull=true;
    }
    if(r?.applied)window.dispatchEvent(new CustomEvent('cu-box-restored',{detail:{box:x.box,results:r.results}}));
   }finally{finish(g)}
  }
  if(changed||Date.now()-lastDrawFetch>30*60000||boxDraws(u.uid).length<(window.CUBoxData?.BOXES?.length||3)*5)await refreshDraws(u,g);
 }finally{boxSyncing=false;if(needsPull)schedule(0)}
}
function dropOffline(id){try{localStorage.setItem(BOX_OFFLINE,JSON.stringify(boxLedger().filter(x=>x.id!==id)))}catch(_){}}
async function refreshDraws(u,g){
 if(!sdk.api.boxDraws||Date.now()-lastDrawFetch<15000)return;
 lastDrawFetch=Date.now();
 try{
  const r=await sdk.api.boxDraws();
  if(same(u,g)&&Array.isArray(r?.draws))localStorage.setItem(BOX_DRAWS,JSON.stringify({uid:u.uid,at:Date.now(),draws:r.draws}));
 }catch(_){/* offline: keep the draws this device has */}
}
window.addEventListener('cu-cloud-status',e=>{if(e.detail?.kind==='saved')setTimeout(()=>{syncOfflineBoxes();flushRewardQueue()},300)});
window.addEventListener('cu-coin-gift',e=>{
 if(!document.body||!e.detail)return;
 const toast=document.createElement('div');toast.setAttribute('role','status');
 // 7.0: rewards can be coins only (club quests and podiums) or items of any kind, not only tables.
 const gi=e.detail.items||[],tables=gi.length&&gi.every(i=>String(i).startsWith('table:')),gn=e.detail.name||'Arena reward';
 toast.textContent=e.detail.reward?'🏆 '+(window.CardLocales?.t?.(gn)||gn)+': +'+e.detail.amount.toLocaleString()+' coins'+(gi.length?' and '+(tables?(gi.length===1?'a new table':gi.length+' new tables'):(gi.length===1?'a new item':gi.length+' new items')):''):'🪙 +'+e.detail.amount.toLocaleString()+' coins from '+(e.detail.name||'a party player');
 Object.assign(toast.style,{position:'fixed',top:'max(12px,env(safe-area-inset-top))',left:'50%',transform:'translateX(-50%)',maxWidth:'90vw',width:'max-content',padding:'14px 20px',border:'1px solid #eace84',borderRadius:'14px',background:'#243e30',color:'#ffe5a0',boxShadow:'0 8px 30px #0008',zIndex:99999,fontWeight:'800',pointerEvents:'none'});
 document.body.append(toast);setTimeout(()=>toast.remove(),5000);
});
// Gifts arrive through the change feed; this slow poll is only a fallback.
setInterval(()=>{if(document.visibilityState!=='hidden'&&Date.now()-lastGiftPoll>(listening?120000:30000))pollGifts()},10000);
setInterval(()=>{if(document.visibilityState!=='hidden'){syncOfflineBoxes();flushRewardQueue()}},15000);

// Leaving the page right after a purchase or a match: send the latest save
// with keepalive so the browser finishes the request after the page closes.
// A background check or save may still be running (working): send anyway. The
// write is compare-and-swap on the revision, so if both land only one wins and
// the other is refused; skipping here lost the last coins when a routine check
// happened to be in flight as the tab closed.
function flushOnLeave(){
 try{
  if(!ready||!user?.emailVerified||rewardBusy||!sdk)return;
  const m=meta();if(!m||m.uid!==user.uid||m.conflict||!Number.isSafeInteger(m.rev)||typeof m.base!=='string')return;
  const items=snapshot(),next=canonical(items);
  if(next===m.base)return;
  const u=user,done=r=>{if(user?.uid===u.uid&&canonical(snapshot())===next)record(u.uid,next,r.revision)},fail=()=>{needsPull=true};
  // keepalive bodies are limited to 64 KB: send the whole save when it fits,
  // otherwise only the keys that changed since the last acknowledged save.
  if(next.length<=60000){sending(u.uid,next);sdk.api.putSave(items,m.rev,{keepalive:true}).then(done,fail);return}
  const base=new Map(JSON.parse(m.base).map(x=>[x.k,x.v])),now=new Map(items.map(x=>[x.k,x.v]));
  const set=items.filter(x=>base.get(x.k)!==x.v),remove=[...base.keys()].filter(k=>!now.has(k));
  if(JSON.stringify(set).length+JSON.stringify(remove).length>60000)return;
  sending(u.uid,next);sdk.api.patchSave(set,remove,m.rev,{keepalive:true}).then(done,fail);
 }catch(_){}
}

const start=async()=>{
 try{
  if(!window.CARD_UNIVERSE_API?.url)throw Error('No Card Universe API configuration');
  const B=await import('./cu-backend.js?v=7121');
  // Never show the guest state before the saved sign-in has been restored.
  await B.auth.authStateReady();
  sdk={A:B.A,auth:B.auth,api:B.api,F:null,db:null};ready=true;
  B.A.onAuthStateChanged(B.auth,connectUser);publicPolicy();return sdk;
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
window.CUCloud={adminOffline,openBox,offlineLeft,syncOfflineBoxes,get connection(){return activeConnection},ensureConnection:()=>ensureConnection(true),get authReady(){return ready},get rewardPhase(){return rewardPhase},snapshot,valid,claimReward,adminOwnChange,recovery,giftLink,giftTarget,sendCoinGift,pollGifts,giftError,giftStatus,save:()=>tick(true),restore,refreshUser,signOut,isAdminClaims,get state(){return state},get user(){return user},check:()=>tick(false),_merge3:merge3};
setInterval(()=>{if(document.visibilityState!=='hidden'){lastCheck=Date.now();if(!ready){ensureConnection();return}if(!listening){needsPull=true;if(!unsub&&user?.emailVerified)listen(user,generation)}tick(false)}},10000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){lastCheck=Date.now();resume()}else{flushOnLeave();tick(false)}});
window.addEventListener('pagehide',flushOnLeave);
window.addEventListener('online',resume);window.addEventListener('offline',()=>{if(user?.emailVerified){needsPull=true;listening=false;emit('offline','Local progress is kept until internet returns.')}});
window.addEventListener('pageshow',resume);
window.addEventListener('storage',e=>{if(e.key===META||allowed(e.key)){if(e.key===META)needsPull=true;schedule()}});
// Save purchases, earned coins and other progress promptly.
window.addEventListener('cu-economy-change',()=>{if(!applying&&user?.emailVerified)schedule(200)});
})();
