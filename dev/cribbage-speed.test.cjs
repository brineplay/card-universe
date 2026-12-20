// Usage: node dev/cribbage-speed.test.cjs [repoRoot]
// Rules and bot checks for the 7.2 Cribbage and Speed engines (no browser).
const path=require('path'),assert=require('assert');
const ROOT=process.argv[2]||path.join(__dirname,'..');
const C=require(path.join(ROOT,'cribbage-engine.js')),S=require(path.join(ROOT,'speed-engine.js'));
let passed=0;const fails=[];
function t(name,fn){try{fn();passed++}catch(e){fails.push(name+': '+e.message)}}
const h=str=>str.split(' ').map(C.byId);
const total=(hand,st,crib)=>C.scoreHand(h(hand),C.byId(st),crib).total;

/* ---------- Cribbage hand counting ---------- */
t('perfect 29',()=>assert.strictEqual(total('♠5 ♥5 ♦5 ♣J','♣5'),29));
t('28 hand',()=>assert.strictEqual(total('♠5 ♥5 ♦5 ♣5','♣J'),28));
t('nineteen is impossible: 0 hand',()=>assert.strictEqual(total('♠2 ♥4 ♦6 ♣8','♠K'),0));
t('double run with fifteens 4-5-5-6 + 6',()=>assert.strictEqual(total('♠4 ♥5 ♦5 ♣6','♠6'),24));
t('three 5s and a 10 with K starter',()=>assert.strictEqual(total('♠5 ♥5 ♦5 ♣10','♠K'),20)); // 7 fifteens + pair royal
t('3-3-4-5 + 6: double run of 4, fifteens',()=>assert.strictEqual(total('♠3 ♥3 ♦4 ♣5','♠6'),14)); // 2 fifteens, a pair, double run of four
t('flush in hand (4)',()=>assert.strictEqual(total('♥2 ♥4 ♥6 ♥8','♠K'),4));
t('flush with starter (5)',()=>assert.strictEqual(total('♥2 ♥4 ♥6 ♥8','♥K'),5));
t('crib needs five for flush',()=>{assert.strictEqual(total('♥2 ♥4 ♥6 ♥8','♠K',true),0);assert.strictEqual(total('♥2 ♥4 ♥6 ♥8','♥K',true),5)});
t('nobs',()=>assert.strictEqual(total('♠J ♥2 ♦4 ♣8','♠K'),1));
t('jack starter is not nobs in hand count',()=>assert.strictEqual(total('♠A ♥2 ♦4 ♣8','♠J'),4)); // A+4+J and A+2+4+8
t('run of 5',()=>assert.strictEqual(total('♠A ♥2 ♦3 ♣4','♠5'),7)); // run of five + one fifteen
t('items breakdown add up',()=>{const r=C.scoreHand(h('♠4 ♥5 ♦5 ♣6'),C.byId('♠6'));assert.strictEqual(r.items.reduce((a,x)=>a+x.pts,0),r.total)});

t('bot quick count matches the full count (5,000 random hands)',()=>{const d=C.fullDeck();let x=12345;const r=()=>(x=(x*1103515245+12345)&0x7fffffff)/0x7fffffff;for(let i=0;i<5000;i++){const a=d.slice();for(let j=a.length-1;j>0;j--){const k=Math.floor(r()*(j+1));[a[j],a[k]]=[a[k],a[j]]}assert.strictEqual(C.quickTotal(a.slice(0,4),a[4]),C.scoreHand(a.slice(0,4),a[4]).total)}});

/* ---------- Cribbage pegging ---------- */
const peg=(seq)=>{let count=0;const cards=h(seq);cards.forEach(c=>count+=C.pips(c));return C.pegPoints(cards,count).reduce((a,x)=>a+x.pts,0)};
t('fifteen',()=>assert.strictEqual(peg('♠7 ♥8'),2));
t('thirty-one',()=>assert.strictEqual(peg('♠K ♥Q ♦J ♣A'),2));
t('pair',()=>assert.strictEqual(peg('♠9 ♥9'),2));
t('pair royal',()=>assert.strictEqual(peg('♠3 ♥3 ♦3'),6));
t('double pair royal',()=>assert.strictEqual(peg('♠2 ♥2 ♦2 ♣2'),12));
t('run out of order',()=>assert.strictEqual(peg('♠4 ♥6 ♦5'),5)); // run of 3 + fifteen
t('run counts only the last cards',()=>assert.strictEqual(peg('♠4 ♥5 ♦4 ♣6'),3));
t('run broken by a pair',()=>assert.strictEqual(peg('♠4 ♥5 ♦5'),2));
t('run of four after three',()=>assert.strictEqual(peg('♠2 ♥4 ♦3 ♣A'),4));

