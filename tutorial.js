(function(){
'use strict';
const E=window.PartyEngine,L=window.CUCoachLessons,coach=window.CUCoach,B=window.CUCoachBeginner,P=window.CUCoachPaths,$=id=>document.getElementById(id),q=new URLSearchParams(location.search);
const ids=Object.keys(L.entries),topicNames=['How to win','What the cards mean','What you can do','Tips to win'];
const icons={skip:'⊘',reverse:'⇄',all:'↻',discard:'▤',d1:'+1',d2:'+2',d4:'+4',d5:'+5',d6:'+6',d10:'+10',r4:'↶4',roulette:'◉',wild:'✦',flip:'↻',skip2:'⊘²',swap:'⇆',target:'+2',hit:'×2',attack:'⚡',power:'⚡',powerall:'⚡↻',point:'☛',pile:'▤+',link:'∞',team:'⇆',partner:'▤'};
const actionNames={skip:'Skip',reverse:'Reverse',all:'Skip everyone',discard:'Discard all',d1:'Draw one',d2:'Draw two',d4:'Draw four',d5:'Draw five',d6:'Draw six',d10:'Draw ten',r4:'Reverse +4',roulette:'Color Roulette',wild:'Wild',flip:'Flip',skip2:'Skip two',swap:'Swap hands',target:'Target +2',hit:'Hit twice',attack:'Attack',power:'Power flip',powerall:'All power flip',point:'Point Taken',pile:'Pile Up',link:'Drawn Together',team:'Team Exchange',partner:'Partner Discard'};
const colors={red:'#a5273d',blue:'#2259a0',green:'#23734c',yellow:'#b18213',pink:'#a43175',teal:'#147d83',orange:'#b45724',purple:'#75449a',wild:'#29312e'};
const colorText=c=>c?String(c).replace(/^./,a=>a.toUpperCase()):'';
let id=q.get('game')==='durak-combined'?'durak-transfer':ids.includes(q.get('game'))&&q.get('game')!=='durak-combined'?q.get('game'):'classic',step=0,exerciseState=null,answered=false,question=null,practice=null,seed=2026,token=0,selected=null,hint=false,log=[],practiceFinished=false,stage='lesson',guided=false,route=null,guideIndex=0,guideIntro=false;
function el(tag,cls='',content=''){let e=document.createElement(tag);if(cls)e.className=cls;if(content!==undefined)e.textContent=content;return e}
function btn(text,fn,cls=''){let b=el('button',cls,text);b.type='button';b.onclick=fn;return b}
function speak(text,tone='',p=false){$(p?'practiceSpeech':'speech').textContent=text;$(p?'practiceBubble':'bubble').dataset.tone=tone}
function cardName(c){return B.card(c)}
function card(c,click=null,chosen=false,recommended=false){
 let e=el(click?'button':'span','coach-card'+(!c?' back':c.s&&'♥♦'.includes(c.s)?' red':''));
 if(click){e.type='button';e.onclick=click;e.setAttribute('aria-pressed',String(chosen));if(recommended){e.classList.add('hint');e.setAttribute('aria-describedby','practiceSpeech')}}
 else e.setAttribute('role','img');
 e.setAttribute('aria-label',cardName(c));e.title=cardName(c);
 if(!c){e.append(el('span','coach-card-center','◆'));return e}
 let t=c.t!==undefined?(icons[c.t]||c.t):c.r,s=c.t!==undefined?(icons[c.t]||c.t):c.s;
 if(c.t!==undefined){e.dataset.color=c.c;e.style.setProperty('--card-bg',colors[c.c]||colors.wild)}
 e.append(el('span','coach-card-index',t),el('span','coach-card-center',s),el('span','coach-card-bottom',t));
 if(c.flex)e.append(el('span','coach-card-flex',c.flex.slice(0,1).toUpperCase()));
 return e
}
function row(parent,label,cards){let group=el('div','coach-table-group');group.append(el('h3','',label));let r=el('div','coach-card-row');if(cards?.length)for(let c of cards)r.append(card(c));else r.append(el('span','coach-empty','Empty'));group.append(r);parent.append(group);return r}
function pill(box,text){if(text!==null&&text!==undefined&&text!=='')box.append(el('span','coach-pill',String(text)))}
function nameOf(p){if(p===0)return 'You';if(p===1)return 'Max';return 'Training bot '+p}
function board(v,node){
 node.replaceChildren();let m=el('div','coach-metrics');
 if(v.stock!==undefined)pill(m,'Cards to draw: '+v.stock);
 if(v.active)pill(m,'Match: '+(v.active.length===1?B.symbol(v.active):colorText(v.active)));
 if(v.trump)pill(m,'Stronger symbol: '+B.symbol(v.trump));
 if(v.pen)pill(m,'Extra cards: +'+v.pen);
 if(v.kind==='uno'&&v.id==='flip')pill(m,v.side?'Dark side':'Light side');
 if(v.id==='flex')pill(m,'Your power: '+(v.power?'on':'off'));
 if(v.kind==='uno')pill(m,v.dir===1?'Clockwise':'Counterclockwise');
 if(v.total!==undefined)pill(m,'Your points: '+v.total);
 if(v.pot!==undefined)pill(m,'Battle pot: '+v.pot);
 if(v.id==='president'&&practice?.lastRank>=0)pill(m,'Higher cards only');
 if(v.id==='cheat'){pill(m,'Claim: '+v.claim);pill(m,'Pile: '+v.pileCount);if(v.claimed)pill(m,nameOf(v.claimed.p)+' claimed '+v.claimed.rank)}
 if(v.bid!==undefined&&v.bid!==null)pill(m,'Promise: '+v.bid);
 if(v.target!==undefined)pill(m,'Pick from '+nameOf(v.target));
 if(v.books)pill(m,'Groups of four: '+v.books.map((n,i)=>nameOf(i)+' '+n).join(' · '));
 if(v.bids)pill(m,'Promises: '+v.bids.map((n,i)=>nameOf(i)+' '+(n??'–')).join(' · '));
 if(v.points)pill(m,'Points / sets won: '+v.points.map((n,i)=>nameOf(i)+' '+n).join(' · '));
 if(v.linked?.length)pill(m,'Linked: '+v.linked.map(nameOf).join(' & '));
 node.append(m);
 if(v.top)row(node,'Last card played',v.top.slice(-1));
 if(v.pairs){let a=v.pairs.flatMap(x=>x.b?[x.a,x.b]:[x.a]);row(node,'Cards being attacked and covered',a);if(v.defender!==undefined)node.append(el('p','coach-quiet','Defender: '+nameOf(v.defender)+' · '+(v.cap===null?'Taking cards':v.cap+' attack limit')))}
 if(v.trick){row(node,'Cards played this turn',v.trick.map(x=>x.card));if(!v.trick.length&&v.lastTrick?.length)row(node,'Cards played last turn',v.lastTrick.map(x=>x.card))}
 if(v.reveals?.length)row(node,'Revealed cards',v.reveals.map(x=>x.card));
 if(v.rows){let rank=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];for(let [s,values] of Object.entries(v.rows))row(node,s+' row',values.slice().sort((a,b)=>a-b).map(i=>({r:rank[i],s})))}
 if(v.melds?.length)for(let x of v.melds)row(node,nameOf(x.p)+' group of cards',x.cards);
 if(v.partner)row(node,'Partner’s visible hand',v.partner.hand);
 if(v.phase==='end'&&v.reveal)for(let [p,hand] of v.reveal.entries())row(node,nameOf(p)+' · '+v.totals[p]+' points',hand);
 if(!v.top&&!v.pairs&&!v.trick&&!v.reveals&&!v.rows&&!v.melds&&v.kind!=='uno')node.append(el('p','coach-quiet',v.id==='war'?'Reveal the next card from your hidden stack.':v.id==='fish'?'Ask for a number or letter you hold.':v.id==='akulina'?'Choose a hidden card position.':v.id==='cheat'?'Cards are played face down.':'Use the actions below to make your move.'));
}
function normalLink(){
 if(id==='solitaire')return './solitaire.html';
 if(id.startsWith('durak-'))return './library.html?game=durak&coachVariant='+encodeURIComponent(id.slice(6));
 if(['classic','mercy','flip','wild','attack','flex','go','junior','party','teams','chaos'].includes(id))return './uno.html?coachGame='+encodeURIComponent(id);
 if(['eights','fish','war','ochko','blackjack','nine','akulina'].includes(id))return './library.html?game='+encodeURIComponent(id);
 return './party.html?solo=1&game='+encodeURIComponent(id)
}
function catalog(){stopPractice();stage='catalog';document.body.classList.remove('playing');$('catalog').hidden=false;$('lessonArea').hidden=true;$('practiceArea').hidden=true;$('catalogGrid').replaceChildren();let p=coach.progress();
 for(let k of ids){if(k==='durak-combined')continue;let b=btn(L.entries[k].name,()=>choose(k));b.append(el('small','',p.guidedWins.includes(k)?'✓ Guided win · play Max':'Play a guided match'));$('catalogGrid').append(b)}
}
function choose(k){if(!ids.includes(k))return;stopPractice();id=k;step=0;answered=false;exerciseState=null;question=null;$('gameSelect').value=id;coach.mark(id);historyReplace();startPractice(!coach.progress().guidedWins.includes(k))}
function historyReplace(){try{window.history.replaceState(null,'','tutorial.html?game='+encodeURIComponent(id))}catch{}}
function lessonTotal(){return topicNames.length+L.exercises[id].length}
function advance(){step++;answered=false;exerciseState=null;question=null;renderLesson()}
function renderLesson(){
 stopPractice();stage='lesson';document.body.classList.remove('playing');$('catalog').hidden=true;$('lessonArea').hidden=false;$('practiceArea').hidden=true;$('backLink').href=normalLink();$('stepLabel').textContent=L.entries[id].name+' · '+Math.min(step+1,lessonTotal())+' / '+lessonTotal();let percent=Math.min(100,Math.round(step/lessonTotal()*100));$('progress').value=percent;$('pct').textContent=percent+'%';
 let body=$('lessonBody'),actions=$('lessonActions');body.replaceChildren();actions.replaceChildren();let topic=step<topicNames.length;
 if(step>=lessonTotal()){
  coach.mark(id,'completed');$('progress').value=100;$('pct').textContent='100%';$('stepTitle').textContent='Lesson complete!';body.append(el('div','coach-topic','You’ve covered the rules and passed every training situation. Try a full practice session to apply what you learned.'));speak('Nice work! Now let’s play. I’ll coach your decisions. Remember: practice rounds don’t change your real stats.','good');actions.append(btn('Practice with Max',startPractice,'primary'),btn('Review lesson',()=>{step=0;renderLesson()}));let a=el('a','cu-coach-link','Play normal game');a.href=normalLink();actions.append(a);return
 }
 if(topic){
  $('stepTitle').textContent=topicNames[step];
  let intro=el('div','coach-topic');intro.append(el('p','',step===0?B.goals[id]:B.simple(L.entries[id].topics[step])));body.append(intro);
  if(step===0)speak('Hi! I’m Max. Let’s learn '+L.entries[id].name+' step by step. Here’s what you’re trying to achieve.');
  else if(step===1)speak('The draw pile is where you pick up cards. A hand means all the cards you hold. Hearts ♥, diamonds ♦, clubs ♣ and spades ♠ are the four symbols on regular cards. A, J, Q and K mean Ace, Jack, Queen and King.');
  else if(step===2)speak('Here are the actions you can take. Try one in an example to see what happens.');
  else speak('Think ahead, not just about the next card. Let’s put these rules into practice.');
  if(step>0)actions.append(btn('Back',()=>{step--;renderLesson()}));
  actions.append(btn(step===topicNames.length-1?'Try the first exercise':'Next',advance,'primary'));
 }else{
  let x=L.exercises[id][step-topicNames.length];if(question!==x){question=x;exerciseState=x.solitaire?null:x.build();answered=false}
  $('stepTitle').textContent=B.simple(x.title);speak(B.simple(x.ask));
  let b=el('div','coach-lesson-board');body.append(b);
  let choices=el('div','coach-options'),options=x.options;
  const render=()=>{
   b.replaceChildren();let cards=x.solitaire?x.hand:E.view(exerciseState,0).hand;
   if(x.solitaire){for(let group of x.table)row(b,group.label,group.cards)}else board(E.view(exerciseState,0),b);
   if(cards.length){
    let group=el('div','coach-table-group');group.append(el('h3','','Your hand'));let r=el('div','coach-card-row');
    cards.forEach((c,index)=>r.append(card(c,answered?null:()=>{
     const indices=x.solitaire?[index]:options.map((o,i)=>o.card&&Object.entries(o.card.alt||o.card).every(([k,v])=>c[k]===v)?i:-1).filter(i=>i>=0);
     if(indices.length===1){choices.children[indices[0]]?.click();return}
     if(indices.length>1){speak('Choose the matching action or color below.');choices.children[indices[0]]?.focus();return}
     speak('This card is not one of the available responses. Check the exercise instructions.','retry');
    })));group.append(r);b.append(group)
   }
  };
  render();
  options.forEach((o,i)=>{let choice=btn(B.simple(typeof o==='string'?o:o.label),()=>{
   if(answered)return;let isCorrect=L.checkLesson(id,x,i,exerciseState);
   if(!isCorrect){choice.classList.add('retry');let isLegal=!x.solitaire&&L.legalOption(exerciseState,o);speak(isLegal?'That move is legal, but it doesn’t solve this challenge. Read the goal and try again.':'That move doesn’t follow this situation’s rules. Check the cards and try again.','retry');return}
   if(!x.solitaire){let a=L.legalOption(exerciseState,o);if(!E.apply(exerciseState,0,a)){speak('Try another move.','retry');return}}
   answered=true;for(let v of choices.children)v.disabled=true;choice.classList.remove('retry');choice.classList.add('correct');speak('Exactly! '+B.simple(x.explain),'good');render();next.disabled=false;solution.disabled=true;
  });choices.append(choice)});body.append(choices);
  let solution=btn('Show me',()=>{if(answered)return;let i=x.good<0?0:x.good;speak('Look at '+B.simple(typeof options[i]==='string'?options[i]:options[i].label)+'. '+B.simple(x.explain));choices.children[i].focus();choices.children[i].style.outline='2px solid #efd189'});
  let next=btn(step===lessonTotal()-1?'Finish lesson':'Next exercise',advance,'primary');next.disabled=!answered;
  actions.append(btn('Back',()=>{step--;answered=false;question=null;exerciseState=null;renderLesson()}),solution,next);
 }
 actions.append(btn('Play guided match',()=>startPractice(true)));
}
// Practice is deliberately separate from the game leaderboard and economy. It uses only the in-memory engine.
function stopPractice(){token++;practice=null;selected=null;hint=false;practiceFinished=false;guided=false;route=null;guideIndex=0;guideIntro=false}
function actionCard(v,a){return v.hand.find(c=>c.id===a.id)}
function labelAction(a,v,hide=false){
 let c=hide?'a face-down card':cardName(actionCard(v,a));let target=a.target!==null&&a.target!==undefined?' → '+nameOf(a.target):'',color=a.color?' → '+colorText(a.color):'';
 switch(a.type){
  case 'play':return 'Play '+c+color+target;
  case 'attack':return 'Attack with '+c;
  case 'beat':return 'Cover card '+(a.pair+1)+' with '+c;
  case 'transfer':return 'Transfer '+c+target;
  case 'take':return 'Take cards on table';
  case 'pass':return 'Pass';
  case 'draw':return v.pen?'Pick up '+v.pen+' cards':'Draw a card';
  case 'drawDiscard':return 'Take last played card';
  case 'hit':return 'Draw one more card';
  case 'stand':return 'Keep my cards';
  case 'ask':return 'Ask '+nameOf(a.target)+' for '+B.rank(a.rank)+'s';
  case 'reveal':return 'Turn over a card';
  case 'pick':return 'Hidden card '+(a.index+1);
  case 'bid':return 'Promise '+a.bid;
  case 'give':return 'Give '+c+target;
  case 'marriage':return 'Declare marriage with '+c;
  case 'point':return 'Vote for '+nameOf(a.target);
  case 'roulette':return 'Choose '+colorText(a.color);
  case 'challenge':return 'Check the card';
  case 'accept':return 'Believe Max';
  case 'meld':return 'Group '+[a.id,a.b,a.c].map(i=>cardName(v.hand.find(x=>x.id===i))).join(' · ');
  case 'layoff':return 'Add '+c+' to group '+(a.meld+1);
  default:return a.type
 }
}
function recommend(v){
 const a=v.legal;if(!a.length)return null;
 // Coach uses only public information and the player's own hand.
 const cardFor=m=>v.hand.find(c=>c.id===m.id);
 if(['blackjack','ochko'].includes(id))return a.find(x=>x.type===(v.total>=17?'stand':'hit'))||a[0];
 if(id.startsWith('durak-'))return a.filter(x=>x.type==='beat').sort((x,y)=>Number(cardFor(x).s===v.trump)-Number(cardFor(y).s===v.trump)||cardFor(x).v-cardFor(y).v)[0]||a.find(x=>x.type==='attack'||x.type==='transfer')||a[0];
 if(id==='cheat')return a.find(x=>x.type==='play'&&cardFor(x)?.r===v.claim)||a.find(x=>x.type==='accept')||a[0];
 if(id==='rummy')return a.find(x=>x.type==='meld'||x.type==='layoff')||a[0];
 if(id==='fish')return a.slice().sort((x,y)=>v.hand.filter(c=>c.r===y.rank).length-v.hand.filter(c=>c.r===x.rank).length)[0];
 if(id==='hearts')return a.slice().sort((x,y)=>(cardFor(x)?.v||0)-(cardFor(y)?.v||0))[0];
 if(v.kind==='uno')return a.find(x=>x.type==='play'&&cardFor(x)?.c!=='wild')||a.find(x=>x.type==='play')||a[0];
 return a.find(x=>['play','attack','marriage'].includes(x.type))||a[0]
}
function equalAction(a,b){return !!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k])}
function guideAction(v){if(!guided||!route||v.actor!==0)return null;let next=route.steps[guideIndex];return next&&next.rev===v.rev?v.legal.find(a=>equalAction(a,next.action)):null}
function promptFor(v){
 if(v.phase==='end')return 'The practice has ended.';
 if(v.actor!==0)return nameOf(v.actor)+' is playing…';
 if(guided)return 'Your turn · Follow the highlighted card or button';
 return 'Your turn · Play a card or ask Max for a hint';
}
function showGuide(v,prefix=''){
 if(!guided||v.actor!==0)return;
 let a=guideAction(v);if(!a){endPractice('The calculated guide could not continue. Restart this lesson.');return}
 let intro=guideIntro?'':B.goals[id]+' ';
 guideIntro=true;
 speak(intro+prefix+B.why(id,v,a,nameOf),'',true);
}
function practiceAction(a,p=0){
 if(!practice||practice.phase==='end'||practice.actor!==p||practiceFinished)return;
 let v=E.view(practice,p),name=nameOf(p),label=labelAction(a,v,id==='cheat'&&p!==0&&a.type==='play');
 if(guided&&p===0&&!equalAction(a,guideAction(v))){showGuide(v,'That is another possible move, but let’s follow the highlighted one in this training round. ');return}
 try{if(!(guided?E.trainingApply(practice,p,a):E.apply(practice,p,a))){speak('That move is not allowed right now. Look at the highlighted choice.','retry',true);return}}
 catch(e){endPractice('This training round could not continue. Restart the deal.');return}
 if(guided&&p===0)guideIndex++;
 log.unshift(name+': '+label);log=log.slice(0,30);selected=null;hint=false;
 const playedCard=v.hand.find(c=>c.id===a.id);$('coachLastMove').textContent=log[0]+(p!==0&&v.kind==='uno'&&a.type==='play'&&playedCard?' · '+B.specialWhy(playedCard.t):'');
 renderPractice();
 if(practice&&practice.rev>=3000&&practice.phase!=='end'){endPractice('This very long practice round ended in a draw.');return}
 if(practice?.phase==='end'){endPractice();return}
 if(guided){
  if(practice.actor===0)showGuide(E.view(practice,0));
  else speak((p===0?'Nice! ':name+' just played. ')+ 'Watch the table while '+nameOf(practice.actor)+' takes a turn.','good',true)
 }else{
  if(practice.actor===0)speak('Your turn! '+(p===0?'You can make another move.':'Max made a move. Check the table.')+' Tap “Hint” if you want help.','',true);
  else speak('Watch '+nameOf(practice.actor)+' take a turn.','',true)
 }
 scheduleBots();
}
function endPractice(message=''){
 if(practiceFinished)return;practiceFinished=true;token++;
 let w=practice?.winners||[],won=w.includes(0)&&!message;
 if(won||!guided)coach.mark(id,'practiced');if(guided&&won){coach.mark(id,'completed');coach.mark(id,'guidedWins')}
 let words=message||(w.length?won?'You won!':(w.map(nameOf).join(' and ')+' won this round.'):'The round ended in a draw.');
 $('practiceStatus').textContent=words;$('practiceOptions').replaceChildren();$('hintBtn').disabled=true;$('guideAuto').hidden=true;
 $('practiceResult').replaceChildren(el('p','coach-check',words+(guided&&won?' You followed the steps and beat the coach. Now try an ordinary game against Max!':' No coins, quests or game stats were changed.')));
 $('practiceResult').append(btn(guided?'▶ Play Max freely':'▶ Play another match',()=>startPractice(false),'primary'),btn('Try the guided win again',()=>startPractice(true)),btn('Explore rules & special moves',()=>{step=0;renderLesson()}));
 if(guided&&won){$('guideProgress').value=100;$('guideCount').textContent='✓ Guided match won'}
 speak(won?'Great job! You did it. Now you can play me with a fresh deck and choose your own moves.':'Well played! Every game helps us learn. Try again whenever you like.','good',true)
}
function scheduleBots(){
 if(!practice||practice.phase==='end'||practice.actor===0||practiceFinished)return;const rev=practice.rev,t=token;
 setTimeout(()=>{if(token!==t||!practice||practice.rev!==rev||practice.phase==='end'||practiceFinished)return;let p=practice.actor;
  let a;try{a=(guided?E.trainingBot(practice,p):E.botAction(practice,p))||E.legal(practice,p)[0]}catch{}
  if(!a){endPractice('No bot move remains. Start a new practice deal.');return}
  practiceAction(a,p)
 },guided?360:480)
}
function renderPractice(){
 if(!practice)return;let v=E.view(practice,0);$('opponents').replaceChildren();
 for(let p=1;p<v.n;p++){let e=el('div','coach-seat'+(v.actor===p?' active':''));if(p===1){let im=el('img');im.src='./coach-max.png';im.alt='';e.append(im)}let t=el('span','',nameOf(p)+(v.kind==='uno'&&id==='teams'&&v.partner?.seat===p?' · Partner':''));t.append(el('small','',v.counts[p]+' cards'));e.append(t);$('opponents').append(e)}
 board(v,$('practiceBoard'));$('practiceStatus').textContent=promptFor(v);$('history').textContent=log.join('\n');
 let hand=$('practiceHand'),options=$('practiceOptions');hand.replaceChildren();options.replaceChildren();$('hintBtn').disabled=v.actor!==0||v.phase==='end'||practiceFinished;
 const actions=v.legal,rec=guided?guideAction(v):hint?recommend(v):null,matchCard=(a,c)=>a.id===c.id||a.type==='meld'&&(a.b===c.id||a.c===c.id);
 $('guideMeta').hidden=!guided;$('guideAuto').hidden=!guided;$('guideAuto').disabled=!rec||v.actor!==0||practiceFinished;
 if(guided){$('guideCount').textContent='Move '+Math.min(guideIndex+1,route.steps.length)+' of '+route.steps.length;$('guideProgress').value=Math.round(guideIndex/route.steps.length*100)}
 if(guided&&rec?.id!=null&&selected===null&&actions.filter(a=>a.id===rec.id).length>1)selected=rec.id;
 for(let c of v.hand){let a=actions.filter(a=>matchCard(a,c));hand.append(card(c,()=>{
  if(v.actor!==0||practiceFinished){speak('Wait until it is your turn.','',true);return}
  if(!a.length){if(guided)showGuide(v,'That card does not fit this step. ');else speak('That card cannot be played right now. Check the number, color or symbol on the table.','retry',true);return}
  if(a.length===1){practiceAction(a[0]);return}if(guided&&!a.some(x=>equalAction(x,rec))){showGuide(v,'Try the highlighted card first. ');return}
  selected=c.id;renderPractice();if(guided)showGuide(v,'Now choose the highlighted button. ');else speak('Choose what you want to do with this card using the buttons below.','',true)
 },selected===c.id,!!(rec&&matchCard(rec,c))))}
 if(!v.hand.length)hand.append(el('span','coach-empty',id==='war'?'Hidden stack: '+v.counts[0]:'No cards'));
 // Card actions are grouped by the selected card; non-card decisions are always shown.
 let available=actions.filter(a=>a.id===undefined||selected!==null&&v.hand.some(c=>c.id===selected&&matchCard(a,c)));
 if(id==='akulina'&&v.actor===0){available=actions;for(let a of available)options.append(card(null,()=>practiceAction(a),false,!!rec&&equalAction(a,rec)));return}
 if(v.actor!==0||v.phase==='end'||practiceFinished)return;
 for(let a of available){let b=btn(labelAction(a,v),()=>practiceAction(a));if(rec&&equalAction(rec,a)){b.classList.add('correct','guide-focus');}options.append(b)}
 if(!available.length&&actions.length)options.append(el('p','coach-quiet','Tap a card in your hand to play it.'));
 if(v.kind==='uno'&&v.counts[0]===1)options.append(el('span','coach-pill','UNO! You have one card left · called automatically'));
}
function startPractice(first=true){
 if(typeof first!=='boolean')first=true;
 if(id==='solitaire'){location.href='./solitaire.html?'+(first?'coachPractice=1':'coachFree=1');return}
 stopPractice();stage='practice';guided=first&&!!P[id];route=guided?P[id]:null;guideIndex=0;guideIntro=false;
 document.body.classList.add('playing');$('backLink').href=normalLink();$('catalog').hidden=true;$('lessonArea').hidden=true;$('practiceArea').hidden=false;$('practiceResult').replaceChildren();
 $('practiceTitle').textContent=L.entries[id].name+' · '+(guided?'Play & learn':'Play Max');
 $('restartPractice').textContent=guided?'Restart guided match':'New deal';$('hintBtn').textContent=guided?'💡 Explain again':'💡 Hint';
 $('coachLastMove').textContent='';$('guideAuto').hidden=!guided;$('replayGuide').hidden=guided;seed++;
 practice=guided?E.trainingCreate(id,L.count(id),route.seed):L.make(id,seed+Date.now()%100000000+ids.indexOf(id)*1987);
 log=[];selected=null;hint=false;renderPractice();
 if(guided&&practice.actor===0)showGuide(E.view(practice,0));else speak(B.goals[id]+(guided?' Watch Max start, then follow my highlighted steps.':' You choose every move. Tap Hint any time you need me.'),'',true);
 scheduleBots();
}
$('gameSelect').replaceChildren(...ids.map(k=>{let o=el('option','',L.entries[k].name);o.value=k;return o}));
$('gameSelect').onchange=()=>choose($('gameSelect').value);$('catalogBtn').onclick=catalog;
$('hintBtn').onclick=()=>{if(!practice||practice.actor!==0)return;let v=E.view(practice,0);if(guided){showGuide(v);return}let a=recommend(v);if(!a)return;hint=true;selected=a.id??null;renderPractice();speak(B.why(id,v,a,nameOf)+' You can choose any other allowed move too.','',true)};
$('restartPractice').onclick=()=>startPractice(guided);$('replayGuide').onclick=()=>startPractice(true);$('exitPractice').onclick=()=>{step=0;renderLesson()};$('guideAuto').onclick=()=>{if(practice&&guided&&practice.actor===0){let a=guideAction(E.view(practice,0));if(a)practiceAction(a)}};
window.addEventListener('cu-cloud-applied',()=>{if(stage==='catalog')catalog()});window.addEventListener('pagehide',stopPractice);
if(q.has('game')){if(q.get('review')==='1'){coach.mark(id);$('gameSelect').value=id;renderLesson()}else choose(id);}else{$('gameSelect').value=id;catalog()}
if('serviceWorker'in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
})();
