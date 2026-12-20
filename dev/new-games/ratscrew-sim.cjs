// Simulated Egyptian Ratscrew matches with bot slaps on a virtual clock: every match ends, no card is lost.
const E=require('../../ratscrew-engine.js');
const levels=['casual','normal','expert'];
let done=0,errors=0,limit=0,flipsMax=0,wins={casual:0,normal:0,expert:0};
const G=Number(process.env.GAMES||300);
for(let g=0;g<G;g++){
 let n=[2,3,4][g%3],s=E.create(n,500+g,{slapIn:g%4!==3,extraSlaps:g%5===0}),lv=Array.from({length:n},(_,i)=>levels[(g+i)%3]),steps=0;
 while(s.phase!=='end'&&steps<20000){
  steps++;
  // after each card, bots race to slap: the fastest planned slap happens before the next flip (flip takes 700ms)
  let plans=[];for(let p=0;p<n;p++){let x=E.botSlap(s,p,lv[p]);if(x)plans.push({p,...x})}
  plans.sort((a,b)=>a.delay-b.delay);
  if(plans.length&&plans[0].delay<700){if(!E.apply(s,plans[0].p,{type:'slap'})){errors++;console.log('slap refused');break}}
  else{let p=s.phase==='collect'?s.collector:s.actor,a=E.botAction(s,p);if(!a||!E.apply(s,p,a)){errors++;console.log('bad',g,s.phase,p,JSON.stringify(a),s.h.map(h=>h.length));break}}
  let total=s.pile.length+s.h.reduce((a,h)=>a+h.length,0);if(total!==52){errors++;console.log('count',total);break}
 }
 if(s.phase!=='end'){errors++;console.log('no end',g)}else{done++;if(s.reason==='limit')limit++;if(s.winners.length===1)wins[lv[s.winners[0]]]++}
 flipsMax=Math.max(flipsMax,s.flips);
}
console.log({done,errors,limit,flipsMax,wins});process.exit(errors?1:0);
