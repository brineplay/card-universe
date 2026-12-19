(()=>{'use strict';
const $=x=>document.getElementById(x),show=(id,yes)=>$(id).hidden=!yes,txt=(id,s)=>$(id).textContent=s;
const games=[['durak-throw','🛡️','Throw-in Durak'],['durak-transfer','🔁','Transfer Durak'],['classic','🌈','Classic UNO'],['eights','8️⃣','Crazy Eights'],['fish','🐟','Go Fish'],['nine','9️⃣','Devyatka'],['101','♦','101'],['rummy','🃏','Rummy']];
const gameName=id=>games.find(g=>g[0]===id)?.[2]||(id==='durak-combined'?'Combined Durak':id),modeName=m=>({casual:'Quick match',ranked:'Ranked duel',tournament:'Cup',friend:'Friend match'})[m]||m,LADDER=[[1800,'Diamond III'],[1700,'Diamond II'],[1600,'Diamond I'],[1530,'Platinum III'],[1465,'Platinum II'],[1400,'Platinum I'],[1350,'Gold III'],[1300,'Gold II'],[1250,'Gold I'],[1200,'Silver III'],[1150,'Silver II'],[1100,'Silver I'],[1070,'Bronze III'],[1035,'Bronze II'],[1000,'Bronze I']],step=n=>LADDER.find(([min])=>n>=min)||LADDER.at(-1),rank=n=>step(n)[1];
const badgeNames={first:'First steps',winner:'Season champion',regular:'Ten tables',rank:'Ranked contender',cup:'Cup champion'},badgeIcons={first:'✦',winner:'♛',regular:'♠',rank:'⚜',cup:'🏆'};
const fmt=x=>Number(x||0).toLocaleString(),E=window.CUEconomy,C=window.CUCosmetics;
const node=(tag,cls='',text='')=>{let el=document.createElement(tag);if(cls)el.className=cls;el.textContent=text;return el};
const btn=(text,fn,cls='')=>{let b=node('button',cls,text);b.type='button';b.onclick=fn;return b};
const notice=(s='')=>txt('arStatus',s);
// Server-corrected time: the turn timer and expiry checks must not depend on the device clock.
const now=()=>{try{return sdk?.api?.now?.()??Date.now()}catch(e){return Date.now()}},myName=()=>{try{return C?.profileName?.('')||''}catch(e){return ''}};
const CHOICE='cu-arena-choice';
let sdk=null,invoke=null,uid=null,account=null,score=null,season='',tab='play',game='classic',mode='casual',busy=false,match=null,matchId=null,subscriptions=[],viewSub=null,scoreSub=null,screen='hub',selected=null,boardFriends=false,authSub=null,connecting=false,queuePulse=0,seasonPulse=0,historyStamp=0,shownMatch=null,spec=null,specId=null,specSub=null,liveSub=null,liveData=null,lobbyChat=null,tableChat=null;
function clearSubs(){subscriptions.forEach(f=>f());subscriptions=[];viewSub?.();viewSub=null;scoreSub?.();scoreSub=null;stopSpectate();stopLive();lobbyChat?.stop();tableChat?.stop();matchId=null;match=null;account=null;score=null;uid=null;screen='hub';shownMatch=null}
function locked(message){show('arLocked',true);show('arHub',false);show('arMatch',false);txt('arLockText',message)}
function errorText(e){let code=e?.code||'';return code.includes('not-found')||code.includes('unavailable')||code.includes('internal')?'Arena server unavailable right now. Check your internet and try again later. Your other games and saved progress still work.':e?.message||'Online request failed. Try again.'}
async function request(op,data={},quiet=false){if(busy||!uid||!invoke)return null;const owner=uid;busy=true;if(!quiet)notice('Saving…');updateButtons();try{let r;try{r=await invoke({op,data})}catch(e){if(op!=='move'||!String(e?.code||'').includes('resource-exhausted'))throw e;await new Promise(f=>setTimeout(f,260));if(owner!==uid)return null;r=await invoke({op,data})}if(owner!==uid)return null;if(!quiet)notice('');return r.data}catch(e){if(owner===uid)notice(errorText(e));return null}finally{busy=false;updateButtons()}}
function updateButtons(){document.querySelectorAll('.arena button').forEach(b=>{if(!['arRetry','arLobby','arResultBack'].includes(b.id))b.disabled=busy||b.dataset.unavailable==='1'});if(match&&!match.finished&&screen==='match')renderActions()}
function watchError(e){notice(errorText(e));if(!account)locked('Arena is not available right now. Make sure you are signed in with a verified email, then try again.')}
function setTab(t){tab=t;stopSpectate();tableChat?.room(null);screen='hub';show('arMatch',false);show('arHub',!!account);for(const [key,id] of Object.entries({play:'arPlay',live:'arLive',chat:'arChatPanel',boards:'arBoards',friends:'arFriends',season:'arSeasonPanel',history:'arHistory'}))show(id,key===t);if(t==='live')startLive();else stopLive();lobbyChat?.room(t==='chat'&&account?'lobby':null);document.querySelectorAll('.ar-tabs [data-tab]').forEach(b=>{b.classList.toggle('on',b.dataset.tab===t);b.setAttribute('aria-pressed',String(b.dataset.tab===t))});if(t==='boards')loadBoard();if(t==='history')loadHistory();if(t==='friends')renderFriends();if(t==='season')renderSeason();renderHome()}
function initControls(){try{let c=JSON.parse(localStorage.getItem(CHOICE)||'{}');if(games.some(g=>g[0]===c.game))game=c.game;if(['casual','ranked','tournament'].includes(c.mode))mode=c.mode}catch(e){}const list=$('arGames');for(const [id,icon,name] of games){let b=btn('',()=>{game=id;selectChoices()});b.dataset.game=id;b.append(node('span','',icon),node('b','',name));list.append(b)}document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;selectChoices()});document.querySelectorAll('.ar-tabs [data-tab]').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));selectChoices()}
function selectChoices(){document.querySelectorAll('[data-game],[data-mode]').forEach(b=>{let on=(b.dataset.game===game||b.dataset.mode===mode);b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});txt('arFind',mode==='tournament'?'Join four-player cup':'Find '+(mode==='ranked'?'ranked':'quick')+' match');try{localStorage.setItem(CHOICE,JSON.stringify({game,mode}))}catch(e){}}
function subscribeScore(ss){scoreSub?.();season=ss;scoreSub=sdk.api.watch('/v1/arena/scores/'+ss,ev=>ev.t==='score'&&ev.id===ss,s=>{score=s.data()||null;renderHome();if(tab==='season')renderSeason()},watchError)}
function watchAccount(owner){subscriptions.push(sdk.api.watch('/v1/arena/me',ev=>ev.t==='arena',s=>{
 if(uid!==owner)return;if(!s.exists()){locked('Arena account is not available yet. Try reconnecting.');return}account=Object.assign({requests:[],invites:[],friends:[],badges:[]},s.data());account.lifetime=Object.assign({played:0,wins:0,losses:0,draws:0,tournaments:0},account.lifetime);show('arLocked',false);
 let id=account.active||account.lastMatch;
 if(id&&id!==matchId){matchId=id;match=null;viewSub?.();viewSub=sdk.api.watch('/v1/arena/views/'+id,ev=>ev.t==='view'&&ev.id===id,v=>{
  if(uid!==owner||matchId!==id||!v.exists())return;let raw=v.data();try{match={...raw,view:JSON.parse(raw.view),cached:v.metadata.fromCache};selected=null;
  if(account?.active===id&&shownMatch!==id){shownMatch=id;openMatch()}else if(screen==='match')drawMatch();renderHome()}catch(e){notice('Could not read match. Reconnect to your account.') }
 },watchError)}
 if(screen==='hub')show('arHub',true);if(!window.__cuArenaOpened){window.__cuArenaOpened=true;const requested=location.hash.slice(1);if(['friends','season','history','boards','live','chat'].includes(requested))setTab(requested)}if(tab==='chat'&&screen==='hub')lobbyChat?.room('lobby');if(tab==='live'&&screen==='hub'&&!liveSub)startLive();renderHome();if(tab==='friends')renderFriends();if(tab==='season')renderSeason();if(tab==='history')loadHistory()
},watchError))}
async function start(){
 if(connecting)return;connecting=true;notice('Connecting to your account…');clearSubs();authSub?.();authSub=null;
 try{
  sdk=await (window.CUCloud?.ensureConnection?.()||window.CUCloud?.connection);if(!sdk)throw Error('Can’t reach your account right now. Check your internet and try again.');
  invoke=({op,data})=>sdk.api.arena(op,{...data,name:myName()}).then(data=>({data}));
  authSub=sdk.A.onAuthStateChanged(sdk.auth,async u=>{
   clearSubs();if(!u||!u.emailVerified){notice('');locked('Sign in with a verified email or Google account to play online.');return}
   uid=u.uid;locked('Connecting to the competitive server…');notice('');let owner=uid;
   try{let r=await invoke({op:'init',data:{}});if(owner!==uid)return;subscribeScore(r.data.season);watchAccount(owner);notice('')}
   catch(e){if(owner===uid){locked(errorText(e));notice('')}}
  })
 }catch(e){notice('');locked(errorText(e))}finally{connecting=false}
}
$('arRetry').onclick=start;
function renderHome(){if(!account)return;let n=score?.points??1000,r=rank(n),i=LADDER.indexOf(step(n)),current=LADDER[i][0],next=i>0?LADDER[i-1][0]:null;
 txt('arSeason','SEASON '+season);txt('arRank',r);txt('arRating',fmt(n)+' rank points');$('arShield').dataset.rank=r.split(' ')[0];let emblem=account.equipped?.split(':')[1];$('arShield').textContent=badgeIcons[emblem]||'♜';$('arShield').dataset.emblem=emblem||'';
 $('arRankProgress').style.width=next?Math.max(0,Math.min(100,(n-current)/(next-current)*100))+'%':'100%';txt('arNext',next?'Next rank · '+rank(next)+' · '+fmt(next-n)+' points':'Highest rank reached');
 let queue=account.queue&&account.queue.until>now(),active=!!account.active,waitCup=!!account.tournament&&!active;
 show('arResume',active||!!account.lastMatch);txt('arResumeTitle',active?'Your online match':'Last match result');txt('arResumeText',active?'Resume with the same account on any device.':'Review your completed table.');$('arResumeBtn').disabled=!match||busy;
 show('arQueueState',queue);if(queue){txt('arQueueTitle','Finding players · '+gameName(account.queue.game));txt('arQueueText',modeName(account.queue.mode)+' · keep Arena open')}
 show('arCupWait',waitCup);show('arPlaySetup',!queue&&!active&&!waitCup);
 const stats=$('arStats');stats.replaceChildren();for(let [name,v] of [['Played',account.lifetime.played],['Wins',account.lifetime.wins],['Losses',account.lifetime.losses],['Draws',account.lifetime.draws],['Ranked wins',score?.rankedWins||0],['Cup wins',account.lifetime.tournaments]]){let a=node('div');a.append(node('b','',fmt(v)),node('small','',name));stats.append(a)}
 if(tab==='live'&&screen==='hub')renderLive()
}
$('arFind').onclick=async()=>{if(!account)return;let z=await request('queue',{game,mode});if(z?.waiting)notice('Searching · '+z.count+' / '+z.need+' players');if(z?.matched)notice('Match found! Opening your table…');queuePulse=now()};
$('arCancel').onclick=()=>request('cancel');$('arResumeBtn').onclick=()=>openMatch();
$('arAdvance').onclick=async()=>{let b=await request('tournament',{},true);if(b){txt('arCupText',b.stage+' · '+b.winners.length+' finalists qualified');let x=await request('advanceCup',{},true);if(x)notice('Bracket advanced.');else if(!account?.active)notice('The other semifinal is still in progress. Check again later.')}};
$('arGlobal').onclick=()=>{boardFriends=false;loadBoard()};$('arFriendBoard').onclick=()=>{boardFriends=true;loadBoard()};$('arRefreshBoard').onclick=loadBoard;
function row(title,detail,right=null){let x=node('div','ar-row'),a=node('div');a.append(node('strong','',title),node('small','',detail));x.append(a);if(right)x.append(right);return x}
const empty=(root,msg)=>root.append(node('p','ar-empty',msg));
async function loadBoard(){if(!account||busy)return;const want=boardFriends;for(const [id,b] of [['arGlobal',!want],['arFriendBoard',want]])$(id).classList.toggle('on',b);let list=$('arLeaderList');list.replaceChildren(node('p','ar-empty','Loading standings…'));let r=await request('leaderboard',{friends:want},true);if(want!==boardFriends)return;list.replaceChildren();if(!r){empty(list,'Leaderboard unavailable.');return}if(!r.rows.length){empty(list,'No ranked results yet.');return}r.rows.forEach((r,i)=>list.append(row((i+1)+'. '+r.alias,r.rank+' · '+r.wins+' / '+r.played+' ranked wins',node('b','',fmt(r.points)))))}
function actions(...items){let a=node('div','ar-row-actions');a.append(...items);return a}
function renderFriends(){if(!account)return;txt('arCode',account.code);let r=$('arRequests'),f=$('arFriendList');r.replaceChildren();f.replaceChildren();
 for(const x of account.requests)r.append(row(x.alias,'Friend request',actions(btn('Accept',()=>request('respondFriend',{uid:x.uid,accept:true}),'ar-primary'),btn('Decline',()=>request('respondFriend',{uid:x.uid,accept:false})))));
 for(const x of account.invites.filter(x=>x.expires>now()))r.append(row(x.alias,gameName(x.game)+' invitation',actions(btn('Play',()=>request('respondInvite',{uid:x.uid,accept:true}),'ar-primary'),btn('Decline',()=>request('respondInvite',{uid:x.uid,accept:false})))));
 if(!r.children.length)empty(r,'No pending requests.');
 for(const x of account.friends)f.append(row(x.alias,'Friend',actions(btn('Invite',async()=>{let z=await request('invite',{uid:x.uid,game});if(z)notice('Invitation sent for '+gameName(game)+'.')}),btn('Remove',()=>{if(confirm('Remove this friend?'))request('removeFriend',{uid:x.uid})}))));
 if(!f.children.length)empty(f,'Add a friend using their code.')
}
$('arCopy').onclick=async()=>{try{await navigator.clipboard.writeText(account.code);notice('Friend code copied.')}catch(e){notice('Your friend code: '+account.code)}};
$('arFriendForm').onsubmit=async e=>{e.preventDefault();let code=$('arFriendCode').value.trim().toUpperCase(),r=await request('friendRequest',{code});if(r){$('arFriendCode').value='';notice('Friend request sent.')}};
function seasonEnd(){let m=/^(\d{4})-(\d{2})$/.exec(season);if(!m)return '';try{return new Date(Date.UTC(+m[1],+m[2],1)).toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}catch(e){return ''}}
function renderSeason(){if(!account)return;let s=score||{},list=$('arMissions'),badges=$('arBadges');list.replaceChildren();badges.replaceChildren();let end=seasonEnd(),reset=$('arSeasonReset');if(!reset){reset=node('p','ar-season-reset');reset.id='arSeasonReset';list.before(reset)}reset.textContent=end?'This season ends '+end+' your time. Rank points start again at 1,000.':'';for(const [id,title,v,target] of [['first','Finish 3 online matches',s.played,3],['winner','Win 5 online matches',s.wins,5],['regular','Finish 10 online matches',s.played,10],['rank','Play 5 ranked duels',s.ranked,5],['cup','Win a four-player cup',s.tournaments,1]]){
  let done=(v||0)>=target,box=row((done?'✓ ':'')+title,fmt(Math.min(target,v||0))+' / '+target+' · '+badgeNames[id],node('b','',done?'Unlocked':'✦'));let bar=node('div','ar-quest-progress'),i=node('i');i.style.width=Math.min(100,(v||0)/target*100)+'%';bar.append(i);box.firstChild.append(bar);list.append(box)
 }for(const b of account.badges.slice().reverse()){let [ss,k]=b.split(':');badges.append(row((badgeIcons[k]||'✦')+' '+(badgeNames[k]||k),ss,btn(account.equipped===b?'Equipped':'Equip',()=>request('equip',{badge:account.equipped===b?'':b}),account.equipped===b?'on':'')))}if(!badges.children.length)empty(badges,'Complete seasonal missions to unlock emblems.') }
