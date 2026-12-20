/* Card Universe — Canasta table (phone first). Needs canasta-engine.js.
   CUCanastaTable.mount(host,{players,level,target,names,avatars,onEnd,onExit}) runs a match against bots in host.
   Returns {destroy, rules}. English text only: locales.js translates it on screen. */
(function(){'use strict';
const E=window.CanastaEngine,H=E.helpers;
const RANK_ORDER=['3','4','5','6','7','8','9','10','J','Q','K','A','2','JK'];
const esc=x=>String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=n=>(n<0?'−':'')+Math.abs(n).toLocaleString('en-US');
function suitClass(c){return {'♠':'suit-spade','♣':'suit-club','♥':'suit-heart','♦':'suit-diamond'}[c.s]||''}
function cardFace(c,extra=''){
 if(!c)return '<div class="card back '+extra+'"><b>♠</b>'+(window.CUCosmetics?.back?.(false)||'')+'</div>';
 if(c.r==='JK')return '<div class="card joker '+extra+'" data-id="'+c.id+'"><span class="corner">★</span><span class="pip"><span class="rank-mark">★</span><span class="joker-word">JOKER</span></span><span class="corner br">★</span></div>';
 let art=window.CUCosmetics?.hand?.(c)||'';
 return '<div class="card '+(H.isRed3(c)||c.s==='♥'||c.s==='♦'?'red ':'')+suitClass(c)+' '+extra+'" data-id="'+c.id+'"><span class="corner">'+c.r+'<br>'+c.s+'</span><span class="pip"><span class="rank-mark">'+c.r+'</span><span class="suit-mark">'+c.s+'</span></span><span class="corner br">'+c.r+'<br>'+c.s+'</span>'+art+'</div>';
}
const RULES=['Canasta','Canasta is played with two 52-card decks and four jokers (108 cards). Jokers and twos are wild. With 4 players you play in partnerships (you and the player opposite); with 2 or 3 players everyone plays alone. 2 players get 15 cards each, 3 players 13 and 4 players 11.\n'+
 'On your turn, either draw from the stock (2 cards in a 2-player game) or take the whole discard pile, then meld if you want and end by discarding one card.\n'+
 'A meld is 3 or more cards of the same rank, from fours to aces. It needs at least 2 natural cards and may hold at most 3 wild cards. Your side has one meld per rank; add more cards to it later. A meld of 7 or more cards is a canasta: 500 points if it is natural (no wild cards), 300 if it is mixed.\n'+
 'Your side’s first meld of each hand must be worth a minimum: 15 points with a negative score, 50 from 0, 90 from 1,500 and 120 from 3,000. Card values: joker 50, ace and two 20, king to eight 10, seven to four and black three 5.\n'+
 'Taking the pile: you must use the top card in a meld at once. Normally a natural card plus a wild card, a natural pair, or your side’s meld of that rank is enough. The pile is frozen (a natural pair matching the top card is needed) while it holds a wild card and until your side has melded. You cannot take the pile when its top card is a black three or a wild card, or when you hold one card and the pile has only one card.\n'+
 'Red threes are bonus cards: they go face up in front of you at once and you get a replacement card. Each is worth 100 points (all four: 800), but they count against your side if it has not melded by the end of the hand. Black threes block the pile for the next player and can only be melded (3 or 4 of them, no wild cards) when you go out.\n'+
 'You go out by getting rid of your last card, with or without a discard. You need at least one canasta on your side to go out (two in a 2-player game). Going out scores 100, or 200 if you meld your whole hand in one turn without having melded before (going out concealed). The hand also ends when the stock runs out and the player to move cannot or will not take the pile.\n'+
 'Score: the value of your melded cards plus bonuses, minus the cards left in your side’s hands. The first side to reach the target (5,000 classic, or 2,500 for a shorter game) wins; if several reach it in the same hand, the highest score wins.'];


/* Interactive lesson: real engine positions, Coach Max explains, the player makes each move. */
const C=id=>{let m=id.match(/^(10|[2-9JQKA]|JK)(.)(.)$/);let r=m[1],su=m[2];return {id,r,s:su,v:['2','3','4','5','6','7','8','9','10','J','Q','K','A','JK'].indexOf(r)}};
function lessonState(hand,o={}){
 let s=E.create(2,7,{target:5000});
 s.h=[hand.map(C),(o.opp||['4♣b','6♦b','7♠b','8♥b','10♣b','J♦b','5♥b','9♦b','Q♠b','A♣b','6♠b']).map(C)];
 s.deck=(o.deck||['5♦b','7♥b','6♥b','8♠b','10♥b','J♣b','4♥b','9♣b']).map(C);s.discard=(o.discard||['7♣a']).map(C);s.frozen=!!o.frozen;
 s.melds=[(o.melds||[]).map(m=>({r:m[0],cards:m[1].map(C)})),(o.oppMelds||[]).map(m=>({r:m[0],cards:m[1].map(C)}))];
 s.initial=[!!(o.melds&&o.melds.length),!!(o.oppMelds&&o.oppMelds.length)];s.red3=[[],[]];s.meldedBy=[s.initial[0],false];s.minimum=[50,50];
 s.actor=0;s.phase=o.phase||'draw';s.drawnThisTurn=[];s.tookPile=false;return s;
}
const TUTORIAL=[
 {text:'Welcome to Canasta! You collect cards of the same rank into melds, and a meld of seven cards is a canasta, worth big points. Every turn has three parts: draw, meld if you can, then discard one card. Start by tapping Draw. In a two-player game you take two cards.',
  setup:()=>lessonState(['K♠a','K♥a','K♣a','9♠a','9♥a','JK1a','5♣a','7♦a','Q♦a','4♠a','A♥a','6♣a','8♦a','10♠a','J♥a']),
  allow:a=>a.type==='draw',hint:'Tap Draw to take two cards from the stock.',done:s=>s.phase==='play',ok:'Nice. Now you have 17 cards.'},
 {text:'Your first meld of a hand must be worth at least 50 points. Kings are 10 each, nines 10 and a joker 50. Jokers and twos are wild: they stand in for any rank. Select your three kings, your two nines and the joker, then tap Meld.',
  allow:a=>a.type==='meld'||a.type==='add',hint:'Select K K K and 9 9 plus the joker (★), then tap Meld. A meld needs at least two real cards of its rank.',done:s=>s.initial[0],ok:'Great: 30 + 70 = 100 points, well over the 50 you needed.'},
 {text:'End your turn by discarding one card. Pick a card that will not help your opponent. Select the 5♣ and tap Discard.',
  allow:a=>a.type==='discard',hint:'Select one card, then tap Discard.',done:s=>s.phase==='draw',ok:'Your turn is over. Next, the most exciting move in Canasta: taking the pile.'},
 {text:'The discard pile can be huge. You may take it all if you can use its top card in a meld right away. The top card is a queen and you hold two queens. Select both queens and tap Take pile.',
  setup:()=>lessonState(['Q♣a','Q♥a','5♠a','8♣a','4♦a','6♥a'],{discard:['8♥a','J♠a','4♣a','A♦a','10♣a','Q♠a'],melds:[['K',['K♠a','K♥a','K♣a']]]}),
  allow:a=>a.type==='pickup',hint:'Select your two queens, then tap Take pile.',done:s=>s.phase==='play',ok:'You took 6 cards! The queen went straight into a new meld.'},
 {text:'You can add cards to your side’s melds whenever it is your turn. Select your K♦, then tap your meld of kings.',
  setup:()=>lessonState(['K♦a','5♠a','8♣a','4♦a','6♥a','2♥a'],{phase:'play',melds:[['K',['K♠a','K♥a','K♣a']],['Q',['Q♣a','Q♥a','Q♠a']]]}),
  allow:a=>a.type==='add'||a.type==='meld',hint:'Select K♦, then tap the kings meld in your area (the card with the 3 badge).',done:s=>s.melds[0].some(m=>m.r==='K'&&m.cards.length===4),ok:'Your kings meld has four cards now.'},
 {text:'Sometimes you cannot take the pile. A wild card in the pile freezes it (it is drawn sideways): then you need a natural pair matching the top card. A black three on top blocks the pile for one turn. Here the top card is a black three, so tap Draw instead.',
  setup:()=>lessonState(['3♠a','7♥a','7♦a','J♣a','10♦a','A♠a'],{discard:['9♣a','2♣a','7♠a','3♣a'],frozen:true,melds:[['K',['K♠a','K♥a','K♣a']]]}),
  allow:a=>a.type==='draw',hint:'The black three blocks the pile. Tap Draw.',done:s=>s.phase==='play',ok:'Right. Black threes are good discards when the pile is big: the next player cannot take it.'},
 {text:'To go out you need at least one canasta (two in a two-player game). You have a canasta of aces and six kings. Add your last king to make a second canasta: select K♦ and tap the kings meld.',
  setup:()=>lessonState(['K♦a','5♠a'],{phase:'play',melds:[['A',['A♠a','A♥a','A♣a','A♦a','A♠b','A♥b','A♦b']],['K',['K♠a','K♥a','K♣a','K♠b','K♥b','2♣a']]]}),
  allow:a=>a.type==='add'||a.type==='meld',hint:'Select K♦, then tap your kings meld.',done:s=>s.melds[0].filter(m=>m.cards.length>=7).length>=2,ok:'Two canastas! The aces are natural (500 points), the kings hold a wild card, so they are mixed (300).'},
 {text:'Now discard your last card to go out. Going out ends the hand and earns 100 more points. Select 5♠ and tap Discard.',
  allow:a=>a.type==='discard',hint:'Select 5♠, then tap Discard.',done:s=>s.phase!=='play',ok:''}
];

function mount(host,opts){
 opts=opts||{};
 const n=[2,3,4].includes(opts.players)?opts.players:4,level=opts.level||'normal',target=opts.target===2500?2500:5000;
 const names=(opts.names||['You','James','Michael','Alex']).slice(0,n),avatars=(opts.avatars||['🙂','🔥','❄️','🐍']).slice(0,n);
 const lesson=opts.tutorial?TUTORIAL:null;let step=0,stepDone=false;
 let s=lesson?lesson[0].setup():E.create(n,opts.seed,{target}),sel=new Set(),timer=null,epoch=0,msg='',flash='',sortWild=true,destroyed=false,lastRev=-1,toast=null;
 const pace=opts.pace>0?opts.pace:1; // tests run faster
 const levels=Array.from({length:n},(_,i)=>i?(opts.levels?.[i]||level):null);
 const root=document.createElement('div');root.className='cu-ng cu-canasta';root.dataset.players=n;host.appendChild(root);
 const teamName=t=>n===4?(t===H.teamOf(s,0)?'You & '+names[2]:names[1]+' & '+names[3]):names[t];
 const myTeam=()=>H.teamOf(s,0);
 // equipped table from the shop (card designs come through CUCosmetics.hand/back)
 let equipTable=null;const readEquip=()=>{try{equipTable=window.CUEconomy?.read?.()?.equip?.table||null}catch(e){equipTable=null}};readEquip();
 const onStyle=()=>{readEquip();render()};window.addEventListener('cu-style-change',onStyle);
 function skin(){let el=root.querySelector('.cu-table-surface');if(el&&equipTable&&window.CUCosmetics?.surface)window.CUCosmetics.surface(el,equipTable)}
 function later(fn,ms){let e=epoch;clearTimeout(timer);timer=setTimeout(()=>{if(e===epoch&&!destroyed)fn()},ms)}
 function act(a,p=0){if(lesson&&p===0){let st=lesson[step];if(stepDone||!st.allow(a,s)){msg=stepDone?'Tap Next to continue.':st.hint;render();return false}}
  if(!E.apply(s,p,a))return false;if(lesson){let st=lesson[step];if(st.done(s)){stepDone=true}}if(p===0){sel.clear()}afterMove(p,a);return true}
 function afterMove(p,a){
  if(p!==0||a.type==='discard'||a.type==='meld'&&a.discard)flash=describe(p,a);
  render();schedule();
 }
 function describe(p,a){
  let who=p===0?'You':names[p];
  if(a.type==='draw')return who+(p===0?' draw':' draws')+(n===2?' two cards.':' a card.');
  if(a.type==='pickup')return who+(p===0?' take':' takes')+' the discard pile ('+(s.pileTaken||0)+' cards).';
  if(a.type==='meld'||a.type==='add')return who+(p===0?' meld.':' melds.');
  if(a.type==='discard'){let c=s.discard[s.discard.length-1];return who+(p===0?' discard ':' discards ')+(c?label(c):'')+'.'}
  return '';
 }
 const label=c=>c.r==='JK'?'a joker':c.r+c.s;
 function schedule(){
  clearTimeout(timer);epoch++;
  if(destroyed)return;
  if(lesson){if(s.phase==='scored'||s.phase==='end')lessonEnd();return}
  if(s.phase==='end'){showEnd();return}
  if(s.phase==='scored'){showHandScore();return}
  if(s.actor!==0&&s.actor>=0){
   let p=s.actor;later(()=>{let a=E.botAction(s,p,levels[p]);if(!a||!E.apply(s,p,a)){a={type:'discard',id:s.h[p][0]?.id};if(!E.apply(s,p,a))return}flash=describe(p,a);render();schedule()},(s.phase==='draw'?650:750)*pace);
  }
 }
 /* ---- selection helpers ---- */
 function selected(){return s.h[0].filter(c=>sel.has(c.id))}
 // turn the selected cards into new melds and additions to your side's melds
 function buildMeld(cards){
  let t=myTeam(),groups={},wild=[];for(const c of cards){if(H.isWild(c))wild.push(c);else (groups[c.r]=groups[c.r]||[]).push(c)}
  let melds=[],adds=[],mine=new Map(s.melds[t].map((m,i)=>[m.r,i]));
  let entries=Object.entries(groups).sort((a,b)=>a[1].length-b[1].length);
  for(const [r,g] of entries){
   if(mine.has(r)&&r!=='3'){adds.push({meld:mine.get(r),ids:g.map(c=>c.id)});continue}
   let ids=g.map(c=>c.id);
   while(ids.length<3&&wild.length)ids.push(wild.shift().id);
   melds.push(ids);
  }
  // spare wild cards: new melds first (up to three wild cards each), then existing melds
  for(const w of wild.slice()){
   let m=melds.find(ids=>{let cs=ids.map(id=>s.h[0].find(c=>c.id===id));return cs[0]&&cs[0].r!=='3'&&cs.filter(H.isWild).length<3&&cs.filter(c=>!H.isWild(c)).length>=2});
   if(m){m.push(w.id);wild.splice(wild.indexOf(w),1);continue}
   let i=s.melds[t].findIndex(x=>x.r!=='3'&&x.cards.filter(H.isWild).length+(adds.find(a=>a.meld===s.melds[t].indexOf(x))?.ids.filter(id=>H.isWild(s.h[0].find(c=>c.id===id))).length||0)<3);
   if(i>=0){let ad=adds.find(a=>a.meld===i);if(ad)ad.ids.push(w.id);else adds.push({meld:i,ids:[w.id]});wild.splice(wild.indexOf(w),1)}
  }
  if(wild.length)return null;
  return {type:'meld',melds,adds};
 }
 function pickupFromSelection(){
  let c=H.top(s);if(!c)return null;let cards=selected();if(!cards.length)return E.pickupOptions(s,0)[0]||null;
  let base=cards.filter(x=>x.r===c.r||H.isWild(x));let rest=cards.filter(x=>!base.includes(x));
  let t=myTeam(),mi=s.melds[t].findIndex(m=>m.r===c.r);
  let a=mi>=0?{type:'pickup',to:mi}:{type:'pickup',ids:base.map(x=>x.id)};
  if(rest.length){let m=buildMeld(rest);if(!m)return null;a.melds=m.melds;a.adds=m.adds}
  if(mi>=0&&base.length){a.adds=(a.adds||[]).concat([{meld:mi,ids:base.map(x=>x.id)}])}
  return a;
 }
 /* ---- rendering ---- */
 function meldHTML(m,i,mine){
  let nat=m.cards.filter(c=>!H.isWild(c)),w=m.cards.length-nat.length,c=nat[0]||m.cards[0],canasta=m.cards.length>=7,natural=!w;
  let cls='cn-meld'+(canasta?(natural?' canasta natural':' canasta mixed'):'')+(mine?' mine':'');
  let face=canasta?'<div class="card cn-canasta-card '+(natural?'red':'')+'"><span class="pip"><span class="rank-mark">'+m.r+'</span></span></div>':cardFace(c);
  let title=m.r+' meld: '+m.cards.length+' cards'+(w?', '+w+' wild':'')+(canasta?(natural?', natural canasta':', mixed canasta'):'');
  return '<button type="button" class="'+cls+'" data-meld="'+i+'" '+(mine?'':'tabindex="-1"')+' aria-label="'+esc(title)+'" title="'+esc(title)+'">'+face+'<span class="cn-count">'+m.cards.length+'</span>'+(w?'<span class="cn-wild">+'+w+'★</span>':'')+'</button>';
 }
 function red3HTML(t){return s.red3[t].length?'<span class="cn-red3" title="Red threes">'+s.red3[t].map(()=>'<b>3♥</b>').join('')+'</span>':''}
 function teamBlock(t,mine){
  let ms=s.melds[t];
  let head='<div class="cn-team-head"><b>'+esc(teamName(t))+'</b><span>'+fmt(s.totals[t])+'</span>'+red3HTML(t)+(s.initial[t]?'':'<small class="cn-need">First meld '+s.minimum[t]+'+</small>')+'</div>';
  return '<div class="cn-team'+(mine?' mine':'')+'" data-team="'+t+'">'+head+'<div class="cn-melds">'+(ms.length?ms.map((m,i)=>meldHTML(m,i,mine)).join(''):'<span class="cn-empty">'+(mine?'Your melds appear here':'No melds yet')+'</span>')+'</div></div>';
 }
 function seatChip(p){
  let cur=s.actor===p&&s.phase!=='scored'&&s.phase!=='end',partner=n===4&&p===2;
  return '<div class="cn-seat'+(cur?' current':'')+'" data-player="'+p+'"><span class="avatar">'+esc(avatars[p])+'</span><b data-user-text>'+esc(names[p])+'</b><small>'+s.h[p].length+' cards'+(partner?' · partner':'')+'</small></div>';
 }
 function statusText(){
  if(s.phase==='scored'||s.phase==='end')return 'Hand over.';
  if(s.actor!==0)return names[s.actor]+' is playing…';
  let t=myTeam();
  if(s.phase==='draw'){
   if(!s.deck.length)return 'The stock is empty: take the pile or end the hand.';
   return 'Your turn: draw from the stock or take the discard pile.';
  }
  let base=!s.initial[t]?'Meld at least '+s.minimum[t]+' points for your first meld, or discard to end your turn.':'Select cards to meld or add to your melds, then discard one card.';
  return base;
 }
 function render(){
  if(destroyed)return;
  let t=myTeam(),others=[];for(let p=1;p<n;p++)others.push(p);
  let oppTeams=[];for(let x=0;x<s.teams;x++)if(x!==t)oppTeams.push(x);
  let top=H.top(s),pileCls='cn-pile'+(s.frozen?' frozen':'')+(top&&H.isBlack3(top)?' blocked':'');
  let canAct=s.actor===0&&(s.phase==='draw'||s.phase==='play');
  let hand=s.h[0].slice().sort((a,b)=>RANK_ORDER.indexOf(a.r)-RANK_ORDER.indexOf(b.r)||(a.s<b.s?-1:a.s>b.s?1:0));
  let drawn=new Set(s.drawnThisTurn||[]);
  root.innerHTML=
   '<div class="cn-head"><div class="cn-seats">'+others.map(seatChip).join('')+'</div>'+
   '<div class="cn-meta"><span>Hand '+s.hand+'</span><span>Target '+fmt(s.target)+'</span><button type="button" class="cn-rules-btn" data-act="rules">Rules</button></div></div>'+
   '<div class="cn-board cu-table-surface">'+oppTeams.map(x=>teamBlock(x,false)).join('')+
   '<div class="cn-center"><div class="cn-stock" aria-label="Stock: '+s.deck.length+' cards">'+(s.deck.length?cardFace(null,'cn-back'):'<div class="cn-slot">Empty</div>')+'<small>Stock '+s.deck.length+'</small></div>'+
   '<div class="'+pileCls+'" aria-label="Discard pile">'+(s.discard.length>1&&s.frozen?'<div class="cn-frozen-card" aria-hidden="true"></div>':'')+(top?cardFace(top,'cn-top'):'<div class="cn-slot">Pile</div>')+'<small>Pile '+s.discard.length+(s.frozen?' · frozen':top&&H.isBlack3(top)?' · blocked':'')+'</small></div>'+
   '<div class="cn-flash" aria-live="polite">'+esc(flash)+'</div></div>'+
   teamBlock(t,true)+'</div>'+
   (lesson?coachHTML():'')+'<div class="cn-status" role="status">'+esc(msg||statusText())+'</div>'+
   '<div class="cn-actions">'+actionsHTML(canAct)+'</div>'+
   '<div class="cn-handwrap"><div class="cn-hand-head"><b>Your hand</b><small>'+s.h[0].length+' cards'+(sel.size?' · '+sel.size+' selected':'')+'</small>'+(sel.size?'<button type="button" data-act="clear" class="cn-link">Clear</button>':'')+'</div>'+
   '<div class="cn-hand" role="group" aria-label="Your hand">'+hand.map(c=>'<button type="button" class="cn-card'+(sel.has(c.id)?' selected':'')+(drawn.has(c.id)?' fresh':'')+'" data-card="'+c.id+'" aria-pressed="'+sel.has(c.id)+'" aria-label="'+esc(c.r==='JK'?'Joker':c.r+' '+c.s)+'">'+cardFace(c)+'</button>').join('')+'</div></div>';
  msg='';
  skin();
  window.CUCosmetics?.identity?.(root.querySelector('.cn-team.mine .cn-team-head b'));
 }

 function coachHTML(){let st=lesson[step];return '<div class="ng-coach" role="note"><span class="ng-coach-pic" aria-hidden="true"></span><div><b>Coach Max · Step '+(step+1)+' of '+lesson.length+'</b><p>'+esc(stepDone&&st.ok?st.ok:st.text)+'</p>'+(stepDone&&step<lesson.length-1?'<button type="button" class="primary" data-act="next">Next</button>':'')+'</div><button type="button" class="ng-coach-exit" data-act="leave" aria-label="Leave the lesson">✕</button></div>'}
 function nextStep(){step++;stepDone=false;sel.clear();msg='';flash='';let st=lesson[step];if(st.setup)s=st.setup();render()}
 function lessonEnd(){render();dialog('Lesson complete','<p class="cn-big">You went out!</p><p>That is the heart of Canasta: meld, take the pile when it is worth it, build canastas and go out before your opponents. With four players you play with the partner opposite you and share melds. The full rules are always under Rules.</p>',[{text:'Play a match',primary:true,fn:()=>opts.onExit?.('play')},{text:'All games',fn:()=>opts.onExit?.()}]);try{opts.onEnd?.({game:'canasta',tutorial:true,completed:true})}catch(e){}}
 function actionsHTML(canAct){
  if(!canAct)return '<button type="button" disabled>Waiting…</button>';
  if(s.phase==='draw'){
   let pick=pickupFromSelection(),why=pick?E.actionError(s,0,pick):pileWhy();
   return '<button type="button" class="primary" data-act="draw" '+(s.deck.length?'':'disabled')+'>Draw'+(n===2?' 2':'')+'</button>'+
    '<button type="button" data-act="pickup" '+(pick&&!why?'':'disabled')+' title="'+esc(why||'')+'">Take pile ('+s.discard.length+')</button>'+
    (E.legal(s,0).some(a=>a.type==='stop')?'<button type="button" data-act="stop">End hand</button>':'');
  }
  let cards=selected(),meld=cards.length?buildMeld(cards):null,meldErr=cards.length?(meld?E.actionError(s,0,meld):'Too many wild cards for these melds.'):'Select cards to meld.';
  let out=E.goOutPlan(s,0);
  let canDiscard=cards.length===1&&!E.actionError(s,0,{type:'discard',id:cards[0].id});
  return '<button type="button" data-act="meld" '+(meld&&!meldErr?'':'disabled')+' title="'+esc(meldErr||'')+'">Meld</button>'+
   '<button type="button" class="primary" data-act="discard" '+(canDiscard?'':'disabled')+'>Discard</button>'+
   (out?'<button type="button" class="cn-out" data-act="out">Go out</button>':'');
 }
 function pileWhy(){let c=H.top(s);if(!c)return 'The discard pile is empty.';let a={type:'pickup',ids:[]};return E.actionError(s,0,a)||'You need matching cards to take the pile.'}
 /* ---- input ---- */
 root.addEventListener('click',e=>{
  let b=e.target.closest('button');if(!b||b.disabled)return;
  if(b.dataset.card){if(sel.has(b.dataset.card))sel.delete(b.dataset.card);else sel.add(b.dataset.card);render();return}
  let x=b.dataset.act;
  if(x==='rules'){showRules();return}
  if(x==='clear'){sel.clear();render();return}
  if(x==='next'){nextStep();return}
  if(x==='leave'){opts.onExit?.();return}
  if(s.actor!==0)return;
  if(x==='draw'){act({type:'draw'});return}
  if(x==='stop'){act({type:'stop'});return}
  if(x==='pickup'){let a=pickupFromSelection();let err=a?E.actionError(s,0,a):pileWhy();if(err){msg=err;render();return}act(a);return}
  if(x==='discard'){let c=selected()[0];if(c)act({type:'discard',id:c.id});return}
  if(x==='out'){let a=E.goOutPlan(s,0);if(a)act(a);return}
  if(x==='meld'){let m=buildMeld(selected());let err=m?E.actionError(s,0,m):'Too many wild cards.';if(err){msg=err;render();return}act(m);return}
  if(b.dataset.meld!==undefined&&b.closest('.cn-team.mine')){
   if(!sel.size||s.phase!=='play'){if(s.phase==='draw'&&!sel.size){let i=Number(b.dataset.meld),c=H.top(s);if(c&&s.melds[myTeam()][i]?.r===c.r){let a={type:'pickup',to:i};let err=E.actionError(s,0,a);if(err){msg=err;render()}else act(a)}}return}
   let a={type:'add',meld:Number(b.dataset.meld),ids:[...sel]};let err=E.actionError(s,0,a);if(err){msg=err;render();return}act(a);
  }
 });
 /* ---- dialogs ---- */
 function dialog(title,body,buttons){
  closeDialog();let d=document.createElement('div');d.className='cn-dialog';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');
  d.innerHTML='<div class="cn-dialog-box"><h2>'+esc(title)+'</h2>'+body+'<div class="cn-dialog-actions">'+buttons.map((x,i)=>'<button type="button" data-i="'+i+'" class="'+(x.primary?'primary':'')+'">'+esc(x.text)+'</button>').join('')+'</div></div>';
  d.addEventListener('click',e=>{let b=e.target.closest('[data-i]');if(b){let f=buttons[Number(b.dataset.i)].fn;closeDialog();f&&f()}});
  root.appendChild(d);d.querySelector('button.primary,button')?.focus();
 }
 function closeDialog(){root.querySelectorAll('.cn-dialog').forEach(x=>x.remove())}
 function showRules(){dialog('Canasta rules','<div class="cn-rules">'+RULES[1].split('\n').map(p=>'<p>'+esc(p)+'</p>').join('')+'</div>',[{text:'Close',primary:true}])}
 function scoreTable(res){
  let rows=[['Meld cards','melds'],['Canastas','canastas'],['Red threes','red3'],['Going out','out'],['Cards left in hand','hand'],['This hand','total']];
  let teams=res.rows.map((_,t)=>t);
  return '<table class="cn-score"><thead><tr><th></th>'+teams.map(t=>'<th>'+esc(teamName(t))+'</th>').join('')+'</tr></thead><tbody>'+
   rows.map(([l,k])=>'<tr'+(k==='total'?' class="sum"':'')+'><td>'+l+'</td>'+res.rows.map(r=>'<td>'+fmt(r[k])+'</td>').join('')+'</tr>').join('')+
   '<tr class="total"><td>Match total</td>'+res.totals.map(v=>'<td>'+fmt(v)+'</td>').join('')+'</tr></tbody></table>';
 }
 function howText(res){if(res.outBy<0)return 'The stock ran out.';let who=res.outBy===0?'You':names[res.outBy];return who+(res.outBy===0?' went out':' went out')+(res.how==='concealed'?' concealed!':'.')}
 function showHandScore(){
  render();let res=s.handResult;
  dialog('Hand '+s.hand+' scores','<p>'+esc(howText(res))+'</p>'+scoreTable(res)+'<p class="cn-small">First to '+fmt(s.target)+' wins.</p>',[{text:'Next hand',primary:true,fn:()=>{E.apply(s,0,{type:'nextHand'});flash='';sel.clear();render();schedule()}}]);
 }
 let ended=false;
 function showEnd(){
  render();if(ended)return;ended=true;
  let won=s.winners.includes(0),res=s.handResult;
  let msgEnd=won?(s.winners.length>(n===4?2:1)?'A shared win!':'You win the match!'):(s.winners.map(p=>names[p]).filter((x,i,a)=>a.indexOf(x)===i).join(' & ')+(s.winners.length>1?' win the match.':' wins the match.'));
  if(n===4&&!won)msgEnd=names[1]+' & '+names[3]+' win the match.';
  if(n===4&&won)msgEnd='You and '+names[2]+' win the match!';
  try{opts.onEnd?.({game:'canasta',won,draw:false,winners:s.winners.slice(),totals:s.totals.slice(),hands:s.history.length,players:n,level,canastas:countMyCanastas(),stats:{wentOut:s.history.filter(h=>h.outBy===0).length,concealed:s.history.filter(h=>h.outBy===0&&h.how==='concealed').length}})}catch(e){console.error(e)}
  dialog('Match complete','<p class="cn-big">'+esc(msgEnd)+'</p>'+(res?scoreTable(res):''),[{text:'Play again',primary:true,fn:()=>{restart()}},{text:'All games',fn:()=>opts.onExit?.()}]);
 }
 function countMyCanastas(){let t=myTeam();return s.history.reduce((a,h)=>a+h.rows[t].natural+h.rows[t].mixed,0)}
 function restart(){ended=false;s=E.create(n,undefined,{target});sel.clear();flash='';closeDialog();render();schedule()}
 render();schedule();
 return {destroy(){destroyed=true;window.removeEventListener('cu-style-change',onStyle);clearTimeout(timer);root.remove()},rules:showRules,state:()=>s};
}
window.CUCanastaTable={mount,tutorial:(host,o)=>mount(host,{...(o||{}),players:2,tutorial:true}),rules:RULES,meta:{id:'canasta',name:'Canasta',players:[2,3,4],tagline:'Meld sets and build canastas · 1–3 bots'}};
})();
