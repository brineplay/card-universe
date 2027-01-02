(()=>{'use strict';
const P=CUPokerEngine,W=CUPokerWallet,E=CUEconomy,C=CUCosmetics,$=id=>document.getElementById(id),fmt=n=>Number(n).toLocaleString();
const el=(tag,cls,text)=>{let e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const button=(text,fn,cls='')=>{let b=el('button',cls,text);b.type='button';b.onclick=fn;return b};
const q=Number(new URLSearchParams(location.search).get('players'))||2;
let variant=new URLSearchParams(location.search).get('variant')==='draw'?'draw':'holdem',mode='practice',bots=Math.min(5,Math.max(1,q-1)),stack=200,tab='play',screen='menu',practice=null,practiceRecorded=false,busy=false,viewLast=false;
const label=v=>v==='holdem'?"Texas Hold'em":'Five-Card Draw';
const request=()=>globalThis.crypto?.randomUUID?.()||('pk_'+Date.now()+'_'+Math.random().toString(36).slice(2));
function seed(){let a=new Uint32Array(1);if(globalThis.crypto?.getRandomValues)crypto.getRandomValues(a);else a[0]=Date.now()^Math.floor(Math.random()*0xffffffff);return a[0]}
function notice(s=''){const n=$('pkNotice');n.hidden=!s;n.textContent=s}
function select(list,attr,value){document.querySelectorAll('['+attr+']').forEach(b=>{let yes=b.getAttribute(attr)===String(value);b.classList.toggle('on',yes);b.setAttribute('aria-pressed',String(yes))})}
function face(c,action,back=false,empty=false){let e=el(action?'button':'div','pk-card'+(back?' back':empty?' empty':c&&['♥','♦'].includes(c.s)?' red':''));if(action){e.type='button';e.onclick=action;e.classList.add('legal');e.setAttribute('aria-label','Replace '+c.r+' '+c.s)}if(c){e.append(el('span','pk-corner',c.r),el('span','',c.r+c.s));C.append(e,c)}else if(back){e.textContent='♠';C.append(e,null)}else e.textContent='♠';return e}
function cloudLabel(){const k=window.CUCloud?.state?.kind;return ({saved:'☁ Cloud saved',guest:'Saved on this device',pending:'Changes pending',saving:'Saving…',loading:'Connecting…',offline:'Offline · reconnect to sync',denied:'Cloud access denied',verify:'Verify email',conflict:'Sync paused · open Account'})[k]||'Connecting…'}
function refreshWallet(){const s=E.read(),w=W.wallet(s);$('pkCoins').textContent=fmt(s.coins);$('pkChips').textContent=fmt(w.chips);$('pkCloud').textContent=cloudLabel();$('pkAvatar').innerHTML=CUAvatar.portrait(s.avatar,s.equip.frame,true);$('pkResume').hidden=!w.active;$('pkStart').disabled=busy;if(mode==='chips'&&w.active)$('pkStart').textContent='Resume your saved hand';else if(mode==='chips')$('pkStart').textContent=w.chips<stack?'Get chips in the Chip shop →':'Play with '+fmt(stack)+' chips';else $('pkStart').textContent='Play free practice'}
function showTab(id){if(busy)return;tab=id;screen='menu';viewLast=false;notice();$('pkGame').hidden=true;for(let [k,x] of [['play','pkMenu'],['shop','pkShop'],['stats','pkStats'],['rules','pkRules']])$(x).hidden=k!==id;select('','data-tab',id);refreshWallet();if(id==='shop')renderShop();if(id==='stats')renderStats()}
function navSetup(){select('','data-variant',variant);select('','data-mode',mode);select('','data-bots',bots);select('','data-stack',stack);$('pkStackRow').hidden=mode!=='chips';$('pkParty').hidden=mode!=='practice';$('pkParty').href='party.html?game=poker-'+variant;refreshWallet()}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
for(const attr of ['variant','mode','bots','stack'])document.querySelectorAll('[data-'+attr+']').forEach(b=>b.onclick=()=>{if(busy)return;let v=b.dataset[attr];if(attr==='variant')variant=v;else if(attr==='mode')mode=v;else if(attr==='bots')bots=Number(v);else stack=Number(v);navSetup()});
async function save(op){
 if(busy)return false;busy=true;notice('Saving to your poker wallet…');refreshWallet();if(screen==='game')drawGame();
 let id=request(),pendingKey=null;
 // Preserve the same request if a chip purchase is retried after lost connectivity.
 // Scope it to the current account and pack, not the shared economy snapshot.
 if(op.action==='buy'){
  const owner=window.CUCloud?.user?.uid||(window.CUCloud?.state?.kind==='guest'||!window.CUCloud?'guest':null);
  if(owner){pendingKey='cu-poker-pending-purchase:'+owner+':'+op.coins;
   try{const old=localStorage.getItem(pendingKey);if(old&&/^[a-zA-Z0-9_-]{12,80}$/.test(old))id=old;localStorage.setItem(pendingKey,id)}catch(e){}
  }
 }
 let r;try{r=window.CUCloud?.claimReward?await CUCloud.claimReward({type:'poker',request:id,...op}):W.local({type:'poker',request:id,...op})}catch(e){r={ok:false,message:e?.message}}
 const already=r.message==='This poker request was already saved.';
 if(pendingKey&&(r.ok||already||['Not enough Card Universe coins.','Your chip wallet is full.','Choose a chip pack.','Invalid poker request.'].includes(r.message))){try{localStorage.removeItem(pendingKey)}catch(e){}}
 busy=false;notice(r.ok?'✓ Saved':already?'✓ Purchase already saved. Refreshing balance.':r.message||'Could not save. Check your connection.');
 refreshWallet();if(tab==='shop'&&screen!=='game')renderShop();if(screen==='game')drawGame();return !!r.ok;
}
function renderShop(){const list=$('pkPacks'),s=E.read();list.replaceChildren();for(const coins of P.PACKS){let x=el('div','pk-pack'),b=button('🪙 '+fmt(coins)+' coins',async()=>{if(!confirm('Exchange '+fmt(coins)+' shop coins for '+fmt(coins*10)+' poker chips? This exchange is permanent.'))return;await save({action:'buy',coins})},'pk-gold');b.disabled=busy||s.coins<coins;x.append(el('span','pk-muted','Virtual chips'),el('strong','','◉ '+fmt(coins*10)),b);list.append(x)}}
function renderStats(){let w=W.wallet(),grid=el('div','pk-stat-grid');for(const [v,k] of [[w.stats.hands,'Chip hands played'],[w.stats.wins,'Chip hands won'],[w.practice.hands,'Practice hands'],[w.practice.wins,'Practice wins']]){let x=el('div','pk-stat');x.append(el('b','',fmt(v)),el('small','',k));grid.append(x)}$('pkStatsGrid').replaceChildren(grid);
 const list=$('pkBadges');list.replaceChildren();for(const [icon,title,desc,ok] of [['🎓','Hold’em graduate','Win the guided Texas Hold’em hand.',w.practice.lessons.includes('holdem')],['🎓','Draw graduate','Win the guided Five-Card Draw hand.',w.practice.lessons.includes('draw')],['🃏','First hand','Finish one practice hand.',w.practice.hands>=1],['♠','Hold’em explorer','Finish 5 free Hold’em hands.',w.practice.holdem>=5],['♦','Draw explorer','Finish 5 free draw hands.',w.practice.draw>=5],['🏆','Table student','Finish 20 free practice hands.',w.practice.hands>=20]]){let x=el('div','pk-badge'),d=el('div');d.append(el('b','',title+' · '+(ok?'✓':'Locked')),el('small','',desc));x.append(el('span','',icon),d);list.append(x)}}
function gameTable(){if(mode==='practice')return practice;let w=W.wallet();return w.active?.table||(viewLast?w.last?.table:null)}
function enter(){screen='game';tab='play';for(const x of ['pkMenu','pkShop','pkStats','pkRules'])$(x).hidden=true;$('pkGame').hidden=false;refreshWallet();drawGame();const t=$('pkGame');if(t&&matchMedia('(max-width:700px) and (orientation:portrait)').matches)requestAnimationFrame(()=>window.scrollTo({top:Math.max(0,t.getBoundingClientRect().top+scrollY-8)}));else window.scrollTo(0,0)}
// 7.4 play hub: recently played and match history (play-hub.js). Coach Max lesson hands are left out.
let hubHand=0;const HUB_NAMES=['You','James','Michael','Alex','Sam','Taylor'];
function hubPoker(t,v,done){const H=window.CUPlayHub;if(!H||!t||t.lesson)return;const w=W.wallet(),key=mode==='practice'?'pk:'+hubHand:'pkc:'+(w.active?.id||w.last?.id||''),q=new URLSearchParams({variant:t.variant,players:t.n});if(mode==='practice')q.set('replay','1');const info={key,game:'poker',label:t.variant==='holdem'?"Texas Hold'em":'Five-Card Draw',href:'poker.html?'+q,mode};if(!done)H.begin('poker',info);else H.finish('poker',{...info,id:key+':'+t.h.flat().map(c=>c.r+c.s).join('').slice(0,40),result:v.winners.includes(0)?'w':'l',opponents:HUB_NAMES.slice(1,t.n).map(n=>[n,1]),score:t.stacks.map((s,i)=>(i?HUB_NAMES[i]:'You')+' '+s).join(' · ')})}
function free(lesson=false){hubHand++;mode='practice';practiceRecorded=false;viewLast=false;practice=P.bots(P.create(variant,lesson?2:bots+1,200,lesson?42:seed(),lesson));if(window.CUCoachAnalyzer){if(lesson)CUCoachAnalyzer.abort();else CUCoachAnalyzer.begin(practice.id,{names:['You','James','Michael','Alex','Sam','Taylor'].slice(0,practice.n),source:'poker'})}navSetup();enter()}
$('pkCoach').onclick=()=>free(true);$('pkRulesCoach').onclick=()=>free(true);
$('pkStart').onclick=async()=>{if(busy)return;if(mode==='chips'){const w=W.wallet();if(!w.active&&w.chips<stack){showTab('shop');return}}if(mode==='practice'){free(!W.wallet().practice.lessons.includes(variant)&&confirm('Would you like a free guided practice hand with Coach Max first?'));return}
 if(W.wallet().active){resume();return}if(await save({action:'start',variant,players:bots+1,stack,seed:seed()})){viewLast=true;enter()}};
function resume(){let w=W.wallet();if(!w.active)return;mode='chips';variant=w.active.table.variant;viewLast=true;navSetup();enter()}
$('pkResumeBtn').onclick=resume;$('pkWallet').onclick=()=>showTab('shop');
$('pkPause').onclick=()=>showTab('play');
function streetName(t){if(t.phase==='end')return 'Round complete';if(t.variant==='draw')return t.phase==='draw'?'Exchange up to 3 cards':t.street===0?'First betting round':'Final betting round';return ['Before shared cards','Flop · 3 shared cards','Turn · 4 shared cards','River · 5 shared cards'][t.street]}
function handName(t){let rank=P.best(t.variant==='holdem'?[...t.h[0],...t.board]:t.h[0]);return rank?P.names[rank[0]]:t.h[0].length===2&&t.h[0][0].v===t.h[0][1].v?'One pair':'Two private cards'}
function coachText(t){
 if(t.phase==='end')return t.winners.includes(0)?"Great job! Your five strongest cards won the pot. Try a free practice round on your own.":"That's okay! Let's replay the guided hand and look at the cards again.";
 if(t.phase==='draw')return "Your three aces and two kings make a full house. That's already a strong hand! Choose Keep my cards so you don't swap them.";
 const a=P.legal(t,0),call=a.find(x=>x.type==='call');
 if(t.variant==='holdem'){if(t.street===0)return "You have an ace and a king in the same suit. "+(call?"Match the "+call.amount+" chips with Call to stay in the hand.":"Tap Check if nobody has added more chips than you.");if(t.street===1)return "Look at the three shared cards. You now have five cards in order, all spades — a straight flush! "+(call?'Tap Call to match the bet.':'Tap Check to see the next card.');return "The new shared card is available to everyone. Your strongest five cards are still a straight flush. "+(call?'Call to stay in.':'Check to continue.')}
 return "You have three aces and two kings. That's a full house! "+(call?'Match the bet with Call.':'Tap Check to continue.');
}
function actionLabel(t,a){return a.type==='fold'?'Fold':a.type==='check'?'Check':a.type==='call'?'Call '+fmt(a.amount):a.type==='raise'?(t.toCall?'Raise · '+fmt(a.amount):'Bet '+fmt(a.amount)):a.type==='doneDraw'?'Keep my cards':a.type}
async function move(a){if(busy)return;const t=gameTable();if(!t)return;window.CardHaptics?.play();if(mode==='practice'){if(!t.lesson)window.CUCoachAnalyzer?.note(t,0,a);if(P.apply(t,0,a)){P.bots(t);drawGame()}return}let w=W.wallet();if(!w.active)return;await save({action:'move',tableId:w.active.id,rev:t.rev,move:a})}
function drawGame(){
 let t=gameTable();if(!t){showTab('play');return}
 const v=P.view(t,0),done=t.phase==='end';
 $('pkGameTitle').textContent=label(t.variant);$('pkGameMode').textContent=t.lesson?'Coach Max · free practice':mode==='practice'?'Casual · practice chips':'Chip Poker · saved hand';
 $('pkCoachBubble').hidden=!t.lesson;$('pkCoachText').textContent=t.lesson?coachText(t):'';
 const seats=$('pkSeats');seats.replaceChildren();
 for(let i=1;i<t.n;i++){let box=el('div','pk-seat'+(t.actor===i?' current':'')+(t.folded[i]?' folded':''));box.append(el('b','','🤖 '+['','James','Michael','Alex','Sam','Taylor'][i]),el('small','',fmt(t.stacks[i])+' chips'+(t.folded[i]?' · Folded':'')));let cards=el('div','pk-mini');if(done&&v.revealed[i])for(const c of v.revealed[i])cards.append(face(c));else if(!t.folded[i])for(let j=0;j<t.h[i].length;j++)cards.append(face(null,null,true));if(done&&v.ranks?.[i])box.append(el('small','',P.names[v.ranks[i][0]]));box.append(cards);seats.append(box)}
 $('pkPot').textContent='◉ '+fmt(v.pot);$('pkStreet').textContent=streetName(t);$('pkBoard').replaceChildren();if(t.variant==='holdem'){for(let i=0;i<5;i++)$('pkBoard').append(face(t.board[i]||null,null,false,!t.board[i]))}
 $('pkTurn').textContent=done?(v.winners.includes(0)?'You won'+(v.winners.length>1?' a share of the pot!':'!'):t.reason):t.phase==='draw'?'Tap a card to exchange it · '+(3-t.drawCount[0])+' left':v.toCall?'Your turn · '+fmt(v.toCall)+' chips to match':'Your turn · Check or bet';
 C.identity($('pkPlayer'),C.profileName('You'),true);$('pkStack').textContent='◉ '+fmt(t.stacks[0])+' chips';
 const h=$('pkHand');h.replaceChildren();for(const c of t.h[0]){const a=v.legal.find(x=>x.type==='replace'&&x.id===c.id);let e=face(c,!busy&&a?()=>move(a):null);if(!busy&&a)window.CardHaptics?.mark(e);h.append(e)}
 $('pkStrength').textContent='Your hand: '+handName(t);
 const actions=$('pkActions');actions.replaceChildren();for(const a of v.legal.filter(a=>a.type!=='replace')){let preferred=t.lesson&&(a.type==='call'||a.type==='check'||a.type==='doneDraw'),b=button(actionLabel(v,a),()=>move(a),preferred||a.type==='call'||a.type==='check'||a.type==='doneDraw'?'pk-gold':'');b.disabled=busy;window.CardHaptics?.mark(b);actions.append(b)}
 try{hubPoker(t,v,done)}catch(e){} $('pkResult').hidden=!done;$('pkAbandon').hidden=done||mode==='practice';$('pkAbandon').disabled=busy;
 if(done){
  if(mode==='practice'&&!practiceRecorded){practiceRecorded=true;W.practice(t);refreshWallet()}
  let r=$('pkResult');r.dataset.won=v.winners.includes(0)?'1':'0';r.replaceChildren(el('h2','',v.winners.includes(0)?'Hand won!':'Hand complete'),el('p','pk-result-line',mode==='chips'?'Returned to wallet: ◉ '+fmt(t.stacks[0]):'Practice chips: ◉ '+fmt(t.stacks[0])),el('p','',v.ranks?.[0]?('Your best hand: '+P.names[v.ranks[0][0]]):'You can review the rules before your next hand.'));
  let buttons=el('div','pk-result-actions');buttons.append(button('Lobby',()=>showTab('play')),button(mode==='practice'?'New practice hand':'Choose next table',()=>{if(mode==='practice')free(false);else showTab('play')},'pk-gold'));if(mode==='chips'&&W.wallet().chips<P.STACKS[0])buttons.append(button('Get more chips →',()=>showTab('shop')));r.append(buttons);{let tear=el('div','cu-tear-slot');r.append(tear);window.CUCosmetics?.tearAce?.(tear)}if(mode==='practice'&&!t.lesson&&window.CUCoachAnalyzer){CUCoachAnalyzer.end({won:v.winners.includes(0)});CUCoachAnalyzer.offer(buttons)}
 }
}
$('pkAbandon').onclick=async()=>{let w=W.wallet();if(!w.active||!confirm('Fold and leave this hand? Unused chips return to your poker wallet.'))return;await save({action:'leave',tableId:w.active.id,rev:w.active.table.rev})};
for(let i=P.names.length-1;i>=0;i--){let row=el('div','pk-rank-row');row.append(el('b','',P.names[i]),el('span','pk-muted',String(i+1)));$('pkRankList').append(row)}
C.sprite('gold-luxury','p/AS')&&$('pkHeroAce').insertAdjacentHTML('beforeend',C.sprite('gold-luxury','p/AS'));
C.sprite('gold-luxury','p/KH')&&$('pkHeroKing').insertAdjacentHTML('beforeend',C.sprite('gold-luxury','p/KH'));
function changed(){refreshWallet();if(!busy){if(screen==='game')drawGame();else if(tab==='shop')renderShop();else if(tab==='stats')renderStats()}}
window.addEventListener('cu-cloud-applied',changed);window.addEventListener('cu-economy-change',changed);window.addEventListener('cu-cloud-status',refreshWallet);window.addEventListener('cu-style-change',()=>{if(screen==='game'&&!busy)drawGame()});window.addEventListener('storage',e=>{if(e.key===E.KEY)changed()});
showTab(new URLSearchParams(location.search).get('shop')==='1'?'shop':'play');navSetup();if(new URLSearchParams(location.search).get('coach')==='1')free(true);else if(new URLSearchParams(location.search).get('replay')==='1')free(false);
})();
