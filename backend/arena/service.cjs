'use strict';
const crypto=require('node:crypto'), E=require('./party-engine.js'), S=require('./social.cjs'), P=require('./predict.cjs');
// 7.3 monthly championships (championship.cjs): qualifier queue, results, spectator snapshots, busy finalists.
const champ=()=>require('./championship.cjs');
const GAMES=['durak-throw','durak-transfer','durak-combined','classic','eights','fish','nine','101','rummy'];
const MODES=['casual','ranked','tournament'];
const TURN=180000,QUEUE=120000,INVITE=600000,MAX_FRIENDS=50,MAX_BLOCKED=200,LINK_TTL=7*86400000,LINK_MISSES=20;
// Invite link codes: 6 characters without 0, 1, I and O, so they are easy to read out.
const LINK_CHARS='23456789ABCDEFGHJKLMNPQRSTUVWXYZ',LINK_RE=/^[2-9A-HJ-NP-Z]{6}$/,TAG_RE=/^[0-9a-f]{12}$/;
const path={p:u=>'onlinePlayers/'+u,c:c=>'onlineCodes/'+c,q:k=>'onlineQueues/'+k,m:id=>'onlineMatches/'+id,t:id=>'onlineTournaments/'+id,v:(u,id)=>'onlinePlayers/'+u+'/views/'+id,h:(u,id)=>'onlinePlayers/'+u+'/history/'+id,s:(s,u)=>'onlineSeasons/'+s+'/scores/'+u,g:t=>'onlineTags/'+t,l:c=>'onlineFriendLinks/'+c,r:c=>'onlineRooms/'+c};
const season=now=>new Date(now).toISOString().slice(0,7);
const gameOk=g=>GAMES.includes(g)&&E.compatible(g,2);
const id=()=>crypto.randomUUID();
const codeFor=u=>crypto.createHash('sha256').update('cu-online:'+u).digest('hex').slice(0,12).toUpperCase();
const aliasFor=u=>'Player '+codeFor(u).slice(0,6);
// Opaque per-player tag for public lists and chat (join a waiting player, mute a sender).
// It is not the friend code, so it cannot be used to send friend requests.
const tagFor=u=>crypto.createHash('sha256').update('cu-public:'+u).digest('hex').slice(0,12);
// Players found by name, in a chat or a conversation are addressed by this tag
// (onlineTags/{tag} -> uid). Adding them sends a request they must accept;
// only an invite link or its short code makes two players friends at once.
const linkCode=()=>Array.from(crypto.randomBytes(6),b=>LINK_CHARS[b&31]).join('');
const normCode=c=>typeof c==='string'?c.toUpperCase().replace(/[\s-]/g,''):'';
const clone=x=>JSON.parse(JSON.stringify(x));
// Ranks have three divisions each (I is the lowest, III the highest); a ranked win is worth 25 points.
const LADDER=[[1800,'Diamond III'],[1700,'Diamond II'],[1600,'Diamond I'],[1530,'Platinum III'],[1465,'Platinum II'],[1400,'Platinum I'],[1350,'Gold III'],[1300,'Gold II'],[1250,'Gold I'],[1200,'Silver III'],[1150,'Silver II'],[1100,'Silver I'],[1070,'Bronze III'],[1035,'Bronze II'],[-Infinity,'Bronze I']];
const rank=n=>LADDER.find(([min])=>n>=min)[1];
// The player's own profile name, cleaned; the code-based alias is the fallback.
// 7.6: a leading shield (the administrator mark in chat) is removed from players' names.
const cleanName=n=>typeof n==='string'?n.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g,'').replace(/\s+/g,' ').trim().replace(/^(?:\u{1F6E1}\uFE0F?\s*)+/u,'').slice(0,24):'';
const nameOf=(u,p)=>cleanName(p?.name)||aliasFor(u);
// 7.4: the season-pass title and banner a player shows (ids like 's3-2'; the client sends only what it owns).
// 7.6: 'x50' is the administrators' own collection (admin-items.js): only an administrator can show it.
const ADMIN_SET='x50';
const cleanLook=(x,admin=false)=>{if(!x||typeof x!=='object'||Array.isArray(x))return null;const o={};if(typeof x.title==='string'&&/^(?:s\d{1,4}|x\d{1,3})-[1-4]$/.test(x.title))o.title=x.title;if(typeof x.banner==='string'&&/^(?:s\d{1,4}|x\d{1,3})-[123]$/.test(x.banner))o.banner=x.banner;if(!admin){if(o.title?.startsWith(ADMIN_SET+'-'))delete o.title;if(o.banner?.startsWith(ADMIN_SET+'-'))delete o.banner}return o.title||o.banner?o:null};
const fail=(message,code='failed-precondition')=>{let e=new Error(message);e.code=code;throw e};
function check(x,msg,code){if(!x)fail(msg,code)}
// Phone notifications (src/push.js): queued with the change that causes them; the in-memory test store has none.
// Delays give a player who has the app open time to see it there first; src/push.js checks it still matters.
function notify(tx,u,topic,key,data,delay=0,pause=0){if(typeof tx.notify==='function')tx.notify(u,topic,key,data,delay,pause)}
function score(u,now){return {alias:aliasFor(u),points:1000,played:0,wins:0,losses:0,draws:0,ranked:0,rankedWins:0,tournaments:0,season:season(now)}}
function player(u){return {alias:aliasFor(u),code:codeFor(u),active:null,queue:null,tournament:null,room:null,weekend:null,games:{},lastMatch:null,friends:[],requests:[],invites:[],blocked:[],dm:'everyone',badges:[],equipped:'',lifetime:{played:0,wins:0,losses:0,draws:0,tournaments:0},lastSocial:0}}
function key(mode,g){return mode+'_'+g}
function available(p){return !p.active&&!p.tournament&&!p.queue&&!p.room&&!p.weekend}
function label(u,p){return {code:codeFor(u),alias:nameOf(u,p),tag:tagFor(u),...(p?.look?{look:p.look}:{}),...(p?.admin?{admin:true}:{})}}
// 7.6 administrators: every player at a table sees who is an administrator (m.admins), and an administrator's own
// view of a casual, ranked or private-table match also holds every hand (adminSees). Cups, weekend tournaments and
// championships never show other hands.
const adminSees=m=>!m.champ&&!m.tournament&&!m.weekend&&['casual','ranked','friend'].includes(m.mode);
// 7.6.3: seeing every hand is a switch the administrator turns on before a match (op 'adminSees', p.adminSees).
// It is fixed for the whole match when the match starts (m.sees). With it off, the administrator sees no other
// hand and the other players see only the plain Admin badge. Matches started before 7.6.3 have no m.sees and
// keep how they started (an administrator there sees every hand, and the players were told).
const seesAt=(m,i)=>!!m.admins?.[i]&&(Array.isArray(m.sees)?!!m.sees[i]:true)&&adminSees(m);
const seesList=m=>m.players.map((_,i)=>seesAt(m,i));
const allHands=state=>Array.isArray(state.h)?state.h.map(h=>Array.isArray(h)?h:[]):null;
const blockedBy=(p,u)=>(p?.blocked||[]).some(x=>x.uid===u);
function bounded(a,n){return a.slice(-n)}
// Every seat except `seat`: who wins when one player forfeits or runs out of time.
const others=(m,seat)=>m.players.map((_,i)=>i).filter(i=>i!==seat);
function rewardBadges(s,ss){return [['first','First steps',s.played>=3],['winner','Season champion',s.wins>=5],['regular','Ten tables',s.played>=10],['rank','Ranked contender',s.ranked>=5],['cup','Cup champion',s.tournaments>=1]].map(([k,name,unlocked])=>({id:ss+':'+k,name,unlocked}))}
function privateView(m,u){let seat=m.players.indexOf(u);check(seat>=0,'Not your match.','permission-denied');let state=JSON.parse(m.state),view=E.view(state,seat),admins=(m.admins||[]).some(Boolean)?m.players.map((_,i)=>!!m.admins[i]):null;return {...(admins?{admins}:{}),...(admins?{sees:seesList(m)}:{}),...(seesAt(m,seat)?{hands:JSON.stringify(allHands(state))}:{}),...(admins&&(m.moved||[]).includes(seat)?{moved:true}:{}),id:m.id,game:m.game,mode:m.mode,season:m.season,round:m.round,tournament:m.tournament||null,weekend:m.weekend||null,players:m.players.map((x,i)=>m.names?.[i]||aliasFor(x)),tags:m.players.map(tagFor),looks:m.players.map((x,i)=>m.looks?.[i]||null),seat,deadline:m.deadline,finished:m.finished,view:JSON.stringify(view),updated:m.updated,result:m.result||null,stage:m.stage||null,rematch:S.rematchView(m,seat)}}
function writeViews(tx,m){if(m.champ)champ().snapshot(m);for(const u of m.players)tx.set(path.v(u,m.id),privateView(m,u));tx.set(path.m(m.id),m)}
async function ensure(tx,u){let p=await tx.get(path.p(u));if(p)return p;p=player(u);let c=await tx.get(path.c(p.code));check(!c||c.uid===u,'Unable to create player code. Contact support.');tx.set(path.c(p.code),{uid:u});tx.set(path.p(u),p);return p}
function touch(p,now){check(now-p.lastSocial>=650,'Please wait a moment.','resource-exhausted');p.lastSocial=now}
function clearExpired(p,now){if(p.queue&&p.queue.until<=now)p.queue=null;p.invites=p.invites.filter(x=>x.expires>now)}
async function newMatch(tx,players,game,mode,now,tournament=null,stage=null,round=1,weekend=null){
 const seed=crypto.randomInt(0,4294967296),state=E.create(game,players.length,seed);let m={id:id(),players,names:[],game,mode,season:season(now),tournament,stage,round,weekend,state:JSON.stringify(state),deadline:now+TURN,finished:false,updated:now,lastAction:0,lastSeat:-1,result:null};S.begin(m,seed);// 7.3 replays: the seed stays in the server-only match document
 m.looks=[];m.admins=[];m.sees=[];for(const u of players){let p=await ensure(tx,u);m.names.push(nameOf(u,p));m.looks.push(p.look||null);m.admins.push(!!p.admin);m.sees.push(!!p.admin&&!!p.adminSees);p.queue=null;p.active=m.id;if(!weekend)p.tournament=tournament;tx.set(path.p(u),p)}writeViews(tx,m);return m
}
async function finalize(tx,m,state,now){
 m.finished=true;m.deadline=0;m.updated=now;m.state=JSON.stringify(state);
 const winners=Array.isArray(state.winners)?state.winners:[],winner=winners.length===1?winners[0]:null;
 m.result={winner,winners,reason:state.reason||'Round complete'};
 const players=m.players;
 let rated=m.mode==='ranked'&&!m.freeLeave;
 if(m.freeLeave)m.result.free=true;
 if(rated){
  const pair=crypto.createHash('sha256').update(JSON.stringify([...players].sort())).digest('hex');
  const day=new Date(now).toISOString().slice(0,10),key='onlineRankLimits/'+day+'_'+pair;
  const count=await tx.get(key)||{count:0};
  rated=count.count<3;
  if(rated)tx.set(key,{count:count.count+1});
  m.result.rated=rated;
 }
 m.result.points=players.map(()=>0);
 for(let i=0;i<players.length;i++){
  let u=players[i],p=await ensure(tx,u),s=await tx.get(path.s(m.season,u))||{...score(u,now),season:m.season};
  // One winner: everyone else lost. Shared first place counts as a draw for
  // those players; nobody (or everybody) winning is a draw for all.
  const outcome=winner!==null?(winner===i?'win':'loss'):!winners.length||winners.length===players.length||winners.includes(i)?'draw':'loss';
  p.lifetime.played++;s.played++;if(outcome==='win'){p.lifetime.wins++;s.wins++}else if(outcome==='loss'){p.lifetime.losses++;s.losses++}else{p.lifetime.draws++;s.draws++}
  let delta=0;
  s.alias=nameOf(u,p);s.tag=tagFor(u);
  // Per-game record for player profiles: played and won.
  p.games=p.games&&typeof p.games==='object'?p.games:{};const g=p.games[m.game]||{p:0,w:0};g.p++;if(outcome==='win')g.w++;p.games[m.game]=g;
  if(rated){s.ranked++;if(outcome==='win'){s.rankedWins++;delta=25}else if(outcome==='loss'){delta=-Math.min(15,s.points)}s.points+=delta}m.result.points[i]=delta;
  if(m.mode==='tournament'&&m.stage==='final'&&outcome==='win'){p.lifetime.tournaments++;s.tournaments++}
  for(const b of rewardBadges(s,m.season))if(b.unlocked&&!p.badges.includes(b.id))p.badges=bounded([...p.badges,b.id],100);
  if(p.active===m.id)p.active=null;p.lastMatch=m.id;
  tx.set(path.p(u),p);tx.set(path.s(m.season,u),s);if(rated)tx.set('onlineSeasons/'+m.season+'/ranked/'+u,s);
  tx.set(path.h(u,m.id),{id:m.id,game:m.game,mode:m.mode,season:m.season,outcome,opponent:players.map((x,j)=>j===i?null:m.names?.[j]||aliasFor(x)).filter(Boolean).join(', '),points:delta,at:now,reason:m.result.reason,stage:m.stage||null,vs:players.filter((x,j)=>j!==i).map(tagFor)});
  // 7.0: a finished Arena match counts for the player's club quests (not friend matches). Credited after the
  // match transaction commits (dispatch → creditClubs), so a club problem can never stop a match from finishing.
  if(m.mode!=='friend')(tx.clubCredits||(tx.clubCredits=[])).push([u,m.game,outcome==='win',m.id]);
 }
 S.record(tx,m,state,now,tagFor);// 7.3: each player's replay, written once the match is over
 await P.settle(tx,m,now);// predict and win: right picks are paid once the match is over
 writeViews(tx,m);
 if(m.champ){await champ().result(tx,m,winner===null?null:players[winner],now);return}
 if(m.weekend){await weekendResult(tx,m,winner===null?null:players[winner],now);return}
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
 if(d.mode==='champ')return champ().queue(tx,u,p,d,now);
 check(MODES.includes(d.mode)&&gameOk(d.game),'Choose a supported game and mode.');
 check(d.host===undefined||typeof d.host==='string'&&/^[0-9a-f]{12}$/.test(d.host),'Invalid table.','invalid-argument');
 clearExpired(p,now);check(!p.active&&!p.tournament&&!p.weekend,'Finish your current online match first.');check(!p.room,'Leave your private table first.');weekendSoon(p,now);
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
// Make u and t friends (both sides), clearing requests between them.
function befriend(tx,u,p,t,other){
 check(p.friends.length<MAX_FRIENDS&&other.friends.length<MAX_FRIENDS,'Friend list is full.');
 if(!p.friends.some(x=>x.uid===t))p.friends.push({uid:t,...label(t,other)});
 if(!other.friends.some(x=>x.uid===u))other.friends.push({uid:u,...label(u,p)});
 p.requests=p.requests.filter(x=>x.uid!==t);other.requests=other.requests.filter(x=>x.uid!==u);
 tx.set(path.p(t),other);tx.set(path.p(u),p)
}
async function resolveTag(tx,p,tag){
 check(typeof tag==='string'&&TAG_RE.test(tag),'Player not found.','invalid-argument');
 let known=[...p.friends,...p.requests].find(x=>(x.tag||tagFor(x.uid))===tag);if(known)return known.uid;
 let r=await tx.get(path.g(tag));check(r&&typeof r.uid==='string','Player not found.');return r.uid
}
// Look up an invite link code. Wrong codes are counted (20 an hour) so codes
// cannot be guessed; the count is saved, so a miss is returned, not thrown.
async function openLink(tx,u,p,raw,now){
 const code=normCode(raw);check(LINK_RE.test(code),'Enter the 6-character invite code.','invalid-argument');
 if(!p.misses||p.misses.until<=now)p.misses={n:0,until:now+3600000};
 check(p.misses.n<LINK_MISSES,'Too many wrong codes. Try again in an hour.','resource-exhausted');
 let link=await tx.get(path.l(code));if(link&&link.expires>now&&typeof link.uid==='string')return link;
 p.misses.n++;return null
}
// The player's own invite link: the same one until it expires or is renewed.
async function friendLink(tx,u,p,d,now){
 if(p.link&&p.link.expires>now&&d.renew!==true)return {code:p.link.code,expires:p.link.expires};
 if(d.renew===true)touch(p,now);
 if(p.link)tx.set(path.l(p.link.code),{uid:u,expires:0});
 let code=null;for(let i=0;i<6&&!code;i++){let c=linkCode(),x=await tx.get(path.l(c));if(!x||x.expires<=now)code=c}
 check(code,'Could not make a link. Try again.');
 p.link={code,expires:now+LINK_TTL};tx.set(path.l(code),{uid:u,expires:p.link.expires});tx.set(path.p(u),p);return {...p.link}
}
async function social(tx,u,p,op,d,now){
 // Opening an invite link is limited by its wrong-code count instead, and the
 // messages setting only changes this player's own document.
 clearExpired(p,now);if(op!=='friendLinkInfo'&&op!=='dmSetting')touch(p,now);
 if(op==='friendRequest'){
  let to;
  if(typeof d.tag==='string')to=await resolveTag(tx,p,d.tag);
  else{check(typeof d.code==='string'&&/^[A-F0-9]{12}$/.test(d.code),'Enter a valid 12-character friend code.');
   let code=await tx.get(path.c(d.code));check(code&&code.uid!==u,'Friend code not found.');to=code.uid}
  check(to!==u,'That’s you.');check(!blockedBy(p,to),'Unblock this player first.');
  let target=await ensure(tx,to);check(!target.friends.some(x=>x.uid===u),'Already friends.');
  // They already asked to be friends: this answers their request.
  if(p.requests.some(x=>x.uid===to)){befriend(tx,u,p,to,target);notify(tx,to,'friends','ok:'+u,{t:'friendAccepted',from:u,name:nameOf(u,p)});return {ok:true,friends:true}}
  // A player who blocked you never sees your requests; you are not told.
  if(!blockedBy(target,u)){
   check(target.requests.length<30,'That player has too many pending requests.');
   if(!target.requests.some(x=>x.uid===u)){target.requests.push({uid:u,...label(u,p),at:now});notify(tx,to,'friends','req:'+u,{t:'friendRequest',from:u,name:nameOf(u,p)},15,3600)}
   tx.set(path.p(to),target)}
  tx.set(path.p(u),p);return {ok:true}
 }
 if(op==='friendLinkInfo'||op==='acceptFriendLink'){
  const link=await openLink(tx,u,p,d.code,now);tx.set(path.p(u),p);
  if(!link)return {missing:true};
  let owner=await ensure(tx,link.uid),friend=p.friends.some(x=>x.uid===link.uid);
  const info={name:nameOf(link.uid,owner),tag:tagFor(link.uid),self:link.uid===u,friend};
  if(op==='friendLinkInfo'||info.self||friend)return info;
  check(!blockedBy(owner,u),'This invite link no longer works.');
  p.blocked=(p.blocked||[]).filter(x=>x.uid!==link.uid);
  befriend(tx,u,p,link.uid,owner);notify(tx,link.uid,'friends','ok:'+u,{t:'friendAccepted',from:u,name:nameOf(u,p)});return {...info,friend:true,added:true}
 }
 if(op==='block'||op==='unblock'){
  p.blocked=p.blocked||[];
  const listed=typeof d.tag==='string'?p.blocked.find(x=>x.tag===d.tag):null;
  const to=listed?listed.uid:await resolveTag(tx,p,d.tag);check(to!==u,'That’s you.');
  p.blocked=p.blocked.filter(x=>x.uid!==to);
  if(op==='block'){
   let other=await ensure(tx,to);check(p.blocked.length<MAX_BLOCKED,'Your block list is full.');
   p.blocked.push({uid:to,tag:tagFor(to),alias:nameOf(to,other),at:now});
   for(const [a,b] of [[p,to],[other,u]]){a.friends=a.friends.filter(x=>x.uid!==b);a.requests=a.requests.filter(x=>x.uid!==b);a.invites=a.invites.filter(x=>x.uid!==b)}
   tx.set(path.p(to),other)}
  tx.set(path.p(u),p);return {ok:true}
 }
 if(op==='dmSetting'){check(d.who==='everyone'||d.who==='friends','Choose who can message you.','invalid-argument');p.dm=d.who;tx.set(path.p(u),p);return {ok:true}}
 const target=typeof d.uid==='string'&&d.uid.length<129&&!d.uid.includes('/')?d.uid:null;check(target&&target!==u,'Invalid player.');
 if(op==='respondFriend'){
  check(p.requests.some(x=>x.uid===target),'Request is no longer available.');
  p.requests=p.requests.filter(x=>x.uid!==target);
  if(d.accept===true){let other=await ensure(tx,target);befriend(tx,u,p,target,other);notify(tx,target,'friends','ok:'+u,{t:'friendAccepted',from:u,name:nameOf(u,p)})}
 }else if(op==='removeFriend'){
  check(p.friends.some(x=>x.uid===target),'Not on your friend list.');let other=await ensure(tx,target);p.friends=p.friends.filter(x=>x.uid!==target);p.invites=p.invites.filter(x=>x.uid!==target);other.friends=other.friends.filter(x=>x.uid!==u);other.invites=other.invites.filter(x=>x.uid!==u);tx.set(path.p(target),other)
 }else if(op==='invite'){
  check(gameOk(d.game)&&available(p)&&p.friends.some(x=>x.uid===target),'Choose an available friend and a game.');let other=await ensure(tx,target);clearExpired(other,now);
  check(available(other)&&other.friends.some(x=>x.uid===u),'Your friend is currently busy.');
  check(!other.invites.some(x=>x.uid===u),'Invitation already sent.');check(other.invites.length<15,'Friend has too many invitations.');
  other.invites.push({uid:u,...label(u,p),game:d.game,expires:now+INVITE});tx.set(path.p(target),other);
  notify(tx,target,'challenges','inv:'+u,{t:'invite',from:u,name:nameOf(u,p),game:d.game},5,60)
 }else if(op==='respondInvite'){
  let inv=p.invites.find(x=>x.uid===target);check(inv,'Invitation expired.');
  p.invites=p.invites.filter(x=>x!==inv);
  // An invitation to a private table seats the player there; the host starts the game.
  if(inv.room){if(d.accept===true)return joinRoom(tx,u,p,inv.room,now);tx.set(path.p(u),p);return {ok:true}}
  if(d.accept===true){weekendSoon(p,now);let other=await ensure(tx,target);clearExpired(other,now);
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
function liveRow(m,u){let state=JSON.parse(m.state);return {id:m.id,game:m.game,mode:m.mode,stage:m.stage||null,players:tableNames(m),...((m.admins||[]).some(Boolean)?{admins:m.players.map((_,i)=>!!m.admins[i]),sees:seesList(m)}:{}),counts:state.h.map(h=>h.length),actor:state.actor,mine:m.players.includes(u),updated:m.updated,...(P.open(m)?{predict:true}:{})}}
async function liveList(store,u,now){
 const queues=await store.queues(),open=[];let reads=0;
 for(const {id:k,data:pool} of queues){
  const [mode,...g]=k.split('_'),game=g.join('_');if(!MODES.includes(mode)||!gameOk(game))continue;
  let waiting=[],names={},admins={},sees={};
  for(const row of (pool?.wait||[]).slice(0,8)){
   if(row.until<=now||reads>=60)continue;reads++;
   let q=await store.read(path.p(row.uid));if(q?.queue?.key===k&&q.queue.until>now&&!q.active&&!q.tournament){waiting.push(row.uid);names[row.uid]=nameOf(row.uid,q);if(q.admin)admins[row.uid]=true;if(q.admin&&q.adminSees)sees[row.uid]=true}
  }
  if(!waiting.length)continue;
  if(mode==='tournament')open.push({key:k,game,mode,need:4,have:waiting.length,players:waiting.map(w=>names[w]),admins:waiting.map(w=>!!admins[w]),sees:waiting.map(w=>!!sees[w]),host:null,mine:waiting.includes(u)});
  else for(const w of waiting)open.push({key:k,game,mode,need:2,have:1,players:[names[w]],admins:[!!admins[w]],sees:[!!sees[w]],host:tagFor(w),mine:w===u});
 }
 const live=(await store.liveMatches(40)).filter(m=>!m.finished&&m.mode!=='friend'&&m.deadline>now-LIVE_STALE).slice(0,30).map(m=>m.champ?champ().liveRow(m,u,now):liveRow(m,u));
 return {open:open.slice(0,30),live,at:now}
}
// 7.6: an administrator who is not playing at the table watches it with every hand shown (opts.admin), except
// championship matches. Players at the table see in their match view that an administrator is watching.
async function spectate(store,u,id,now,opts={}){
 check(typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id),'Invalid match.','invalid-argument');
 let m=await store.read(path.m(id));
 if(!m||(m.mode==='friend'&&!m.players.includes(u)))return null;
 if(m.champ)return champ().spectate(m,u,now);
 let state=JSON.parse(m.state);
 // 7.6.3: only with the administrator's switch on (p.adminSees); with it off they watch like everyone else.
 const mine=m.players.includes(u),seeAll=!!opts.admin&&!mine&&!!(await store.read(path.p(u)))?.adminSees;
 if(seeAll&&!m.finished&&opts.watched)await opts.watched(m);
 // Predict and win: whether picks are still open and how many picked each player (never who).
 const pd=P.MODES.includes(m.mode)&&!m.champ?await store.read(P.path.match(m.id)):null,predict=P.MODES.includes(m.mode)&&!m.champ?{open:P.open(m)&&!mine,crowd:P.crowd(pd,m.players.length),closesAfter:P.PREDICT_MOVES}:null;
 return {...(predict?{predict}:{}),id:m.id,game:m.game,mode:m.mode,season:m.season,stage:m.stage||null,round:m.round,players:tableNames(m),...((m.admins||[]).some(Boolean)?{admins:m.players.map((_,i)=>!!m.admins[i]),sees:seesList(m)}:{}),deadline:m.deadline,finished:m.finished,updated:m.updated,result:m.result||null,mine,view:JSON.stringify(publicView(state)),...(seeAll?{hands:JSON.stringify(allHands(state)),admin:true}:{}),at:now}
}
// May this player read and write the chat of `room` ('lobby' or a match id)?
async function chatAllowed(store,u,room){
 if(room==='lobby')return true;
 let m=await store.read(path.m(room));
 // 7.3: spectators can't read or write the chat of a running championship match.
 return !!m&&(m.mode!=='friend'||m.players.includes(u))&&(!m.champ||m.finished||m.players.includes(u))
}
// ---- Finding players and private messages ---------------------------------
// Who is behind `tag`, as seen by player u: name, friendship, and whether u
// may message them (not blocked either way, and they accept messages from
// everyone or u is their friend). A block is never revealed as such.
async function messagePeer(store,u,tag){
 check(typeof tag==='string'&&TAG_RE.test(tag),'Player not found.','invalid-argument');
 let me=await store.read(path.p(u));check(me,'Open Arena first.');
 let to=[...me.friends,...me.requests,...(me.blocked||[])].find(x=>(x.tag||tagFor(x.uid))===tag)?.uid||(await store.read(path.g(tag)))?.uid;
 check(typeof to==='string','Player not found.');check(to!==u,'That’s you.');
 let other=await store.read(path.p(to));check(other,'Player not found.');
 const friend=me.friends.some(x=>x.uid===to)&&other.friends.some(x=>x.uid===u),mine=blockedBy(me,to),open=!blockedBy(other,u)&&(friend||other.dm!=='friends');
 return {uid:to,tag,name:nameOf(to,other),friend,blocked:mine,requested:other.requests.some(x=>x.uid===u)&&!blockedBy(other,u),asked:me.requests.some(x=>x.uid===to),canSend:!mine&&open,
  reason:mine?'You blocked this player. Unblock them to send messages.':open?'':'This player only gets messages from friends. Send a friend request first.'}
}
async function findPlayers(store,u,q){
 const query=cleanName(q).toLowerCase();check(query.length>=2,'Type at least 2 letters of a name.','invalid-argument');
 let me=await store.read(path.p(u));check(me,'Open Arena first.');
 const rows=(await store.searchPlayers(query,25)).filter(r=>r.uid!==u).slice(0,20);
 return {rows:rows.map(r=>{const o=r.data||{},friend=me.friends.some(x=>x.uid===r.uid),theyBlocked=blockedBy(o,u);
  return {tag:tagFor(r.uid),name:nameOf(r.uid,o),friend,blocked:blockedBy(me,r.uid),requested:!theyBlocked&&(o.requests||[]).some(x=>x.uid===u),asked:me.requests.some(x=>x.uid===r.uid),dm:!theyBlocked&&(friend||o.dm!=='friends')}})}
}

// ---- Private tables for friends --------------------------------------------
// The host opens a table for 2 to 4 players and picks the game. Friends are
// invited from Friends or Messages, or join with the table's code or link.
// When everyone is seated the host starts a private (friend) match: it is
// never listed in Live, cannot be watched and changes no rank points.
const ROOM_TTL=60*60000,ROOM_SEATS=[2,3,4];
function roomSummary(room,u){return {code:room.code,game:room.game,seats:room.seats,host:room.host===u,hostName:room.names[room.host]||'',players:room.players.map(x=>({name:room.names[x]||aliasFor(x),tag:tagFor(x),host:x===room.host,me:x===u,...(room.admins?.[x]?{admin:true}:{})})),expires:room.expires}}
async function syncRoom(tx,room){for(const x of room.players){let q=await ensure(tx,x);q.room=room.code;q.roomView=roomSummary(room,x);tx.set(path.p(x),q)}tx.set(path.r(room.code),room)}
async function roomOf(tx,u,p,now){
 if(!p.room)return null;let room=await tx.get(path.r(p.room));
 if(!room||room.status!=='open'||room.expires<=now||!room.players.includes(u)){p.room=null;p.roomView=null;tx.set(path.p(u),p);return null}
 return room
}
async function createRoom(tx,u,p,d,now){
 check(gameOk(d.game),'Choose a game for your table.','invalid-argument');
 const seats=ROOM_SEATS.includes(d.seats)?d.seats:2;
 clearExpired(p,now);check(available(p),p.room?'You already have a private table open.':'Finish your current online match or search first.');weekendSoon(p,now);
 let code=null;for(let i=0;i<8&&!code;i++){let c=linkCode(),x=await tx.get(path.r(c));if(!x||x.status!=='open'||x.expires<=now)code=c}
 check(code,'Could not open a table. Try again.');
 const room={code,host:u,game:d.game,seats,players:[u],names:{[u]:nameOf(u,p)},...(p.admin?{admins:{[u]:true}}:{}),created:now,expires:now+ROOM_TTL,status:'open',match:null};
 p.room=code;tx.set(path.p(u),p);await syncRoom(tx,room);return {code,room:roomSummary(room,u)}
}
async function joinRoom(tx,u,p,raw,now){
 const code=normCode(raw);check(LINK_RE.test(code),'Enter the 6-character table code.','invalid-argument');
 if(!p.misses||p.misses.until<=now)p.misses={n:0,until:now+3600000};
 check(p.misses.n<LINK_MISSES,'Too many wrong codes. Try again in an hour.','resource-exhausted');
 let room=await tx.get(path.r(code));
 if(!room||room.status!=='open'||room.expires<=now){p.misses.n++;tx.set(path.p(u),p);return {missing:true}}
 if(room.players.includes(u))return {ok:true,code,room:roomSummary(room,u)};
 let host=await ensure(tx,room.host);check(!blockedBy(host,u)&&!blockedBy(p,room.host),'This table is private.');
 clearExpired(p,now);check(available(p),p.room?'Leave your other table first.':'Finish your current online match or search first.');weekendSoon(p,now);
 check(room.players.length<room.seats,'This table is full.');
 room.players.push(u);room.names[u]=nameOf(u,p);if(p.admin)room.admins={...(room.admins||{}),[u]:true};room.expires=now+ROOM_TTL;
 p.invites=p.invites.filter(x=>x.room!==code);p.room=code;tx.set(path.p(u),p);await syncRoom(tx,room);return {ok:true,code,room:roomSummary(room,u)}
}
async function closeRoom(tx,room,status='closed'){
 room.status=status;tx.set(path.r(room.code),room);
 for(const x of room.players){let q=await ensure(tx,x);if(q.room===room.code){q.room=null;q.roomView=null;tx.set(path.p(x),q)}}
}
async function roomOp(tx,u,p,op,d,now){
 if(op==='roomCreate')return createRoom(tx,u,p,d,now);
 if(op==='roomJoin')return joinRoom(tx,u,p,d.code,now);
 const room=await roomOf(tx,u,p,now);check(room,'Your private table has closed.');
 const isHost=room.host===u;
 if(op==='roomLeave'){
  room.players=room.players.filter(x=>x!==u);p.room=null;p.roomView=null;tx.set(path.p(u),p);
  if(!room.players.length){await closeRoom(tx,room);return {ok:true}}
  // The longest-seated player takes over as host.
  if(isHost)room.host=room.players[0];await syncRoom(tx,room);return {ok:true}
 }
 if(op==='roomSettings'){
  check(isHost,'Only the host can change the table.','permission-denied');
  if(d.game!==undefined){check(gameOk(d.game),'Choose a supported game.','invalid-argument');room.game=d.game}
  if(d.seats!==undefined){check(ROOM_SEATS.includes(d.seats),'Choose 2, 3 or 4 seats.','invalid-argument');check(d.seats>=room.players.length,'Ask a player to leave before removing their seat.');room.seats=d.seats}
  room.expires=now+ROOM_TTL;await syncRoom(tx,room);return {ok:true}
 }
 if(op==='roomInvite'){
  touch(p,now);tx.set(path.p(u),p);
  let to=null;if(typeof d.tag==='string')to=await resolveTag(tx,p,d.tag);else if(typeof d.uid==='string')to=d.uid;
  check(to&&to!==u&&p.friends.some(x=>x.uid===to),'Invite a friend to your table.');
  let other=await ensure(tx,to);check(other.friends.some(x=>x.uid===u),'Invite a friend to your table.');
  check(!room.players.includes(to),'Already at your table.');check(room.players.length<room.seats,'Your table is full. Add a seat first.');
  clearExpired(other,now);other.invites=other.invites.filter(x=>x.uid!==u);check(other.invites.length<15,'Your friend has too many invitations.');
  other.invites.push({uid:u,...label(u,p),game:room.game,room:room.code,seats:room.seats,expires:room.expires});tx.set(path.p(to),other);
  notify(tx,to,'challenges','inv:'+u,{t:'room',from:u,name:nameOf(u,p),game:room.game,room:room.code},5,60);
  room.expires=now+ROOM_TTL;await syncRoom(tx,room);return {ok:true}
 }
 if(op==='roomStart'){
  check(isHost,'Only the host can start the game.','permission-denied');
  check(room.players.length>=2,'Wait for at least one more player.');check(E.compatible(room.game,room.players.length),'This game can’t be played with this many players.');
  for(const x of room.players){let q=await ensure(tx,x);clearExpired(q,now);check(!q.active&&!q.queue&&!q.tournament&&!q.weekend,(room.names[x]||'A player')+' is busy in another match.')}
  await closeRoom(tx,room,'started');
  const m=await newMatch(tx,[...room.players],room.game,'friend',now);room.match=m.id;tx.set(path.r(room.code),room);return {matched:true,id:m.id}
 }
 fail('Unknown table action.','invalid-argument')
}

// ---- Monthly seasons and rank rewards ----------------------------------------
// Ranked points start again at 1,000 each month (UTC). After a month ends, every
// player who played at least one ranked duel claims a reward for the rank they
// finished on. Coins and exclusive tables are paid into the cloud save.
const SEASON_REWARDS={Bronze:{coins:100,items:[]},Silver:{coins:250,items:[]},Gold:{coins:500,items:[],badge:'gold'},Platinum:{coins:1000,items:['table:platinum-arena'],badge:'platinum'},Diamond:{coins:2000,items:['table:diamond-arena','table:platinum-arena'],badge:'diamond'}};
const previousSeason=now=>{let d=new Date(now);return new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()-1,1)).toISOString().slice(0,7)};
const tierOf=points=>rank(points).split(' ')[0];
async function seasonInfo(tx,u,p,now,opts){
 const prev=previousSeason(now),s=await tx.get(path.s(prev,u)),claims=p.seasonClaims||[];
 const tier=s&&s.ranked>0?tierOf(s.points):null;
 const out={season:season(now),ends:Date.UTC(new Date(now).getUTCFullYear(),new Date(now).getUTCMonth()+1,1),rewards:SEASON_REWARDS,last:{season:prev,tier,points:s?.points??null,ranked:s?.ranked||0,claimed:claims.includes(prev),reward:tier?SEASON_REWARDS[tier]:null}};
 if(opts.testing){const cur=await tx.get(path.s(season(now),u)),ct=cur&&cur.ranked>0?tierOf(cur.points):null;out.test={season:season(now),tier:ct,claimed:claims.includes('test:'+season(now)),reward:ct?SEASON_REWARDS[ct]:null}}
 return out
}
async function claimSeason(tx,u,p,d,now,opts){
 const test=d.test===true;check(!test||opts.testing,'Season rewards open after the season ends.');
 const ss=test?season(now):previousSeason(now),key=test?'test:'+ss:ss,s=await tx.get(path.s(ss,u));
 check(s&&s.ranked>0,'Play at least one ranked duel in a season to earn its reward.');
 p.seasonClaims=p.seasonClaims||[];check(!p.seasonClaims.includes(key),'You already claimed this season’s reward.');
 const tier=tierOf(s.points),r=SEASON_REWARDS[tier];
 p.seasonClaims=bounded([...p.seasonClaims,key],24);
 if(r.badge){const b=ss+':'+r.badge;if(!p.badges.includes(b))p.badges=bounded([...p.badges,b],100)}
 tx.set(path.p(u),p);
 tx.reward(u,r.coins,r.items,'Season '+ss+' '+tier,'season:'+key+':'+u);
 return {ok:true,season:ss,tier,coins:r.coins,items:r.items}
}

// ---- Weekend tournaments ---------------------------------------------------------
// Every Saturday and Sunday at 18:00 UTC a knockout tournament starts for one
// featured game. Entry is free and the prize pool is paid by Card Universe:
// winner 50%, runner-up 25%, each losing semifinalist 12.5%. Registration is
// open all week until the start. Matches are created as soon as both players
// of a bracket slot are known; a player who doesn't move in time loses that
// match (checked whenever anyone opens the tournament).
const WEEKEND_GAMES=['durak-throw','classic','eights','durak-transfer','101','fish','rummy','nine'];
const WEEKEND_HOUR=18,WEEKEND_MAX=32,WEEKEND_MIN=4,WEEKEND_SOON=10*60000,WEEKEND_RUN=24*3600000;
const weekendPool=n=>Math.max(1000,n*150);
function weekendStarts(now){ // the start times around now, oldest first
 const out=[],d=new Date(now),base=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());
 for(let i=-2;i<=8;i++){const t=base+i*86400000,w=new Date(t).getUTCDay();if(w===6||w===0)out.push(t+WEEKEND_HOUR*3600000)}return out
}
const weekendId=start=>'wk-'+new Date(start).toISOString().slice(0,10);
const weekendGame=start=>WEEKEND_GAMES[Math.floor(start/86400000)%WEEKEND_GAMES.length];
function weekendNext(now){return weekendStarts(now).find(t=>t>now)}
function weekendCurrent(now){return weekendStarts(now).filter(t=>t<=now&&now-t<WEEKEND_RUN).at(-1)||null}
async function weekendDoc(tx,start){const id=weekendId(start);return await tx.get(path.t(id))||{id,kind:'weekend',game:weekendGame(start),start,status:'open',entrants:[],names:{},rounds:[],places:{},pool:0}}
function weekendSoon(p,now){const r=p.weekendReg;if(r&&!p.weekend&&now>=r.start-WEEKEND_SOON&&now<r.start)fail('Your weekend tournament starts soon. Stay free for your first match.');champ().busySoon(p,now)}
async function weekendStart(tx,t,now,opts){
 const min=opts.testing?2:WEEKEND_MIN;
 if(t.entrants.length<min){t.status='cancelled';for(const x of t.entrants){let q=await ensure(tx,x);if(q.weekendReg?.id===t.id){q.weekendReg=null;tx.set(path.p(x),q)}}tx.set(path.t(t.id),t);return}
 const seeds=[...t.entrants];for(let i=seeds.length-1;i>0;i--){const j=crypto.randomInt(0,i+1);[seeds[i],seeds[j]]=[seeds[j],seeds[i]]}
 let size=2;while(size<seeds.length)size*=2;const pairs=size/2;
 // Each first-round pair gets at most one bye, so nobody gets two free rounds.
 t.rounds=[Array.from({length:pairs},(_,i)=>({a:seeds[i]||null,b:seeds[pairs+i]||null,winner:null,match:null}))];
 for(let n=pairs/2;n>=1;n/=2)t.rounds.push(Array.from({length:n},()=>({a:null,b:null,winner:null,match:null})));
 for(const slot of t.rounds[0])if(!slot.b)slot.winner=slot.a;
 t.status='playing';t.pool=weekendPool(t.entrants.length);t.started=now;
 for(const x of t.entrants){let q=await ensure(tx,x);q.weekend=t.id;q.queue=null;tx.set(path.p(x),q)}
 await weekendProgress(tx,t,now)
}
async function weekendProgress(tx,t,now){
 for(let r=0;r<t.rounds.length;r++)for(let i=0;i<t.rounds[r].length;i++){
  const slot=t.rounds[r][i];
  if(r>0&&!slot.winner){const [x,y]=[t.rounds[r-1][2*i],t.rounds[r-1][2*i+1]];slot.a=x.winner;slot.b=y.winner;
   if(x.winner&&y.winner===null&&!y.a&&!y.b)slot.winner=x.winner}
  if(slot.a&&slot.b&&!slot.winner&&!slot.match){const m=await newMatch(tx,[slot.a,slot.b],t.game,'weekend',now,null,t.rounds.length-r===1?'final':t.rounds.length-r===2?'semi':'round',r+1,t.id);slot.match=m.id}
 }
 const final=t.rounds.at(-1)[0];
 if(final.winner&&t.status==='playing'){
  t.status='finished';t.finished=now;t.champion=final.winner;
  const runner=final.a===final.winner?final.b:final.a,semis=t.rounds.length>=2?t.rounds.at(-2).map(x=>x.winner===x.a?x.b:x.a).filter(Boolean):[];
  const pay=[[final.winner,0.5,1],[runner,0.25,2],...semis.map(x=>[x,0.125,3])];
  for(const [x,share,place] of pay){if(!x)continue;const coins=Math.round(t.pool*share/10)*10;t.places[x]={place,coins};
   tx.reward(x,coins,[],'Weekend cup '+(place===1?'winner':place===2?'runner-up':'semifinal'),'weekend:'+t.id+':'+x)}
  let champ=await ensure(tx,final.winner);const b=t.id.slice(3)+':weekend';if(!champ.badges.includes(b))champ.badges=bounded([...champ.badges,b],100);
  champ.weekendWins=(champ.weekendWins||0)+1;champ.weekend=null;champ.weekendReg=null;tx.set(path.p(final.winner),champ)
 }
 tx.set(path.t(t.id),t)
}
async function weekendResult(tx,m,win,now){
 const t=await tx.get(path.t(m.weekend));if(!t||t.status!=='playing')return;
 let slot=null;for(const round of t.rounds)for(const x of round)if(x.match===m.id)slot=x;if(!slot)return;
 // A drawn knockout game is replayed with the same two players.
 if(!win){const next=await newMatch(tx,[slot.a,slot.b],t.game,'weekend',now,null,m.stage,m.round,t.id);slot.match=next.id;tx.set(path.t(t.id),t);return}
 slot.winner=win;const lose=slot.a===win?slot.b:slot.a;
 let lp=await ensure(tx,lose);lp.weekend=null;lp.weekendReg=null;tx.set(path.p(lose),lp);
 await weekendProgress(tx,t,now)
}
// Expired turns end the match for the player who should have moved.
async function weekendSweep(tx,t,now){
 if(t.status!=='playing')return;let n=0;
 for(const round of t.rounds)for(const slot of round){
  if(n>=4||!slot.match||slot.winner)continue;const m=await tx.get(path.m(slot.match));
  if(!m||m.finished||now<=m.deadline+30000)continue;n++;
  const state=JSON.parse(m.state),loser=state.actor>=0?state.actor:0;state.phase='end';state.actor=-1;state.winners=others(m,loser);state.reason='Turn timed out';state.rev++;
  await finalize(tx,m,state,now);t=await tx.get(path.t(t.id))
 }
}
function weekendOut(t,u,now,opts){
 const who=x=>x?{name:t.names[x]||aliasFor(x),tag:tagFor(x),me:x===u}:null;
 return {id:t.id,game:t.game,start:t.start,status:t.status,count:t.entrants.length,max:WEEKEND_MAX,registered:t.entrants.includes(u),pool:t.status==='open'?weekendPool(t.entrants.length):t.pool,
  players:t.status==='open'?t.entrants.slice(0,WEEKEND_MAX).map(who):[],
  rounds:(t.rounds||[]).map(round=>round.map(x=>({a:who(x.a),b:who(x.b),winner:x.winner?(x.winner===x.a?'a':'b'):null,match:x.match&&(x.a===u||x.b===u)?x.match:null,live:!!x.match&&!x.winner}))),
  champion:t.champion?who(t.champion):null,place:t.places?.[u]||null,canStart:!!opts.testing&&t.status==='open'&&t.entrants.includes(u)&&t.entrants.length>=2}
}
async function weekendOp(tx,u,p,op,d,now,opts){
 const cur=weekendCurrent(now),next=weekendNext(now);
 let curDoc=cur?await weekendDoc(tx,cur):null,nextDoc=await weekendDoc(tx,next);
 if(curDoc&&curDoc.status==='open'&&now>=curDoc.start)await weekendStart(tx,curDoc,now,opts);
 for(const doc of [curDoc,nextDoc])if(doc?.status==='playing')await weekendSweep(tx,doc,now);
 if(curDoc)curDoc=await tx.get(path.t(curDoc.id))||curDoc;nextDoc=await tx.get(path.t(nextDoc.id))||nextDoc;
 p=await ensure(tx,u);
 if(op==='weekendJoin'||op==='weekendLeave'||op==='weekendStart'){
  const t=d.id===nextDoc.id?nextDoc:d.id===curDoc?.id&&curDoc.status==='open'?curDoc:null;
  check(t&&t.status==='open','Registration for this tournament has closed.');
  if(op==='weekendJoin'){
   check(!t.entrants.includes(u),'You are already registered.');check(t.entrants.length<WEEKEND_MAX,'This tournament is full.');
   check(!p.weekend,'Finish your current tournament first.');
   t.entrants.push(u);t.names[u]=nameOf(u,p);p.weekendReg={id:t.id,start:t.start}
  }else if(op==='weekendLeave'){
   check(t.entrants.includes(u),'You are not registered.');t.entrants=t.entrants.filter(x=>x!==u);delete t.names[u];if(p.weekendReg?.id===t.id)p.weekendReg=null
  }else{
   check(opts.testing,'The tournament starts at its scheduled time.');check(t.entrants.includes(u)&&t.entrants.length>=2,'At least two registered players are needed.');
   for(const x of t.entrants){let q=await ensure(tx,x);check(!q.active&&!q.room,(t.names[x]||'A player')+' is busy in another match.')}
   tx.set(path.p(u),p);t.start=Math.min(t.start,now);await weekendStart(tx,t,now,opts);return {ok:true,started:t.status==='playing'}
  }
  tx.set(path.t(t.id),t);tx.set(path.p(u),p);return {ok:true}
 }
 // Show the tournament the player is in, else the one running now, and the next one.
 p=await ensure(tx,u);
 const mine=p.weekend&&p.weekend!==curDoc?.id&&p.weekend!==nextDoc.id?await tx.get(path.t(p.weekend)):null;
 if(mine&&mine.status==='playing'){await weekendSweep(tx,mine,now);p=await ensure(tx,u)}
 const show=[mine&&await tx.get(path.t(mine.id)),curDoc,nextDoc].filter(Boolean);
 if(p.weekend){const t=await tx.get(path.t(p.weekend));if(!t||t.status!=='playing'||!t.entrants.includes(u)){p.weekend=null;tx.set(path.p(u),p)}}
 if(p.weekendReg){const t=await tx.get(path.t(p.weekendReg.id));if(t&&['cancelled','finished'].includes(t.status)){p.weekendReg=null;tx.set(path.p(u),p)}}
 return {now,list:show.map(t=>weekendOut(t,u,now,opts)),games:WEEKEND_GAMES}
}

