/* Card Universe — Cribbage engine (7.2 plug-in game).
   Pure game logic: no DOM. Works in the browser (window.CUCribbage) and in Node (module.exports).
   Standard six-card Cribbage to 121 for two players, and the three-player game (five cards each,
   one card from the deck to the crib). Pegging, the show and the crib are all counted by the app.
   Engine contract (same shape as PartyEngine): create(n,seed,opts), legal(s,p), apply(s,p,a),
   view(s,p), botAction(s,p,level). State is plain JSON, so it can be cloned, saved and sent. */
(function(root){'use strict';
const SU=['♠','♥','♦','♣'],R=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const GOAL=121,SKUNK=91,DOUBLE_SKUNK=61;
const LEVELS=['casual','normal','strong','expert'];

/* ---------- cards ---------- */
// Same card shape as the other games ({s,r,v,id}) so cosmetics and the shared card renderer work.
// v is the 2..A index used elsewhere in the app; n is the Cribbage rank (A=1 … K=13).
const PARTY_R=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
function card(s,r){return {s,r,v:PARTY_R.indexOf(r),id:s+r}}
function rank(c){return R.indexOf(c.r)+1}
function pips(c){return Math.min(10,rank(c))}
function fullDeck(){return SU.flatMap(s=>R.map(r=>card(s,r)))}
function byId(id){const s=SU.find(x=>id.startsWith(x));return s?card(s,id.slice(s.length)):null}

/* ---------- seeded random (stored in the state, so a match replays exactly) ---------- */
function rnd(s){let x=(s.rng=(s.rng+0x6D2B79F5)>>>0);let t=Math.imul(x^(x>>>15),x|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296}
function shuffle(s,a){for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd(s)*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}

/* ---------- scoring ---------- */
function combos(a,k,start=0,cur=[],out=[]){if(cur.length===k){out.push(cur.slice());return out}for(let i=start;i<a.length;i++){cur.push(a[i]);combos(a,k,i+1,cur,out);cur.pop()}return out}
function isRun(cards){if(cards.length<3)return false;const r=cards.map(rank).sort((a,b)=>a-b);for(let i=1;i<r.length;i++)if(r[i]!==r[i-1]+1)return false;return true}
// Score a four-card hand (or crib) with the starter. Returns {total, items:[{kind,pts,cards}]}.
function scoreHand(hand,starter,isCrib=false){
 const all=starter?hand.concat([starter]):hand.slice(),items=[],n=all.length,pv=all.map(pips),rk=all.map(rank),full=(1<<n)-1;
 const pick=m=>all.filter((_,i)=>m&(1<<i));
 // Every subset once, by bitmask: fifteens, then runs (longest only).
 let runLen=0;const runs=[];
 for(let m=1;m<=full;m++){
  let sum=0,k=0;for(let i=0;i<n;i++)if(m&(1<<i)){sum+=pv[i];k++}
  if(k>=2&&sum===15)items.push({kind:'fifteen',pts:2,cards:pick(m).map(x=>x.id)});
  if(k>=3&&k>=runLen){const r=[];for(let i=0;i<n;i++)if(m&(1<<i))r.push(rk[i]);r.sort((a,b)=>a-b);let ok=true;for(let i=1;i<r.length;i++)if(r[i]!==r[i-1]+1){ok=false;break}
   if(ok){if(k>runLen){runLen=k;runs.length=0}runs.push(m)}}
 }
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(rk[i]===rk[j])items.push({kind:'pair',pts:2,cards:[all[i].id,all[j].id]});
 runs.forEach(m=>items.push({kind:'run',pts:runLen,cards:pick(m).sort((a,b)=>rank(a)-rank(b)).map(x=>x.id)}));
 if(hand.length>=4&&hand.every(c=>c.s===hand[0].s)){
  if(starter&&starter.s===hand[0].s)items.push({kind:'flush',pts:hand.length+1,cards:all.map(x=>x.id)});
  else if(!isCrib)items.push({kind:'flush',pts:hand.length,cards:hand.map(x=>x.id)});
 }
 if(starter)for(const c of hand)if(c.r==='J'&&c.s===starter.s)items.push({kind:'nobs',pts:1,cards:[c.id]});
 return {total:items.reduce((t,x)=>t+x.pts,0),items};
}
// Fast total for bots (same rules as scoreHand, no breakdown): four cards plus the starter.
function quickTotal(hand,st){
 const pv=[pips(hand[0]),pips(hand[1]),pips(hand[2]),pips(hand[3]),pips(st)],rk=[rank(hand[0]),rank(hand[1]),rank(hand[2]),rank(hand[3]),rank(st)];
 let t=0;for(let m=3;m<32;m++){let sum=0;for(let i=0;i<5;i++)if(m&(1<<i))sum+=pv[i];if(sum===15)t+=2}
 for(let i=0;i<5;i++)for(let j=i+1;j<5;j++)if(rk[i]===rk[j])t+=2;
 const cnt=new Array(15).fill(0);rk.forEach(r=>cnt[r]++);
 for(let lo=1;lo<=13;){if(!cnt[lo]){lo++;continue}let hi=lo,mult=1;while(cnt[hi]){mult*=cnt[hi];hi++}if(hi-lo>=3)t+=(hi-lo)*mult;lo=hi}
 const s0=hand[0].s;if(hand[1].s===s0&&hand[2].s===s0&&hand[3].s===s0)t+=st.s===s0?5:4;
 for(let i=0;i<4;i++)if(hand[i].r==='J'&&hand[i].s===st.s)t++;
 return t;
}
// Points for the card just played in the play (pegging): fifteen, thirty-one, pairs and runs.
function pegPoints(seq,count){
 const items=[],last=seq[seq.length-1];
 if(count===15)items.push({kind:'fifteen',pts:2});
 if(count===31)items.push({kind:'thirtyone',pts:2});
 let same=1;for(let i=seq.length-2;i>=0&&seq[i].r===last.r;i--)same++;
 if(same>=2)items.push({kind:same===2?'pair':same===3?'pairRoyal':'doublePairRoyal',pts:[0,0,2,6,12][same]});
 for(let k=seq.length;k>=3;k--){if(isRun(seq.slice(-k))){items.push({kind:'run',pts:k});break}}
 return items;
}

/* ---------- match flow ---------- */
function cribSize(n){return n===3?1:2}
function dealSize(n){return n===3?5:6}
function nextP(s,p){return (p+1)%s.n}
function award(s,p,items,why){
 // items: [{kind,pts}] ; adds to score, records the event, ends the match at 121.
 const pts=items.reduce((t,x)=>t+x.pts,0);if(!pts)return false;
 s.prevScore[p]=s.score[p];s.score[p]=Math.min(GOAL,s.score[p]+pts);
 s.events.push({n:++s.evn,p,pts,why,items:items.map(x=>x.kind)});if(s.events.length>40)s.events.shift();
 if(s.score[p]>=GOAL){finish(s,p);return true}
 return false;
}
function finish(s,w){
 s.phase='end';s.actor=-1;s.winners=[w];
 const losers=s.score.map((x,i)=>i===w?GOAL:x),low=Math.min(...losers);
 s.skunk=low<DOUBLE_SKUNK?'double':low<SKUNK?'single':'';
 s.reason=s.skunk==='double'?'double skunk':s.skunk==='single'?'skunk':'121';
}
function deal(s){
 s.hand++;s.deck=shuffle(s,fullDeck());
 s.h=Array.from({length:s.n},()=>[]);s.kept=Array.from({length:s.n},()=>[]);s.played=Array.from({length:s.n},()=>[]);
 s.crib=[];s.starter=null;s.seq=[];s.count=0;s.go=Array(s.n).fill(false);s.lastPlayed=-1;s.discarded=Array(s.n).fill(false);
 const k=dealSize(s.n);for(let i=0;i<k;i++)for(let j=1;j<=s.n;j++)s.h[(s.dealer+j)%s.n].push(s.deck.pop());
 if(s.n===3)s.crib.push(s.deck.pop().id);
 s.phase='discard';s.actor=nextP(s,s.dealer);s.rev++;s.last='deal';
}
function create(n=2,seed,opts={}){
 n=Number(n)===3?3:2;
 const s={id:'cribbage',kind:'cribbage',n,rng:(seed===undefined?(Math.random()*4294967296):Number(seed))>>>0,
  score:Array(n).fill(0),prevScore:Array(n).fill(0),hand:0,dealer:0,events:[],evn:0,shows:[],lastShow:null,
  rev:0,phase:'discard',actor:0,winners:[],reason:'',skunk:'',last:'',lastPlayer:-1,cutForDeal:[]};
 // Cut for first deal: lowest card deals (ace low); ties cut again.
 for(let t=0;t<20;t++){const d=shuffle(s,fullDeck()),cuts=Array.from({length:n},(_,i)=>d[i*7]);const lo=Math.min(...cuts.map(rank));s.cutForDeal=cuts.map(c=>c.id);if(cuts.filter(c=>rank(c)===lo).length===1){s.dealer=cuts.findIndex(c=>rank(c)===lo);break}}
 if(Number.isInteger(opts.dealer)&&opts.dealer>=0&&opts.dealer<n)s.dealer=opts.dealer;
 deal(s);return s;
}
function canPlay(s,p){return s.h[p].some(c=>s.count+pips(c)<=31)}
function legal(s,p){
 if(s.phase==='end')return [];
 if(s.phase==='discard'){if(s.discarded[p])return [];return combos(s.h[p],cribSize(s.n)).map(c=>({type:'discard',ids:c.map(x=>x.id)}))}
 if(p!==s.actor)return [];
 if(s.phase==='cut')return [{type:'cut'}];
 if(s.phase==='peg'){const a=s.h[p].filter(c=>s.count+pips(c)<=31).map(c=>({type:'play',id:c.id}));return a.length?a:[{type:'go'}]}
 return [];
}
function sameAction(a,b){if(!a||!b||a.type!==b.type)return false;if(a.type==='discard')return a.ids.length===b.ids.length&&a.ids.every(x=>b.ids.includes(x));return (a.id||'')===(b.id||'')}
function startPeg(s){s.phase='peg';s.count=0;s.seq=[];s.go=Array(s.n).fill(false);s.lastPlayed=-1;s.actor=nextP(s,s.dealer)}
function afterDiscards(s){s.phase='cut';s.actor=(s.dealer+s.n-1)%s.n;/* player to the dealer's right cuts */}
// Finds who acts next in the play, scoring "go" and "last card" as needed.
function pegAdvance(s,from){
 const holders=()=>s.h.map((h,i)=>h.length?i:-1).filter(i=>i>=0);
 if(!holders().length){
  // All cards played: last card scores one (thirty-one already scored two and reset the count).
  if(s.count>0&&s.lastPlayed>=0&&award(s,s.lastPlayed,[{kind:'lastCard',pts:1}],'peg'))return;
  return show(s);
 }
 let p=from;for(let i=0;i<s.n;i++){p=nextP(s,p);if(s.h[p].length&&!s.go[p]){s.actor=p;return}}
 // Nobody can continue: the last player to play scores the go, then the count starts again.
 if(s.count>0&&s.lastPlayed>=0&&award(s,s.lastPlayed,[{kind:'go',pts:1}],'peg'))return;
 const lp=s.lastPlayed<0?from:s.lastPlayed;s.count=0;s.seq=[];s.go=Array(s.n).fill(false);
 p=lp;for(let i=0;i<s.n;i++){p=nextP(s,p);if(s.h[p].length){s.actor=p;return}}
}
function show(s){
 // Counting order: from the dealer's left round to the dealer, then the crib. A player can win mid-count.
 s.shows=[];
 for(let j=1;j<=s.n;j++){const p=(s.dealer+j)%s.n,sc=scoreHand(s.kept[p].map(byId),s.starter);s.shows.push({p,kind:'hand',cards:s.kept[p].slice(),total:sc.total,items:sc.items,before:s.score.slice()});if(award(s,p,sc.items.map(x=>({kind:x.kind,pts:x.pts})),'hand')){s.lastShow={hand:s.hand,dealer:s.dealer,starter:s.starter.id,shows:s.shows};return}}
 const sc=scoreHand(s.crib.map(byId),s.starter,true);s.shows.push({p:s.dealer,kind:'crib',cards:s.crib.slice(),total:sc.total,items:sc.items,before:s.score.slice()});
 s.lastShow={hand:s.hand,dealer:s.dealer,starter:s.starter.id,shows:s.shows};
 if(award(s,s.dealer,sc.items.map(x=>({kind:x.kind,pts:x.pts})),'crib'))return;
 s.dealer=nextP(s,s.dealer);deal(s);
}
function apply(s,p,a){
 if(!a||s.phase==='end')return false;
 if(!legal(s,p).some(x=>sameAction(x,a)))return false;
 s.lastPlayer=p;s.last=a.type;s.rev++;
 if(a.type==='discard'){
  for(const id of a.ids){const i=s.h[p].findIndex(c=>c.id===id);s.crib.push(s.h[p].splice(i,1)[0].id)}
  s.discarded[p]=true;s.kept[p]=s.h[p].map(c=>c.id);
  const waiting=s.discarded.map((d,i)=>d?-1:i).filter(i=>i>=0);
  if(!waiting.length)afterDiscards(s);else{let q=p;for(let i=0;i<s.n;i++){q=nextP(s,q);if(!s.discarded[q]){s.actor=q;break}}}
  return true;
 }
 if(a.type==='cut'){
  // The pone cuts the pack; the starter is turned up. A jack scores "his heels" for the dealer.
  const cut=Math.floor(rnd(s)*(s.deck.length-8))+4;s.starter=s.deck.splice(cut,1)[0];
  if(s.starter.r==='J'&&award(s,s.dealer,[{kind:'heels',pts:2}],'cut'))return true;
  startPeg(s);return true;
 }
 if(a.type==='go'){s.go[p]=true;pegAdvance(s,p);return true}
 if(a.type==='play'){
  const i=s.h[p].findIndex(c=>c.id===a.id),c=s.h[p].splice(i,1)[0];
  s.played[p].push(c.id);s.seq.push(c);s.count+=pips(c);s.lastPlayed=p;
  const items=pegPoints(s.seq,s.count);
  if(award(s,p,items,'peg'))return true;
  if(s.count===31){s.count=0;s.seq=[];s.go=Array(s.n).fill(false);s.lastPlayed=-1;
   if(!s.h.some(h=>h.length))return show(s),true;
   let q=p;for(let k=0;k<s.n;k++){q=nextP(s,q);if(s.h[q].length){s.actor=q;break}}return true}
  // A player who said go stays out until the count restarts; others keep playing.
  pegAdvance(s,p);return true;
 }
 return false;
}
function view(s,p){
 const v={id:s.id,kind:s.kind,n:s.n,seat:p,phase:s.phase,actor:s.actor,rev:s.rev,winners:s.winners,reason:s.reason,skunk:s.skunk,
  score:s.score.slice(),prevScore:s.prevScore.slice(),goal:GOAL,dealer:s.dealer,hand:s.hand,
  myHand:s.h[p].slice(),kept:s.kept[p].slice(),counts:s.h.map(h=>h.length),cribCount:s.crib.length,
  starter:s.starter,count:s.count,seq:s.seq.slice(),played:s.played.map(x=>x.slice()),go:s.go.slice(),
  discarded:s.discarded.slice(),events:s.events.slice(-8),lastShow:s.lastShow,legal:legal(s,p),last:s.last,lastPlayer:s.lastPlayer,cutForDeal:s.cutForDeal.slice()};
 if(s.phase==='end'&&s.shows)v.shows=s.shows;
 return v;
}

/* ---------- bots ---------- */
// Crib value of two discards, from published average-crib tables (rounded), by rank pair.
function cribGuess(a,b){
 const x=rank(a),y=rank(b),lo=Math.min(x,y),hi=Math.max(x,y);let v=4.2;
 if(pips(a)+pips(b)===15)v+=2;if(x===y)v+=2.2;if(x===5||y===5)v+=1.4;if(hi-lo===1)v+=1;else if(hi-lo===2)v+=.5;
 if(a.s===b.s)v+=.2;if(a.r==='J'||b.r==='J')v+=.25;if(hi>=11&&lo>=11&&x!==y)v-=.3;return v;
}
function discardScores(s,p){
 const hand=s.h[p],seen=new Set(hand.map(c=>c.id)),starters=fullDeck().filter(c=>!seen.has(c.id)),mine=s.dealer===p;
 return combos(hand,cribSize(s.n)).map(out=>{
  const keep=hand.filter(c=>!out.includes(c));let sum=0;for(const st of starters)sum+=keep.length===4?quickTotal(keep,st):scoreHand(keep,st).total;
  const crib=out.length===2?cribGuess(out[0],out[1]):(rank(out[0])===5?5.2:4.4);
  return {ids:out.map(c=>c.id),hand:sum/starters.length,crib,value:sum/starters.length+(mine?crib:-crib)};
 });
}
function pegChoice(s,p,level){
 const a=legal(s,p);if(a[0].type!=='play')return a[0];
 const opp=s.h.reduce((t,h,i)=>i===p?t:t+h.length,0);
 const rated=a.map(x=>{const c=s.h[p].find(k=>k.id===x.id),seq=s.seq.concat([c]),count=s.count+pips(c);
  let v=pegPoints(seq,count).reduce((t,i)=>t+i.pts,0)*10;
  if(level!=='casual'){
   if(count===5||count===21)v-=4;                    // a ten-card makes 15 or 31 for the next player
   if(count<15&&count+10>=15&&count!==5)v-=.6;
   if(seq.length>=1&&s.seq.length&&Math.abs(rank(c)-rank(s.seq[s.seq.length-1]))<=2&&rank(c)!==rank(s.seq[s.seq.length-1]))v-=1.2; // run bait
   if(opp&&seq.length&&s.seq.length===0&&pips(c)===5)v-=3; // never lead a five
   if(s.seq.length===0&&pips(c)<5)v+=1.5;            // a low lead can't be made 15
   if(level==='strong'||level==='expert'){
    // Pair bait: keep a matching card back to answer a pair with a pair royal.
    const twin=s.h[p].some(k=>k!==c&&k.r===c.r);if(twin&&s.seq.length===0)v+=1;
    if(count>=22&&count<=30){const rest=s.h[p].filter(k=>k!==c);if(rest.some(k=>count+pips(k)===31))v+=2}
    // Keep low cards for the end of a count (they score "go").
    v-=pips(c)<=3&&count<20?.8:0;
   }
   v+=pips(c)*.05;                                   // shed high cards when equal
  }
  return {x,v};});
 rated.sort((m,n)=>n.v-m.v);
 if(level==='casual'&&rnd(s)<.35)return rated[Math.floor(rnd(s)*rated.length)].x;
 return rated[0].x;
}
function botAction(s,p,level='normal'){
 if(!LEVELS.includes(level))level='normal';
 const a=legal(s,p);if(!a.length)return null;
 if(s.phase==='discard'){
  let sc=discardScores(s,p);
  if(level==='casual')sc.forEach(x=>x.value=x.hand+(rnd(s)*3));
  else if(level==='normal')sc.forEach(x=>x.value=x.hand+(s.dealer===p?.5:-.5)*x.crib+(rnd(s)*.6));
  sc.sort((x,y)=>y.value-x.value);return {type:'discard',ids:sc[0].ids};
 }
 if(s.phase==='peg')return pegChoice(s,p,level);
 return a[0];
}

const rules={
 name:'Cribbage',
 short:'Peg to 121 · 1–2 bots',
 text:['Two or three players race to 121 points around the board. Each hand has three parts: the discard, the play and the show.',
  'Discard: with two players each gets six cards and puts two face down in the crib; with three players each gets five, puts one in the crib, and one card from the deck joins it. The crib belongs to the dealer.',
  'Starter: the player on the dealer’s right cuts and the top card is turned up. A jack scores 2 for the dealer (“his heels”).',
  'The play: starting left of the dealer, players lay cards one at a time and call the running total, which may not pass 31. Score 2 for making 15, 2 for exactly 31, 2 for a pair, 6 for three of a kind, 12 for four of a kind, and 1 point per card for a run of three or more in any order. If you cannot play without passing 31, say “Go”. The last player to lay a card scores 1 for the go (or 2 for 31), and the count starts again. The last card of the play scores 1.',
  'The show: each hand is counted with the starter, from the dealer’s left round to the dealer, then the dealer counts the crib. Score 2 for every combination that adds to 15, 2 for each pair, 1 per card for each run, 4 for a four-card flush in the hand (5 with the starter), 5 for a crib flush including the starter, and 1 for the jack of the starter’s suit (“nobs”). Face cards count 10 and aces 1.',
  'The deal passes to the left each hand. The first player to reach 121 wins at once, even in the middle of the play. Winning while an opponent has under 91 is a skunk; under 61 is a double skunk. The app counts every hand for you.']
};

root.CUCribbage={id:'cribbage',name:'Cribbage',players:[2,3],levels:LEVELS,rules,GOAL,
 create,legal,apply,view,botAction,sameAction,scoreHand,quickTotal,pegPoints,discardScores,byId,pips,rank,fullDeck};
if(typeof module!=='undefined')module.exports=root.CUCribbage;
})(typeof window==='undefined'?globalThis:window);
