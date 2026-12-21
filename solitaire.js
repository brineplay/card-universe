(function(){
'use strict';
let cols,stock,waste,found,sel,moves,cuRound,foundationHigh,cuRecorded;
const $=id=>document.getElementById(id),suits=['♠','♥','♦','♣'],ranks=['','A','2','3','4','5','6','7','8','9','10','J','Q','K'],names=['spades','hearts','diamonds','clubs'],red=c=>'♥♦'.includes(c.s),params=new URLSearchParams(location.search),guided=params.get('coachPractice')==='1',practiceMode=guided||params.get('coachFree')==='1';
const name=c=>({1:'Ace',11:'Jack',12:'Queen',13:'King'}[c.v]||c.v)+' of '+names[suits.indexOf(c.s)]+' ('+c.s+')';
function trainingDeck(){
 const specs=[['♠',1,1],['♥',1,2],['♦',1,3],['♦',4,7],['♥',3,7],['♠',2,7],['♣',1,7]];
 let deck=specs.flatMap(([s,a,b])=>Array.from({length:b-a+1},(_,i)=>({s,v:b-i,up:false})));
 let draws=suits.flatMap(s=>Array.from({length:6},(_,i)=>({s,v:8+i,up:false})));return [...deck,...draws.reverse()]
}
function coachMessage(message){
 if(!practiceMode)return;let host=$('solitaireCoach');host.hidden=false;
 if(!$('solitaireCoachSpeech')){host.className='coach-solo-bar';let im=window.CUCoach?.portrait();if(im)host.append(im);
  let div=document.createElement('div'),strong=document.createElement('strong'),p=document.createElement('p'),a=document.createElement('a');
  strong.textContent=guided?'Coach Max · Guided win':'Coach Max · Free play';p.id='solitaireCoachSpeech';p.setAttribute('aria-live','polite');a.href='./tutorial.html?game=solitaire&review=1';a.textContent='Rules & examples';div.append(strong,p,a);if(!guided){let replay=document.createElement('a');replay.href='./solitaire.html?coachPractice=1';replay.textContent=' · Replay guided match';div.append(replay)}host.append(div)
 }
 $('solitaireCoachSpeech').textContent=message
}
function foundationFor(c){if(!c)return -1;let i=suits.indexOf(c.s);return c.v===(found[i].at(-1)?.v||0)+1?i:-1}
function nextGuide(){
 if(found.every(a=>a.length===13))return null;
 if(sel){let a=source();let i=a.length===1?foundationFor(a[0]):-1;if(i>=0)return {type:'found',i,c:a[0]}}
 for(let i=0;i<cols.length;i++){let c=cols[i].at(-1);if(foundationFor(c)>=0)return {type:'col',i,j:cols[i].length-1,c}}
 let c=waste.at(-1);if(foundationFor(c)>=0)return {type:'waste',c};
 return {type:'draw'}
}
function same(a,b){return a&&b&&a.type===b.type&&(a.i===undefined||a.i===b.i)&&(a.j===undefined||a.j===b.j)}
function practiceHint(){
 if(!practiceMode)return;
 if(found.every(a=>a.length===13)){coachMessage('Amazing! All 52 cards are in their home piles. You won!');window.CUCoach?.mark('solitaire','practiced');if(guided){window.CUCoach?.mark('solitaire','completed');window.CUCoach?.mark('solitaire','guidedWins')}let box=$('solitaireCoach');if(!document.getElementById('coachFreeLink')){let a=document.createElement('a');a.id='coachFreeLink';a.className='cu-coach-link';a.href='./solitaire.html?coachFree=1';a.textContent='Play freely';box.append(a)}return}
 if(guided){
  const a=nextGuide();
  if(a.type==='found'){coachMessage('Now tap the highlighted '+names[a.i]+' home pile. '+name(a.c)+' comes next in that pile.');return}
  if(a.type==='draw'){coachMessage('Tap the highlighted face-down card pile to draw one card. It will turn face up beside the pile.');return}
  coachMessage((moves===0?'Let’s put all 52 cards in their four home piles! ':'')+'Tap the highlighted '+name(a.c)+'. Each home pile starts with an Ace, then 2, then 3 and keeps going up to King.');return
 }
 if(sel){let a=source();if(a.length===1&&foundationFor(a[0])>=0){coachMessage('Try tapping the '+names[foundationFor(a[0])]+' home pile to move '+name(a[0])+'.');return}
  coachMessage('A card can go on a card that is one number higher and the opposite color. For example, a black 7 can go on a red 8. Only a King can start an empty column.');return}
 let tops=[...cols.map(a=>a.at(-1)),waste.at(-1)].filter(Boolean),c=tops.find(x=>foundationFor(x)>=0);
 if(c){coachMessage('Try tapping '+name(c)+' and then the matching home pile.');return}
 coachMessage('Try drawing a card from the face-down pile, or moving a card onto one that is one number higher and a different color. Your choice!')
}
function coachLog(m){if(!practiceMode)window.CUCoachAnalyzer?.noteSolitaire({cols,stock,waste,found},m)}
function coachOffer(){let box=$('solReview');if(!box){box=document.createElement('div');box.id='solReview';box.className='cu-review-slot';$('status').after(box)}window.CUCoachAnalyzer?.offer(box)}
// 7.4 play hub: a won deal, or a deal left unsolved for a new one after at least one move, goes into the match history.
function hubDone(won){if(practiceMode||!window.CUPlayHub||!found)return;const home=found.reduce((n,a)=>n+a.length,0);CUPlayHub.finish('sol',{id:'solitaire:'+cuRound,result:won?'w':'l',score:'Cards home '+home+'/52 · Moves '+moves})}
function start(){
 if(!practiceMode&&cuRound&&cuRecorded!==cuRound&&moves>0)hubDone(false);
 if(!practiceMode&&window.CUCoachAnalyzer){if(CUCoachAnalyzer.current()?.game==='solitaire'&&CUCoachAnalyzer.end({won:false,result:'unfinished'}))coachOffer();CUCoachAnalyzer.begin('solitaire',{source:'solitaire'})}
 cuRound=(globalThis.crypto?.randomUUID?.()||(Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2)));let deck=guided?trainingDeck():suits.flatMap(s=>ranks.slice(1).map((r,i)=>({s,v:i+1,up:false})));
 if(!guided)for(let i=deck.length-1;i>0;i--){let j=Math.random()*(i+1)|0;[deck[i],deck[j]]=[deck[j],deck[i]]}
 cols=Array.from({length:7},(_,i)=>{let a=deck.splice(0,i+1);a.at(-1).up=true;return a});stock=deck;waste=[];found=suits.map(()=>[]);foundationHigh=[0,0,0,0];sel=null;moves=0;if(!practiceMode)window.CUPlayHub?.begin('sol',{key:'sol:'+cuRound,game:'solitaire',label:'Solitaire',href:'solitaire.html',mode:'single'});document.getElementById('coachFreeLink')?.remove();draw()
}
function source(){if(!sel)return [];return sel.type==='waste'?waste.slice(-1):sel.type==='found'?found[sel.i].slice(-1):cols[sel.i].slice(sel.j)}
function remove(){if(sel.type==='waste')waste.pop();else if(sel.type==='found')found[sel.i].pop();else{let a=cols[sel.i];a.splice(sel.j);if(a.length)a.at(-1).up=true}}
function move(type,i){
 let a=source(),c=a[0];if(!c)return false;if(sel.type===type&&sel.i===i)return false;let dest=type==='found'?found[i]:cols[i],top=dest.at(-1);
 if(type==='found'?(a.length===1&&c.s===suits[i]&&c.v===(top?.v||0)+1):top?top.up&&red(c)!==red(top)&&c.v===top.v-1:c.v===13){
  coachLog({type,from:{...sel},to:i});remove();dest.push(...a);if(type==='found'&&c.v>foundationHigh[i]){foundationHigh[i]=c.v;if(!practiceMode)window.CUEconomy?.action('solitaireFoundation')}sel=null;moves++;window.CardHaptics?.play();draw();return true
 }return false
}
function b(c,fn,chosen=false,label='',action=null){
 let e=document.createElement('button');e.className='card '+(!c?'empty':!c.up?'back':red(c)?'red':'')+(chosen?' chosen':'');e.textContent=c?(c.up?ranks[c.v]+c.s:'◆'):label;
 if(guided&&same(nextGuide(),action)){e.classList.add('coach-solitaire-hint');e.setAttribute('aria-describedby','solitaireCoachSpeech')}
 e.onclick=()=>{if(guided&&!same(nextGuide(),action)){coachMessage('Follow the highlighted card or home pile for this calculated win. You can choose any move in free play afterward.');return}fn()};
 if(c)window.CUCosmetics?.append(e,c.up?{r:ranks[c.v],s:c.s}:null);return e
}
function draw(){
 window.CUCosmetics?.identity($('cuSelf'));let t=$('top'),table=$('table');
 t.replaceChildren(b(stock.length?{up:false}:null,()=>{coachLog({type:stock.length?'draw':'recycle'});sel=null;if(stock.length){let c=stock.pop();c.up=true;waste.push(c)}else{stock=waste.reverse();stock.forEach(c=>c.up=false);waste=[]}moves++;draw()},false,'↻',{type:'draw'}),b(waste.at(-1),()=>{sel=waste.length?{type:'waste'}:null;draw()},sel?.type==='waste','Waste',{type:'waste'}),document.createElement('span'));
 found.forEach((a,i)=>t.append(b(a.at(-1),()=>{if(move('found',i))return;sel=a.length?{type:'found',i}:null;draw()},sel?.type==='found'&&sel.i===i,suits[i],{type:'found',i})));
 table.replaceChildren();cols.forEach((a,i)=>{let d=document.createElement('div');d.className='column';if(!a.length)d.append(b(null,()=>move('col',i),false,'K',{type:'col',i,j:0}));a.forEach((c,j)=>d.append(b(c,()=>{if(move('col',i))return;if(c.up){sel={type:'col',i,j};draw()}},sel?.type==='col'&&sel.i===i&&sel.j===j,'',{type:'col',i,j})));table.append(d)});
 if(!practiceMode&&found.every(a=>a.length===13)&&window.CUCoachAnalyzer?.current()?.game==='solitaire'&&CUCoachAnalyzer.end({won:true}))coachOffer();
 if(!practiceMode&&found.every(a=>a.length===13)&&cuRecorded!==cuRound){cuRecorded=cuRound;window.CUEconomy?.record('solitaire',true,'solitaire:'+cuRound);hubDone(true)}
 {let won=!practiceMode&&found.every(a=>a.length===13),box=$('solTear');if(won&&!box){box=document.createElement('div');box.id='solTear';box.className='cu-tear-slot';$('status').after(box)}if(box)window.CUCosmetics?.tearAce?.(box,{show:won})}
 $('status').textContent=found.every(a=>a.length===13)?'You won! '+moves+' moves':'Moves: '+moves+' · Cards to draw: '+stock.length+' · Home piles: '+found.reduce((n,a)=>n+a.length,0)+'/52';practiceHint()
}
window.addEventListener('cu-style-change',draw);$('new').onclick=start;window.CUCoach?.mountLink($('coachSetup'),'solitaire',true);
if(practiceMode){$('coachSetup').hidden=true;$('new').textContent=guided?'Restart guided match':'New deal';}
start();if(!practiceMode)window.CUCoach?.offer('solitaire',()=>{});
})();
