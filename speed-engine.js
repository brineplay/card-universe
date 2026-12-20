/* Card Universe — Speed engine (7.2 plug-in game).
   Pure game logic: no DOM. Works in the browser (window.CUSpeed) and in Node (module.exports).
   Speed is played by two players at the same time, with no turns: any player may act whenever
   they have a legal move. legal(s,p) therefore answers for either player at any moment, and the
   table calls botAction(s,p,level) on a timer (botDelay) instead of waiting for a turn.
   Layout: each player has a 20-card draw pile and a hand of up to 5; two 5-card side piles
   ("replacement" piles) sit beside two center piles that start with one card each. */
(function(root){'use strict';
const SU=['♠','♥','♦','♣'],R=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const PARTY_R=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const HAND=5,LEVELS=['casual','normal','strong','expert'];
// Reaction time per move (ms) for bots: how long before the bot looks for its next move.
const DELAY={casual:[1500,2400],normal:[1000,1600],strong:[650,1050],expert:[420,700]};

function card(s,r){return {s,r,v:PARTY_R.indexOf(r),id:s+r}}
function rank(c){return R.indexOf(c.r)+1}
function fullDeck(){return SU.flatMap(s=>R.map(r=>card(s,r)))}
function rnd(s){let x=(s.rng=(s.rng+0x6D2B79F5)>>>0);let t=Math.imul(x^(x>>>15),x|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296}
function shuffle(s,a){for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd(s)*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
// One rank up or down; ace and king wrap round (K–A–2).
function fits(c,top){if(!top)return false;const d=Math.abs(rank(c)-rank(top));return d===1||d===12}

function create(n=2,seed,opts={}){
 const s={id:'speed',kind:'speed',n:2,realtime:true,rng:(seed===undefined?(Math.random()*4294967296):Number(seed))>>>0,
  stock:[[],[]],h:[[],[]],side:[[],[]],center:[[],[]],phase:'play',actor:-1,rev:0,winners:[],reason:'',
  stuck:false,flips:0,idleFlips:0,reshuffles:0,plays:[0,0],last:'',lastPlayer:-1,lastPile:-1,ready:[false,false]};
 const d=shuffle(s,fullDeck());
 for(let p=0;p<2;p++){s.stock[p]=d.splice(0,20);s.side[p]=d.splice(0,5)}
 // The last two cards go straight to the center after the first flip; keep them on the side piles.
 s.side[0].push(d.pop());s.side[1].push(d.pop());
 for(let p=0;p<2;p++)refill(s,p);
 flip(s);return s;
}
function refill(s,p){while(s.h[p].length<HAND&&s.stock[p].length)s.h[p].push(s.stock[p].pop())}
function top(s,i){return s.center[i][s.center[i].length-1]||null}
function moves(s,p){const out=[];for(const c of s.h[p])for(let i=0;i<2;i++)if(fits(c,top(s,i)))out.push({type:'play',id:c.id,pile:i});return out}
function anyMove(s){return moves(s,0).length>0||moves(s,1).length>0}
// Both players turn a card from their side pile onto the center at the same moment.
function flip(s){
 if(!s.side[0].length||!s.side[1].length){
  // Side piles used up: the center piles (all but their top cards) are shuffled into new side piles.
  const pool=[];for(let i=0;i<2;i++){const t=s.center[i].pop();pool.push(...s.center[i]);s.center[i]=t?[t]:[]}
  pool.push(...s.side[0],...s.side[1]);s.side=[[],[]];shuffle(s,pool);
  pool.forEach((c,i)=>s.side[i%2].push(c));s.reshuffles++;
  if(!s.side[0].length||!s.side[1].length){
   // Nothing left to turn over: the player with fewer cards left wins (a tie is a draw).
   return end(s,'blocked');
  }
 }
 for(let p=0;p<2;p++)s.center[p].push(s.side[p].pop());
 s.flips++;s.rev++;s.last='flip';s.lastPlayer=-1;s.lastPile=-1;s.ready=[false,false];
 check(s);
}
function left(s,p){return s.h[p].length+s.stock[p].length}
function end(s,reason){
 const a=left(s,0),b=left(s,1);s.phase='end';s.actor=-1;s.stuck=false;s.reason=reason;
 s.winners=a===b?[]:[a<b?0:1];s.rev++;return true;
}
function check(s){
 for(let p=0;p<2;p++)if(!left(s,p)){s.phase='end';s.actor=-1;s.stuck=false;s.winners=[p];s.reason='out';return}
 s.stuck=!anyMove(s);
 if(s.stuck){s.idleFlips++;if(s.idleFlips>60)end(s,'blocked')}
}
function legal(s,p){
 if(s.phase!=='play'||p<0||p>1)return [];
 if(s.stuck)return s.ready[p]?[]:[{type:'flip'}];
 return moves(s,p);
}
function sameAction(a,b){return !!a&&!!b&&a.type===b.type&&(a.id||'')===(b.id||'')&&(a.pile??-1)===(b.pile??-1)}
function apply(s,p,a){
 if(!a||s.phase!=='play')return false;
 if(!legal(s,p).some(x=>sameAction(x,a)))return false;
 if(a.type==='flip'){
  // Both players agree to turn over (the table may send this for both when it auto-flips).
  s.ready[p]=true;s.rev++;s.last='ready';s.lastPlayer=p;
  if(s.ready[0]&&s.ready[1])flip(s);
  return true;
 }
 const i=s.h[p].findIndex(c=>c.id===a.id),c=s.h[p].splice(i,1)[0];
 s.center[a.pile].push(c);s.plays[p]++;s.idleFlips=0;refill(s,p);
 s.rev++;s.last='play';s.lastPlayer=p;s.lastPile=a.pile;
 check(s);return true;
}
function view(s,p){
 const o=1-p;
 return {id:s.id,kind:s.kind,n:2,seat:p,realtime:true,phase:s.phase,rev:s.rev,winners:s.winners,reason:s.reason,stuck:s.stuck,
  hand:s.h[p].slice(),stock:s.stock[p].length,side:s.side.map(x=>x.length),oppHand:s.h[o].length,oppStock:s.stock[o].length,
  left:[left(s,0),left(s,1)],center:s.center.map(x=>x.slice(-3)),centerCount:s.center.map(x=>x.length),
  tops:[top(s,0),top(s,1)],legal:legal(s,p),ready:s.ready.slice(),flips:s.flips,reshuffles:s.reshuffles,plays:s.plays.slice(),
  last:s.last,lastPlayer:s.lastPlayer,lastPile:s.lastPile};
}
// Bots: prefer moves that leave another move ready (chains), and moves that block the opponent's only moves.
function botAction(s,p,level='normal'){
 if(!LEVELS.includes(level))level='normal';
 const a=legal(s,p);if(!a.length)return null;if(a[0].type==='flip')return a[0];
 if(level==='casual')return a[Math.floor(rnd(s)*a.length)];
 const opp=1-p;
 const rated=a.map(x=>{
  const c=s.h[p].find(k=>k.id===x.id),rest=s.h[p].filter(k=>k!==c),tops=[top(s,0),top(s,1)];tops[x.pile]=c;
  let v=0;for(const k of rest)for(const t of tops)if(fits(k,t))v+=1;          // follow-ups after this play
  if(level==='strong'||level==='expert'){
   const oppBefore=moves(s,opp).length;
   let oppAfter=0;for(const k of s.h[opp])for(const t of tops)if(fits(k,t))oppAfter++;
   v+=(oppBefore-oppAfter)*(level==='expert'?.8:.4);                          // take the opponent's spot
   if(level==='expert'&&!oppAfter&&oppBefore)v+=1.5;
  }
  return {x,v:v+rnd(s)*.3};});
 rated.sort((m,n)=>n.v-m.v);return rated[0].x;
}
function botDelay(s,level='normal'){const d=DELAY[level]||DELAY.normal;return Math.round(d[0]+(d[1]-d[0])*Math.random())}

const rules={
 name:'Speed',
 short:'Race to empty your cards · 1 bot',
 text:['Speed is a race for two players. There are no turns: both players play as fast as they can, at the same time.',
  'Setup: each player gets 20 cards face down as a draw pile and picks up 5 of them as a hand. Two side piles of 6 cards sit between the players, and the two center piles start empty.',
  'Start: both players turn the top card of a side pile onto a center pile at the same time.',
  'Play: put a card from your hand on either center pile if it is one rank higher or lower than the top card, in any suit. Ace and king are next to each other (K–A–2). After each card, draw from your own pile back up to 5. You may never hold more than 5.',
  'Stuck: when neither player can play, both turn a new card from the side piles onto the center piles. When the side piles run out, the center piles (all except their top cards) are shuffled to make new side piles.',
  'Winning: the first player to get rid of every card in their hand and draw pile wins. If no cards are left to turn over and nobody can play, the player with fewer cards left wins.']
};

root.CUSpeed={id:'speed',name:'Speed',players:[2],levels:LEVELS,realtime:true,rules,HAND,
 create,legal,apply,view,botAction,botDelay,sameAction,fits,rank,fullDeck};
if(typeof module!=='undefined')module.exports=root.CUSpeed;
})(typeof window==='undefined'?globalThis:window);
