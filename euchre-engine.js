/* Card Universe — Euchre engine (7.2).
   Four players in two partnerships (seats 0+2 and 1+3), 24 cards from nine to ace.
   Pure rules and bots: no DOM. The same object shape as PartyEngine games:
   create(options) → state, legal(state, p), apply(state, p, action), view(state, p), botAction(state, p). */
(function(root){'use strict';
const SU=['♠','♥','♦','♣'], R=['9','10','J','Q','K','A'];
const SAME_COLOR={'♠':'♣','♣':'♠','♥':'♦','♦':'♥'};
const SUIT_NAME={'♠':'Spades','♥':'Hearts','♦':'Diamonds','♣':'Clubs'};
const N=4;
const team=p=>p%2, partner=p=>(p+2)%4;

function rng(seed){let x=(Number(seed)>>>0)||0x2545F491;return()=>{x=(x+0x6D2B79F5)>>>0;let t=Math.imul(x^(x>>>15),x|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
function random(s){if(!s._rng)s._rng=rng(s.seed);return s._rng()}
function shuffle(s,a){for(let i=a.length-1;i>0;i--){let j=Math.floor(random(s)*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function makeDeck(){return SU.flatMap(s=>R.map((r,v)=>({s,r,v,id:s+r})))}

// Effective suit: the left bower (jack of the same colour as trump) belongs to trump.
function suitOf(c,trump){return trump&&c.r==='J'&&c.s===SAME_COLOR[trump]?trump:c.s}
function isTrump(c,trump){return !!trump&&suitOf(c,trump)===trump}
// Power inside its effective suit: right bower 20, left bower 19, then A K Q 10 9.
function power(c,trump){if(trump&&c.r==='J'){if(c.s===trump)return 20;if(c.s===SAME_COLOR[trump])return 19}return c.v}
function beats(a,b,led,trump){ // does card a beat card b (b currently winning)?
 let ta=isTrump(a,trump),tb=isTrump(b,trump);
 if(ta!==tb)return ta;
 if(ta)return power(a,trump)>power(b,trump);
 let sa=suitOf(a,trump),sb=suitOf(b,trump);
 if(sa!==sb)return sa===led&&sb!==led;
 return power(a,trump)>power(b,trump);
}
function trickWinner(trick,trump){let led=suitOf(trick[0].card,trump),best=trick[0];for(const t of trick.slice(1))if(beats(t.card,best.card,led,trump))best=t;return best.p}

function nextSeat(s,p){for(let i=0;i<N;i++){p=(p+1)%N;if(p!==s.out)return p}return p}
function active(s){return s.out==null?N:N-1}

function create(opts={}){
 const s={game:'euchre',n:N,seed:(opts.seed>>>0)||((Math.random()*4294967296)>>>0),
  options:{stickDealer:opts.stickDealer!==false,alone:opts.alone!==false,target:[5,7,10,11,15].includes(Number(opts.target))?Number(opts.target):10},
  score:[0,0],dealer:Number.isInteger(opts.dealer)?opts.dealer%N:(Math.random()*N|0),hand:0,rev:0,winner:null,history:[],last:null};
 deal(s);return s;
}
function deal(s){
 const d=shuffle(s,makeDeck());
 s.h=Array.from({length:N},()=>[]);
 // 3-2 deal, as at a real table: three cards, then two, starting left of the dealer.
 for(const k of [3,2])for(let i=1;i<=N;i++){let p=(s.dealer+i)%N;for(let j=0;j<k;j++)s.h[p].push(d.pop())}
 s.kitty=d;s.up=s.kitty[s.kitty.length-1];s.turnedDown=null;
 s.trump=null;s.maker=null;s.alone=false;s.out=null;
 s.trick=[];s.tricks=[0,0,0,0];s.lastTrick=null;s.leader=null;
 s.phase='bid1';s.actor=(s.dealer+1)%N;s.passes=0;s.hand++;s.result=null;s.discarded=null;
 s.calls=[];
}

function legal(s,p){
 if(s.phase==='end')return [];
 if(s.phase==='score')return [{type:'continue'}];
 if(s.actor!==p)return [];
 if(s.phase==='bid1'){let a=[{type:'pass'},{type:'order'}];if(s.options.alone)a.push({type:'order',alone:true});return a}
 if(s.phase==='bid2'){
  let a=[];const stuck=s.options.stickDealer&&p===s.dealer;
  if(!stuck)a.push({type:'pass'});
  for(const suit of SU)if(suit!==s.turnedDown){a.push({type:'call',suit});if(s.options.alone)a.push({type:'call',suit,alone:true})}
  return a;
 }
 if(s.phase==='discard')return s.h[p].map(c=>({type:'discard',id:c.id}));
 if(s.phase==='play')return playable(s,p).map(c=>({type:'play',id:c.id}));
 return [];
}
function playable(s,p){
 const h=s.h[p];if(!s.trick.length)return h.slice();
 const led=suitOf(s.trick[0].card,s.trump),follow=h.filter(c=>suitOf(c,s.trump)===led);
 return follow.length?follow:h.slice();
}
function same(a,b){if(!a||!b||a.type!==b.type)return false;return ['id','suit'].every(k=>a[k]===b[k])&&!!a.alone===!!b.alone}

function setTrump(s,p,suit,alone){
 s.trump=suit;s.maker=p;s.alone=!!alone&&s.options.alone;s.out=s.alone?partner(p):null;
 s.calls.push({p,suit,alone:s.alone});
}
function startPlay(s){s.phase='play';s.leader=nextSeat(s,s.dealer);if(s.leader===s.out)s.leader=nextSeat(s,s.leader);s.actor=s.leader;s.trick=[]}

function apply(s,p,a){
 if(!a||!legal(s,p).some(x=>same(x,a)))return false;
 s.rev++;s.last={p,type:a.type,id:a.id,suit:a.suit,alone:!!a.alone};
 if(a.type==='continue'){if(s.phase==='score'){if(s.winner!=null){s.phase='end';s.actor=null}else{s.dealer=(s.dealer+1)%N;deal(s)}}return true}
 if(s.phase==='bid1'){
  if(a.type==='pass'){s.calls.push({p,pass:true,round:1});if(p===s.dealer){s.phase='bid2';s.turnedDown=s.up.s;s.actor=(s.dealer+1)%N}else s.actor=(p+1)%N;return true}
  setTrump(s,p,s.up.s,a.alone);
  if(s.out===s.dealer){startPlay(s);return true} // dealer sits out when partner goes alone: no exchange
  s.h[s.dealer].push(s.kitty.pop());s.phase='discard';s.actor=s.dealer;return true;
 }
 if(s.phase==='bid2'){
  if(a.type==='pass'){
   s.calls.push({p,pass:true,round:2});
   if(p===s.dealer){s.dealer=(s.dealer+1)%N;s.last.type='redeal';deal(s)}else s.actor=(p+1)%N;
   return true;
  }
  setTrump(s,p,a.suit,a.alone);startPlay(s);return true;
 }
 if(s.phase==='discard'){
  const i=s.h[p].findIndex(c=>c.id===a.id);s.discarded=s.h[p].splice(i,1)[0];s.kitty.push(s.discarded);
  startPlay(s);return true;
 }
 if(s.phase==='play'){
  const i=s.h[p].findIndex(c=>c.id===a.id),card=s.h[p].splice(i,1)[0];
  s.trick.push({p,card});
  if(s.trick.length<active(s)){s.actor=nextSeat(s,p);return true}
  const w=trickWinner(s.trick,s.trump);s.tricks[w]++;s.lastTrick={cards:s.trick,winner:w};s.trick=[];
  s.last.trickWinner=w;
  if(s.h.every((h,q)=>q===s.out||!h.length)){scoreHand(s);return true}
  s.actor=w;s.leader=w;return true;
 }
 return false;
}

function scoreHand(s){
 const mt=team(s.maker),made=s.tricks[s.maker]+s.tricks[partner(s.maker)],t=[0,0];
 let kind;
 if(made===5){t[mt]=s.alone?4:2;kind=s.alone?'alone-march':'march'}
 else if(made>=3){t[mt]=1;kind='made'}
 else{t[1-mt]=2;kind='euchred'}
 s.score[0]+=t[0];s.score[1]+=t[1];
 s.result={maker:s.maker,trump:s.trump,alone:s.alone,makerTricks:made,points:t,kind};
 s.history.push({hand:s.hand,...s.result,score:s.score.slice()});
 if(s.score.some(x=>x>=s.options.target))s.winner=s.score[0]>=s.options.target?0:1;
 s.phase='score';s.actor=null;
}

function view(s,p){
 return {game:'euchre',phase:s.phase,actor:s.actor,dealer:s.dealer,hand:s.hand,trump:s.trump,maker:s.maker,alone:s.alone,out:s.out,
  up:s.phase==='bid1'||s.phase==='discard'&&p!==s.dealer?s.up:null,turnedDown:s.turnedDown,
  me:s.h[p].slice(),counts:s.h.map(h=>h.length),trick:s.trick.slice(),lastTrick:s.lastTrick,tricks:s.tricks.slice(),
  score:s.score.slice(),target:s.options.target,result:s.result,winner:s.winner,calls:s.calls.slice(),last:s.last,rev:s.rev,legal:legal(s,p)};
}

/* ---------- Bots ---------- */
// Hand strength with a given trump, in rough "tricks × 3" units.
function strength(hand,trump){
 let v=0,trumps=0;const suits=new Set();
 for(const c of hand){
  if(isTrump(c,trump)){trumps++;v+=[1.6,1.8,0,2.2,2.6,3][c.v]||0;if(c.r==='J')v+=c.s===trump?4.2:3.2}
  else{suits.add(c.s);if(c.r==='A')v+=1.4;else if(c.r==='K')v+=.5}
 }
 if(trumps>=2)v+=(3-suits.size)*.9; // voids let trumps ruff
 if(trumps>=3)v+=.8;
 return {v,trumps};
}
function bestDiscard(hand,trump){
 // Throw the weakest card, preferring to make a void in a short side suit.
 const off=hand.filter(c=>!isTrump(c,trump));
 if(!off.length)return hand.reduce((a,b)=>power(a,trump)<=power(b,trump)?a:b);
 const count=suit=>off.filter(c=>c.s===suit).length;
 return off.slice().sort((a,b)=>(a.r==='A')-(b.r==='A')||count(a.s)-count(b.s)||a.v-b.v)[0];
}
function lowest(cards,trump){return cards.reduce((a,b)=>{let ta=isTrump(a,trump),tb=isTrump(b,trump);if(ta!==tb)return ta?b:a;return power(a,trump)<=power(b,trump)?a:b})}
function highest(cards,trump){return cards.reduce((a,b)=>{let ta=isTrump(a,trump),tb=isTrump(b,trump);if(ta!==tb)return ta?a:b;return power(a,trump)>=power(b,trump)?a:b})}

function botAction(s,p){
 const a=legal(s,p);if(!a.length)return null;
 const hand=s.h[p];
 if(s.phase==='score')return {type:'continue'};
 if(s.phase==='bid1'){
  const suit=s.up.s,mine=p===s.dealer,friend=partner(p)===s.dealer;
  let h=hand;
  if(mine){h=hand.concat([s.up]);h=h.filter(c=>c!==bestDiscard(h,suit))}
  let {v,trumps}=strength(h,suit);
  if(friend)v+=s.up.r==='J'?2.5:1;          // partner gets the card
  else if(!mine)v-=s.up.r==='J'?2.5:.8;    // opponents get the card
  const need=mine?8.6:9.4;
  if(v>=need){const alone=s.options.alone&&v>=15&&trumps>=4;return alone?{type:'order',alone:true}:{type:'order'}}
  return {type:'pass'};
 }
 if(s.phase==='bid2'){
  let best=null;
  for(const suit of SU)if(suit!==s.turnedDown){const x=strength(hand,suit);if(!best||x.v>best.v)best={suit,...x}}
  const stuck=!a.some(x=>x.type==='pass');
  if(best&&(best.v>=9||stuck)){return s.options.alone&&best.v>=15&&best.trumps>=4?{type:'call',suit:best.suit,alone:true}:{type:'call',suit:best.suit}}
  return {type:'pass'};
 }
 if(s.phase==='discard')return {type:'discard',id:bestDiscard(hand,s.trump).id};
 // Play.
 const cards=playable(s,p),trump=s.trump;
 const pick=c=>({type:'play',id:c.id});
 if(cards.length===1)return pick(cards[0]);
 const makers=team(p)===team(s.maker);
 if(!s.trick.length){
  const trumps=cards.filter(c=>isTrump(c,trump)),right=trumps.find(c=>power(c,trump)===20);
  // Makers with the right bower pull trumps; otherwise cash off-suit aces; otherwise lead low.
  if(makers&&right&&trumps.length>=2)return pick(right);
  if(makers&&p===s.maker&&trumps.length>=3)return pick(highest(trumps,trump));
  const aces=cards.filter(c=>!isTrump(c,trump)&&c.r==='A');if(aces.length)return pick(aces[0]);
  // Lead a trump to a partner who called it; otherwise a low off-suit card.
  if(!makers||!trumps.length||trumps.length===cards.length){const off=cards.filter(c=>!isTrump(c,trump));return pick(lowest(off.length?off:cards,trump))}
  if(partner(p)===s.maker)return pick(highest(trumps,trump));
  return pick(lowest(cards.filter(c=>!isTrump(c,trump)),trump));
 }
 const w=trickWinner(s.trick,trump),winning=s.trick.find(t=>t.p===w).card,led=suitOf(s.trick[0].card,trump);
 const last=s.trick.length===active(s)-1;
 const winners=cards.filter(c=>beats(c,winning,led,trump));
 if(team(w)===team(p)){
  // Partner is winning: keep the good cards, unless partner's card is weak and an opponent still plays after us.
  const weak=!isTrump(winning,trump)&&winning.v<4;
  if(!last&&weak&&winners.length)return pick(lowest(winners,trump));
  return pick(lowest(cards,trump));
 }
 if(winners.length){
  // Win as cheaply as possible; second hand plays low on off-suit leads unless holding the ace.
  if(!last&&s.trick.length===1&&!isTrump(s.trick[0].card,trump)){const ace=winners.find(c=>c.r==='A'&&!isTrump(c,trump));if(ace)return pick(ace)}
  return pick(lowest(winners,trump));
 }
 return pick(lowest(cards,trump));
}

const rulesText='Four players in two partnerships; partners sit opposite. Uses 24 cards, nine through ace. Each player gets five cards and the next card of the kitty is turned up. Starting left of the dealer, each player may order the dealer to pick up the turned card, making its suit trump, or pass. If the dealer picks it up, the dealer discards one card. If all four pass, the card is turned down and each player in turn may name any other suit as trump or pass. With Stick the dealer on, the dealer must name a suit if everyone else passes; otherwise the hand is redealt. The jack of trump (right bower) is the highest card, then the jack of the same color (left bower), which counts as a trump, then ace, king, queen, ten and nine of trump. Other suits rank ace high. Follow the suit led if you can; otherwise play any card. The highest trump wins the trick, or the highest card of the suit led. The team that chose trump scores 1 point for three or four tricks and 2 points for all five. A player who goes alone plays without their partner and scores 4 points for all five tricks. If the makers take fewer than three tricks they are euchred and the other team scores 2 points. The first team to the target score (10 by default) wins.';
const api={id:'euchre',name:'Euchre',players:[4],teams:true,SU,R,SUIT_NAME,create,legal,apply,view,botAction,playable,suitOf,isTrump,power,trickWinner,strength,rulesText,partner,team};
root.CUEuchreEngine=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
