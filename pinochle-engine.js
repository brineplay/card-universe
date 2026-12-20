/* Card Universe — Pinochle engine (7.2).
   Partnership auction pinochle: four players in two partnerships (seats 0+2 and 1+3),
   a 48-card deck (two each of nine, jack, queen, king, ten and ace in every suit), 12 cards each.
   Pure rules and bots: no DOM. Same object shape as PartyEngine games:
   create(options) → state, legal(state, p), apply(state, p, action), view(state, p), botAction(state, p). */
(function(root){'use strict';
const SU=['♠','♥','♦','♣'], R=['9','J','Q','K','10','A']; // low → high; ten ranks between king and ace
const SUIT_NAME={'♠':'Spades','♥':'Hearts','♦':'Diamonds','♣':'Clubs'};
const N=4, COUNTERS={A:10,'10':10,K:10}, LAST_TRICK=10, PASS_COUNT=4;
const team=p=>p%2, partner=p=>(p+2)%4;

function rng(seed){let x=(Number(seed)>>>0)||0x2545F491;return()=>{x=(x+0x6D2B79F5)>>>0;let t=Math.imul(x^(x>>>15),x|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
function random(s){if(!s._rng)s._rng=rng(s.seed);return s._rng()}
function shuffle(s,a){for(let i=a.length-1;i>0;i--){let j=Math.floor(random(s)*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function makeDeck(){return SU.flatMap(s=>R.flatMap((r,v)=>['a','b'].map(k=>({s,r,v,id:s+r+k}))))}
const points=c=>COUNTERS[c.r]||0;

/* ---------- Meld ---------- */
function meld(hand,trump){
 const n=(s,r)=>hand.filter(c=>c.s===s&&c.r===r).length,out=[];
 const add=(name,value,cards)=>out.push({name,value,cards});
 const runRanks=['A','10','K','Q','J'];
 if(trump){
  const runs=Math.min(...runRanks.map(r=>n(trump,r)));
  if(runs===2)add('Double run',1500,runRanks.flatMap(r=>[r,r]).map(r=>trump+r));
  else if(runs===1)add('Run',150,runRanks.map(r=>trump+r));
  const royal=Math.min(n(trump,'K'),n(trump,'Q'))-runs;
  for(let i=0;i<royal;i++)add('Royal marriage',40,[trump+'K',trump+'Q']);
  for(let i=0;i<n(trump,'9');i++)add('Dix',10,[trump+'9']);
 }
 for(const s of SU)if(s!==trump){const m=Math.min(n(s,'K'),n(s,'Q'));for(let i=0;i<m;i++)add('Marriage',20,[s+'K',s+'Q'])}
 const around={A:[100,1000,'Aces around'],K:[80,800,'Kings around'],Q:[60,600,'Queens around'],J:[40,400,'Jacks around']};
 for(const r of ['A','K','Q','J']){const m=Math.min(...SU.map(s=>n(s,r)));if(m)add(m===2?'Double '+around[r][2].toLowerCase():around[r][2],around[r][m-1],SU.flatMap(s=>Array(m).fill(s+r)))}
 const pin=Math.min(n('♠','Q'),n('♦','J'));
 if(pin===2)add('Double pinochle',300,['♠Q','♠Q','♦J','♦J']);else if(pin===1)add('Pinochle',40,['♠Q','♦J']);
 return {total:out.reduce((a,m)=>a+m.value,0),items:out};
}

/* ---------- Tricks ---------- */
function beats(a,b,led,trump){ // a played after b; identical cards: the first one wins
 const ta=a.s===trump,tb=b.s===trump;
 if(ta!==tb)return ta;
 if(a.s!==b.s)return false;
 return a.v>b.v;
}
function winnerIndex(trick,trump){let led=trick[0].card.s,best=0;for(let i=1;i<trick.length;i++)if(beats(trick[i].card,trick[best].card,led,trump))best=i;return best}
// Pinochle play rules: follow suit and beat the best card if you can; if void, trump (overtrumping if you can); otherwise anything.
function playable(s,p){
 const h=s.h[p];if(!s.trick.length)return h.slice();
 const trump=s.trump,led=s.trick[0].card.s,best=s.trick[winnerIndex(s.trick,trump)].card;
 const follow=h.filter(c=>c.s===led);
 if(follow.length){
  if(best.s!==led)return follow; // already trumped: any card of the suit led
  const higher=follow.filter(c=>c.v>best.v);return higher.length?higher:follow;
 }
 const trumps=h.filter(c=>c.s===trump);
 if(trumps.length){
  if(best.s===trump){const higher=trumps.filter(c=>c.v>best.v);return higher.length?higher:trumps}
  return trumps;
 }
 return h.slice();
}

/* ---------- State ---------- */
function create(opts={}){
 const s={game:'pinochle',n:N,seed:(opts.seed>>>0)||((Math.random()*4294967296)>>>0),
  options:{target:[1000,1500,2500].includes(Number(opts.target))?Number(opts.target):1500,minBid:[200,250,300].includes(Number(opts.minBid))?Number(opts.minBid):250,pass:opts.pass!==false},
  score:[0,0],dealer:Number.isInteger(opts.dealer)?opts.dealer%N:(Math.random()*N|0),hand:0,rev:0,winner:null,history:[],last:null};
 deal(s);return s;
}
function deal(s){
 const d=shuffle(s,makeDeck());s.h=Array.from({length:N},()=>[]);
 for(let round=0;round<4;round++)for(let i=1;i<=N;i++){let p=(s.dealer+i)%N;for(let j=0;j<3;j++)s.h[p].push(d.pop())}
 s.phase='bid';s.actor=(s.dealer+1)%N;s.bid=0;s.bidder=null;s.passed=[false,false,false,false];s.bids=[null,null,null,null];
 s.trump=null;s.melds=null;s.passedCards=null;s.trick=[];s.taken=[[],[]];s.tricksWon=[0,0];s.counters=[0,0];s.lastTrick=null;s.result=null;s.hand++;
 s.meldReady=[false,false,false,false];
}
const BID_STEP=10;
function minNext(s){return s.bid?s.bid+BID_STEP:s.options.minBid}
function nextBidder(s,p){for(let i=0;i<N;i++){p=(p+1)%N;if(!s.passed[p])return p}return p}

function legal(s,p){
 if(s.phase==='end')return [];
 if(s.phase==='score')return [{type:'continue'}];
 if(s.phase==='meld')return s.meldReady[p]?[]:[{type:'ready'}];
 if(s.actor!==p)return [];
 if(s.phase==='bid'){
  const a=[],first=minNext(s);
  // The dealer must open at the minimum when the other three pass.
  const forced=!s.bid&&p===s.dealer&&s.passed.filter(Boolean).length===3;
  if(!forced)a.push({type:'pass'});
  for(let b=first;b<=Math.max(first,1500)&&a.length<130;b+=BID_STEP)a.push({type:'bid',amount:b});
  return a;
 }
 if(s.phase==='trump')return SU.map(suit=>({type:'trump',suit}));
 if(s.phase==='passPartner'||s.phase==='passBack')return [{type:'pass-cards',size:PASS_COUNT}];
 if(s.phase==='play')return playable(s,p).map(c=>({type:'play',id:c.id}));
 return [];
}
function valid(s,p,a){
 if(!a)return false;
 if((s.phase==='passPartner'||s.phase==='passBack')&&a.type==='pass-cards'&&s.actor===p){
  const ids=a.ids;if(!Array.isArray(ids)||ids.length!==PASS_COUNT||new Set(ids).size!==PASS_COUNT)return false;
  return ids.every(id=>s.h[p].some(c=>c.id===id));
 }
 return legal(s,p).some(x=>x.type===a.type&&x.id===a.id&&x.suit===a.suit&&x.amount===a.amount);
}

function apply(s,p,a){
 if(!valid(s,p,a))return false;
 s.rev++;s.last={p,type:a.type,id:a.id,suit:a.suit,amount:a.amount};
 if(a.type==='continue'){if(s.phase==='score'){if(s.winner!=null){s.phase='end';s.actor=null}else{s.dealer=(s.dealer+1)%N;deal(s)}}return true}
 if(s.phase==='bid'){
  if(a.type==='pass'){s.passed[p]=true;s.bids[p]='pass'}else{s.bid=a.amount;s.bidder=p;s.bids[p]=a.amount}
  const left=s.passed.filter(x=>!x).length;
  if(s.bid&&left===1){s.phase='trump';s.actor=s.bidder;return true}
  s.actor=nextBidder(s,p);return true;
 }
 if(s.phase==='trump'){
  s.trump=a.suit;
  if(s.options.pass){s.phase='passPartner';s.actor=partner(s.bidder)}else startMeld(s);
  return true;
 }
 if(s.phase==='passPartner'||s.phase==='passBack'){
  const to=partner(p),cards=a.ids.map(id=>{const i=s.h[p].findIndex(c=>c.id===id);return s.h[p].splice(i,1)[0]});
  s.h[to].push(...cards);
  s.passedCards=s.passedCards||{};s.passedCards[p]=cards.map(c=>c.id);
  if(s.phase==='passPartner'){s.phase='passBack';s.actor=s.bidder}else startMeld(s);
  return true;
 }
 if(s.phase==='meld'){
  s.meldReady[p]=true;
  if(s.meldReady.every(Boolean)){s.phase='play';s.actor=s.bidder;s.trick=[]}
  return true;
 }
 if(s.phase==='play'){
  const i=s.h[p].findIndex(c=>c.id===a.id),card=s.h[p].splice(i,1)[0];
  s.trick.push({p,card});
  if(s.trick.length<N){s.actor=(p+1)%N;return true}
  const w=s.trick[winnerIndex(s.trick,s.trump)].p,t=team(w);
  s.tricksWon[t]++;s.taken[t].push(...s.trick.map(x=>x.card));
  s.counters[t]+=s.trick.reduce((x,y)=>x+points(y.card),0);
  s.lastTrick={cards:s.trick,winner:w};s.trick=[];s.last.trickWinner=w;
  if(s.h.every(h=>!h.length)){s.counters[t]+=LAST_TRICK;scoreHand(s);return true}
  s.actor=w;return true;
 }
 return false;
}
function startMeld(s){
 s.melds=s.h.map(h=>meld(h,s.trump));s.phase='meld';s.actor=null;s.meldReady=[false,false,false,false];
}
function scoreHand(s){
 const bt=team(s.bidder),teamMeld=[0,1].map(t=>s.melds[t].total+s.melds[t+2].total),got=[0,0],made=[false,false];
 for(const t of [0,1]){
  // Meld only counts for a side that takes at least one trick.
  const total=(s.tricksWon[t]?teamMeld[t]:0)+s.counters[t];
  if(t===bt){made[t]=total>=s.bid;got[t]=made[t]?total:-s.bid}
  else got[t]=total;
 }
 s.score[0]+=got[0];s.score[1]+=got[1];
 s.result={bidder:s.bidder,bid:s.bid,trump:s.trump,meld:teamMeld,counters:s.counters.slice(),tricks:s.tricksWon.slice(),points:got,made:made[bt]};
 s.history.push({hand:s.hand,...s.result,score:s.score.slice()});
 const target=s.options.target,over=[0,1].filter(t=>s.score[t]>=target);
 // If both sides reach the target in the same hand, the bidding side wins.
 if(over.length===2)s.winner=bt;else if(over.length===1)s.winner=over[0];
 s.phase='score';s.actor=null;
}

function view(s,p){
 return {game:'pinochle',phase:s.phase,actor:s.actor,dealer:s.dealer,hand:s.hand,trump:s.trump,bid:s.bid,bidder:s.bidder,bids:s.bids.slice(),passed:s.passed.slice(),
  me:s.h[p].slice(),counts:s.h.map(h=>h.length),melds:s.melds,meldReady:s.meldReady.slice(),trick:s.trick.slice(),lastTrick:s.lastTrick,tricksWon:s.tricksWon.slice(),counters:s.counters.slice(),
  score:s.score.slice(),target:s.options.target,result:s.result,winner:s.winner,last:s.last,rev:s.rev,legal:legal(s,p),passedCards:s.passedCards&&s.passedCards[partner(p)]&&(p===s.bidder||partner(p)===s.bidder)?s.passedCards[partner(p)]:null};
}

/* ---------- Bots ---------- */
function suitPlan(hand,trump){
 const m=meld(hand,trump).total,tr=hand.filter(c=>c.s===trump),aces=hand.filter(c=>c.r==='A'&&c.s!==trump).length;
 const trumpPower=tr.reduce((x,c)=>x+[3,4,5,6,8,10][c.v],0);
 // Expected trick points for the bidding side, partner included (about 125 of 250 on an average deal).
 const play=60+trumpPower*1.6+aces*14+Math.max(0,tr.length-4)*14;
 return {suit:trump,meld:m,est:m+play+35,len:tr.length};
}
function bestPlan(hand){return SU.map(s=>suitPlan(hand,s)).sort((a,b)=>b.est-a.est||b.len-a.len)[0]}
function botPass(s,p){
 const hand=s.h[p].slice(),trump=s.trump,pick=[];
 const score=c=>{
  if(p!==s.bidder){ // partner feeds the bidder trumps and aces
   if(c.s===trump)return 100+c.v*3;if(c.r==='A')return 60;if(c.r==='10')return 20;return c.v;
  }
  // bidder returns cards that are not trump and not part of meld; low side cards first
  const keep=meld(hand.filter(x=>x!==c),trump).total;
  const loss=meld(hand,trump).total-keep;
  return -(c.s===trump?200:0)-loss*2-(c.r==='A'?40:0)-c.v;
 };
 const sorted=hand.sort((a,b)=>score(b)-score(a));
 for(const c of sorted){if(pick.length===PASS_COUNT)break;pick.push(c.id)}
 return {type:'pass-cards',ids:pick};
}
function botAction(s,p){
 const a=legal(s,p);if(!a.length)return null;
 if(s.phase==='score')return {type:'continue'};
 if(s.phase==='meld')return {type:'ready'};
 if(s.phase==='passPartner'||s.phase==='passBack')return botPass(s,p);
 const hand=s.h[p];
 if(s.phase==='bid'){
  const plan=bestPlan(hand),bids=a.filter(x=>x.type==='bid');
  // Bid a little under the expected take so most contracts are made; passed cards add about 90 on average.
  let max=Math.floor((plan.est+(s.options.pass?60:-20))/10)*10;
  // Don't overcall a partner who is already in at a sensible level.
  if(s.bidder===partner(p)&&s.bid>=max-40)max=0;
  const next=bids[0];
  if(next&&next.amount<=max)return next;
  return a.find(x=>x.type==='pass')||next;
 }
 if(s.phase==='trump')return {type:'trump',suit:bestPlan(hand).suit};
 const cards=playable(s,p),trump=s.trump,pick=c=>({type:'play',id:c.id});
 if(cards.length===1)return pick(cards[0]);
 const value=c=>(c.s===trump?20:0)+c.v; // keep trumps and high cards
 const low=list=>list.slice().sort((x,y)=>points(x)-points(y)||value(x)-value(y))[0];
 const high=list=>list.slice().sort((x,y)=>value(y)-value(x))[0];
 const bidding=team(p)===team(s.bidder);
 if(!s.trick.length){
  const offAces=cards.filter(c=>c.r==='A'&&c.s!==trump);if(offAces.length)return pick(offAces[0]);
  const trumps=cards.filter(c=>c.s===trump);
  if(bidding&&p===s.bidder&&trumps.length>=5){const ta=trumps.find(c=>c.r==='A');if(ta)return pick(ta);return pick(low(trumps))}
  const off=cards.filter(c=>c.s!==trump);
  // Lead a short side suit so partner can win it or we can trump later.
  if(off.length){const count=x=>off.filter(c=>c.s===x.s).length;return pick(off.slice().sort((x,y)=>count(x)-count(y)||points(x)-points(y)||x.v-y.v)[0])}
  return pick(low(cards));
 }
 const wi=winnerIndex(s.trick,trump),w=s.trick[wi].p,best=s.trick[wi].card,led=s.trick[0].card.s;
 const last=s.trick.length===N-1;
 const winners=cards.filter(c=>beats(c,best,led,trump));
 const safe=(card)=>card.s===trump?card.r==='A':card.r==='A'&&!s.trick.some(t=>t.card.s===trump);
 if(team(w)===team(p)){
  // Partner is winning: if it is safe, add counters ("smear"), otherwise give little.
  if(last||safe(best)){const counters=cards.filter(c=>points(c)&&!(c.s===trump&&c.r==='A'));if(counters.length)return pick(counters.sort((x,y)=>value(x)-value(y))[0])}
  return pick(low(cards));
 }
 if(winners.length){
  if(last)return pick(winners.slice().sort((x,y)=>value(x)-value(y))[0]);
  const sure=winners.filter(c=>safe(c));if(sure.length)return pick(sure[0]);
  // Win only when the trick holds counters worth fighting for; otherwise play low.
  const worth=s.trick.reduce((x,t)=>x+points(t.card),0);
  if(worth>=10||winners.some(c=>c.s===trump&&best.s!==trump))return pick(winners.slice().sort((x,y)=>value(x)-value(y))[0]);
 }
 return pick(low(cards));
}

const rulesText='Four players in two partnerships; partners sit opposite. The deck has 48 cards: two each of ace, ten, king, queen, jack and nine in every suit, ranking in that order (the ten is above the king). Each player gets 12 cards. Bidding starts left of the dealer at the minimum bid (250 by default) and rises by 10. A player who passes is out of the bidding; if the first three pass, the dealer must bid the minimum. The highest bidder names trump. With Pass cards on, the bidder\'s partner passes four cards to the bidder, who passes four back. Everyone then shows meld: run (A-10-K-Q-J of trump) 150, royal marriage (K-Q of trump) 40, marriage (K-Q of another suit) 20, dix (nine of trump) 10, pinochle (Q♠ and J♦) 40, double pinochle 300, aces around 100, kings around 80, queens around 60, jacks around 40; doubled sets score 1000, 800, 600 and 400, and a double run 1500. The bidder leads the first trick. Follow suit and play a higher card than the best one in the trick if you can. If you can\'t follow, you must trump, beating any trump already played if you can. Otherwise play any card. The highest trump wins, or the highest card of the suit led; of two identical cards, the first played wins. Aces, tens and kings are worth 10 points each and the last trick 10 more, 250 in all. A side keeps its meld only if it takes a trick. If the bidding side\'s meld and trick points reach the bid, they score them; otherwise they lose the bid. The other side always scores what it makes. The first side to the target (1,500 by default) wins; if both reach it in the same hand, the bidding side wins.';
const api={id:'pinochle',name:'Pinochle',players:[4],teams:true,SU,R,SUIT_NAME,PASS_COUNT,create,legal,apply,view,botAction,playable,meld,points,winnerIndex,bestPlan,rulesText,partner,team};
root.CUPinochleEngine=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