// ---- Player profiles --------------------------------------------------------------
// What anyone sees when they tap a player: name, this season's rank, record per
// game, favourite game and emblems. Never an account id or email.
async function profile(store,u,tag,now){
 check(typeof tag==='string'&&TAG_RE.test(tag),'Player not found.','invalid-argument');
 let me=await store.read(path.p(u));check(me,'Open Arena first.');
 let to=tagFor(u)===tag?u:[...me.friends,...me.requests,...(me.blocked||[])].find(x=>(x.tag||tagFor(x.uid))===tag)?.uid||(await store.read(path.g(tag)))?.uid;
 check(typeof to==='string','Player not found.');
 const p=await store.read(path.p(to));check(p&&!blockedBy(p,u),'Player not found.');
 const ss=season(now),s=await store.read(path.s(ss,to)),life=Object.assign({played:0,wins:0,losses:0,draws:0,tournaments:0},p.lifetime);
 const games=Object.entries(p.games||{}).filter(([g,x])=>x&&x.p>0).map(([game,x])=>({game,played:x.p,wins:x.w,rate:Math.round(x.w/x.p*100)})).sort((a,b)=>b.played-a.played||b.wins-a.wins);
 return {tag,name:nameOf(to,p),self:to===u,friend:me.friends.some(x=>x.uid===to),blocked:blockedBy(me,to),
  season:ss,rank:rank(s?.points??1000),points:s?.points??1000,ranked:s?.ranked||0,rankedWins:s?.rankedWins||0,
  lifetime:life,winRate:life.played?Math.round(life.wins/life.played*100):null,games,favorite:games[0]?.game||null,
  badges:(p.badges||[]).slice(-40),equipped:p.equipped||'',look:p.look||null,...(p.admin?{admin:true}:{}),weekendWins:p.weekendWins||0}
}
// 7.6 moderation: an administrator mutes a player in Arena chat for 1 hour to 7 days (hours 0 lifts it). The
// player is told in the chat box why and until when (arena-chat.js), and the administrator sees it in admin.html.
const MUTE_HOURS=[0,1,24,168];
async function adminMute(tx,u,p,d,now,opts){
 check(opts.admin&&p.admin,'Administrator only.','permission-denied');
 check(typeof d.tag==='string'&&TAG_RE.test(d.tag),'Enter the player’s 12-character player ID.','invalid-argument');
 check(MUTE_HOURS.includes(d.hours),'Choose how long.','invalid-argument');
 const at=await tx.get(path.g(d.tag));check(at?.uid,'No player with that ID.','not-found');check(at.uid!==u,'You can’t mute yourself.');
 const q=await ensure(tx,at.uid);
 if(d.hours)q.muted={until:now+d.hours*3600000,at:now};else delete q.muted;
 tx.set(path.p(at.uid),q);return {ok:true,name:nameOf(at.uid,q),until:q.muted?.until||0}
}
async function dispatch(store,u,op,d={},now=Date.now(),opts={}){
 check(typeof u==='string'&&u.length>0&&u.length<=128&&!u.includes('/'),'Sign in first.','unauthenticated');
 check(d&&typeof d==='object'&&!Array.isArray(d),'Invalid request.','invalid-argument');
 if(op==='leaderboard'){
  const ss=season(now),p=await store.read(path.p(u));check(p,'Open Arena first.');
  let rows=d.friends===true?await Promise.all([u,...p.friends.map(x=>x.uid)].map(x=>store.read(path.s(ss,x)))):await store.top('onlineSeasons/'+ss+'/ranked',50);
  return {season:ss,rows:rows.filter(Boolean).filter(s=>s.ranked>0).sort((a,b)=>b.points-a.points||a.alias.localeCompare(b.alias)).slice(0,50).map(s=>({alias:s.alias,tag:s.tag||(s._uid?tagFor(s._uid):null),points:s.points,rank:rank(s.points),wins:s.rankedWins,played:s.ranked}))}
 }
 let credits=[];
 const out=await store.transaction(async tx=>{
  tx.clubCredits=credits=[];
  let p=await ensure(tx,u);
  // Register the public tag once, and give older friend entries theirs.
  if(p.tag!==tagFor(u)||[...p.friends,...p.requests].some(x=>!x.tag)){p.tag=tagFor(u);p.blocked=p.blocked||[];p.dm=p.dm||'everyone';tx.set(path.g(p.tag),{uid:u});
   for(const x of [...p.friends,...p.requests])if(!x.tag){x.tag=tagFor(x.uid);tx.set(path.g(x.tag),{uid:x.uid})}tx.set(path.p(u),p)}
  if(typeof d.name==='string'){const n=cleanName(d.name);if(n!==(p.name||'')){p.name=n;tx.set(path.p(u),p)}}
  // A changed title or banner is stored once and copied to the friends' lists (at most MAX_FRIENDS documents, only on a change).
  // 7.6: the account server says whether this account is an administrator (cu.admins); the flag on the player
  // document is what other players see (badge) and what decides the administrator's match view.
  if(!!opts.admin!==!!p.admin){if(opts.admin)p.admin=true;else{delete p.admin;delete p.adminSees;if(p.look){const l=cleanLook(p.look);if(l)p.look=l;else delete p.look}}tx.set(path.p(u),p)}
  if(op==='adminMute')return adminMute(tx,u,p,d,now,opts);
  // 7.6.3: the administrator's switch for seeing every hand in their next matches (see seesAt).
  if(op==='adminSees'){check(opts.admin&&p.admin,'Administrator only.','permission-denied');check(typeof d.on==='boolean','Invalid setting.','invalid-argument');if(d.on)p.adminSees=true;else delete p.adminSees;tx.set(path.p(u),p);return {ok:true,adminSees:!!p.adminSees}}
  if(d.look!==undefined){const l=cleanLook(d.look,!!p.admin);if(JSON.stringify(l)!==JSON.stringify(p.look||null)){if(l)p.look=l;else delete p.look;tx.set(path.p(u),p);
   for(const f of p.friends){const o=await tx.get(path.p(f.uid)),x=o?.friends?.find(y=>y.uid===u);if(!x)continue;if(l)x.look=l;else delete x.look;x.alias=nameOf(u,p);tx.set(path.p(f.uid),o)}}}
  // A registered player's tournament starts (or is called off) at its start time,
  // whichever request comes first, so nobody can be pulled out of another match.
  if(p.weekendReg&&!p.weekend&&now>=p.weekendReg.start&&!['weekend','weekendJoin','weekendLeave','weekendStart'].includes(op)){await weekendOp(tx,u,p,'weekend',{},now,opts);p=await ensure(tx,u)}
  if(op==='init'){let ss=season(now),s=await tx.get(path.s(ss,u));if(!s){s={...score(u,now),tag:tagFor(u)};tx.set(path.s(ss,u),s)}await roomOf(tx,u,p,now);return {season:ss,testing:!!opts.testing}}
  if(['roomCreate','roomJoin','roomLeave','roomSettings','roomInvite','roomStart'].includes(op))return roomOp(tx,u,p,op,d,now);
  if(op==='seasonInfo')return seasonInfo(tx,u,p,now,opts);
  if(op==='claimSeason')return claimSeason(tx,u,p,d,now,opts);
  if(['weekend','weekendJoin','weekendLeave','weekendStart'].includes(op))return weekendOp(tx,u,p,op,d,now,opts);
  if(op==='queue')return enterQueue(tx,u,p,d,now);
  if(op==='cancel')return cancelQueue(tx,u,p);
  if(op==='friendLink')return friendLink(tx,u,p,d,now);
  if(['friendRequest','respondFriend','removeFriend','invite','respondInvite','friendLinkInfo','acceptFriendLink','block','unblock','dmSetting'].includes(op))return social(tx,u,p,op,d,now);
  if(op==='equip'){check(d.badge===''||p.badges.includes(d.badge),'Badge is locked.');p.equipped=d.badge;tx.set(path.p(u),p);return {ok:true}}
  if(op==='advanceCup'){
   check(p.tournament&&!p.active,'You are not waiting for another semifinal.');let t=await tx.get(path.t(p.tournament));check(t&&t.players.includes(u)&&t.status==='playing','Tournament unavailable.');
   let stage=!t.winners.semi1?'semi1':'semi2';let m=await tx.get(path.m(t.matches[stage]));check(m&&!m.finished&&now>m.deadline,'The other semifinal is still running.');
   let state=JSON.parse(m.state),loser=state.actor;state.phase='end';state.actor=-1;state.winners=others(m,loser);state.reason='Turn timed out';state.rev++;await finalize(tx,m,state,now);return {ok:true}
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
   check(S.apply(E,m,state,seat,d.action),'That move is not allowed.','invalid-argument');
   m.lastAction=now;m.lastSeat=seat;m.deadline=now+TURN;if(!(m.moved||[]).includes(seat))m.moved=[...(m.moved||[]),seat]
  }else{
   if(op==='timeout')check(now>m.deadline,'The turn timer is still running.');
   const losing=op==='forfeit'?seat:state.actor;
   // 7.6: a player who leaves a table with an administrator who sees every hand, before their own first move,
   // leaves without a rank change.
   if(op==='forfeit'&&!m.admins?.[seat]&&seesList(m).some(Boolean)&&!(m.moved||[]).includes(seat))m.freeLeave=true;
   state.phase='end';state.actor=-1;state.winners=others(m,losing);state.reason=op==='forfeit'?'Player forfeited':'Turn timed out';state.rev++;
  }
  if(state.phase==='end')await finalize(tx,m,state,now);
  else{m.state=JSON.stringify(state);m.updated=now;writeViews(tx,m)}
  return {finished:m.finished}
 });
 await creditClubs(store,credits,now);
 return out
}
// Club credit for finished Arena matches, each player in a transaction of its own after the match committed.
// creditArena is idempotent per match ('arena:<id>' in the player's day), and an error is only logged.
async function creditClubs(store,credits,now){
 if(!credits.length)return;
 const clubs=require('../clubs/service.cjs');
 for(const [u,game,won,id] of credits){
  try{await store.transaction(tx=>clubs.creditArena(tx,u,game,won,id,now))}
  catch(e){console.error('club credit failed',id,e&&e.message)}
 }
}
module.exports={adminSees,seesAt,allHands,cleanLook,MUTE_HOURS,_social:{social,ensure,newMatch,writeViews,label,available,clearExpired,gameOk,touch,resolveTag,nameOf,tagFor,blockedBy,path},creditClubs,profile,SEASON_REWARDS,weekendStarts,weekendId,previousSeason,dispatch,messagePeer,findPlayers,blockedBy,privateView,publicView,liveList,spectate,chatAllowed,aliasFor,nameOf,tagFor,rank,rewardBadges,season,GAMES,path,TURN,
 // 7.3 for championship.cjs
 gameOk,newMatch,finalize,writeViews,weekendSoon};