async function loadHistory(){if(!sdk||!uid||!account)return;let owner=uid,stamp=++historyStamp,list=$('arHistoryList');list.replaceChildren(node('p','ar-empty','Loading your record…'));try{let r=await sdk.api.arenaHistory();if(uid!==owner||stamp!==historyStamp)return;list.replaceChildren();for(let h of r.rows){list.append(row((h.outcome==='win'?'🏆 ':h.outcome==='draw'?'🤝 ':'• ')+gameName(h.game),modeName(h.mode)+' · '+h.opponent+' · '+new Date(h.at).toLocaleDateString(),node('b','',String(h.outcome||'').toUpperCase()+(h.points?' · '+(h.points>0?'+':'')+h.points:''))))}if(!list.children.length)empty(list,'Your completed online matches will appear here.')}catch(e){if(stamp===historyStamp)list.replaceChildren(node('p','ar-empty',errorText(e)))}}
const rulesText={
 'durak-throw':'Attack with a card. The defender beats it with a higher card of the same suit or a trump. Add cards with matching values. If the defender cannot beat them, they take the pile. Empty your hand when the stock runs out.',
 'durak-transfer':'Defend with a higher card of the same suit or a trump. Before defending, you can transfer an attack using a card of the same value. Empty your hand after the stock runs out.',
 'durak-combined':'Attack with matching card values. Defend using a higher card of the same suit or a trump, or transfer before beating. The last player with cards loses.',
 'classic':'Match the top card by color, number or symbol. A wild card changes the active color. Draw when needed. In Arena, UNO is called automatically when one card remains. First to empty their hand wins.',
 'eights':'Match the top card by number or suit. An eight can change the suit. Draw if you cannot play. Empty your hand first.',
 'fish':'Ask for a number or letter you already hold. If the other player has cards of that value, you collect them. Collect four of a value to make a set. Most sets wins.',
 'nine':'Start with the nine of diamonds. Build rows from nines outward, one value higher or lower in the same suit. Pass when you cannot play.',
 '101':'Match suit or number. Queens choose a suit, six draws one, seven draws two, ace skips. First to empty their hand wins.',
 'rummy':'Draw a card from the stock or discard pile. Lay down sets of three matching values or three consecutive cards of one suit. You can add to sets already on the table. Discard to finish your turn. Empty your hand first.'
};
$('arRules').onclick=()=>{const g=(screen==='spectate'?spec?.game:match?.game)||game;txt('arRuleTitle',gameName(g));txt('arRuleText',rulesText[g]||'Choose a legal move.');$('arRulesDialog').showModal()};$('arCloseRules').onclick=()=>$('arRulesDialog').close();
const colors={red:'#bd243e',yellow:'#cb981e',green:'#287c4c',blue:'#2869a9',wild:'#26312d'},faces={skip:'⊘',reverse:'⇄',d2:'+2',d4:'+4',wild:'✦'};
function card(c,click=null,active=false){let e=node(click?'button':'div','ar-card'+(c?.c?' uno':(['♥','♦'].includes(c?.s)?' red':''))+(active?' legal':'')+(selected===c?.id?' selected':''),c?(c.c?faces[c.t]||c.t:c.r+c.s):'♠');if(c?.c)e.style.setProperty('--ar-color',colors[c.c]||'#39463c');if(click){e.type='button';e.onclick=click;e.setAttribute('aria-label','Select '+(c.c?c.c+' '+c.t:c.r+' '+c.s))}const shown=screen==='spectate'?spec:match;C?.append(e,c||null,{mode:shown?.game,uno:shown?.view?.kind==='uno'});return e}
// Hands are shown in order: Durak by value with trumps last, UNO by colour then number, Go Fish by value, other games by suit then value.
const SUITS=['♠','♥','♣','♦'],UNO_ORDER=['red','yellow','green','blue','wild'],face=c=>Number.isFinite(c.v)?c.v:['2','3','4','5','6','7','8','9','10','J','Q','K','A'].indexOf(c.r);
function sortedHand(v){const h=v.hand.slice(),unoRank=c=>/^\d+$/.test(c.t)?Number(c.t):{skip:20,reverse:21,d2:22,wild:30,d4:31}[c.t]??25;
 if(v.kind==='uno')return h.sort((a,b)=>UNO_ORDER.indexOf(a.c)-UNO_ORDER.indexOf(b.c)||unoRank(a)-unoRank(b)||a.id-b.id);
 if(v.kind==='durak')return h.sort((a,b)=>Number(a.s===v.trump)-Number(b.s===v.trump)||face(a)-face(b)||SUITS.indexOf(a.s)-SUITS.indexOf(b.s));
 if(v.kind==='fish')return h.sort((a,b)=>face(a)-face(b)||SUITS.indexOf(a.s)-SUITS.indexOf(b.s));
 return h.sort((a,b)=>SUITS.indexOf(a.s)-SUITS.indexOf(b.s)||face(a)-face(b))}
