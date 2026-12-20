/* Card Universe — Egyptian Ratscrew engine. Pure logic, no DOM. Works in the browser and in Node.
   2 to 4 players. Flip in turn; face cards and aces start a challenge; slap doubles and sandwiches to win the pile. */
(function(root){'use strict';
const SU=['♠','♥','♦','♣'],R=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const CHANCES={J:1,Q:2,K:3,A:4};
const FLIP_LIMIT=2000;

function nextRandom(s){let x=s.seedState>>>0;x=(x+0x6D2B79F5)>>>0;s.seedState=x;let t=Math.imul(x^(x>>>15),x|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296}
function shuffle(a,r){for(let i=a.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function makeDeck(){return SU.flatMap(s=>R.map(r=>({id:r+s,r,s,v:R.indexOf(r)})))}

function create(n,seed,opts){
 if(![2,3,4].includes(n))throw Error('Egyptian Ratscrew needs 2 to 4 players');
 opts=opts||{};
 let s={id:'ratscrew',kind:'ratscrew',n,h:Array.from({length:n},()=>[]),pile:[],actor:0,phase:'play',challenge:null,collector:-1,
  slapIn:opts.slapIn!==false,extraSlaps:!!opts.extraSlaps,out:Array(n).fill(false),flips:0,rev:0,last:'',lastPlayer:-1,winners:[],reason:'',
  lastSlap:null,lastWon:null,stats:{slaps:Array(n).fill(0),misses:Array(n).fill(0),piles:Array(n).fill(0),challengesWon:Array(n).fill(0)}};
 s.seedState=(seed===undefined||seed===null)?((Math.random()*4294967296)>>>0):(Number(seed)>>>0);
 let d=shuffle(makeDeck(),()=>nextRandom(s));
 for(let i=0;d.length;i=(i+1)%n)s.h[i].push(d.pop());
 return s;
}

const top=(s,k=1)=>s.pile[s.pile.length-k];
/* Which slap rule the pile shows right now, or '' if a slap would be wrong. */
function slapReason(s){
 let p=s.pile,L=p.length;if(L<2)return '';
 if(p[L-1].r===p[L-2].r)return 'double';
 if(L>=3&&p[L-1].r===p[L-3].r)return 'sandwich';
 if(s.extraSlaps){
  let a=p[L-1].r,b=p[L-2].r;if((a==='K'&&b==='Q')||(a==='Q'&&b==='K'))return 'marriage';
  if(L>=3&&p[0].r===p[L-1].r)return 'topbottom';
 }
 return '';
}
function hasCards(s,p){return s.h[p].length>0}
function nextWithCards(s,p){for(let i=1;i<=s.n;i++){let q=(p+i)%s.n;if(hasCards(s,q))return q}return -1}
function canSlap(s,p){if(s.phase==='end'||!s.pile.length)return false;if(s.out[p])return false;if(!hasCards(s,p)&&!s.slapIn)return false;return true}

function legal(s,p){
 if(s.phase==='end')return [];
 let a=[];
 if(s.phase==='play'&&s.actor===p&&hasCards(s,p))a.push({type:'flip'});
 if(s.phase==='collect'&&s.collector===p)a.push({type:'collect'});
 if(canSlap(s,p))a.push({type:'slap'});
 return a;
}
function actionError(s,p,a){
 if(!a)return 'Unknown move.';
 if(s.phase==='end')return 'The match is over.';
 if(a.type==='flip')return s.phase==='play'&&s.actor===p&&hasCards(s,p)?'':'It is not your turn to flip.';
 if(a.type==='collect')return s.phase==='collect'&&s.collector===p?'':'This pile is not yours to collect.';
 if(a.type==='slap')return canSlap(s,p)?'':'You cannot slap now.';
 return 'Unknown move.';
}

function givePile(s,p){
 s.h[p].push(...s.pile);s.lastWon={p,count:s.pile.length};s.pile=[];s.challenge=null;s.collector=-1;s.stats.piles[p]++;
 s.phase='play';s.actor=p;
 // a player who still has no cards after this pile is decided is out when slapping back in is off
 for(let q=0;q<s.n;q++)if(!hasCards(s,q)&&!s.slapIn)s.out[q]=true;
 checkEnd(s);
}
function checkEnd(s){
 let holders=s.h.map((h,i)=>h.length?i:-1).filter(i=>i>=0);
 if(!s.pile.length&&holders.length===1){finish(s,[holders[0]],'all');return true}
 if(s.flips>=FLIP_LIMIT&&s.phase==='play'){let m=Math.max(...s.h.map(h=>h.length));finish(s,s.h.map((h,i)=>h.length===m?i:-1).filter(i=>i>=0),'limit');return true}
 return false;
}
function finish(s,w,reason){s.phase='end';s.winners=w;s.reason=reason;s.actor=-1;s.collector=-1}

function apply(s,p,a){
 if(actionError(s,p,a))return false;
 s.rev++;s.last=a.type;s.lastPlayer=p;
 if(a.type==='slap'){
  let why=slapReason(s);
  if(why){s.stats.slaps[p]++;s.lastSlap={p,ok:true,why,rev:s.rev};givePile(s,p)}
  else{
   s.stats.misses[p]++;
   if(hasCards(s,p)){let c=s.h[p].shift();s.pile.unshift(c);s.lastSlap={p,ok:false,burn:c,rev:s.rev}}
   else{s.out[p]=true;s.lastSlap={p,ok:false,out:true,rev:s.rev}}
   if(s.phase==='play'&&s.actor===p&&!hasCards(s,p))passTurn(s,p);
   checkEnd(s);
  }
  return true;
 }
 if(a.type==='collect'){if(s.challenge)s.stats.challengesWon[p]++;givePile(s,p);return true}
 // flip
 let c=s.h[p].shift();s.pile.push(c);s.flips++;
 if(CHANCES[c.r]){
  s.challenge={by:p,left:CHANCES[c.r],face:c.r};
  let q=nextWithCards(s,p);
  if(q<0||q===p){s.phase='collect';s.collector=p}else s.actor=q;
 }else if(s.challenge){
  s.challenge.left--;
  if(s.challenge.left<=0){s.phase='collect';s.collector=s.challenge.by}
  else if(!hasCards(s,p)){ // ran out while answering: the next player with cards answers with the chances left
   let q=nextWithCards(s,p);if(q<0||q===s.challenge.by){s.phase='collect';s.collector=s.challenge.by}else s.actor=q}
 }else passTurn(s,p);
 if(s.phase==='play')checkEnd(s);
 return true;
}
function passTurn(s,p){
 let q=nextWithCards(s,p);
 if(q<0){s.phase='collect';s.collector=s.challenge?s.challenge.by:p}
 else s.actor=q;
}

function view(s,p){
 return {id:s.id,kind:s.kind,n:s.n,seat:p,actor:s.actor,phase:s.phase,rev:s.rev,winners:s.winners,reason:s.reason,last:s.last,lastPlayer:s.lastPlayer,
  counts:s.h.map(h=>h.length),pile:s.pile.slice(-4),pileCount:s.pile.length,challenge:s.challenge?{...s.challenge}:null,collector:s.collector,
  out:s.out.slice(),slapIn:s.slapIn,extraSlaps:s.extraSlaps,flips:s.flips,flipLimit:FLIP_LIMIT,lastSlap:s.lastSlap,lastWon:s.lastWon,stats:JSON.parse(JSON.stringify(s.stats)),legal:legal(s,p)};
}

/* Bots. The table drives timing: botAction gives the turn move, botSlap says whether and how fast a bot slaps.
   level: 'casual' | 'normal' | 'expert'. */
function botAction(s,p){
 if(s.phase==='collect'&&s.collector===p)return {type:'collect'};
 if(s.phase==='play'&&s.actor===p&&hasCards(s,p))return {type:'flip'};
 return null;
}
const SLAP={casual:{miss:.3,min:850,max:1500,falseRate:.03},normal:{miss:.12,min:560,max:950,falseRate:.015},expert:{miss:.04,min:380,max:640,falseRate:.005}};
function botSlap(s,p,level,random){
 let L=SLAP[level]||SLAP.normal,r=random||(()=>nextRandom(s));
 if(!canSlap(s,p))return null;
 if(slapReason(s)){if(r()<L.miss)return null;return {delay:Math.round(L.min+(L.max-L.min)*r())}}
 if(r()<L.falseRate)return {delay:Math.round(250+400*r())};
 return null;
}

const api={id:'ratscrew',players:[2,3,4],create,legal,apply,view,botAction,botSlap,actionError,slapReason,helpers:{CHANCES,FLIP_LIMIT,makeDeck,nextWithCards}};
root.RatscrewEngine=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