/* ---------- Cribbage flow ---------- */
t('deal sizes 2p',()=>{const s=C.create(2,7);assert.deepStrictEqual(s.h.map(x=>x.length),[6,6]);assert.strictEqual(s.phase,'discard')});
t('deal sizes 3p',()=>{const s=C.create(3,7);assert.deepStrictEqual(s.h.map(x=>x.length),[5,5,5]);assert.strictEqual(s.crib.length,1)});
t('illegal actions rejected',()=>{const s=C.create(2,9);assert.ok(!C.apply(s,0,{type:'play',id:s.h[0][0].id}));assert.ok(!C.apply(s,0,{type:'discard',ids:[s.h[1][0].id,s.h[1][1].id]}))});
t('go only when no card fits',()=>{const s=C.create(2,11);while(s.phase!=='peg'){const p=s.phase==='discard'?s.discarded.indexOf(false):s.actor;C.apply(s,p,C.botAction(s,p))}const a=C.legal(s,s.actor);assert.ok(a.every(x=>x.type==='play'))});
t('view hides other hands',()=>{const s=C.create(2,5);const v=C.view(s,0);assert.ok(!('h' in v));assert.strictEqual(JSON.stringify(v).includes(s.h[1][0].id+'"'),JSON.stringify(s.h[0]).includes(s.h[1][0].id+'"'))});

// Full bot games: scores only go up, 121 ends the game, peg totals add up, no stuck states.
function playCrib(n,seed,levels){
 const s=C.create(n,seed);let g=0;
 while(s.phase!=='end'&&g++<5000){
  const p=s.phase==='discard'?s.discarded.findIndex((d,i)=>!d&&i===s.actor)>=0?s.actor:s.discarded.indexOf(false):s.actor;
  const before=s.score.slice(),a=C.botAction(s,p,levels[p]);
  if(!a||!C.apply(s,p,a))throw new Error('stuck seed '+seed+' phase '+s.phase+' actor '+s.actor);
  s.score.forEach((x,i)=>{if(x<before[i])throw new Error('score went down')});
  if(s.count>31)throw new Error('count over 31');
 }
 if(s.phase!=='end')throw new Error('no end seed '+seed);
 if(s.score[s.winners[0]]!==121)throw new Error('winner below 121');
 return s;
}
t('300 two-player bot games',()=>{for(let i=0;i<300;i++)playCrib(2,1000+i,['normal','normal'])});
t('150 three-player bot games',()=>{for(let i=0;i<150;i++)playCrib(3,5000+i,['normal','casual','strong'])});
t('every card played each hand',()=>{
 const s=C.create(2,42);let hands=0,g=0;
 while(s.phase!=='end'&&g++<5000){const p=s.phase==='discard'?s.discarded.indexOf(false):s.actor,before=s.hand;C.apply(s,p,C.botAction(s,p));
  if(s.hand!==before&&s.lastShow){hands++;const sh=s.lastShow.shows;assert.strictEqual(sh.length,3);sh.forEach(x=>assert.strictEqual(x.cards.length,4))}}
 assert.ok(hands>3);
});
t('replay is deterministic',()=>{const a=playCrib(2,77,['strong','expert']),b=playCrib(2,77,['strong','expert']);assert.deepStrictEqual(a.score,b.score)});
t('expert beats casual',()=>{let w=0;for(let i=0;i<200;i++){const s=playCrib(2,9000+i,i%2?['expert','casual']:['casual','expert']);if(s.winners[0]===(i%2?0:1))w++}assert.ok(w>=110,'expert won '+w+'/200')});
t('discard: keeps 5-5-5-J over splitting',()=>{const s=C.create(2,3,{dealer:0});s.h[1]=h('♠5 ♥5 ♦5 ♣J ♠9 ♥K');const a=C.botAction(s,1,'expert');assert.deepStrictEqual(a.ids.sort(),['♠9','♥K'].sort())});
t('skunk recorded',()=>{const s=C.create(2,1);s.score=[120,80];s.phase='peg';s.actor=0;s.h[0]=h('♠7');s.seq=h('♥8');s.count=8;s.go=[false,false];s.lastPlayed=1;assert.ok(C.apply(s,0,{type:'play',id:'♠7'}));assert.strictEqual(s.phase,'end');assert.strictEqual(s.skunk,'single')});
t('his heels for the dealer',()=>{let found=false;for(let seed=1;seed<400&&!found;seed++){const s=C.create(2,seed);while(s.phase==='discard'){const p=s.discarded.indexOf(false);C.apply(s,p,C.botAction(s,p))}const d=s.dealer,b=s.score[d];C.apply(s,s.actor,{type:'cut'});if(s.starter.r==='J'){found=true;assert.strictEqual(s.score[d]-b,2)}}assert.ok(found)});