function openMatch(){if(!match)return;stopSpectate();stopLive();lobbyChat?.room(null);if(/^Searching|^Match found/.test($('arStatus').textContent))notice('');screen='match';shownMatch=match.id;show('arHub',false);show('arMatch',true);tableChat?.room(match.id);drawMatch();window.scrollTo(0,0)}
function actionName(a,v){
 const look=id=>v.hand.find(c=>c.id===id),name=c=>c?(c.c?(c.c+' '+(faces[c.t]||c.t)):c.r+c.s):'card',c=look(a.id);
 const type={attack:'Attack',beat:'Defend',transfer:'Transfer',take:'Take pile',pass:'Pass',draw:'Draw card',drawDiscard:'Draw discard',play:v.id==='rummy'?'Discard':'Play',ask:'Ask for card',meld:'Lay down set',layoff:'Add to set',roulette:'Choose color'}[a.type]||a.type;
 if(a.type==='meld')return type+' '+[a.id,a.b,a.c].map(x=>name(look(x))).join(' / ');
 return type+(c?' '+name(c):'')+(a.rank?' '+a.rank:'')+(a.color?' · '+a.color:'')+(a.pair!==undefined?' on pair '+(a.pair+1):'')+(a.meld!==undefined?' on set '+(a.meld+1):'')
}
function renderActions(){const box=$('arActions');box.replaceChildren();if(!match||match.finished||screen!=='match')return;let v=match.view;if(v.actor!==match.seat)return;let a=v.legal.filter(a=>a.id===undefined||selected===a.id);if(selected===null&&v.legal.some(a=>a.id!==undefined))box.append(node('span','ar-muted','Select a highlighted card to see its moves.'));for(let x of a){let b=btn(actionName(x,v),async()=>{let r=await request('move',{id:match.id,rev:v.rev,action:x},true);if(!r)renderActions()},'ar-primary');b.disabled=busy||match.cached;box.append(b)}}
// The shared table: piles, pairs, rows and sets. Used by players and spectators.
function drawBoard(v,seat,opp){
 C?.setContext(v.kind==='uno',!!v.side);let board=$('arBoard'),info=$('arBoardInfo');board.replaceChildren();info.replaceChildren(node('span','','Stock: '+v.stock),node('span','','Discard: '+v.discardCount));
 if(v.trump)info.append(node('span','','Trump: '+v.trump));if(v.active)info.append(node('span','','Active: '+v.active));if(v.pen)info.append(node('span','','Draw penalty: '+v.pen));if(v.books)info.append(node('span','','Sets: '+v.books[seat]+' – '+v.books[opp]));
 if(v.pairs){v.pairs.forEach((p,i)=>{let group=node('div','ar-group');group.append(node('small','','Pair '+(i+1)),card(p.a));if(p.b)group.append(card(p.b));board.append(group)})}
 if(v.top?.length){let group=node('div','ar-group');group.append(node('small','','Discard pile'),card(v.top.at(-1)));board.append(group)}
 if(v.rows){for(const [s,values] of Object.entries(v.rows)){let g=node('div','ar-group');g.append(node('small','',s),node('b','',values.length?values.map(n=>['2','3','4','5','6','7','8','9','10','J','Q','K','A'][n]||n).join(' '):'—'));board.append(g)}}
 if(v.melds){v.melds.forEach((meld,i)=>{let g=node('div','ar-group');g.append(node('small','','Set '+(i+1)),...meld.cards.map(c=>card(c)));board.append(g)})}
 if(!board.children.length)board.append(node('p','ar-muted',v.kind==='fish'?'Ask for a card to collect four of a kind.':'The table is ready.'));
}
function drawMatch(){if(!match)return;const m=match,v=m.view,opp=1-m.seat;
 txt('arMatchGame',gameName(m.game));txt('arMatchMode',modeName(m.mode)+(m.stage?' · '+(m.stage==='final'?'Final':'Semifinal'):''));txt('arOpponent',m.players[opp]);txt('arOppCards',v.counts[opp]+' cards');txt('arHandCount',v.hand.length+' cards');C?.identity($('arMe'),m.players[m.seat]+' (you)',true);
 drawBoard(v,m.seat,opp);
 txt('arTurn',m.finished?'Round complete':m.cached?'Offline · waiting for connection':v.actor===m.seat?'Your turn · '+(v.phase==='defend'?'defend against the attack':'choose a legal move'):'Waiting for opponent');
 const hand=$('arHand');hand.replaceChildren();for(const c of sortedHand(v)){let legal=v.legal.some(a=>a.id===c.id);let element=card(c,legal&&!m.finished?()=>{selected=selected===c.id?null:c.id;drawMatch()}:null,legal);hand.append(element)}
 show('arResult',m.finished);show('arForfeit',!m.finished);if(m.finished){let win=m.result?.winner,draw=win===null;txt('arResultTitle',draw?'🤝 Draw':win===m.seat?'🏆 You won!':'Round finished');txt('arResultText',(m.result?.reason||'')+(m.mode==='ranked'?' · '+(m.result?.rated===false?'Daily opponent limit · no rank change':(m.result?.points?.[m.seat]??0)>0?'+'+m.result.points[m.seat]+' rank points':(m.result?.points?.[m.seat]??0)+' rank points'):'')+(m.mode==='tournament'?' · Cup bracket updated':''));}
 renderActions();timer()
}
function timer(){const m=screen==='spectate'?spec:screen==='match'?match:null;if(!m)return;let secs=Math.max(0,Math.ceil((m.deadline-now())/1000));txt('arTimer',m.finished?'':Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0'));let out=screen==='match'&&!m.finished&&!m.cached&&secs===0;show('arTimeout',out);if(out)txt('arTimeout',m.view?.actor===m.seat?'Your time ran out · end the match':'Opponent ran out of time · claim the win')}
$('arTimeout').onclick=()=>request('timeout',{id:match.id});$('arForfeit').onclick=()=>{if(confirm('Leave this match? It will count as a loss.'))request('forfeit',{id:match.id})};$('arLobby').onclick=()=>setTab(screen==='spectate'?'live':'play');$('arResultBack').onclick=()=>setTab(screen==='spectate'?'live':'play');

// ---- Current matches: open tables to join, tables in progress to watch ------
const gameIcon=id=>games.find(g=>g[0]===id)?.[1]||'🃏';
function startLive(){if(liveSub||!sdk||!account)return;const owner=uid,list=$('arOpenList');if(!liveData){list.replaceChildren(node('p','ar-empty','Loading current matches…'));$('arLiveList').replaceChildren()}
 liveSub=sdk.api.watch('/v1/arena/live',ev=>ev.t==='live',snap=>{if(uid!==owner||!liveSub)return;liveData=snap.data();renderLive()},e=>{if(uid===owner&&!liveData)list.replaceChildren(node('p','ar-empty',errorText(e)))},'arena')}
function stopLive(){liveSub?.();liveSub=null}
function renderLive(){if(!liveData||!account)return;const open=$('arOpenList'),live=$('arLiveList');open.replaceChildren();live.replaceChildren();
 const busyNow=!!account.active||!!account.tournament,queued=account.queue&&account.queue.until>now()?account.queue:null;
 for(const t of liveData.open){
  const title=gameIcon(t.game)+' '+gameName(t.game)+' · '+modeName(t.mode),detail=t.mode==='tournament'?t.have+' / '+t.need+' players · '+t.players.join(', '):t.players[0]+' is waiting for an opponent';
  let right;
  if(t.mine)right=node('b','','Your table');
  else{right=btn(t.mode==='tournament'?'Join cup':'Join',async()=>{let z=await request('queue',{game:t.game,mode:t.mode,...(t.host?{host:t.host}:{})});if(z?.matched)notice('Match found! Opening your table…');else if(z?.waiting)notice('Joined · '+z.count+' / '+z.need+' players')},'ar-primary');
   if(busyNow||queued&&queued.key!==t.key){right.dataset.unavailable='1';right.disabled=true;right.title=busyNow?'Finish your current match first.':'Cancel your other search first.'}}
  open.append(row(title,detail,right))
 }
 if(!open.children.length){empty(open,'Nobody is waiting right now. Start a search in Play and your table shows up here for others to join.')}
 for(const m of liveData.live){
  const turn=m.actor>=0&&m.players[m.actor]?' · '+m.players[m.actor]+' to play':'';
  const title=gameIcon(m.game)+' '+gameName(m.game)+' · '+modeName(m.mode)+(m.stage?' · '+(m.stage==='final'?'Final':'Semifinal'):'');
  live.append(row(title,m.players.join(' vs ')+' · '+m.counts.join(' – ')+' cards'+turn,btn(m.mine?'Open':'Watch',()=>m.mine&&match?.id===m.id?openMatch():watchTable(m.id),m.mine?'ar-primary':'')))
 }
 if(!live.children.length)empty(live,'No public tables are playing right now.')
}
function watchTable(id){if(!sdk||!account)return;if(match&&match.id===id&&!match.finished){openMatch();return}
 stopSpectate();stopLive();lobbyChat?.room(null);specId=id;spec=null;screen='spectate';show('arHub',false);show('arMatch',true);
 txt('arMatchGame','Loading table…');txt('arMatchMode','Watching');$('arBoard').replaceChildren();$('arHand').replaceChildren();$('arActions').replaceChildren();show('arResult',false);show('arForfeit',false);show('arTimeout',false);txt('arTurn','Connecting…');
 tableChat?.room(id);window.scrollTo(0,0);const owner=uid;
 specSub=sdk.api.watch('/v1/arena/watch/'+id,ev=>ev.t==='live'&&ev.id===id,snap=>{if(uid!==owner||specId!==id)return;if(!snap.exists()){notice('That table is private or no longer available.');setTab('live');return}
  let raw=snap.data();try{spec={...raw,view:JSON.parse(raw.view)};drawSpectate()}catch(e){notice('Could not read this table. Try again.')}},e=>{if(specId===id)notice(errorText(e))},'match:'+id)}
function stopSpectate(){specSub?.();specSub=null;specId=null;spec=null}
function drawSpectate(){if(!spec||screen!=='spectate')return;const m=spec,v=m.view;
 txt('arMatchGame',gameName(m.game));txt('arMatchMode','Watching · '+modeName(m.mode)+(m.stage?' · '+(m.stage==='final'?'Final':'Semifinal'):''));
 txt('arOpponent',m.players[1]);txt('arOppCards',v.counts[1]+' cards');C?.identity($('arMe'),m.players[0],false);txt('arHandCount',v.counts[0]+' cards');
 drawBoard(v,0,1);
 txt('arTurn',m.finished?'Round complete':v.actor>=0&&m.players[v.actor]?m.players[v.actor]+(v.phase==='defend'?' is defending':' to play'):'Waiting for the next move');
 const hand=$('arHand');hand.replaceChildren();for(let i=0;i<Math.min(v.counts[0],24);i++)hand.append(card(null));
 $('arActions').replaceChildren(node('span','ar-muted','You are watching. Cards in players’ hands stay hidden.'));show('arForfeit',false);show('arTimeout',false);
 show('arResult',m.finished);if(m.finished){let win=m.result?.winner;txt('arResultTitle',win===null||win===undefined?'🤝 Draw':'🏆 '+m.players[win]+' won');txt('arResultText',m.result?.reason||'')}
 timer()
}

// ---- Chat: the lobby room and one room per table ---------------------------
const MUTE_KEY='cu-arena-muted';
const muted=()=>{try{return new Set(JSON.parse(localStorage.getItem(MUTE_KEY)||'[]'))}catch(e){return new Set}};
const saveMuted=set=>{try{localStorage.setItem(MUTE_KEY,JSON.stringify([...set].slice(-200)))}catch(e){}window.dispatchEvent(new Event('cu-arena-muted'))};
function chatBox(mount,{onUnread=null}={}){
 const log=node('div','ar-chat-log'),form=node('form','ar-chat-form'),input=node('input'),send=node('button','ar-primary','Send'),foot=node('div','ar-chat-foot');
 log.setAttribute('role','log');log.setAttribute('aria-live','polite');log.setAttribute('aria-label','Chat messages');
 input.maxLength=200;input.autocomplete='off';input.placeholder='Say something nice…';input.setAttribute('aria-label','Chat message');input.enterKeyHint='send';send.type='submit';
 form.append(input,send);mount.replaceChildren(log,form,foot);
 let room=null,sub=null,rows=[],seen=0,loaded=false,sending=false;
 function draw(){const stick=log.scrollHeight-log.scrollTop-log.clientHeight<40,mute=muted();log.replaceChildren();
  for(const r of rows){if(mute.has(r.tag)&&!r.mine)continue;const line=node('div','ar-msg'+(r.mine?' mine':''));const head=node('div','ar-msg-head');head.append(node('b','',r.mine?'You':r.name),node('time','',new Date(r.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})));
   if(!r.mine){let m=btn('🔇',()=>{const set=muted();set.add(r.tag);saveMuted(set)},'ar-mute');m.setAttribute('aria-label','Mute '+r.name);m.title='Mute '+r.name;head.append(m)}
   line.append(head,node('p','',r.text));log.append(line)}
  if(!log.children.length)log.append(node('p','ar-empty',room==='lobby'?'No messages yet. Say hello!':'No messages at this table yet.'));
  const n=mute.size;foot.replaceChildren();if(n){foot.append(node('span','',n+(n===1?' muted player':' muted players')),btn('Unmute all',()=>saveMuted(new Set)))}
  if(stick||!loaded)log.scrollTop=log.scrollHeight;
  const newest=rows.at(-1)?.id||0,fresh=rows.filter(r=>r.id>seen&&!r.mine&&!mute.has(r.tag)).length;if(loaded&&fresh)onUnread?.(fresh);seen=Math.max(seen,newest);loaded=true}
 function stop(){sub?.();sub=null;room=null;rows=[];seen=0;loaded=false}
 function open(id){if(id===room)return;stop();if(!id||!sdk)return;room=id;log.replaceChildren(node('p','ar-empty','Loading chat…'));const owner=uid;
  sub=sdk.api.watch('/v1/arena/chat/'+id,ev=>ev.t==='chat'&&ev.id===id,snap=>{if(room!==id||uid!==owner)return;rows=snap.data()?.rows||[];draw()},e=>{if(room===id)log.replaceChildren(node('p','ar-empty',errorText(e)))},id==='lobby'?'arena':'match:'+id)}
 form.onsubmit=async e=>{e.preventDefault();const text=input.value.trim();if(!text||!room||sending)return;sending=true;send.disabled=true;const target=room;
  try{let r=await sdk.api.arenaChat(target,text);if(room===target){input.value='';if(!rows.some(x=>x.id===r.id)){rows=[...rows,r].slice(-40);seen=Math.max(seen,r.id);draw();log.scrollTop=log.scrollHeight}}}
  catch(err){notice(errorText(err))}finally{sending=false;send.disabled=false}};
 window.addEventListener('cu-arena-muted',()=>{if(room)draw()});
 return {room:open,stop,current:()=>room}
}
lobbyChat=chatBox($('arLobbyChat'));
let unread=0;const tableWrap=$('arTableChat'),setUnread=n=>{unread=n;txt('arChatUnread',n>9?'9+':String(n));show('arChatUnread',n>0)};
tableChat=chatBox($('arTableChatBox'),{onUnread:n=>{if(!tableWrap.open)setUnread(unread+n)}});
const tableRoom=tableChat.room;tableChat.room=id=>{if(id!==tableChat.current())setUnread(0);tableRoom(id)};
tableWrap.addEventListener('toggle',()=>{if(tableWrap.open){setUnread(0);const log=tableWrap.querySelector('.ar-chat-log');if(log)log.scrollTop=log.scrollHeight}});
setInterval(()=>{timer();if(!account)return;let t=now();if(account.queue&&account.queue.until<=t){renderHome();return}if(document.visibilityState!=='hidden'&&account.queue&&!account.active&&t-queuePulse>45000){queuePulse=t;request('queue',{game:account.queue.game,mode:account.queue.mode},true).then(z=>{if(z?.waiting&&screen==='hub')notice('Searching · '+z.count+' / '+z.need+' players')})}if(season&&new Date(t).toISOString().slice(0,7)!==season&&!busy&&t-seasonPulse>60000){seasonPulse=t;request('init',{},true).then(z=>{if(z?.season)subscribeScore(z.season)})}},1000);
try{let s=E.read();$('arAvatar').innerHTML=window.CUAvatar.portrait(s.avatar,s.equip.frame,true)}catch(e){}
window.addEventListener('cu-style-change',()=>{if(screen==='match')drawMatch();if(screen==='spectate')drawSpectate()});window.addEventListener('online',()=>{if(!account&&!connecting)start()});initControls();start();
if('serviceWorker'in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
})();
