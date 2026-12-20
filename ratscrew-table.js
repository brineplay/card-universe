/* Card Universe — Egyptian Ratscrew table (phone first). Needs ratscrew-engine.js.
   CUErsTable.mount(host,{players,level,slapIn,extraSlaps,names,avatars,onEnd,onExit}) runs a match against bots in host.
   Returns {destroy, rules}. English text only: locales.js translates it on screen. */
(function(){'use strict';
const E=window.RatscrewEngine;
const esc=x=>String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const FACE={J:'Jack',Q:'Queen',K:'King',A:'Ace'};
const WHY={double:'Double!',sandwich:'Sandwich!',marriage:'Marriage!',topbottom:'Top and bottom!'};
const PACE={casual:1150,normal:900,expert:720};
function suitClass(c){return {'♠':'suit-spade','♣':'suit-club','♥':'suit-heart','♦':'suit-diamond'}[c.s]||''}
function cardFace(c,extra='',style=''){
 if(!c)return '<div class="card back '+extra+'" style="'+style+'"><b>♠</b>'+(window.CUCosmetics?.back?.(false)||'')+'</div>';
 let art=window.CUCosmetics?.hand?.(c)||'';
 return '<div class="card '+(c.s==='♥'||c.s==='♦'?'red ':'')+suitClass(c)+' '+extra+'" style="'+style+'" data-id="'+c.id+'"><span class="corner">'+c.r+'<br>'+c.s+'</span><span class="pip"><span class="rank-mark">'+c.r+'</span><span class="suit-mark">'+c.s+'</span></span><span class="corner br">'+c.r+'<br>'+c.s+'</span>'+art+'</div>';
}
const RULES=['Egyptian Ratscrew','Deal all 52 cards face down as evenly as possible to 2–4 players. Nobody looks at their cards.\n'+
 'In turn, each player flips the top card of their stack onto the center pile.\n'+
 'Face cards and aces start a challenge. The next player must play a face card or ace within a set number of cards: 1 for a jack, 2 for a queen, 3 for a king and 4 for an ace. If they do, the challenge passes on to the following player. If they run out of chances, the player who played the last face card or ace takes the whole pile and starts the next round. A player who runs out of cards while answering passes the challenge, with the chances left, to the next player who has cards.\n'+
 'Anyone can slap the pile at any time. A slap is correct on a double (the top two cards are the same rank, like 7 and 7) or a sandwich (the top card matches the third card, like 7, K, 7). The first correct slap wins the whole pile, even in the middle of a challenge, and that player flips next. With extra slaps switched on, a marriage (a king and a queen on top of each other) and top and bottom (the top card matches the bottom card of the pile) also count.\n'+
 'A wrong slap costs you a card: it goes face down under the pile.\n'+
 'If you run out of cards you can still slap a correct pile to get back in (switch this off in the match options). A wrong slap with no cards puts you out of the match.\n'+
 'The player who wins every card wins the match. If a match reaches 2,000 flips, the player holding the most cards wins.\n'+
 'Controls: tap your stack or press Enter to flip; tap the pile or SLAP, or press the space bar, to slap.'];


/* Interactive lesson: real engine positions, Coach Max explains, the player makes each move. */
const C=x=>({id:x,r:x.slice(0,-1),s:x.slice(-1)});
function lessonState(mine,theirs,pile,o={}){let s=E.create(2,3,{slapIn:true});s.h=[mine.map(C),theirs.map(C)];s.pile=pile.map(C);s.actor=o.actor??0;s.phase='play';s.challenge=o.challenge||null;return s}
const FILL=['2♣','3♦','4♥','5♠','6♦','7♣','8♥','9♠','10♣'];
const TUTORIAL=[
 {text:'Welcome to Egyptian Ratscrew! All cards are dealt face down and nobody looks at them. Players take turns flipping their top card onto the pile. Tap your stack (or Flip) to play your first card.',
  setup:()=>lessonState(['4♠',...FILL],['9♥',...FILL.map(x=>x.replace(/.$/,'♥'))],[]),allow:a=>a.type==='flip',hint:'Tap Flip to play your top card.',done:s=>s.pile.length===1,ok:'That is all a normal turn is. The fun starts with face cards.'},
 {text:'James played a jack. A jack gives you one chance to answer with a face card or ace (queen 2 chances, king 3, ace 4). Flip and hope!',
  setup:()=>lessonState(['6♠',...FILL],[...FILL],['5♣','J♥'],{challenge:{by:1,left:1,face:'J'}}),allow:a=>a.type==='flip',hint:'Tap Flip.',done:s=>s.phase==='collect'||s.h[1].length>9,ok:'A six is not a face card, so James wins the whole pile.'},
 {text:'James played a queen: you have two chances. Flip until you hit a face card or ace, or run out of chances.',
  setup:()=>lessonState(['7♥','K♠',...FILL],[...FILL],['8♦','Q♣'],{challenge:{by:1,left:2,face:'Q'}}),allow:a=>a.type==='flip',hint:'Tap Flip again.',done:s=>s.challenge&&s.challenge.by===0,ok:'Your king answers the queen! Now James has three chances to answer you.'},
 {text:'Anyone can slap the pile at any moment, even when it is not their turn. Two cards of the same rank in a row is a double. Slap it fast to win the whole pile: tap the pile or SLAP.',
  setup:()=>lessonState([...FILL],[...FILL],['3♣','10♦','10♠'],{actor:1}),allow:a=>a.type==='slap',hint:'Tap SLAP or the pile.',done:s=>s.lastSlap&&s.lastSlap.ok,ok:'Double! The pile is yours, and you flip next.'},
 {text:'A sandwich is two cards of the same rank with one card between them, like 6, J, 6. Slap it!',
  setup:()=>lessonState([...FILL],[...FILL],['2♦','6♥','J♣','6♠'],{actor:1}),allow:a=>a.type==='slap',hint:'Tap SLAP or the pile.',done:s=>s.lastSlap&&s.lastSlap.ok,ok:'Sandwich! Watch for both patterns every time a card lands.'},
 {text:'Careful: a wrong slap costs you a card, which goes under the pile. Here the top cards are 4 and 9, so there is nothing to slap. Flip instead.',
  setup:()=>lessonState(['K♥',...FILL],[...FILL],['4♦','9♣']),allow:a=>a.type==='flip',hint:'4 and 9 are not a double or a sandwich. Flip instead of slapping.',done:s=>s.pile.length===3,ok:''}
];

function mount(host,opts){
 opts=opts||{};
 const n=[2,3,4].includes(opts.players)?opts.players:2,level=opts.level||'normal';
 const names=(opts.names||['You','James','Michael','Alex']).slice(0,n),avatars=(opts.avatars||['🙂','🔥','❄️','🐍']).slice(0,n);
 const pace=opts.pace>0?opts.pace:1;
 const cfg={slapIn:opts.slapIn!==false,extraSlaps:!!opts.extraSlaps};
 const lesson=opts.tutorial?TUTORIAL:null;let step=0,stepDone=false;
 let s=lesson?lesson[0].setup():E.create(n,opts.seed,cfg),destroyed=false,timers=[],turnTimer=null,toast='',toastKind='',ended=false,lastRev=-1,bump=0,poses=new Map();
 const root=document.createElement('div');root.className='cu-ng cu-ers';root.dataset.players=n;root.tabIndex=-1;host.appendChild(root);
 // equipped table from the shop (card designs come through CUCosmetics.hand/back)
 let equipTable=null;const readEquip=()=>{try{equipTable=window.CUEconomy?.read?.()?.equip?.table||null}catch(e){equipTable=null}};readEquip();
 const onStyle=()=>{readEquip();render()};window.addEventListener('cu-style-change',onStyle);
 function skin(){let el=root.querySelector('.cu-table-surface');if(el&&equipTable&&window.CUCosmetics?.surface)window.CUCosmetics.surface(el,equipTable)}
 function clearBots(){timers.forEach(clearTimeout);timers=[]}
 function pose(c){if(!poses.has(c.id)){let h=0;for(const ch of c.id)h=(h*31+ch.charCodeAt(0))>>>0;poses.set(c.id,{a:(h%21)-10,x:((h>>5)%13)-6,y:((h>>9)%9)-4})}return poses.get(c.id)}
 function act(p,a){
  if(destroyed||ended)return false;
  if(lesson&&p===0){let st=lesson[step];if(stepDone||!st.allow(a,s)){toast=stepDone?'Tap Next to continue.':st.hint;toastKind='';render();return false}}
  let before=s.pile.length,wasChallenge=s.challenge;
  if(!E.apply(s,p,a))return false;
  if(lesson&&lesson[step].done(s))stepDone=true;
  if(a.type==='slap'){
   let x=s.lastSlap,who=p===0?'You':names[p];
   if(x.ok){toast=WHY[x.why]+' '+who+(p===0?' win ':' wins ')+before+' cards.';toastKind=p===0?'good':'bad';if(p===0)navigator.vibrate?.(25)}
   else if(x.out){toast=who+(p===0?' slapped wrong with no cards and are out.':' slapped wrong with no cards and is out.');toastKind=p===0?'bad':''}
   else{toast='Wrong slap! '+who+(p===0?' burn a card.':' burns a card.');toastKind=p===0?'bad':'good'}
   bump++;
  }else if(a.type==='collect'){let who=p===0?'You':names[p];toast=who+(p===0?' win ':' wins ')+before+' cards'+(wasChallenge?' ('+FACE[wasChallenge.face]+')':'')+'.';toastKind=p===0?'good':''}
  else if(a.type==='flip'){let c=s.pile[s.pile.length-1];if(c&&FACE[c.r]){toast=(p===0?'You':names[p])+' played '+(c.r==='A'?'an ':'a ')+FACE[c.r].toLowerCase()+'!';toastKind=''}}
  render();schedule();return true;
 }
 function schedule(){
  clearBots();clearTimeout(turnTimer);
  if(destroyed)return;
  if(s.phase==='end'){showEnd();return}
  let rev=s.rev;
  if(lesson){if(s.phase==='collect'){let c=s.collector;turnTimer=setTimeout(()=>{if(s.rev===rev)act(c,{type:'collect'})},900)}if(stepDone&&step===lesson.length-1)turnTimer=setTimeout(lessonEnd,900);return}
  // bots race to slap
  for(let p=1;p<n;p++){let plan=E.botSlap(s,p,level,Math.random);if(plan)timers.push(setTimeout(()=>{if(s.rev===rev)act(p,{type:'slap'})},plan.delay*pace))}
  if(s.phase==='collect'){let c=s.collector;turnTimer=setTimeout(()=>{if(s.rev===rev)act(c,{type:'collect'})},1100*pace);return}
  if(s.actor!==0){let p=s.actor,humanOut=!s.h[0].length&&(!s.slapIn||s.out[0]);turnTimer=setTimeout(()=>{if(s.rev===rev)act(p,{type:'flip'})},(humanOut?260:PACE[level]||900)*pace)}
 }
 function seat(p){
  let cur=s.phase==='play'&&s.actor===p,col=s.phase==='collect'&&s.collector===p,cnt=s.h[p].length;
  let state=s.out[p]?'Out':!cnt?(s.slapIn?'Slap to get back in':'Out'):cnt+' cards';
  return '<div class="ers-seat'+(cur?' current':'')+(col?' collecting':'')+(s.out[p]||(!cnt&&!s.slapIn)?' out':'')+'" data-player="'+p+'"><span class="avatar">'+esc(avatars[p])+'</span><b data-user-text>'+esc(names[p])+'</b><small>'+state+'</small><div class="ers-mini" aria-hidden="true">'+(cnt?'<i></i>'.repeat(Math.min(4,Math.ceil(cnt/8))):'')+'</div></div>';
 }
 function challengeText(){
  let c=s.challenge;if(!c)return '';
  let by=c.by===0?'Your':names[c.by]+'’s',face=FACE[c.face].toLowerCase();
  if(s.phase==='collect')return by+' '+face+' wins the pile unless someone slaps.';
  let who=s.actor===0?'You have':names[s.actor]+' has';
  return by+' '+face+': '+who+' '+c.left+(c.left===1?' chance':' chances')+' to play a face card or ace.';
 }
 function statusText(){
  if(s.phase==='end')return 'Match over.';
  if(s.phase==='collect')return s.collector===0?'You win the pile…':names[s.collector]+' wins the pile…';
  if(s.actor===0)return s.challenge?'Your turn: flip a face card or ace!':'Your turn: flip a card.';
  if(!s.h[0].length)return s.slapIn&&!s.out[0]?'You have no cards. Slap a double or sandwich to get back in!':'You are out. Watch the end of the match.';
  return names[s.actor]+' flips next.';
 }
 function render(){
  if(destroyed)return;
  let top=s.pile.slice(-4),mine=s.h[0].length,myTurn=s.phase==='play'&&s.actor===0,canSlap=E.legal(s,0).some(a=>a.type==='slap');
  let others=[];for(let p=1;p<n;p++)others.push(p);
  let humanDone=!mine&&(!s.slapIn||s.out[0]);
  root.innerHTML=
   '<div class="ers-head"><div class="ers-seats">'+others.map(seat).join('')+'</div><div class="ers-meta"><span>'+(cfg.extraSlaps?'Double · Sandwich · Marriage · Top and bottom':'Slap doubles and sandwiches')+'</span><button type="button" data-act="rules">Rules</button></div></div>'+
   '<div class="ers-board cu-table-surface">'+
   '<div class="ers-challenge'+(s.challenge?' on':'')+'" aria-live="polite">'+esc(challengeText())+'</div>'+
   '<button type="button" class="ers-pile'+(canSlap?'':' idle')+'" data-act="slap" aria-label="Slap the pile ('+s.pile.length+' cards)" '+(canSlap?'':'disabled')+'>'+
   (top.length?top.map((c,i)=>{let q=pose(c);return cardFace(c,'ers-pc'+(i===top.length-1?' ers-top':''),'--a:'+q.a+'deg;--x:'+q.x+'px;--y:'+q.y+'px;z-index:'+(i+1))}).join(''):'<span class="ers-empty">Pile</span>')+
   (s.pile.length?'<span class="ers-count">'+s.pile.length+'</span>':'')+'</button>'+
   '<div class="ers-toast '+toastKind+'" aria-live="assertive" data-bump="'+bump+'">'+esc(toast)+'</div>'+
   '</div>'+
   (lesson?coachHTML():'')+'<div class="ers-status" role="status">'+esc(statusText())+'</div>'+
   '<div class="ers-controls">'+
   '<button type="button" class="ers-stack'+(myTurn?' ready':'')+'" data-act="flip" '+(myTurn?'':'disabled')+' aria-label="Flip your top card ('+mine+' cards)">'+(mine?cardFace(null,'ers-mystack'):'<span class="ers-nostack">No cards</span>')+'<span class="ers-stack-label"><b>'+(myTurn?'Flip':'Your stack')+'</b><small>'+mine+' cards</small></span></button>'+
   '<button type="button" class="ers-slap" data-act="slap" '+(canSlap?'':'disabled')+'>SLAP</button>'+
   '</div>'+
   (humanDone&&s.phase!=='end'?'<button type="button" class="ers-skip" data-act="skip">Skip to the result</button>':'')+
   '<p class="ers-keys">Keyboard: Enter flips, space bar slaps.</p>';
  skin();
 }

 function coachHTML(){let st=lesson[step];return '<div class="ng-coach" role="note"><span class="ng-coach-pic" aria-hidden="true"></span><div><b>Coach Max · Step '+(step+1)+' of '+lesson.length+'</b><p>'+esc(stepDone&&st.ok?st.ok:st.text)+'</p>'+(stepDone&&step<lesson.length-1?'<button type="button" class="primary" data-act="next">Next</button>':'')+'</div><button type="button" class="ng-coach-exit" data-act="leave" aria-label="Leave the lesson">✕</button></div>'}
 function nextStep(){step++;stepDone=false;toast='';poses.clear();s=lesson[step].setup();render();schedule()}
 function lessonEnd(){if(ended)return;ended=true;render();dialog('Lesson complete','<p class="cn-big">You know Egyptian Ratscrew!</p><p>Flip in turn, answer face cards and aces, and slap every double and sandwich before the bots do. Win all 52 cards to win the match. The bots get faster on higher difficulty.</p>',[{text:'Play a match',primary:true,fn:()=>opts.onExit?.('play')},{text:'All games',fn:()=>opts.onExit?.()}]);try{opts.onEnd?.({game:'ratscrew',tutorial:true,completed:true})}catch(e){}}
 function onKey(e){
  if(destroyed||root.querySelector('.ers-dialog'))return;
  if(e.target&&/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  if(e.code==='Space'){e.preventDefault();if(E.legal(s,0).some(a=>a.type==='slap'))act(0,{type:'slap'})}
  else if(e.key==='Enter'||e.key==='f'||e.key==='F'){if(s.phase==='play'&&s.actor===0){e.preventDefault();act(0,{type:'flip'})}}
 }
 document.addEventListener('keydown',onKey);
 root.addEventListener('pointerdown',e=>{ // slap on touch down: every millisecond counts
  let b=e.target.closest('[data-act="slap"]');if(!b||b.disabled)return;e.preventDefault();act(0,{type:'slap'});
 });
 root.addEventListener('click',e=>{
  let b=e.target.closest('button');if(!b||b.disabled)return;let x=b.dataset.act;
  if(x==='rules')showRules();
  else if(x==='next')nextStep();
  else if(x==='leave')opts.onExit?.();
  else if(x==='flip'&&s.phase==='play'&&s.actor===0)act(0,{type:'flip'});
  else if(x==='slap'&&e.detail===0)act(0,{type:'slap'}); // keyboard activation of the button
  else if(x==='skip')skip();
 });
 function skip(){ // the human is out: play the rest instantly with the same bots
  clearBots();clearTimeout(turnTimer);let guard=0;
  while(s.phase!=='end'&&guard++<20000){
   let plans=[];for(let p=1;p<n;p++){let pl=E.botSlap(s,p,level,Math.random);if(pl)plans.push({p,...pl})}
   plans.sort((a,b)=>a.delay-b.delay);
   if(plans.length&&plans[0].delay<(PACE[level]||900))E.apply(s,plans[0].p,{type:'slap'});
   else{let p=s.phase==='collect'?s.collector:s.actor,a=E.botAction(s,p);if(!a||!E.apply(s,p,a))break}
  }
  render();schedule();
 }
 function dialog(title,body,buttons){
  root.querySelectorAll('.ers-dialog').forEach(x=>x.remove());let d=document.createElement('div');d.className='ers-dialog cn-dialog';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');
  d.innerHTML='<div class="cn-dialog-box"><h2>'+esc(title)+'</h2>'+body+'<div class="cn-dialog-actions">'+buttons.map((x,i)=>'<button type="button" data-i="'+i+'" class="'+(x.primary?'primary':'')+'">'+esc(x.text)+'</button>').join('')+'</div></div>';
  d.addEventListener('click',e=>{let b=e.target.closest('[data-i]');if(b){let f=buttons[Number(b.dataset.i)].fn;d.remove();f&&f()}});
  root.appendChild(d);d.querySelector('button.primary,button')?.focus();
 }
 function showRules(){dialog('Egyptian Ratscrew rules','<div class="cn-rules">'+RULES[1].split('\n').map(p=>'<p>'+esc(p)+'</p>').join('')+'</div>',[{text:'Close',primary:true}])}
 function showEnd(){
  render();if(ended)return;ended=true;clearBots();clearTimeout(turnTimer);
  let won=s.winners.includes(0),st=s.stats;
  let text=won?(s.winners.length>1?'A shared win on cards!':'You win every card!'):(s.winners.map(p=>names[p]).join(' & ')+(s.winners.length>1?' win.':' wins.'));
  if(s.reason==='limit')text=(won?'Time! You hold the most cards.':'Time! '+s.winners.map(p=>names[p]).join(' & ')+' '+(s.winners.length>1?'hold':'holds')+' the most cards.');
  try{opts.onEnd?.({game:'ratscrew',won,draw:false,winners:s.winners.slice(),players:n,level,slaps:st.slaps[0],misses:st.misses[0],piles:st.piles[0],flips:s.flips})}catch(e){console.error(e)}
  dialog('Match complete','<p class="cn-big">'+esc(text)+'</p><p>Correct slaps: '+st.slaps[0]+' · Wrong slaps: '+st.misses[0]+' · Piles won: '+st.piles[0]+'</p>',[{text:'Play again',primary:true,fn:restart},{text:'All games',fn:()=>opts.onExit?.()}]);
 }
 function restart(){ended=false;toast='';s=E.create(n,undefined,cfg);poses.clear();render();schedule()}
 render();schedule();
 return {destroy(){destroyed=true;window.removeEventListener('cu-style-change',onStyle);clearBots();clearTimeout(turnTimer);document.removeEventListener('keydown',onKey);root.remove()},rules:showRules,state:()=>s};
}
window.CUErsTable={mount,tutorial:(host,o)=>mount(host,{...(o||{}),players:2,tutorial:true}),rules:RULES,meta:{id:'ratscrew',name:'Egyptian Ratscrew',players:[2,3,4],tagline:'Flip, challenge and slap · 1–3 bots'}};
})();
