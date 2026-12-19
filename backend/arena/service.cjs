'use strict';
const crypto=require('node:crypto'), E=require('./party-engine.js');
const GAMES=['durak-throw','durak-transfer','durak-combined','classic','eights','fish','nine','101','rummy'];
const MODES=['casual','ranked','tournament'];
const TURN=180000,QUEUE=120000,INVITE=600000,MAX_FRIENDS=50;
const path={p:u=>'onlinePlayers/'+u,c:c=>'onlineCodes/'+c,q:k=>'onlineQueues/'+k,m:id=>'onlineMatches/'+id,t:id=>'onlineTournaments/'+id,v:(u,id)=>'onlinePlayers/'+u+'/views/'+id,h:(u,id)=>'onlinePlayers/'+u+'/history/'+id,s:(s,u)=>'onlineSeasons/'+s+'/scores/'+u};
const season=now=>new Date(now).toISOString().slice(0,7);
const gameOk=g=>GAMES.includes(g)&&E.compatible(g,2);
const id=()=>crypto.randomUUID();
const codeFor=u=>crypto.createHash('sha256').update('cu-online:'+u).digest('hex').slice(0,12).toUpperCase();
const aliasFor=u=>'Player '+codeFor(u).slice(0,6);
// Opaque per-player tag for public lists and chat (join a waiting player, mute a sender).
// It is not the friend code, so it cannot be used to send friend requests.
const tagFor=u=>crypto.createHash('sha256').update('cu-public:'+u).digest('hex').slice(0,12);
const clone=x=>JSON.parse(JSON.stringify(x));
// Ranks have three divisions each (I is the lowest, III the highest); a ranked win is worth 25 points.
const LADDER=[[1800,'Diamond III'],[1700,'Diamond II'],[1600,'Diamond I'],[1530,'Platinum III'],[1465,'Platinum II'],[1400,'Platinum I'],[1350,'Gold III'],[1300,'Gold II'],[1250,'Gold I'],[1200,'Silver III'],[1150,'Silver II'],[1100,'Silver I'],[1070,'Bronze III'],[1035,'Bronze II'],[-Infinity,'Bronze I']];
const rank=n=>LADDER.find(([min])=>n>=min)[1];
// The player's own profile name, cleaned; the code-based alias is the fallback.
const cleanName=n=>typeof n==='string'?n.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g,'').replace(/\s+/g,' ').trim().slice(0,24):'';
const nameOf=(u,p)=>cleanName(p?.name)||aliasFor(u);
const fail=(message,code='failed-precondition')=>{let e=new Error(message);e.code=code;throw e};
function check(x,msg,code){if(!x)fail(msg,code)}
function score(u,now){return {alias:aliasFor(u),points:1000,played:0,wins:0,losses:0,draws:0,ranked:0,rankedWins:0,tournaments:0,season:season(now)}}
function player(u){return {alias:aliasFor(u),code:codeFor(u),active:null,queue:null,tournament:null,lastMatch:null,friends:[],requests:[],invites:[],badges:[],equipped:'',lifetime:{played:0,wins:0,losses:0,draws:0,tournaments:0},lastSocial:0}}
function key(mode,g){return mode+'_'+g}
function available(p){return !p.active&&!p.tournament&&!p.queue}
function label(u,p){return {code:codeFor(u),alias:nameOf(u,p)}}
function bounded(a,n){return a.slice(-n)}
function rewardBadges(s,ss){return [['first','First steps',s.played>=3],['winner','Season champion',s.wins>=5],['regular','Ten tables',s.played>=10],['rank','Ranked contender',s.ranked>=5],['cup','Cup champion',s.tournaments>=1]].map(([k,name,unlocked])=>({id:ss+':'+k,name,unlocked}))}
function privateView(m,u){let seat=m.players.indexOf(u);check(seat>=0,'Not your match.','permission-denied');let view=E.view(JSON.parse(m.state),seat);return {id:m.id,game:m.game,mode:m.mode,season:m.season,round:m.round,tournament:m.tournament||null,players:m.players.map((x,i)=>m.names?.[i]||aliasFor(x)),seat,deadline:m.deadline,finished:m.finished,view:JSON.stringify(view),updated:m.updated,result:m.result||null,stage:m.stage||null}}
function writeViews(tx,m){for(const u of m.players)tx.set(path.v(u,m.id),privateView(m,u));tx.set(path.m(m.id),m)}
async function ensure(tx,u){let p=await tx.get(path.p(u));if(p)return p;p=player(u);let c=await tx.get(path.c(p.code));check(!c||c.uid===u,'Unable to create player code. Contact support.');tx.set(path.c(p.code),{uid:u});tx.set(path.p(u),p);return p}
function touch(p,now){check(now-p.lastSocial>=650,'Please wait a moment.','resource-exhausted');p.lastSocial=now}
function clearExpired(p,now){if(p.queue&&p.queue.until<=now)p.queue=null;p.invites=p.invites.filter(x=>x.expires>now)}
async function newMatch(tx,players,game,mode,now,tournament=null,stage=null,round=1){
 const state=E.create(game,2,crypto.randomInt(0,4294967296));let m={id:id(),players,names:[],game,mode,season:season(now),tournament,stage,round,state:JSON.stringify(state),deadline:now+TURN,finished:false,updated:now,lastAction:0,lastSeat:-1,result:null};
 for(const u of players){let p=await ensure(tx,u);m.names.push(nameOf(u,p));p.queue=null;p.active=m.id;p.tournament=tournament;tx.set(path.p(u),p)}writeViews(tx,m);return m
}
async function finalize(tx,m,state,now){
 m.finished=true;m.deadline=0;m.updated=now;m.state=JSON.stringify(state);
 const winner=state.winners.length===1?state.winners[0]:null;
 m.result={winner,reason:state.reason||'Round complete'};
 const players=m.players;
 let rated=m.mode==='ranked';
 if(rated){
  const pair=crypto.createHash('sha256').update(JSON.stringify([...players].sort())).digest('hex');
  const day=new Date(now).toISOString().slice(0,10),key='onlineRankLimits/'+day+'_'+pair;
  const count=await tx.get(key)||{count:0};
  rated=count.count<3;
  if(rated)tx.set(key,{count:count.count+1});
  m.result.rated=rated;
 }
 m.result.points=[0,0];
 for(let i=0;i<players.length;i++){
  let u=players[i],p=await ensure(tx,u),s=await tx.get(path.s(m.season,u))||{...score(u,now),season:m.season};
  const outcome=winner===null?'draw':winner===i?'win':'loss';
  p.lifetime.played++;s.played++;if(outcome==='win'){p.lifetime.wins++;s.wins++}else if(outcome==='loss'){p.lifetime.losses++;s.losses++}else{p.lifetime.draws++;s.draws++}
  let delta=0;
  s.alias=nameOf(u,p);
  if(rated){s.ranked++;if(outcome==='win'){s.rankedWins++;delta=25}else if(outcome==='loss'){delta=-Math.min(15,s.points)}s.points+=delta}m.result.points[i]=delta;
  if(m.mode==='tournament'&&m.stage==='final'&&outcome==='win'){p.lifetime.tournaments++;s.tournaments++}
  for(const b of rewardBadges(s,m.season))if(b.unlocked&&!p.badges.includes(b.id))p.badges=bounded([...p.badges,b.id],100);
  if(p.active===m.id)p.active=null;p.lastMatch=m.id;
  tx.set(path.p(u),p);tx.set(path.s(m.season,u),s);if(rated)tx.set('onlineSeasons/'+m.season+'/ranked/'+u,s);
  tx.set(path.h(u,m.id),{id:m.id,game:m.game,mode:m.mode,season:m.season,outcome,opponent:m.names?.[1-i]||aliasFor(players[1-i]),points:delta,at:now,reason:m.result.reason,stage:m.stage||null});
 }
 writeViews(tx,m);
 if(m.mode!=='tournament')return;
 const t=await tx.get(path.t(m.tournament));
 check(t&&t.status==='playing','Tournament state is unavailable.');
 // A drawn cup game is replayed; no arbitrary winner is selected.
 if(winner===null){
  const next=await newMatch(tx,players,m.game,'tournament',now,t.id,m.stage,m.round+1);
  t.matches[m.stage]=next.id;tx.set(path.t(t.id),t);return;
 }
 const win=players[winner],lose=players[1-winner];
 let lp=await ensure(tx,lose);lp.tournament=null;tx.set(path.p(lose),lp);
 if(m.stage==='final'){
  let wp=await ensure(tx,win);wp.tournament=null;tx.set(path.p(win),wp);t.status='finished';t.winner=win;tx.set(path.t(t.id),t);return;
 }
 t.winners[m.stage]=win;
 if(t.winners.semi1&&t.winners.semi2){let f=await newMatch(tx,[t.winners.semi1,t.winners.semi2],m.game,'tournament',now,t.id,'final');t.matches.final=f.id}
 tx.set(path.t(t.id),t)
}
async function enterQueue(tx,u,p,d,now){
 check(MODES.includes(d.mode)&&gameOk(d.game),'Choose a supported game and mode.');
 check(d.host===undefined||typeof d.host==='string'&&/^[0-9a-f]{12}$/.test(d.host),'Invalid table.','invalid-argument');
 clearExpired(p,now);check(!p.active&&!p.tournament,'Finish your current online match first.');
 const k=key(d.mode,d.game);check(!p.queue||p.queue.key===k,'Cancel your other queue first.');
 let pool=await tx.get(path.q(k))||{wait:[]},fresh=[];
 // Only the oldest 8 are checked per request; later entries are kept, not dropped.
 const rest=pool.wait.slice(8).filter(row=>row.uid!==u&&row.until>now);
 for(const row of pool.wait.slice(0,8)){
  if(row.uid===u||row.until<=now)continue;let q=await tx.get(path.p(row.uid));if(q?.queue?.key===k&&q.queue.until>now&&!q.active&&!q.tournament)fresh.push(row)
 }
 const need=d.mode==='tournament'?4:2;
 // Joining a table from the current matches list seats that player first.
 if(d.host){let at=fresh.findIndex(x=>tagFor(x.uid)===d.host);check(at>=0,'That table has already started or closed. Pick another one.');fresh.unshift(...fresh.splice(at,1))}
 if(fresh.length>=need-1){
  let entries=fresh.splice(0,need-1),players=[...entries.map(x=>x.uid),u];
  p.queue=null;tx.set(path.p(u),p);tx.set(path.q(k),{wait:[...fresh,...rest]});
  if(d.mode==='tournament'){
   let t={id:id(),game:d.game,players,status:'playing',winners:{},matches:{},winner:null,created:now};
   let a=await newMatch(tx,players.slice(0,2),d.game,'tournament',now,t.id,'semi1'),b=await newMatch(tx,players.slice(2),d.game,'tournament',now,t.id,'semi2');
   t.matches={semi1:a.id,semi2:b.id};tx.set(path.t(t.id),t);return {matched:true,tournament:true}
  }
  await newMatch(tx,players,d.game,d.mode,now);return {matched:true}
 }
 // Heartbeat extends an already queued account without creating extra entries.
 if(p.queue&&p.queue.until-now>60000&&pool.wait.some(x=>x.uid===u))return {waiting:true,count:fresh.length+1,need};
 let until=now+QUEUE;p.queue={key:k,mode:d.mode,game:d.game,until};tx.set(path.p(u),p);
 tx.set(path.q(k),{wait:[...fresh,...rest,{uid:u,until}]});return {waiting:true,count:fresh.length+1+rest.length,need}
}
async function cancelQueue(tx,u,p){if(p.queue){const k=p.queue.key,pool=await tx.get(path.q(k));if(pool)tx.set(path.q(k),{wait:pool.wait.filter(x=>x.uid!==u)});p.queue=null;tx.set(path.p(u),p)}return {ok:true}}
async function social(tx,u,p,op,d,now){
 clearExpired(p,now);touch(p,now);
 if(op==='friendRequest'){
  check(typeof d.code==='string'&&/^[A-F0-9]{12}$/.test(d.code),'Enter a valid 12-character friend code.');
  let code=await tx.get(path.c(d.code));check(code&&code.uid!==u,'Friend code not found.');
  let target=await ensure(tx,code.uid);check(!target.friends.some(x=>x.uid===u),'Already friends.');
  check(target.requests.length<30,'That player has too many pending requests.');
  if(!target.requests.some(x=>x.uid===u))target.requests.push({uid:u,...label(u,p),at:now});
  tx.set(path.p(code.uid),target);tx.set(path.p(u),p);return {ok:true}
 }
 const target=typeof d.uid==='string'&&d.uid.length<129&&!d.uid.includes('/')?d.uid:null;check(target&&target!==u,'Invalid player.');
 if(op==='respondFriend'){
  check(p.requests.some(x=>x.uid===target),'Request is no longer available.');
  p.requests=p.requests.filter(x=>x.uid!==target);
  if(d.accept===true){let other=await ensure(tx,target);check(p.friends.length<MAX_FRIENDS&&other.friends.length<MAX_FRIENDS,'Friend list is full.');
   if(!p.friends.some(x=>x.uid===target))p.friends.push({uid:target,...label(target,other)});
   if(!other.friends.some(x=>x.uid===u))other.friends.push({uid:u,...label(u,p)});
   other.requests=other.requests.filter(x=>x.uid!==u);tx.set(path.p(target),other)
  }
 }else if(op==='removeFriend'){
  check(p.friends.some(x=>x.uid===target),'Not on your friend list.');let other=await ensure(tx,target);p.friends=p.friends.filter(x=>x.uid!==target);p.invites=p.invites.filter(x=>x.uid!==target);other.friends=other.friends.filter(x=>x.uid!==u);other.invites=other.invites.filter(x=>x.uid!==u);tx.set(path.p(target),other)
 }else if(op==='invite'){
  check(gameOk(d.game)&&available(p)&&p.friends.some(x=>x.uid===target),'Choose an available friend and a game.');let other=await ensure(tx,target);clearExpired(other,now);
  check(available(other)&&other.friends.some(x=>x.uid===u),'Your friend is currently busy.');
  check(!other.invites.some(x=>x.uid===u),'Invitation already sent.');check(other.invites.length<15,'Friend has too many invitations.');
  other.invites.push({uid:u,...label(u,p),game:d.game,expires:now+INVITE});tx.set(path.p(target),other)
 }else if(op==='respondInvite'){
  let inv=p.invites.find(x=>x.uid===target);check(inv,'Invitation expired.');
  p.invites=p.invites.filter(x=>x!==inv);if(d.accept===true){let other=await ensure(tx,target);clearExpired(other,now);
   check(available(p)&&available(other)&&other.friends.some(x=>x.uid===u)&&p.friends.some(x=>x.uid===target),'One of the players is busy.');
   tx.set(path.p(u),p);tx.set(path.p(target),other);await newMatch(tx,[target,u],inv.game,'friend',now);return {matched:true}
  }
 }else fail('Unknown social action.','invalid-argument');
 tx.set(path.p(u),p);return {ok:true}
}
// ---- Current matches: open tables to join and public tables to watch -------
const LIVE_STALE=10*60000;
function publicView(state){
 // A seat view with everything private taken out: no hand, legal moves, powers or partner hand.
 let v=E.view(state,0);for(const k of ['hand','legal','power','partner','seat','total'])delete v[k];return v
}
const tableNames=m=>m.players.map((x,i)=>m.names?.[i]||aliasFor(x));
function liveRow(m,u){let state=JSON.parse(m.state);return {id:m.id,game:m.game,mode:m.mode,stage:m.stage||null,players:tableNames(m),counts:state.h.map(h=>h.length),actor:state.actor,mine:m.players.includes(u),updated:m.updated}}
async function liveList(store,u,now){
 const queues=await store.queues(),open=[];let reads=0;
 for(const {id:k,data:pool} of queues){
  const [mode,...g]=k.split('_'),game=g.join('_');if(!MODES.includes(mode)||!gameOk(game))continue;
  let waiting=[],names={};
  for(const row of (pool?.wait||[]).slice(0,8)){
   if(row.until<=now||reads>=60)continue;reads++;
   let q=await store.read(path.p(row.uid));if(q?.queue?.key===k&&q.queue.until>now&&!q.active&&!q.tournament){waiting.push(row.uid);names[row.uid]=nameOf(row.uid,q)}
  }
  if(!waiting.length)continue;
  if(mode==='tournament')open.push({key:k,game,mode,need:4,have:waiting.length,players:waiting.map(w=>names[w]),host:null,mine:waiting.includes(u)});
  else for(const w of waiting)open.push({key:k,game,mode,need:2,have:1,players:[names[w]],host:tagFor(w),mine:w===u});
 }
 const live=(await store.liveMatches(40)).filter(m=>!m.finished&&m.mode!=='friend'&&m.deadline>now-LIVE_STALE).slice(0,30).map(m=>liveRow(m,u));
 return {open:open.slice(0,30),live,at:now}
}
async function spectate(store,u,id,now){
 check(typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id),'Invalid match.','invalid-argument');
 let m=await store.read(path.m(id));
 if(!m||(m.mode==='friend'&&!m.players.includes(u)))return null;
 let state=JSON.parse(m.state);
 return {id:m.id,game:m.game,mode:m.mode,season:m.season,stage:m.stage||null,round:m.round,players:tableNames(m),deadline:m.deadline,finished:m.finished,updated:m.updated,result:m.result||null,mine:m.players.includes(u),view:JSON.stringify(publicView(state)),at:now}
}
// May this player read and write the chat of `room` ('lobby' or a match id)?
async function chatAllowed(store,u,room){
 if(room==='lobby')return true;
 let m=await store.read(path.m(room));
 return !!m&&(m.mode!=='friend'||m.players.includes(u))
}
async function dispatch(store,u,op,d={},now=Date.now()){
 check(typeof u==='string'&&u.length>0&&u.length<=128&&!u.includes('/'),'Sign in first.','unauthenticated');
 check(d&&typeof d==='object'&&!Array.isArray(d),'Invalid request.','invalid-argument');
 if(op==='leaderboard'){
  const ss=season(now),p=await store.read(path.p(u));check(p,'Open Arena first.');
  let rows=d.friends===true?await Promise.all([u,...p.friends.map(x=>x.uid)].map(x=>store.read(path.s(ss,x)))):await store.top('onlineSeasons/'+ss+'/ranked',50);
  return {season:ss,rows:rows.filter(Boolean).filter(s=>s.ranked>0).sort((a,b)=>b.points-a.points||a.alias.localeCompare(b.alias)).slice(0,50).map(s=>({alias:s.alias,points:s.points,rank:rank(s.points),wins:s.rankedWins,played:s.ranked}))}
 }
 return store.transaction(async tx=>{
  let p=await ensure(tx,u);
  if(typeof d.name==='string'){const n=cleanName(d.name);if(n!==(p.name||'')){p.name=n;tx.set(path.p(u),p)}}
  if(op==='init'){let ss=season(now),s=await tx.get(path.s(ss,u));if(!s){s=score(u,now);tx.set(path.s(ss,u),s)}return {season:ss}}
  if(op==='queue')return enterQueue(tx,u,p,d,now);
  if(op==='cancel')return cancelQueue(tx,u,p);
  if(['friendRequest','respondFriend','removeFriend','invite','respondInvite'].includes(op))return social(tx,u,p,op,d,now);
  if(op==='equip'){check(d.badge===''||p.badges.includes(d.badge),'Badge is locked.');p.equipped=d.badge;tx.set(path.p(u),p);return {ok:true}}
  if(op==='advanceCup'){
   check(p.tournament&&!p.active,'You are not waiting for another semifinal.');let t=await tx.get(path.t(p.tournament));check(t&&t.players.includes(u)&&t.status==='playing','Tournament unavailable.');
   let stage=!t.winners.semi1?'semi1':'semi2';let m=await tx.get(path.m(t.matches[stage]));check(m&&!m.finished&&now>m.deadline,'The other semifinal is still running.');
   let state=JSON.parse(m.state),loser=state.actor;state.phase='end';state.actor=-1;state.winners=[1-loser];state.reason='Turn timed out';state.rev++;await finalize(tx,m,state,now);return {ok:true}
  }
  if(op==='tournament'){check(p.tournament,'No active tournament.');let t=await tx.get(path.t(p.tournament));check(t&&t.players.includes(u),'Not your tournament.');const names={};for(const x of t.players)names[x]=nameOf(x,await tx.get(path.p(x)));return {stage:t.matches.final?'Final':'Semi-finals',players:t.players.map(x=>names[x]),winners:Object.values(t.winners).map(x=>names[x]),status:t.status}}
  check(['move','forfeit','timeout'].includes(op),'Unknown request.','invalid-argument');
  check(typeof d.id==='string'&&/^[0-9a-f-]{36}$/.test(d.id),'Invalid match.','invalid-argument');
  let m=await tx.get(path.m(d.id));check(m&&m.players.includes(u),'Not your match.','permission-denied');
  if(m.finished)return {finished:true};
  check(p.active===m.id,'Match is not active.');
  let state=JSON.parse(m.state),seat=m.players.indexOf(u);
  if(op==='move'){
   check(now<=m.deadline,'Turn expired.');check(state.actor===seat,'Not your turn.');
   check(d.rev===state.rev,'The table changed. Wait for the latest cards.');
   check(m.lastSeat!==seat||now-m.lastAction>=180,'Slow down.','resource-exhausted');
   check(d.action&&JSON.stringify(d.action).length<=400,'Invalid move.','invalid-argument');
   check(E.apply(state,seat,d.action),'That move is not allowed.','invalid-argument');
   m.lastAction=now;m.lastSeat=seat;m.deadline=now+TURN
  }else{
   if(op==='timeout')check(now>m.deadline,'The turn timer is still running.');
   const losing=op==='forfeit'?seat:state.actor;
   state.phase='end';state.actor=-1;state.winners=[1-losing];state.reason=op==='forfeit'?'Player forfeited':'Turn timed out';state.rev++;
  }
  if(state.phase==='end')await finalize(tx,m,state,now);
  else{m.state=JSON.stringify(state);m.updated=now;writeViews(tx,m)}
  return {finished:m.finished}
 })
}
module.exports={dispatch,privateView,publicView,liveList,spectate,chatAllowed,aliasFor,nameOf,tagFor,rank,rewardBadges,season,GAMES,path,TURN};
