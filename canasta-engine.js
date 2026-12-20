/* Card Universe — Canasta engine (classic rules). Pure logic, no DOM. Works in the browser and in Node.
   2 players: 15 cards, draw 2, two canastas to go out. 3 players: 13 cards. 4 players: 11 cards, partners (seats 0+2 vs 1+3). */
(function(root){'use strict';
const SU=['♠','♥','♦','♣'],R=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const MELD_RANKS=['4','5','6','7','8','9','10','J','Q','K','A'];
const TARGETS=[5000,2500];

function rng(seed){let x=Number(seed)>>>0;return ()=>{x=(x+0x6D2B79F5)>>>0;let t=Math.imul(x^(x>>>15),x|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296}}
function nextRandom(s){if(!s.seedState&&s.seedState!==0)return Math.random();let x=s.seedState>>>0;x=(x+0x6D2B79F5)>>>0;s.seedState=x;let t=Math.imul(x^(x>>>15),x|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296}
function shuffle(a,r){for(let i=a.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function makeDeck(){let a=[];for(const d of ['a','b']){for(const s of SU)for(const r of R)a.push({id:r+s+d,r,s,v:R.indexOf(r)});a.push({id:'JK1'+d,r:'JK',s:'★',v:13});a.push({id:'JK2'+d,r:'JK',s:'★',v:13})}return a}

const isWild=c=>c.r==='2'||c.r==='JK';
const isRed=c=>c.s==='♥'||c.s==='♦';
const isRed3=c=>c.r==='3'&&isRed(c);
const isBlack3=c=>c.r==='3'&&!isRed(c);
function value(c){if(c.r==='JK')return 50;if(c.r==='2'||c.r==='A')return 20;if(['8','9','10','J','Q','K'].includes(c.r))return 10;if(isRed3(c))return 0;return 5}
const sum=cards=>cards.reduce((t,c)=>t+value(c),0);
function minimumFor(total){return total<0?15:total<1500?50:total<3000?90:120}
function teamOf(s,p){return s.n===4?p%2:p}
function teamSeats(s,t){return s.n===4?[t,t+2]:[t]}
function teamsCount(n){return n===4?2:n}
function meldRank(cards){let n=cards.find(c=>!isWild(c));return n?n.r:null}
function isCanasta(m){return m.cards.length>=7}
function isNatural(m){return m.cards.every(c=>!isWild(c))}
function canastaCount(s,t){return s.melds[t].filter(isCanasta).length}

/* A meld: 3+ cards of one rank (4 to A), at least 2 natural, at most 3 wild. Black 3s: 3 or 4, no wilds, only when going out. */
function meldError(cards,opts={}){
 if(cards.length<3)return 'A meld needs at least three cards.';
 if(cards.some(isRed3))return 'Red threes are never melded.';
 let nat=cards.filter(c=>!isWild(c)),wild=cards.length-nat.length;
 if(!nat.length)return 'A meld needs natural cards, not only wild cards.';
 let r=nat[0].r;if(nat.some(c=>c.r!==r))return 'All natural cards in a meld must be the same rank.';
 if(r==='3'){if(!opts.black3)return 'Black threes can only be melded when going out.';if(wild)return 'Black threes are melded without wild cards.';return ''}
 if(nat.length<2)return 'A meld needs at least two natural cards.';
 if(wild>3)return 'A meld can hold at most three wild cards.';
 return ''}

function newState(n,opts){
 if(![2,3,4].includes(n))throw Error('Canasta needs 2 to 4 players');
 let target=TARGETS.includes(Number(opts&&opts.target))?Number(opts.target):5000;
 let T=teamsCount(n);
 return {id:'canasta',kind:'canasta',n,target,teams:T,totals:Array(T).fill(0),hand:0,history:[],dealer:n-1,
  phase:'draw',actor:0,rev:0,last:'',lastPlayer:-1,winners:[],reason:'',h:[],deck:[],discard:[],frozen:false,
  melds:[],red3:[],meldedBy:[],initial:[],tookPile:false,handResult:null,log:[]};
}

function draw1(s){return s.deck.pop()}
function layRed3(s,p){ // lay out red threes from hand and replace them
 let t=teamOf(s,p),guard=0;
 while(guard++<20){let i=s.h[p].findIndex(isRed3);if(i<0)break;let c=s.h[p].splice(i,1)[0];s.red3[t].push(c);let x=draw1(s);if(x)s.h[p].push(x)}
}
function startHand(s,r){
 s.hand++;s.dealer=(s.dealer+1)%s.n;let T=s.teams;
 s.deck=shuffle(makeDeck(),r);s.h=Array.from({length:s.n},()=>[]);s.discard=[];s.frozen=false;
 s.melds=Array.from({length:T},()=>[]);s.red3=Array.from({length:T},()=>[]);s.meldedBy=Array(s.n).fill(false);s.initial=Array(T).fill(false);
 s.minimum=s.totals.map(minimumFor);s.handResult=null;s.tookPile=false;s.drawnThisTurn=[];
 let size=s.n===2?15:s.n===3?13:11;
 for(let i=0;i<size;i++)for(let k=1;k<=s.n;k++)s.h[(s.dealer+k)%s.n].push(draw1(s));
 // upcard: a wild card or red three freezes the pile and another card is turned
 let up=draw1(s);s.discard.push(up);while(isWild(up)||isRed3(up)){s.frozen=true;up=draw1(s);s.discard.push(up)}
 for(let k=1;k<=s.n;k++)layRed3(s,(s.dealer+k)%s.n);
 s.actor=(s.dealer+1)%s.n;s.phase='draw';s.passStreak=0;
 s.log=[];s.lastDiscardBy=Array(s.n).fill(null).map(()=>[]);s.known=Array.from({length:s.n},()=>[]);
 beginTurn(s);
}
function create(n,seed,opts){
 let s=newState(n,opts||{});
 if(seed===undefined||seed===null)s.seedState=(Math.random()*4294967296)>>>0;else s.seedState=Number(seed)>>>0;
 startHand(s,()=>nextRandom(s));
 return s;
}

const top=s=>s.discard[s.discard.length-1];
function pileFrozenFor(s,p){return s.frozen||!s.initial[teamOf(s,p)]}
function blocked(s){let c=top(s);return !c||isBlack3(c)||isWild(c)}
function goOutNeed(s){return s.n===2?2:1}
function findCards(h,ids){let out=[],seen=new Set();for(const id of ids||[]){if(seen.has(id))return null;seen.add(id);let c=h.find(x=>x.id===id);if(!c)return null;out.push(c)}return out}

/* Check a whole set of new melds and additions as one move. Returns {error, newMelds, adds, used, value}. */
function checkMelds(s,p,newMelds,adds,withPickup){
 let t=teamOf(s,p),h=s.h[p],used=new Set(),value=0,res={error:'',groups:[],adds:[]};
 let ranksNow=new Set(s.melds[t].map(m=>m.r));
 for(const ids of newMelds||[]){let cards=findCards(h,ids);if(!cards||cards.some(c=>used.has(c.id)))return {error:'Those cards are not all in your hand.'};cards.forEach(c=>used.add(c.id));res.groups.push(cards)}
 for(const a of adds||[]){let m=s.melds[t][a.meld];if(!m)return {error:'That meld does not exist.'};let cards=findCards(h,a.ids);if(!cards||!cards.length||cards.some(c=>used.has(c.id)))return {error:'Those cards are not all in your hand.'};cards.forEach(c=>used.add(c.id));res.adds.push({meld:a.meld,cards})}
 let left=h.length-used.size,canastasAfter=canastaCount(s,t),handAfter=left;
 // simulate meld sizes to count canastas after the move
 let addBy={};for(const a of res.adds){addBy[a.meld]=(addBy[a.meld]||[]).concat(a.cards)}
 canastasAfter=s.melds[t].filter((m,i)=>m.cards.length+(addBy[i]?addBy[i].length:0)>=7).length+res.groups.filter(g=>g.length>=7).length;
 let canGoOut=canastasAfter>=goOutNeed(s);
 let newRanks=new Set();
 for(const g of res.groups){let e=meldError(g,{black3:canGoOut&&left<=1});if(e)return {error:e};let r=meldRank(g);if(r!=='3'&&(ranksNow.has(r)||newRanks.has(r)))return {error:'Your side already has a meld of that rank; add to it instead.'};newRanks.add(r);value+=sum(g)}
 for(const [i,cards] of Object.entries(addBy)){let m=s.melds[t][i];if(m.r==='3')return {error:'Black threes cannot be added to.'};let e=meldError(m.cards.concat(cards),{});if(e)return {error:e};value+=sum(cards)}
 if(!withPickup&&left===0&&!canGoOut)return {error:s.n===2?'You need two canastas before you can go out.':'Your side needs a canasta before you can go out.'};
 if(!withPickup&&left===1&&!canGoOut)return {error:s.n===2?'Keep at least two cards: you need two canastas before you can go out.':'Keep at least two cards: your side needs a canasta before you can go out.'};
 res.value=value;res.used=used;res.left=left;res.canGoOut=canGoOut;return res;
}

function pickupError(s,p,a){
 let c=top(s),t=teamOf(s,p);
 if(!c)return 'The discard pile is empty.';
 if(isBlack3(c))return 'A black three on top blocks the pile this turn.';
 if(isWild(c))return 'You cannot take the pile when a wild card is on top.';
 let frozen=pileFrozenFor(s,p),h=s.h[p];
 let base;
 if(a.to!==undefined&&a.to!==null){
  if(frozen)return 'The pile is frozen: you need a natural pair matching the top card.';
  let m=s.melds[t][a.to];if(!m||m.r!==c.r)return 'The top card does not match that meld.';
  if(m.r==='3')return 'Black threes cannot be added to.';
  base=null;
 }else{
  let ids=a.ids||[],cards=findCards(h,ids);if(!cards)return 'Those cards are not all in your hand.';
  let nat=cards.filter(x=>!isWild(x));
  if(nat.some(x=>x.r!==c.r))return 'Choose cards that match the top card.';
  if(frozen&&nat.length<2)return s.initial[t]?'The pile is frozen: you need a natural pair matching the top card.':'Before your side has melded, you need a natural pair matching the top card.';
  if(s.melds[t].some(m=>m.r===c.r))return 'Your side already has that meld: take the pile onto it instead.';
  let e=meldError(cards.concat([c]),{});if(e)return e;base=cards;
 }
 // check extra melds/additions from the hand made together with the pickup
 let res=checkMelds(s,p,a.melds||[],a.adds||[],true);
 if(res.error)return res.error;
 let usedIds=new Set(res.used);if(base)for(const x of base){if(usedIds.has(x.id))return 'A card is used twice.'}
 let used=(base?base.length:0)+res.used.size;
 let after=h.length-used+s.discard.length-1;
 if(after<=1){
  let canastas=canastaCount(s,t)+(a.to!=null&&s.melds[t][a.to].cards.length===6?1:0)+(base&&base.length+1>=7?1:0);
  if(after===1&&canastas<goOutNeed(s))return 'With one card left you cannot take a pile of one card.';
  if(after===0&&canastas<goOutNeed(s))return 'You cannot go out yet.';
 }
 if(!s.initial[t]){let v=(base?sum(base):0)+value(c)+res.value;if(v<s.minimum[t])return 'Your first meld must be worth at least '+s.minimum[t]+' points (this is '+v+').'}
 // after the pickup the pile joins the hand, so the hand can never be emptied here
 return '';
}

/* Find automatic pickup options for this player (used by the "Take pile" button and bots). */
function pickupOptions(s,p){
 if(s.phase!=='draw'||s.actor!==p||blocked(s))return [];
 let c=top(s),t=teamOf(s,p),h=s.h[p],out=[];
 let frozen=pileFrozenFor(s,p);
 let mi=s.melds[t].findIndex(m=>m.r===c.r);
 if(mi>=0){let a={type:'pickup',to:mi};if(!pickupError(s,p,a))out.push(a);return out}
 let nat=h.filter(x=>x.r===c.r&&!isWild(x)),wild=h.filter(isWild);
 let tries=[];
 if(nat.length>=2)tries.push(nat.slice(0,2).map(x=>x.id));
 if(nat.length>=3)tries.push(nat.map(x=>x.id));
 if(!frozen&&nat.length>=1&&wild.length)tries.push([nat[0].id,wild[0].id]);
 for(const ids of tries){
  let a={type:'pickup',ids};
  if(!s.initial[t]){
   let base=sum(findCards(h,ids))+value(c);
   if(base<s.minimum[t]){let rest=h.filter(x=>!ids.includes(x.id));let extra=bestInitial(s,p,rest,s.minimum[t]-base,new Set([c.r]),true);if(!extra)continue;a.melds=extra}
  }
  if(!pickupError(s,p,a)){out.push(a);break}
 }
 return out;
}

/* Greedy search for a set of new melds worth at least `need` points from cards (used for initial melds). */
function bestInitial(s,p,cards,need,skipRanks,afterPickup){
 let t=teamOf(s,p),groups={};for(const c of cards)if(!isWild(c)&&!isRed3(c)&&!isBlack3(c))(groups[c.r]=groups[c.r]||[]).push(c);
 let wild=cards.filter(isWild).sort((a,b)=>value(a)-value(b));
 let have=new Set(s.melds[t].map(m=>m.r));if(skipRanks)for(const r of skipRanks)have.add(r);
 let ranks=Object.keys(groups).filter(r=>!have.has(r));
 let best=null,bestScore=-1e9;
 // try every subset of ranks (at most 11) with up to the available wild cards
 let list=ranks.filter(r=>groups[r].length>=2);if(list.length>11)list=list.slice(0,11);
 let total=1<<list.length;
 for(let mask=1;mask<total;mask++){
  let melds=[],need2=0,value2=0,ok=true;
  for(let i=0;i<list.length;i++)if(mask&(1<<i)){let g=groups[list[i]];if(g.length<3)need2++;melds.push(g.slice());value2+=sum(g)}
  if(need2>wild.length)continue;
  let w=wild.slice(),used=[];
  for(const m of melds)if(m.length<3){let x=w.shift();m.push(x);used.push(x);value2+=value(x)}
  // add spare wilds one by one only if still short of the minimum
  while(value2<need&&w.length){let m=melds.find(m=>m.filter(isWild).length<3&&m.filter(isWild).length<m.filter(x=>!isWild(x)).length);if(!m)break;let x=w.shift();m.push(x);value2+=value(x)}
  if(value2<need)continue;
  let cardsUsed=melds.reduce((a,m)=>a+m.length,0),left=cards.length-cardsUsed;
  if(!afterPickup&&left<2)continue;
  let wildsUsed=melds.reduce((a,m)=>a+m.filter(isWild).length,0);
  let score=-wildsUsed*40-(value2-need)*0.2+cardsUsed;
  if(score>bestScore){bestScore=score;best=melds.map(m=>m.map(c=>c.id))}
 }
 return best;
}

function beginTurn(s){
 s.tookPile=false;s.drawnThisTurn=[];
 if(s.phase!=='draw')return;
 if(!s.deck.length){
  // stock is empty: the player may take the pile if possible; otherwise the hand ends
  if(!pickupOptions(s,s.actor).length){endHand(s,-1,'stock');return}
 }
}
function legal(s,p){
 if(s.phase==='scored')return [{type:'nextHand'}];
 if(s.phase==='end'||s.actor!==p)return [];
 let t=teamOf(s,p),h=s.h[p],a=[];
 if(s.phase==='draw'){
  if(s.deck.length)a.push({type:'draw'});
  a.push(...pickupOptions(s,p));
  if(!s.deck.length&&a.length&&!mustTakeFromEmptyStock(s,p))a.push({type:'stop'});
  return a;
 }
 // play phase: simple melds, additions and discards
 let groups={};for(const c of h)if(!isWild(c)&&!isRed3(c)&&!isBlack3(c))(groups[c.r]=groups[c.r]||[]).push(c);
 if(s.initial[t]){
  for(const [r,g] of Object.entries(groups)){
   let mi=s.melds[t].findIndex(m=>m.r===r);
   if(mi>=0){for(const c of g){let x={type:'add',meld:mi,ids:[c.id]};if(!actionError(s,p,x))a.push(x)}}
   else if(g.length>=3){let x={type:'meld',melds:[g.map(c=>c.id)]};if(!actionError(s,p,x))a.push(x)}
  }
  for(const c of h.filter(isWild))s.melds[t].forEach((m,mi)=>{let x={type:'add',meld:mi,ids:[c.id]};if(!actionError(s,p,x))a.push(x)});
 }else{
  let best=bestInitial(s,p,h,s.minimum[t]);if(best){let x={type:'meld',melds:best};if(!actionError(s,p,x))a.push(x)}
 }
 let out=goOutPlan(s,p);if(out)a.push(out);
 for(const c of h){let x={type:'discard',id:c.id};if(!actionError(s,p,x))a.push(x)}
 return a;
}
function mustTakeFromEmptyStock(s,p){let c=top(s),t=teamOf(s,p);return !!(c&&!blocked(s)&&!pileFrozenFor(s,p)&&s.melds[t].some(m=>m.r===c.r))}

/* Can the player meld everything (keeping at most one card to discard)? Returns a combined action or null. */
function goOutPlan(s,p){
 let t=teamOf(s,p),h=s.h[p];if(s.phase!=='play')return null;
 let adds=[],melds=[],rest=h.slice();
 let mine=new Map(s.melds[t].map((m,i)=>[m.r,i]));
 let wildIn=s.melds[t].map(m=>m.cards.filter(isWild).length);
 let groups={};for(const c of rest)if(!isWild(c)&&!isRed3(c))(groups[c.r]=groups[c.r]||[]).push(c);
 let wilds=rest.filter(isWild),left=[];
 for(const [r,g] of Object.entries(groups)){
  if(mine.has(r)&&r!=='3')adds.push({meld:mine.get(r),ids:g.map(c=>c.id)});
  else if(r==='3'){if(g.length>=3)melds.push(g.map(c=>c.id));else left.push(...g)}
  else if(g.length>=3)melds.push(g.map(c=>c.id));
  else if(g.length===2&&wilds.length){melds.push(g.map(c=>c.id).concat([wilds.shift().id]))}
  else left.push(...g);
 }
 // place leftover wilds on melds with room (at most three wild cards in a meld)
 let wildOf=id=>{let c=h.find(x=>x.id===id);return c&&isWild(c)};
 for(const w of wilds.slice()){
  let placed=false;
  for(const [i,m] of s.melds[t].entries()){
   if(m.r==='3')continue;let ad=adds.find(x=>x.meld===i);
   let nat=m.cards.filter(c=>!isWild(c)).length+(ad?ad.ids.filter(id=>!wildOf(id)).length:0);
   let wc=m.cards.filter(isWild).length+(ad?ad.ids.filter(wildOf).length:0);
   if(wc<3&&nat>=2){if(ad)ad.ids.push(w.id);else adds.push({meld:i,ids:[w.id]});placed=true;break}
  }
  if(!placed){let m=melds.find(ids=>{let cs=ids.map(id=>h.find(c=>c.id===id));return cs[0].r!=='3'&&cs.filter(isWild).length<3});if(m){m.push(w.id);placed=true}}
  if(placed)wilds.splice(wilds.indexOf(w),1);
 }
 left.push(...wilds);
 if(left.length>1)return null;
 let x={type:'meld',melds,adds};
 if(!melds.length&&!adds.length)return null;
 if(left.length===1){x.discard=left[0].id}
 if(actionError(s,p,x))return null;
 return x;
}

function actionError(s,p,a){
 if(!a||typeof a!=='object')return 'Unknown move.';
 if(a.type==='nextHand')return s.phase==='scored'?'':'The hand is not over.';
 if(s.phase==='end')return 'The match is over.';
 if(s.actor!==p)return 'It is not your turn.';
 let t=teamOf(s,p);
 if(s.phase==='draw'){
  if(a.type==='draw')return s.deck.length?'':'The stock is empty.';
  if(a.type==='pickup')return pickupError(s,p,a);
  if(a.type==='stop')return !s.deck.length&&!mustTakeFromEmptyStock(s,p)?'':'You must play on.';
  return 'Draw from the stock or take the discard pile first.';
 }
 if(s.phase!=='play')return 'Wait for the next hand.';
 if(a.type==='meld'||a.type==='add'){
  let melds=a.type==='meld'?(a.melds||[]):[],adds=a.type==='add'?[{meld:a.meld,ids:a.ids}]:(a.adds||[]);
  if(!melds.length&&!adds.length)return 'Choose cards to meld.';
  let extra=a.discard;
  let res=checkMelds(s,p,melds,adds,null);
  if(res.error)return res.error;
  if(!s.initial[t]){
   let concealedOut=res.left===0||(extra&&res.left===1);
   if(res.value<s.minimum[t]&&!(concealedOut&&!s.meldedBy[p]&&!s.tookPile))return 'Your first meld must be worth at least '+s.minimum[t]+' points (this is '+res.value+').';
  }
  if(extra){if(res.left!==1)return 'Meld everything except the card you discard.';if(res.used.has(extra)||!s.h[p].some(c=>c.id===extra))return 'Choose a card to discard.';if(!res.canGoOut)return 'You cannot go out yet.'}
  return '';
 }
 if(a.type==='discard'){
  let c=s.h[p].find(x=>x.id===a.id);if(!c)return 'Choose a card from your hand.';
  if(s.h[p].length===1&&canastaCount(s,t)<goOutNeed(s))return s.n===2?'You need two canastas before you can go out.':'Your side needs a canasta before you can go out.';
  return '';
 }
 return 'Unknown move.';
}

function placeMelds(s,p,melds,adds){
 let t=teamOf(s,p);
 for(const ids of melds||[]){let cards=ids.map(id=>take(s,p,id));s.melds[t].push({r:meldRank(cards),cards})}
 for(const a of adds||[]){let cards=a.ids.map(id=>take(s,p,id));s.melds[t][a.meld].cards.push(...cards)}
 if((melds&&melds.length)||(adds&&adds.length)){s.initial[t]=true;s.meldedBy[p]=true}
 sortMelds(s,t);
}
function sortMelds(s,t){let order=r=>r==='3'?-1:MELD_RANKS.indexOf(r);let keep=s.melds[t].slice();keep.sort((a,b)=>order(b.r)-order(a.r));s.melds[t]=keep}
function take(s,p,id){let i=s.h[p].findIndex(c=>c.id===id);if(s.known){let k=s.known[p].indexOf(id);if(k>=0)s.known[p].splice(k,1)}return s.h[p].splice(i,1)[0]}
function note(s,p,text){s.log.unshift({p,text});if(s.log.length>30)s.log.length=30}

function apply(s,p,a){
 let e=actionError(s,p,a);if(e)return false;
 s.rev++;s.last=a.type;s.lastPlayer=p;let t=teamOf(s,p);
 if(a.type==='nextHand'){startHand(s,()=>nextRandom(s));return true}
 if(a.type==='stop'){endHand(s,-1,'stock');return true}
 if(a.type==='draw'){
  let k=s.n===2?2:1;
  for(let i=0;i<k&&s.deck.length;i++){
   let c=draw1(s);
   while(c&&isRed3(c)){s.red3[t].push(c);note(s,p,'red3');c=draw1(s);if(!c)s.lastStockRed3=true}
   if(c){s.h[p].push(c);s.drawnThisTurn.push(c.id)}
  }
  s.phase='play';note(s,p,'draw');stuckCheck(s,p);return true;
 }
 if(a.type==='pickup'){
  let c=s.discard.pop();
  if(a.to!==undefined&&a.to!==null){s.melds[t][a.to].cards.push(c)}
  else{let cards=a.ids.map(id=>take(s,p,id));s.melds[t].push({r:c.r,cards:cards.concat([c])})}
  placeMelds(s,p,a.melds||[],a.adds||[]);
  s.initial[t]=true;s.meldedBy[p]=true;sortMelds(s,t);
  s.known[p].push(...s.discard.map(c=>c.id));s.h[p].push(...s.discard);s.pileTaken=s.discard.length+1;s.discard=[];s.frozen=false;s.tookPile=true;
  s.phase='play';note(s,p,'pickup');
  if(!s.h[p].length&&canastaCount(s,t)>=goOutNeed(s)){endHand(s,p,'out');return true}
  return true;
 }
 if(a.type==='meld'||a.type==='add'){
  let concealed=!s.meldedBy[p]&&!s.tookPile;
  if(a.type==='meld')placeMelds(s,p,a.melds||[],a.adds||[]);else placeMelds(s,p,[],[{meld:a.meld,ids:a.ids}]);
  note(s,p,'meld');
  if(a.discard){let c=take(s,p,a.discard);s.discard.push(c);if(isWild(c))s.frozen=true;s.lastDiscardBy[p].push(c.r)}
  if(!s.h[p].length){endHand(s,p,concealed?'concealed':'out');return true}
  return true;
 }
 if(a.type==='discard'){
  let c=take(s,p,a.id);s.discard.push(c);if(isWild(c))s.frozen=true;s.lastDiscardBy[p].push(c.r);note(s,p,'discard');
  if(!s.h[p].length){endHand(s,p,'out');return true}
  if(!s.deck.length&&s.lastStockRed3){endHand(s,-1,'stock');return true}
  s.actor=(p+1)%s.n;s.phase='draw';beginTurn(s);return true;
 }
 return false;
}

// A player left with one card and no way to go out cannot discard: the hand ends as if the stock ran out.
function stuckCheck(s,p){if(s.phase==='play'&&s.h[p].length<=1&&canastaCount(s,teamOf(s,p))<goOutNeed(s)){endHand(s,-1,'stock');return true}if(s.phase==='play'&&!s.h[p].length){endHand(s,p,'out');return true}return false}
function scoreHand(s,outBy,how){
 let rows=[];
 for(let t=0;t<s.teams;t++){
  let meldCards=s.melds[t].flatMap(m=>m.cards),cardPts=sum(meldCards);
  let nat=s.melds[t].filter(m=>isCanasta(m)&&isNatural(m)).length,mixed=s.melds[t].filter(m=>isCanasta(m)&&!isNatural(m)).length;
  let canastaPts=nat*500+mixed*300;
  let r3=s.red3[t].length,r3pts=r3===4?800:r3*100;if(!s.melds[t].length)r3pts=-r3pts;
  let handPts=-teamSeats(s,t).reduce((a,q)=>a+sum(s.h[q]),0);
  let outPts=outBy>=0&&teamOf(s,outBy)===t?(how==='concealed'?200:100):0;
  let total=cardPts+canastaPts+r3pts+handPts+outPts;
  rows.push({team:t,melds:cardPts,canastas:canastaPts,natural:nat,mixed,red3:r3pts,hand:handPts,out:outPts,total});
 }
 return rows;
}
function endHand(s,outBy,how){
 let rows=scoreHand(s,outBy,how);
 rows.forEach((r,t)=>{s.totals[t]+=r.total});
 s.handResult={outBy,how,rows,totals:s.totals.slice()};s.history.push(s.handResult);
 s.actor=-1;
 let max=Math.max(...s.totals);
 if(max>=s.target){
  let best=s.totals.map((v,t)=>v===max?t:-1).filter(t=>t>=0);
  s.phase='end';s.winners=best.flatMap(t=>teamSeats(s,t));s.reason=how;return;
 }
 s.phase='scored';
}

/* ---------- views ---------- */
function view(s,p){
 let t=teamOf(s,p);
 return {id:s.id,kind:s.kind,n:s.n,seat:p,team:t,teams:s.teams,partner:s.n===4?(p+2)%4:-1,actor:s.actor,phase:s.phase,rev:s.rev,
  winners:s.winners,reason:s.reason,last:s.last,lastPlayer:s.lastPlayer,counts:s.h.map(h=>h.length),stock:s.deck.length,
  hand:s.h[p].slice(),top:s.discard.slice(-3),pileCount:s.discard.length,frozen:s.frozen,frozenForMe:pileFrozenFor(s,p),blocked:blocked(s),
  melds:s.melds.map(ms=>ms.map(m=>({r:m.r,cards:m.cards.slice(),canasta:isCanasta(m),natural:isNatural(m)}))),
  red3:s.red3.map(x=>x.slice()),totals:s.totals.slice(),minimum:s.minimum.slice(),initial:s.initial.slice(),target:s.target,handNo:s.hand,
  handResult:s.handResult,goOutNeed:goOutNeed(s),drawn:s.drawnThisTurn.slice(),legal:legal(s,p)};
}

/* ---------- bots ---------- */
// level: 'casual' | 'normal' | 'expert'
function botAction(s,p,level){
 level=level||'normal';
 if(s.phase==='scored')return {type:'nextHand'};
 if(s.phase==='end'||s.actor!==p)return null;
 let r=()=>nextRandom(s),t=teamOf(s,p),h=s.h[p];
 if(s.phase==='draw'){
  let opts=pickupOptions(s,p);
  if(opts.length){
   let pile=s.discard.length;
   let want=level==='expert'?pile>=3||opts[0].to!==undefined:level==='normal'?pile>=3||opts[0].to!==undefined:pile>=5&&r()<.6;
   if(!s.deck.length)want=true;
   if(want)return opts[0];
  }
  if(s.deck.length)return {type:'draw'};
  return opts[0]||{type:'stop'};
 }
 // go out when possible (casual bots only sometimes notice)
 let out=goOutPlan(s,p);
 if(out&&(level!=='casual'||r()<.6)){
  if(level!=='expert'||goOutNow(s,p))return out;
 }
 if(!s.initial[t]){
  let best=bestInitial(s,p,h,s.minimum[t]);
  let wait=false; // don't dump the hand at once
  if(best&&!wait&&(level!=='casual'||r()<.7))return {type:'meld',melds:best};
 }else{
  // add natural cards to existing melds, then new natural melds, then wilds to near canastas
  let adds=[],melds=[];
  let groups={};for(const c of h)if(!isWild(c)&&!isRed3(c)&&!isBlack3(c))(groups[c.r]=groups[c.r]||[]).push(c);
  let mine=new Map(s.melds[t].map((m,i)=>[m.r,i]));
  for(const [rk,g] of Object.entries(groups)){
   if(mine.has(rk))adds.push({meld:mine.get(rk),ids:g.map(c=>c.id)});
   else if(g.length>=3)melds.push(g.map(c=>c.id));
  }
  // keep at least two cards (or go out)
  let x={type:'meld',melds,adds};
  if((melds.length||adds.length)&&level!=='casual'){
   // never meld down to a single card: hold back one addition if needed
   while((melds.length||adds.length)&&actionError(s,p,x)){if(adds.length)adds.pop();else melds.pop()}
   if((melds.length||adds.length)&&!actionError(s,p,x))return x;
  }else if(melds.length||adds.length){let one=adds.length?{type:'add',meld:adds[0].meld,ids:adds[0].ids}:{type:'meld',melds:[melds[0]]};if(!actionError(s,p,one))return one}
  // wild cards to finish a canasta
  if(level!=='casual'){
   let wild=h.filter(isWild);
   for(const w of wild){
    let i=s.melds[t].findIndex(m=>m.r!=='3'&&m.cards.length>=5&&m.cards.length<7&&m.cards.filter(isWild).length<3);
    if(i>=0&&h.length>2){let a={type:'add',meld:i,ids:[w.id]};if(!actionError(s,p,a))return a}
   }
  }
 }
 return {type:'discard',id:chooseDiscard(s,p,level)};
}
// Expert timing: go out unless this hand is going badly and nobody else is about to go out.
function goOutNow(s,p){
 let t=teamOf(s,p),rows=scoreHand(s,p,'out'),mine=rows[t].total,best=Math.max(...rows.filter((_,i)=>i!==t).map(x=>x.total));
 let threat=s.h.some((h,q)=>teamOf(s,q)!==t&&h.length<=4)||s.deck.length<10;
 let growing=s.melds[t].some(m=>m.cards.length>=5&&m.cards.length<7);
 return threat||mine>=best+100||!growing;
}
function chooseDiscard(s,p,level){
 let t=teamOf(s,p),h=s.h[p],r=()=>nextRandom(s);
 let nextP=(p+1)%s.n,nt=teamOf(s,nextP);
 let oppMelds=new Set(s.melds[nt].map(m=>m.r));
 let partnerRanks=s.n===4?new Set(s.melds[t].map(m=>m.r)):new Set();
 let count={};for(const c of h)count[c.r]=(count[c.r]||0)+1;
 let safeRanks=new Set(s.lastDiscardBy[nextP]||[]);
 let cand=h.filter(c=>h.length===1||!actionError(s,p,{type:'discard',id:c.id}));
 if(level==='casual')return cand.filter(c=>!isWild(c))[0]?.id||cand[r()*cand.length|0].id;
 let score=c=>{
  let x=0;
  if(isWild(c))x+=200;
  if(isBlack3(c))x-=s.discard.length>=4?60:20;
  if(partnerRanks.has(c.r))x+=80; // we can meld it ourselves
  if(!s.frozen&&s.initial[nt]&&oppMelds.has(c.r))x+=120; // would hand them the pile
  if(!s.frozen&&s.initial[nt]&&count[c.r]===1&&!safeRanks.has(c.r))x+=10;
  if(safeRanks.has(c.r))x-=25;
  if(level==='expert'&&s.known){ // cards the next player is known to hold (from a pile they took)
   let kn=s.known[nextP].map(id=>s.h[nextP].find(y=>y.id===id)).filter(Boolean),nat=kn.filter(y=>y.r===c.r&&!isWild(y)).length,w=kn.some(isWild);
   if(nat>=2||(!s.frozen&&s.initial[nt]&&nat>=1&&w))x+=150;
  }
  x+=(count[c.r]||0)*25; // keep pairs and sets
  x+=value(c)*0.5;
  x+=r()*(level==='expert'?4:12);
  return x;
 };
 cand.sort((a,b)=>score(a)-score(b));
 return cand[0].id;
}

/* Training helpers (seeded, matching the party engine's naming). */
function trainingCreate(n,seed,opts){return create(n,seed,opts)}

const api={id:'canasta',players:[2,3,4],create,legal,apply,view,botAction,actionError,pickupOptions,goOutPlan,bestInitial,
 helpers:{isWild,isRed3,isBlack3,value,minimumFor,meldError,teamOf,teamSeats,scoreHand,makeDeck,canastaCount,top}};
root.CanastaEngine=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
