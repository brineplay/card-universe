(function(){
'use strict';
const E=window.PartyEngine,L=window.CUCoachLessons,coach=window.CUCoach,B=window.CUCoachBeginner,P=window.CUCoachPaths,H=window.CUCoachHints,AD=window.CUCoachAdapt,DR=window.CUCoachDrills,$=id=>document.getElementById(id),q=new URLSearchParams(location.search);
// Coach Max 2.0 (7.1): lessons adapt to the player (simpler re-explanation and one more example after a miss, skip ahead
// after quick answers), practice bots follow recent results and mastery, practice matches get layered hints and
// "Undo and explain". All of it lives on this page only: real matches never load coach-hints.js or coach-adapt.js.
const ids=Object.keys(L.entries),topicNames=['How to win','What the cards mean','What you can do','Tips to win'];
const icons={skip:'⊘',reverse:'⇄',all:'↻',discard:'▤',d1:'+1',d2:'+2',d4:'+4',d5:'+5',d6:'+6',d10:'+10',r4:'↶4',roulette:'◉',wild:'✦',flip:'↻',skip2:'⊘²',swap:'⇆',target:'+2',hit:'×2',attack:'⚡',power:'⚡',powerall:'⚡↻',point:'☛',pile:'▤+',link:'∞',team:'⇆',partner:'▤'};
const actionNames={skip:'Skip',reverse:'Reverse',all:'Skip everyone',discard:'Discard all',d1:'Draw one',d2:'Draw two',d4:'Draw four',d5:'Draw five',d6:'Draw six',d10:'Draw ten',r4:'Reverse +4',roulette:'Color Roulette',wild:'Wild',flip:'Flip',skip2:'Skip two',swap:'Swap hands',target:'Target +2',hit:'Hit twice',attack:'Attack',power:'Power flip',powerall:'All power flip',point:'Point Taken',pile:'Pile Up',link:'Drawn Together',team:'Team Exchange',partner:'Partner Discard'};
const colors={red:'#a5273d',blue:'#2259a0',green:'#23734c',yellow:'#b18213',pink:'#a43175',teal:'#147d83',orange:'#b45724',purple:'#75449a',wild:'#29312e'};
const colorText=c=>c?String(c).replace(/^./,a=>a.toUpperCase()):'';
let id=q.get('game')==='durak-combined'?'durak-transfer':ids.includes(q.get('game'))&&q.get('game')!=='durak-combined'?q.get('game'):'classic',step=0,exerciseState=null,answered=false,question=null,practice=null,seed=2026,token=0,selected=null,hint=false,log=[],practiceFinished=false,stage='lesson',guided=false,route=null,guideIndex=0,guideIntro=false,bonus=null,pendingExtra=null,usedExtra=[],tries=0,askedAt=0,botLvl=1,hintStage=0,hintAction=null,pendingUndo=null,gate=null,seenCards=new Set();
const clone=x=>JSON.parse(JSON.stringify(x)),adapt=()=>AD?AD.read():null,saveAdapt=st=>AD&&AD.write(st);
function setStage(name){stage=name;window.dispatchEvent(new CustomEvent('cu-coach-stage',{detail:{stage:name,game:id}}))}
// Synced mastery for a game: the engine id first, then the economy group (durak, uno) the analyser may use.
function masteryFor(g){const M=window.CUMastery;if(!M)return null;return M.game(g)||(g.startsWith('durak-')?M.game('durak'):null)||(['classic','mercy','flip','wild','attack','flex','go','junior','party','teams','chaos'].includes(g)?M.game('uno'):null)}
function el(tag,cls='',content=''){let e=document.createElement(tag);if(cls)e.className=cls;if(content!==undefined)e.textContent=content;return e}
function btn(text,fn,cls=''){let b=el('button',cls,text);b.type='button';b.onclick=fn;return b}
// Speech can be a list of parts: each part becomes its own text node, so the page translator handles every
// sentence on its own (a long joined text would not match the translated sentences).
const SENT=/(?<=[.!?…])\s+(?=[A-Z0-9¡¿"“‘(♠♥♦♣])/,parts=s=>s?String(s).split(SENT):[];
function fillText(box,text){if(!Array.isArray(text)){box.textContent=text;return}box.replaceChildren();text.flat().filter(Boolean).forEach((t,i)=>{if(i)box.append(' ');box.append(t)})}
function speak(text,tone='',p=false){fillText($(p?'practiceSpeech':'speech'),text);$(p?'practiceBubble':'bubble').dataset.tone=tone}
function cardName(c){return B.card(c)}
// Game modules marked coach.plain already write their lessons in plain words (7.10.3); the old word swapper
// (B.simple) would turn the words they teach, like "meld" or "discard pile", into other words.
const plain=g=>!!(L.modCoach&&L.modCoach(g)?.plain),S=(t,g=id)=>plain(g)?String(t):B.simple(t);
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
// 7.2 game modules draw their own practice table and name their own moves (module.coach.board / label).
function board(v,node){const MC=L.modCoach&&L.modCoach(v.id);if(MC&&MC.board){node.replaceChildren();MC.board(v,node,{row,pill,el,nameOf});return}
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
 if(v.id==='cheat'){pill(m,v.claim?'Rank · '+v.claim:'New round');pill(m,'Pile: '+v.pileCount);if(v.claimed)pill(m,nameOf(v.claimed.p)+': '+v.claimed.count+' × '+v.claimed.rank);if(v.staged)pill(m,'Ready to put down · '+v.stage.map(c=>c.r+c.s).join(' '));if(v.check&&v.check.type==='check')pill(m,(v.check.truth?'True!':'A lie!')+' · '+v.check.cards.map(c=>c.r+c.s).join(' '))}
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
function catalog(){stopPractice();setStage('catalog');document.body.classList.remove('playing');$('catalog').hidden=false;$('lessonArea').hidden=true;$('practiceArea').hidden=true;$('catalogGrid').replaceChildren();let p=coach.progress();
 for(let k of ids){if(k==='durak-combined')continue;let b=btn(L.entries[k].name,()=>choose(k));b.append(el('small','',p.guidedWins.includes(k)?'✓ Guided win · play Max':P[k]?'Play a guided match':p.completed.includes(k)?'✓ Lesson done · play Max':'Learn step by step'));$('catalogGrid').append(b)}
}
// 7.10.3: a game without a guided winning match (the 7.2 game modules) opens on the step-by-step lesson the first
// time, so a beginner learns the words before Max deals a real hand. After the lesson, Max's match comes first.
function choose(k){if(!ids.includes(k))return;stopPractice();id=k;step=0;answered=false;exerciseState=null;question=null;bonus=null;pendingExtra=null;$('gameSelect').value=id;coach.mark(id);historyReplace();const pr=coach.progress();if(!P[k]&&!pr.completed.includes(k)&&!pr.practiced.includes(k)){renderLesson();return}startPractice(!pr.guidedWins.includes(k))}
function historyReplace(){try{window.history.replaceState(null,'','tutorial.html?game='+encodeURIComponent(id))}catch{}}
function lessonTotal(){return topicNames.length+L.exercises[id].length}
function advance(){step++;answered=false;exerciseState=null;question=null;bonus=null;pendingExtra=null;renderLesson()}
// After a wrong answer: first why it fails plus the rule in simpler words, then (second miss) the answer step by step.
function reexplain(x,xg,isLegal){
 let pre=x.solitaire?'Not quite.':isLegal?'That move is allowed, but it does not solve this challenge.':'That move is not allowed here.';
 if(x.solitaire)return [pre,tries<2?'Read the question again slowly and look at each card.':['Here is the answer:',S(x.explain,xg)]];
 let v=E.view(exerciseState,0),g=L.legalOption(exerciseState,x.options[x.good<0?0:x.good]);
 if(tries<2)return [pre,'Let me say it more simply.',parts(x.tag&&DR?.STEPS[x.tag]||H.nudge(xg,v,g))];
 return [pre,'Here is the answer, step by step.',parts(B.why(xg,v,g,nameOf))];
}
function renderLesson(){
 stopPractice();setStage('lesson');document.body.classList.remove('playing');$('catalog').hidden=true;$('lessonArea').hidden=false;$('practiceArea').hidden=true;$('backLink').href=normalLink();$('stepLabel').textContent=L.entries[id].name+' · '+Math.min(step+1,lessonTotal())+' / '+lessonTotal();let percent=Math.min(100,Math.round(step/lessonTotal()*100));$('progress').value=percent;$('pct').textContent=percent+'%';
 let body=$('lessonBody'),actions=$('lessonActions');body.replaceChildren();actions.replaceChildren();let topic=step<topicNames.length;
 if(step>=lessonTotal()){
  coach.mark(id,'completed');$('progress').value=100;$('pct').textContent='100%';$('stepTitle').textContent='Lesson complete!';body.append(el('div','coach-topic',''));fillText(body.lastChild,['You learned the rules and answered every question.','Now play a real game with Max. If you get stuck, tap Hint and he will help you.']);speak(['Nice work!','Now let’s play. I will help you.','Practice games do not change your real stats.'],'good');actions.append(btn('Practice with Max',startPractice,'primary'),btn('Review lesson',()=>{step=0;renderLesson()}));let a=el('a','cu-coach-link','Play normal game');a.href=normalLink();actions.append(a);return
 }
 if(topic){
  $('stepTitle').textContent=topicNames[step];
  let intro=el('div','coach-topic');for(const line of String(step===0?B.goals[id]:L.entries[id].topics[step]).split('\n'))if(line.trim())intro.append(el('p','',line.trim()));body.append(intro);
  // Lesson pages are hand-written in plain words (7.10.3), so they skip B.simple. Pages can show real cards
  // (coach.examples or deckExamples [step] = [{label, cards:['7♣',…]}]): a picture of a group says more than a rule.
  const ex=(L.modCoach&&L.modCoach(id)?.examples||L.deckExamples?.[id])?.[step];if(ex){let b=el('div','coach-lesson-board coach-examples');for(const g of ex)row(b,g.label,g.cards.map(x=>({r:x.slice(0,-1),s:x.slice(-1)})));body.append(b)}
  if(step===0)speak(['Hi! I’m Max. Let’s learn '+L.entries[id].name+' together, one small step at a time.','First: how do you win?']);
  else if(step===1)speak('The draw pile is where you pick up cards. A hand means all the cards you hold. Hearts ♥, diamonds ♦, clubs ♣ and spades ♠ are the four symbols on regular cards. A, J, Q and K mean Ace, Jack, Queen and King.');
  else if(step===2)speak('This is what you do on your turn.');
  else speak(['Here are my best tips.','Next, you answer a few easy questions!']);
  if(step>0)actions.append(btn('Back',()=>{step--;renderLesson()}));
  actions.append(btn(step===topicNames.length-1?'Try the first exercise':'Next',advance,'primary'));
  if(step<topicNames.length-1&&(adapt()?.g[id]?.q||0)>=2)actions.append(btn('Skip to the exercises',()=>{step=topicNames.length;answered=false;question=null;renderLesson()}));
 }else{
  let x=bonus||L.exercises[id][step-topicNames.length],xg=bonus?bonus.game:id;if(question!==x){question=x;exerciseState=x.solitaire?null:x.build();answered=false;tries=0;askedAt=Date.now()}
  $('stepTitle').textContent=bonus?'One more like this':S(x.title,xg);speak(bonus?['Here is a similar example.',parts(x.ask)]:S(x.ask,xg));
  if(bonus)body.append(el('p','coach-quiet ca-extra-note',DR.title(bonus)+' · '+(L.entries[bonus.game]?.name||'')));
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
  const goodIndex=x.good<0?0:x.good;
  options.forEach((o,i)=>{let choice=btn(S(typeof o==='string'?o:o.label,xg),()=>{
   if(answered)return;let isCorrect=L.checkLesson(xg,x,i,exerciseState);
   if(!isCorrect){choice.classList.add('retry');tries++;let st=adapt();st&&AD.answer(st,id,{correct:false});saveAdapt(st);let isLegal=!x.solitaire&&L.legalOption(exerciseState,o);speak(reexplain(x,xg,isLegal),'retry');if(tries>=2){choices.children[goodIndex]?.classList.add('guide-focus')}return}
   if(!x.solitaire){let a=L.legalOption(exerciseState,o);if(!E.apply(exerciseState,0,a)){speak('Try another move.','retry');return}}
   answered=true;for(let v of choices.children)v.disabled=true;choice.classList.remove('retry','guide-focus');choice.classList.add('correct');
   let st=adapt(),res=st?AD.answer(st,bonus?'drill':id,{correct:true,ms:Date.now()-askedAt,tries,tag:x.tag}):{};saveAdapt(st);
   if(bonus&&window.CUMastery)CUMastery.lessonDone(bonus.id);
   if(res.extra&&!bonus&&!x.solitaire)pendingExtra=DR?.similar({game:id},usedExtra)||null;
   speak(['Exactly!',bonus?parts(x.explain):S(x.explain,xg),pendingExtra?'Let’s try one more like this before moving on.':''],'good');render();next.disabled=false;solution.disabled=true;
   if(pendingExtra)next.textContent='One more example';
   if(res.skip&&!bonus&&step<lessonTotal()-1)actions.insertBefore(btn(P[id]?'⏩ Skip ahead to the guided match':'⏩ Skip ahead and play Max',()=>startPractice(true),'ca-skip'),next);
  });choices.append(choice)});body.append(choices);
  let solution=btn('Show me',()=>{if(answered)return;tries=Math.max(tries,1);speak('Look at '+S(typeof options[goodIndex]==='string'?options[goodIndex]:options[goodIndex].label,xg)+'. '+S(x.explain,xg));choices.children[goodIndex].focus();choices.children[goodIndex].classList.add('guide-focus')});
  let next=btn(bonus?'Continue the lesson':step===lessonTotal()-1?'Finish lesson':'Next exercise',()=>{if(pendingExtra){bonus=pendingExtra;usedExtra.push(bonus.id);pendingExtra=null;question=null;answered=false;renderLesson();return}advance()},'primary');next.disabled=!answered;
  actions.append(btn('Back',()=>{if(bonus){bonus=null}else step--;answered=false;question=null;exerciseState=null;pendingExtra=null;renderLesson()}),solution,next);
 }
 actions.append(btn(P[id]?'Play guided match':'Play with Max',()=>startPractice(true)));
}
// Practice is deliberately separate from the game leaderboard and economy. It uses only the in-memory engine.
function stopPractice(){token++;practice=null;selected=null;hint=false;practiceFinished=false;guided=false;route=null;guideIndex=0;guideIntro=false;hintStage=0;hintAction=null;pendingUndo=null;gate=null;seenCards=new Set();$('undoBox')&&($('undoBox').hidden=true)}
function actionCard(v,a){return v.hand.find(c=>c.id===a.id)}
function labelAction(a,v,hide=false){const MC=L.modCoach&&L.modCoach(v.id);if(MC&&MC.label){const t=MC.label(a,v,hide);if(t)return t}
 let c=hide?'a face-down card':cardName(actionCard(v,a));let target=a.target!==null&&a.target!==undefined?' → '+nameOf(a.target):'',color=a.color?' → '+colorText(a.color):'';
 switch(a.type){
  case 'play':return v.id==='cheat'?'Put '+c+' face down':'Play '+c+color+target;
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
  case 'challenge':return 'Don’t believe!';
  case 'accept':return 'I believe';
  case 'claim':return (v.phase==='lead'?'Say: ':'Add: ')+(v.staged||1)+' × '+a.rank;
  case 'back':return 'Take back';
  case 'meld':return 'Group '+[a.id,a.b,a.c].map(i=>cardName(v.hand.find(x=>x.id===i))).join(' · ');
  case 'layoff':return 'Add '+c+' to group '+(a.meld+1);
  default:return a.type
 }
}
function recommend(v){return H.recommend(id,v)}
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
 speak([intro.trim(),prefix.trim(),B.why(id,v,a,nameOf)],'',true);
}
function practiceAction(a,p=0){
 if(!practice||practice.phase==='end'||practice.actor!==p||practiceFinished)return;
 let v=E.view(practice,p),name=nameOf(p),label=labelAction(a,v,id==='cheat'&&p!==0&&a.type==='play');
 if(guided&&p===0&&!equalAction(a,guideAction(v))){showGuide(v,'That is another possible move, but let’s follow the highlighted one in this training round. ');return}
 if(p===0&&pendingUndo)keepMove(false);
 const before=!guided&&p===0?clone(practice):null,seenBefore=before?[...seenCards]:null;
 try{if(!(guided?E.trainingApply(practice,p,a):E.apply(practice,p,a))){speak('That move is not allowed right now. Look at the highlighted choice.','retry',true);return}}
 catch(e){endPractice('This training round could not continue. Restart the deal.');return}
 if(p===0)window.CardHaptics?.move(a);
 if(guided&&p===0)guideIndex++;
 log.unshift(name+': '+label);log=log.slice(0,30);selected=null;hint=false;hintStage=0;hintAction=null;
 const playedCard=v.hand.find(c=>c.id===a.id);$('coachLastMove').textContent=log[0]+(p!==0&&v.kind==='uno'&&a.type==='play'&&playedCard?' · '+B.specialWhy(playedCard.t):'');
 renderPractice();
 if(practice&&practice.rev>=3000&&practice.phase!=='end'){endPractice('This very long practice round ended in a draw.');return}
 if(practice?.phase==='end'){endPractice();return}
 if(before)gate=checkMove(before,v,a,label,seenBefore);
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
 $('undoBox').hidden=true;pendingUndo=null;
 let levelNote='';
 if(!guided&&!message&&AD){const st=adapt();AD.result(st,id,won?'W':w.length?'L':'D');saveAdapt(st);const nl=AD.botLevel(st,id,masteryFor(id)?.level?.index||0);levelNote=nl<botLvl?'Next match: Max will play a little easier ('+AD.LEVELS[nl]+').':nl>botLvl?'Next match: Max will play stronger ('+AD.LEVELS[nl]+').':'Next match: Max stays at '+AD.LEVELS[nl]+'.'}
 let words=message||(w.length?won?'You won!':(w.map(nameOf).join(' and ')+' won this round.'):'The round ended in a draw.');
 $('practiceStatus').textContent=words;$('practiceOptions').replaceChildren();$('hintBtn').disabled=true;$('guideAuto').hidden=true;
 const note=el('p','coach-check');fillText(note,[words,guided&&won?parts('You followed the steps and beat the coach. Now try an ordinary game against Max!'):'No coins, quests or game stats were changed.',levelNote]);$('practiceResult').replaceChildren(note);
 $('practiceResult').append(btn(guided?'▶ Play Max freely':'▶ Play another match',()=>startPractice(false),'primary'),btn('Try the guided win again',()=>startPractice(true)),btn('Explore rules & special moves',()=>{step=0;renderLesson()}));
 if(guided&&won){$('guideProgress').value=100;$('guideCount').textContent='✓ Guided match won'}
 speak(won?'Great job! You did it. Now you can play me with a fresh deck and choose your own moves.':'Well played! Every game helps us learn. Try again whenever you like.','good',true)
}
function scheduleBots(){
 if(!practice||practice.phase==='end'||practice.actor===0||practiceFinished)return;const rev=practice.rev,t=token;
 // Bots wait while Max is checking the player's move or while "Undo and explain" is on offer.
 Promise.resolve(gate).then(()=>{if(token!==t||pendingUndo)return;
 setTimeout(()=>{if(token!==t||!practice||practice.rev!==rev||practice.phase==='end'||practiceFinished||pendingUndo)return;let p=practice.actor;
  let a;try{a=(guided?E.trainingBot(practice,p):AD?AD.pickBot(E,practice,p,botLvl,Math.random,recommendFor):E.botAction(practice,p))||E.legal(practice,p)[0]}catch{}
  if(!a){endPractice('No bot move remains. Start a new practice deal.');return}
  practiceAction(a,p)
 },guided?360:480)})
}
// Expert practice bots use the coach's own advice for their seat (from that seat's own view only).
function recommendFor(v){return H.recommend(id,v)}
// ---------- Undo and explain (free practice only) ----------
// Max rates the player's last move: with the post-match analyser (CUCoachAnalyzer.rateMove) when it is loaded,
// otherwise with the coach's advice rules. A clearly weaker move pauses the bots and offers to take it back.
// rateMove(gameId, view, legal, action, {state, seat, seen, samples}) is synchronous and returns {grade, best, tag, why}.
// It gets a copy of the real state before the move, but masks every card the player's view does not show and
// re-deals those cards at random (the same determinisation as the post-match review), so it only uses what the
// player could know. It runs after the move is drawn so the page stays responsive.
function weakVerdict(v,a,before,seen){
 const An=window.CUCoachAnalyzer;
 const fallback=()=>{const j=H.judge(id,v,a);return j?{tag:j.tag,better:j.better,why:''}:null};
 if(An&&typeof An.rateMove==='function'){
  const read=r=>{if(!r)return fallback();if(!/^(mist|blun)$/.test(String(r.grade||'')))return null;const better=r.best&&v.legal.find(x=>equalAction(x,r.best));return better&&!equalAction(better,a)?{tag:r.tag||null,better,why:r.why||''}:null};
  return new Promise(ok=>setTimeout(()=>{let r;try{r=An.rateMove(id,v,v.legal,a,{state:before?clone(before):undefined,seat:0,seen,samples:12})}catch{return ok(fallback())}ok(r&&typeof r.then==='function'?Promise.race([r.then(read,fallback),new Promise(x=>setTimeout(()=>x(fallback()),1500))]):read(r))},30));
 }
 return fallback();
}
function checkMove(before,v,a,label,seen){
 const t=token;
 return Promise.resolve(weakVerdict(v,a,before,seen)).then(verdict=>{
  if(!verdict||token!==t||practiceFinished)return;
  pendingUndo={before,v,a,label,verdict};
  $('undoText').textContent='Max noticed a weaker move: '+label+'. Do you want to take it back?';
  $('undoBox').hidden=false;$('undoBtn').focus({preventScroll:true});speak(['Wait a moment!','Max has a tip about your last move.'],'retry',true);
 }).catch(()=>{});
}
function keepMove(resume=true){
 if(!pendingUndo)return;pendingUndo=null;gate=null;$('undoBox').hidden=true;
 if(resume){speak(['Okay, we keep your move.','Watch what happens next.'],'',true);scheduleBots()}
}
function undoMove(){
 if(!pendingUndo)return;const u=pendingUndo;pendingUndo=null;gate=null;$('undoBox').hidden=true;
 practice=u.before;log.shift();selected=null;hint=true;hintStage=3;hintAction=u.verdict.better;
 $('coachLastMove').textContent='↶ '+u.label;
 renderPractice();
 const v=E.view(practice,0),better=v.legal.find(x=>equalAction(x,u.verdict.better))||recommend(v);
 const steps=u.verdict.tag&&DR?.STEPS[u.verdict.tag]||'';
 speak(['Move taken back.',parts(steps),parts(u.verdict.why),'A better move here:',parts(B.why(id,v,better,nameOf))],'retry',true);
}
function renderPractice(){
 if(!practice)return;let v=E.view(practice,0);if(!guided&&window.CUCoachAnalyzer?.visibleIds)CUCoachAnalyzer.visibleIds(v,seenCards);$('opponents').replaceChildren();
 for(let p=1;p<v.n;p++){let e=el('div','coach-seat'+(v.actor===p?' active':''));if(p===1){let im=el('img');im.src='./coach-max.png';im.alt='';e.append(im)}let t=el('span','',nameOf(p)+(v.kind==='uno'&&id==='teams'&&v.partner?.seat===p?' · Partner':''));t.append(el('small','',v.counts[p]+' cards'));e.append(t);$('opponents').append(e)}
 board(v,$('practiceBoard'));$('practiceStatus').textContent=promptFor(v);$('history').textContent=log.join('\n');
 let hand=$('practiceHand'),options=$('practiceOptions');hand.replaceChildren();options.replaceChildren();$('hintBtn').disabled=v.actor!==0||v.phase==='end'||practiceFinished;if(!guided)$('hintBtn').textContent=hintStage===0?'💡 Hint':hintStage===1?'💡 Show me the card':hintStage===2?'💡 Explain why':'💡 Hint again';
 const actions=v.legal,rec=guided?guideAction(v):hint?(hintAction&&actions.find(x=>equalAction(x,hintAction)))||recommend(v):null,matchCard=(a,c)=>a.id===c.id||a.type==='discard'&&a.pair===c.id||a.type==='meld'&&(a.b===c.id||a.c===c.id);
 $('guideMeta').hidden=!guided;$('guideAuto').hidden=!guided;$('guideAuto').disabled=!rec||v.actor!==0||practiceFinished;
 if(guided){$('guideCount').textContent='Move '+Math.min(guideIndex+1,route.steps.length)+' of '+route.steps.length;$('guideProgress').value=Math.round(guideIndex/route.steps.length*100)}
 if(guided&&rec?.id!=null&&selected===null&&actions.filter(a=>a.id===rec.id).length>1)selected=rec.id;
 for(let c of v.hand){let a=actions.filter(a=>matchCard(a,c));hand.append(card(c,()=>{
  if(v.actor!==0||practiceFinished){speak('Wait until it is your turn.','',true);return}
  if(!a.length){if(guided)showGuide(v,'That card does not fit this step. ');else speak('That card cannot be played right now. Check the number, color or symbol on the table.','retry',true);return}
  if(a.length===1){practiceAction(a[0]);return}if(guided&&!a.some(x=>equalAction(x,rec))){showGuide(v,'Try the highlighted card first. ');return}
  selected=c.id;renderPractice();if(guided)showGuide(v,'Now choose the highlighted button. ');else speak('Choose what you want to do with this card using the buttons below.','',true)
 },selected===c.id,!!(rec&&matchCard(rec,c))));if(a.length===1&&v.actor===0&&!practiceFinished&&(!guided||equalAction(a[0],rec)))window.CardHaptics?.mark(hand.lastChild)}
 if(!v.hand.length)hand.append(el('span','coach-empty',id==='war'?'Hidden stack: '+v.counts[0]:'No cards'));
 // Card actions are grouped by the selected card; non-card decisions are always shown.
 let available=actions.filter(a=>a.id===undefined||!v.hand.some(c=>matchCard(a,c))||selected!==null&&v.hand.some(c=>c.id===selected&&matchCard(a,c)));
 if(id==='akulina'&&v.actor===0){available=actions;for(let a of available)options.append(card(null,()=>practiceAction(a),false,!!rec&&equalAction(a,rec)));return}
 if(v.actor!==0||v.phase==='end'||practiceFinished)return;
 for(let a of available){let b=btn(labelAction(a,v),()=>practiceAction(a));if(rec&&equalAction(rec,a)){b.classList.add('correct','guide-focus');}options.append(b)}
 if(!available.length&&actions.length)options.append(el('p','coach-quiet','Tap a card in your hand to play it.'));
 if(v.kind==='uno'&&v.counts[0]===1)options.append(el('span','coach-pill','UNO! You have one card left · called automatically'));
}
function startPractice(first=true){
 if(typeof first!=='boolean')first=true;
 if(id==='solitaire'){location.href='./solitaire.html?'+(first?'coachPractice=1':'coachFree=1');return}
 stopPractice();setStage('practice');guided=first&&!!P[id];route=guided?P[id]:null;guideIndex=0;guideIntro=false;
 document.body.classList.add('playing');$('backLink').href=normalLink();$('catalog').hidden=true;$('lessonArea').hidden=true;$('practiceArea').hidden=false;$('practiceResult').replaceChildren();
 $('practiceTitle').textContent=L.entries[id].name+' · '+(guided?'Play & learn':'Play Max');
 $('restartPractice').textContent=guided?'Restart guided match':'New deal';$('hintBtn').textContent=guided?'💡 Explain again':'💡 Hint';
 $('coachLastMove').textContent='';$('guideAuto').hidden=!guided;$('replayGuide').hidden=guided;seed++;
 botLvl=AD&&!guided?AD.botLevel(adapt(),id,masteryFor(id)?.level?.index||0):1;$('botLevel').hidden=guided;$('botLevel').textContent='Max plays: '+(AD?AD.LEVELS[botLvl]:'Normal');$('botLevel').dataset.level=botLvl;
 practice=guided?E.trainingCreate(id,L.count(id),route.seed):L.make(id,seed+Date.now()%100000000+ids.indexOf(id)*1987);
 log=[];selected=null;hint=false;renderPractice();
 if(guided&&practice.actor===0)showGuide(E.view(practice,0));else speak([B.goals[id],guided?'Watch Max start, then follow my highlighted steps.':'You choose every move. Tap Hint any time you need me.'],'',true);
 scheduleBots();
}
$('gameSelect').replaceChildren(...ids.map(k=>{let o=el('option','',L.entries[k].name);o.value=k;return o}));
$('gameSelect').onchange=()=>choose($('gameSelect').value);$('catalogBtn').onclick=catalog;
// Layered hint: 1 a gentle nudge, 2 which card, 3 the full why. Practice only; real games have no hint button.
$('hintBtn').onclick=()=>{if(!practice||practice.actor!==0||practiceFinished)return;let v=E.view(practice,0);if(guided){showGuide(v);return}
 let a=(hintAction&&v.legal.find(x=>equalAction(x,hintAction)))||recommend(v);if(!a)return;hintAction=a;hintStage=hintStage>=3?1:hintStage+1;
 if(hintStage===1){hint=false;renderPractice();speak(['Hint 1 of 3:',parts(H.nudge(id,v,a))],'',true);return}
 hint=true;selected=a.id??null;renderPractice();
 if(hintStage===2){speak(['Hint 2 of 3:',(a.id!==undefined?'Try the highlighted card: ':'Try the highlighted button: ')+labelAction(a,v)+'.'],'',true);return}
 speak(['Hint 3 of 3:',parts(B.why(id,v,a,nameOf)),'You can choose any other allowed move too.'],'',true)};
$('undoBtn').onclick=undoMove;$('keepBtn').onclick=()=>keepMove(true);
$('restartPractice').onclick=()=>startPractice(guided);$('replayGuide').onclick=()=>startPractice(true);$('exitPractice').onclick=()=>{step=0;renderLesson()};$('guideAuto').onclick=()=>{if(practice&&guided&&practice.actor===0){let a=guideAction(E.view(practice,0));if(a)practiceAction(a)}};
window.addEventListener('cu-cloud-applied',()=>{if(stage==='catalog')catalog()});
// Shared with coach-academy.js (mastery dashboard, practice plan and drills on this page).
window.CUTutorial={el,btn,card,row,board,speak,nameOf,labelAction,catalog,ids,setStage,stop:stopPractice,get stage(){return stage},get game(){return id},get practice(){return practice},get botLevel(){return botLvl},get seen(){return [...seenCards]},
 open(g,mode){if(g&&ids.includes(g)){id=g;$('gameSelect').value=id;coach.mark(id);historyReplace()}if(mode==='lesson'){step=0;renderLesson()}else startPractice(mode!=='free')}};window.addEventListener('pagehide',stopPractice);
if(q.has('game')){if(q.get('review')==='1'){coach.mark(id);$('gameSelect').value=id;renderLesson()}else choose(id);}else{$('gameSelect').value=id;catalog()}
if('serviceWorker'in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
})();