/* ---------- Speed ---------- */
t('speed setup counts',()=>{const s=S.create(2,3);const total=s.stock[0].length+s.stock[1].length+s.h[0].length+s.h[1].length+s.side[0].length+s.side[1].length+s.center[0].length+s.center[1].length;assert.strictEqual(total,52);assert.deepStrictEqual(s.h.map(x=>x.length),[5,5]);assert.deepStrictEqual(s.side.map(x=>x.length),[5,5])});
t('wraps K-A-2',()=>{assert.ok(S.fits({r:'A'},{r:'K'}));assert.ok(S.fits({r:'K'},{r:'A'}));assert.ok(S.fits({r:'2'},{r:'A'}));assert.ok(!S.fits({r:'3'},{r:'A'}));assert.ok(!S.fits({r:'5'},{r:'5'}))});
t('hand refills to five',()=>{const s=S.create(2,4);for(let i=0;i<50&&s.phase==='play';i++){const p=i%2,a=S.botAction(s,p,'normal');if(a)S.apply(s,p,a);for(const q of [0,1])assert.ok(s.h[q].length<=5&&(s.h[q].length===5||s.stock[q].length===0))}});
t('stale move rejected',()=>{const s=S.create(2,8);let a=null,p=0;for(let i=0;i<200&&!a;i++){if(s.stuck){S.apply(s,0,{type:'flip'});S.apply(s,1,{type:'flip'})}a=S.legal(s,0).find(x=>x.type==='play');p=0}if(!a)return;const t0=S.view(s,0).tops[a.pile];S.apply(s,0,a);assert.ok(!S.apply(s,0,a))});
function playSpeed(seed,levels){
 const s=S.create(2,seed);let g=0,clock=[0,0];
 while(s.phase==='play'&&g++<20000){
  // Simulate real time: the bot with the earlier clock acts first.
  const p=clock[0]<=clock[1]?0:1;clock[p]+=S.botDelay(s,levels[p]);
  const a=S.botAction(s,p,levels[p]);if(a)S.apply(s,p,a);
  if(s.stuck&&s.ready[0]!==s.ready[1]){const q=s.ready[0]?1:0;S.apply(s,q,{type:'flip'})}
 }
 if(s.phase!=='end')throw new Error('no end seed '+seed);return s;
}
t('500 bot games finish',()=>{let blocked=0;for(let i=0;i<500;i++){const s=playSpeed(i,['normal','normal']);if(s.reason==='blocked')blocked++;if(s.reason==='out')assert.strictEqual(s.h[s.winners[0]].length+s.stock[s.winners[0]].length,0)}assert.ok(blocked<25,'blocked '+blocked)});
t('expert beats casual at Speed',()=>{let w=0;for(let i=0;i<200;i++){const s=playSpeed(3000+i,['expert','casual']);if(s.winners[0]===0)w++}assert.ok(w>=150,'expert won '+w+'/200')});
t('speed view hides opponent hand',()=>{const s=S.create(2,1);const v=S.view(s,0);assert.strictEqual(v.oppHand,5);assert.ok(!JSON.stringify(v).includes('"h"'))});

console.log('cribbage + speed tests passed',passed,'failed',fails.length);
fails.forEach(f=>console.log(' ✗',f));
process.exitCode=fails.length?1:0;
