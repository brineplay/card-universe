// Bot-vs-bot simulation for Canasta: every match must finish, cards are never lost or duplicated.
const E=require('../../canasta-engine.js');
const levels=['casual','normal','expert'];
let games=0,hands=0,errors=0,turnsMax=0,outs={out:0,concealed:0,stock:0};
function count(s){let all=[...s.deck,...s.discard,...s.h.flat(),...s.melds.flat().flatMap(m=>m.cards),...s.red3.flat()];let ids=new Set(all.map(c=>c.id));return [all.length,ids.size]}
const N=Number(process.env.GAMES||60);
for(let g=0;g<N;g++){
 let n=[2,3,4][g%3],s=E.create(n,1000+g,{target:g%2?2500:5000}),steps=0,lv=Array.from({length:n},(_,i)=>levels[(g+i)%3]);
 while(s.phase!=='end'&&steps<40000){
  steps++;
  if(s.phase==='scored'){hands++;outs[s.handResult.how]=(outs[s.handResult.how]||0)+1;E.apply(s,0,{type:'nextHand'});continue}
  let p=s.actor,a=E.botAction(s,p,lv[p]);
  if(!a||!E.apply(s,p,a)){errors++;console.log('bad action',n,g,s.phase,JSON.stringify(a),E.actionError(s,p,a));break}
  let [len,uniq]=count(s);if(len!==108||uniq!==108){errors++;console.log('card count',len,uniq,a);break}
  for(const ms of s.melds)for(const m of ms){let e=E.helpers.meldError(m.cards,{black3:true});if(e){errors++;console.log('bad meld',e,m.cards.map(c=>c.id));process.exit(1)}}
 }
 if(s.phase!=='end'){errors++;console.log('did not finish',n,g,steps)}
 else{games++;hands++;outs[s.handResult.how]=(outs[s.handResult.how]||0)+1}
 turnsMax=Math.max(turnsMax,steps);
}
console.log({games,hands,errors,turnsMax,outs});
process.exit(errors?1:0);
