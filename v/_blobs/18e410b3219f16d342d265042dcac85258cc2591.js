/* Card Universe original fixed-limit poker engine. Virtual chips only. */
(function(root){'use strict';
const SU=['♠','♥','♦','♣'],R=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const VARIANTS=['holdem','draw'],PACKS=[100,500,1000,5000],STACKS=[100,200,500,1000];
const names=['High card','One pair','Two pair','Three of a kind','Straight','Flush','Full house','Four of a kind','Straight flush'];
const ruNames=['Старшая карта','Пара','Две пары','Тройка','Стрит','Флеш','Фулл-хаус','Каре','Стрит-флеш'];
const clone=x=>JSON.parse(JSON.stringify(x));
const card=(s,r)=>({s,r,v:R.indexOf(r)+2,id:SU.indexOf(s)*13+R.indexOf(r)});
function deck(seed){let a=SU.flatMap(s=>R.map(r=>card(s,r))),x=seed>>>0;for(let i=a.length-1;i>0;i--){x=(Math.imul(x,1664525)+1013904223)>>>0;let j=x%(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function rank5(cs){
 if(cs.length!==5)throw Error('Five cards required');
 const vals=cs.map(c=>c.v).sort((a,b)=>b-a),cnt=new Map();vals.forEach(v=>cnt.set(v,(cnt.get(v)||0)+1));
 const groups=[...cnt].sort((a,b)=>b[1]-a[1]||b[0]-a[0]),f=cs.every(c=>c.s===cs[0].s);
 let st=cnt.size===5&&vals[0]-vals[4]===4?vals[0]:vals.join(',')==='14,5,4,3,2'?5:0;
 if(f&&st)return [8,st];if(groups[0][1]===4)return [7,groups[0][0],groups[1][0]];
 if(groups[0][1]===3&&groups[1][1]===2)return [6,groups[0][0],groups[1][0]];
 if(f)return [5,...vals];if(st)return [4,st];
 if(groups[0][1]===3)return [3,groups[0][0],...groups.slice(1).map(x=>x[0])];
 if(groups[0][1]===2&&groups[1][1]===2)return [2,groups[0][0],groups[1][0],groups[2][0]];
 if(groups[0][1]===2)return [1,groups[0][0],...groups.slice(1).map(x=>x[0])];
 return [0,...vals];
}
function compare(a,b){for(let i=0;i<Math.max(a.length,b.length);i++){let d=(a[i]||0)-(b[i]||0);if(d)return Math.sign(d)}return 0}
function best(cs){if(cs.length<5)return null;let out=null;for(let a=0;a<cs.length-4;a++)for(let b=a+1;b<cs.length-3;b++)for(let c=b+1;c<cs.length-2;c++)for(let d=c+1;d<cs.length-1;d++)for(let e=d+1;e<cs.length;e++){let t=rank5([cs[a],cs[b],cs[c],cs[d],cs[e]]);if(!out||compare(t,out)>0)out=t}return out}
const order=(s,after)=>Array.from({length:s.n},(_,i)=>(after+i+1)%s.n);
const live=s=>s.folded.map((x,i)=>x?-1:i).filter(i=>i>=0);
const able=(s,p)=>!s.folded[p]&&s.stacks[p]>0;
const pot=s=>s.total.reduce((a,b)=>a+b,0);
function pay(s,p,w,bet=true){w=Math.min(w,s.stacks[p]);s.stacks[p]-=w;s.total[p]+=w;if(bet)s.streetBet[p]+=w}
function settle(s){
 const remain=live(s);s.payouts=Array(s.n).fill(0);s.ranks=s.h.map((h,p)=>!s.folded[p]?best(s.variant==='holdem'?[...h,...s.board]:h):null);
 const winners=new Set(),levels=[...new Set(s.total.filter(x=>x>0))].sort((a,b)=>a-b);let prev=0;
 for(const level of levels){const paid=s.total.map((v,i)=>v>=level?i:-1).filter(i=>i>=0),amount=(level-prev)*paid.length;prev=level;
  if(paid.length===1){s.payouts[paid[0]]+=amount;continue}
  let eligible=paid.filter(i=>!s.folded[i]);
  if(!eligible.length){for(const i of paid)s.payouts[i]+=amount/paid.length;continue}
  let win=eligible;
  if(eligible.length>1){let top=eligible.map(i=>s.ranks[i]).reduce((a,b)=>compare(a,b)>=0?a:b);win=eligible.filter(i=>compare(s.ranks[i],top)===0)}
  win.sort((a,b)=>a-b);win.forEach((p,i)=>{s.payouts[p]+=Math.floor(amount/win.length)+(i<amount%win.length?1:0);winners.add(p)});
 }
 if(!winners.size&&remain.length===1)winners.add(remain[0]);
 s.winners=[...winners];s.stacks=s.stacks.map((x,i)=>x+s.payouts[i]);s.finalPot=pot(s);s.phase='end';s.actor=-1;s.pending=[];s.reason=remain.length===1?'Everyone else folded':'Showdown';
}
function startBet(s,after){s.phase='bet';s.pending=order(s,after).filter(i=>able(s,i));advance(s)}
function nextStreet(s){
 if(live(s).length===1){settle(s);return}
 s.streetBet.fill(0);s.toCall=0;s.raises=0;
 if(s.variant==='draw'){
  if(s.street===0){s.street=1;s.phase='draw';s.pending=order(s,s.dealer).filter(i=>!s.folded[i]);s.actor=s.pending[0];return}
  if(s.street===1){s.street=2;startBet(s,s.dealer);return}
  settle(s);return;
 }
 if(s.street===3){settle(s);return}
 s.street++;s.discard.push(s.deck.pop());for(let i=0;i<(s.street===1?3:1);i++)s.board.push(s.deck.pop());
 startBet(s,s.dealer);
}
function advance(s){
 if(live(s).length===1){settle(s);return}
 s.pending=s.pending.filter(p=>s.phase==='draw'?!s.folded[p]:able(s,p));
 if(s.phase==='bet'&&s.pending.length===1&&live(s).filter(p=>able(s,p)).length===1&&s.streetBet[s.pending[0]]>=s.toCall)s.pending=[];
 if(!s.pending.length){nextStreet(s);return}
 s.actor=s.pending[0];
}
function create(variant,n,stack=200,seed=Date.now(),lesson=false){
 if(!VARIANTS.includes(variant)||!Number.isInteger(n)||n<2||n>6||!STACKS.includes(stack))throw Error('Invalid poker table.');
 const s={id:variant==='holdem'?'poker-holdem':'poker-draw',kind:'poker',variant,n,h:Array.from({length:n},()=>[]),deck:deck(seed),discard:[],board:[],stacks:Array(n).fill(stack),startStack:stack,folded:Array(n).fill(false),streetBet:Array(n).fill(0),total:Array(n).fill(0),drawCount:Array(n).fill(0),drawn:Array.from({length:n},()=>[]),dealer:lesson?0:(Math.imul((seed>>>0)^0x9E3779B9,0x85EBCA6B)>>>0)%n,street:0,raises:0,toCall:0,rev:0,winners:[],last:'',lastPlayer:-1,lesson:!!lesson,phase:'bet',actor:0,pending:[]};
 for(let i=0;i<(variant==='holdem'?2:5);i++)for(let p=0;p<n;p++)s.h[p].push(s.deck.pop());
 if(lesson){
  const wanted=variant==='holdem'?[card('♠','A'),card('♠','K')]:[card('♠','A'),card('♥','A'),card('♦','A'),card('♠','K'),card('♥','K')];
  const board=variant==='holdem'?[card('♠','Q'),card('♠','J'),card('♠','10'),card('♦','2'),card('♣','3')]:[];
  // Rebuild a unique teaching deck with the hero and the future board fixed.
  const reserved=new Set([...wanted,...board].map(c=>c.id));let d=deck(seed).filter(c=>!reserved.has(c.id));s.h[0]=wanted;
  for(let p=1;p<n;p++)s.h[p]=Array.from({length:wanted.length},()=>d.pop());
  if(variant==='holdem'){const burns=[d.pop(),d.pop(),d.pop()];d.push(board[4],burns[2],board[3],burns[1],board[2],board[1],board[0],burns[0])}
  s.deck=d;
 }
 if(variant==='holdem'){
  let sb=n===2?s.dealer:(s.dealer+1)%n,bb=(sb+1)%n;pay(s,sb,5);pay(s,bb,10);s.toCall=10;startBet(s,bb);
 }else{for(let p=0;p<n;p++)pay(s,p,5,false);startBet(s,s.dealer)}
 return s;
}
function legal(s,p){if(!s||s.phase==='end'||s.actor!==p)return [];
 if(s.phase==='draw'){let a=[{type:'doneDraw'}];if(s.drawCount[p]<3)for(const c of s.h[p])if(!s.drawn[p].includes(c.id))a.push({type:'replace',id:c.id});return a}
 const call=Math.max(0,s.toCall-s.streetBet[p]),unit=s.variant==='holdem'&&s.street>=2||s.variant==='draw'&&s.street===2?20:10;
 let a=[{type:'fold'},call?{type:'call',amount:Math.min(s.stacks[p],call)}:{type:'check'}];
 if(s.raises<3&&s.stacks[p]>=call+unit&&live(s).some(i=>i!==p&&able(s,i)))a.push({type:'raise',amount:call+unit});
 return a;
}
const same=(a,b)=>a&&b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
function apply(s,p,a){
 if(!legal(s,p).some(x=>same(x,a)))return false;
 s.rev++;s.last=a.type;s.lastPlayer=p;
 if(s.phase==='draw'){
  if(a.type==='replace'){let index=s.h[p].findIndex(c=>c.id===a.id);s.discard.push(s.h[p][index]);const c=s.deck.pop();s.h[p][index]=c;s.drawn[p].push(c.id);s.drawCount[p]++;if(s.drawCount[p]<3)return true}
  s.pending.shift();advance(s);return true;
 }
 s.pending.shift();
 if(a.type==='fold')s.folded[p]=true;
 if(a.type==='call')pay(s,p,a.amount);
 if(a.type==='raise'){pay(s,p,a.amount);s.toCall=s.streetBet[p];s.raises++;s.pending=order(s,p).filter(i=>able(s,i))}
 advance(s);return true;
}
function strength(s,p){
 const h=s.h[p];
 if(s.variant==='holdem'&&!s.board.length){const [x,y]=h[0].v>=h[1].v?h:[h[1],h[0]];if(x.v===y.v)return Math.min(0.97,0.55+x.v/30);return Math.max(0.02,Math.min(0.75,(x.v+y.v-10)/30+(x.s===y.s?0.06:0)+(x.v-y.v===1?0.04:0)+(x.v===14?0.06:0)))}
 const rank=best(s.variant==='holdem'?[...h,...s.board]:h);if(!rank)return 0.3;
 let v=[0.12,0.42,0.64,0.74,0.82,0.86,0.93,0.97,0.99][rank[0]];
 if(rank[0]===0)v+=(rank[1]-2)/120;
 if(rank[0]===1)v+=(rank[1]-2)/80;
 // A pair or better that lives entirely on the shared board helps every player.
 if(s.variant==='holdem'&&s.board.length===5&&compare(rank,best(s.board))===0)v*=0.55;
 else if(s.variant==='holdem'&&rank[0]>=1&&rank[0]<=3&&!h.some(c=>s.board.filter(b=>b.v===c.v).length>=1||h.filter(d=>d.v===c.v).length>1))v*=0.6;
 return v;
}
function botAction(s,p){
 const a=legal(s,p);if(!a.length)return null;
 if(s.phase==='draw'){
  if(s.lesson)return a[0];
  const counts=s.h[p].reduce((o,c)=>(o[c.v]=(o[c.v]||0)+1,o),{}),sorted=s.h[p].slice().sort((a,b)=>a.v-b.v);
  if(best(s.h[p])[0]>=4)return a[0];
  const c=sorted.find(c=>counts[c.v]===1&&c.v<11&&a.some(x=>x.id===c.id));return c?a.find(x=>x.id===c.id):a[0];
 }
 const call=a.find(x=>x.type==='call'),check=a.find(x=>x.type==='check'),raise=a.find(x=>x.type==='raise');
 if(s.lesson)return check||call||a[0];
 const random=((s.rev*1103515245+(p+1)*12345+s.h[p][0].id*2654435761)>>>0)%100,str=strength(s,p),price=call?call.amount/(pot(s)+call.amount):0;
 // Value-raise good hands, bluff rarely, and fold when the hand is worse than the price of calling.
 if(raise&&(str>=0.9&&random<85||str>=0.7&&random<55||str<0.3&&random<5))return raise;
 if(call&&str<price+0.1&&random>=12)return a[0];
 if(call&&str<0.28&&call.amount>=20&&random<70)return a[0];
 return check||call||a[0];
}
function view(s,p){
 return {id:s.id,kind:'poker',variant:s.variant,n:s.n,phase:s.phase,street:s.street,actor:s.actor,rev:s.rev,winners:s.winners,reason:s.reason,last:s.last,lastPlayer:s.lastPlayer,seat:p,counts:s.h.map((h,i)=>s.folded[i]?0:h.length),stock:s.deck.length,discardCount:s.discard.length,hand:s.h[p],legal:legal(s,p),board:s.board,stacks:s.stacks,folded:s.folded,total:s.total,pot:s.phase==='end'?s.finalPot:pot(s),toCall:Math.max(0,s.toCall-s.streetBet[p]),drawCount:s.drawCount,ranks:s.phase==='end'?s.ranks:null,revealed:s.phase==='end'?s.h.map((h,i)=>s.folded[i]?null:h):null,payouts:s.payouts||null,lesson:s.lesson};
}
function bots(s){let steps=0;while(s.phase!=='end'&&s.actor!==0){if(++steps>200)throw Error('Poker round could not advance.');const a=botAction(s,s.actor);if(!apply(s,s.actor,a))throw Error('Invalid bot move.')}return s}
root.CUPokerEngine={VARIANTS,PACKS,STACKS,names,ruNames,card,deck,rank5,best,compare,create,legal,apply,botAction,view,bots,clone};if(typeof module!=='undefined')module.exports=root.CUPokerEngine;
})(typeof window==='undefined'?globalThis:window);
