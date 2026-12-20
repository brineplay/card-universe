/* Card Universe — Cribbage table (7.2 plug-in game). Phone-first.
   CUCribbageTable.mount(el, opts) draws a whole match into el and runs the bots.
   opts: {players:2|3, level:'casual'|'normal'|'strong'|'expert', seed, names:[], avatars:[],
          onEnd(result), onExit(), onAction(view, action) — optional hooks for the host page}.
   Returns {destroy(), restart(), view()}. Needs cribbage-engine.js (window.CUCribbage). */
(function(){'use strict';
const E=()=>window.CUCribbage;
const T=s=>window.CardLocales?.t?CardLocales.t(s):s;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const RED='♥♦';
const SUITCLASS={'♠':'suit-spade','♣':'suit-club','♥':'suit-heart','♦':'suit-diamond'};
const COLORS=['#f2c94c','#5ec5ff','#ff7a8a'];
const LABEL={fifteen:'Fifteen',thirtyone:'Thirty-one',pair:'Pair',pairRoyal:'Three of a kind',doublePairRoyal:'Four of a kind',run:'Run',go:'Go',lastCard:'Last card',heels:'His heels',nobs:'Nobs',flush:'Flush'};

function cardHTML(c,extra=''){
 if(!c)return '<div class="card back '+extra+'"><b>♠</b>'+(window.CUCosmetics?.back?.()||'')+'</div>';
 const art=window.CUCosmetics?.hand?.(c)||'';
 return '<div class="card '+(RED.includes(c.s)?'red ':'')+(SUITCLASS[c.s]||'')+' '+extra+'" data-id="'+esc(c.id)+'"><span class="corner">'+c.r+'<br>'+c.s+'</span><span class="pip"><span class="rank-mark">'+c.r+'</span><span class="suit-mark">'+c.s+'</span></span><span class="corner br">'+c.r+'<br>'+c.s+'</span>'+art+'</div>';
}
function cardButton(c,{ok,selected,onClick}){
 const b=document.createElement('button');b.type='button';
 b.className='card '+(RED.includes(c.s)?'red ':'')+(SUITCLASS[c.s]||'')+(ok?' legal':'')+(selected?' selected':'');
 b.innerHTML=cardHTML(c).replace(/^<div[^>]*>|<\/div>$/g,'');b.dataset.id=c.id;b.disabled=!ok;
 b.setAttribute('aria-label',c.r+' '+c.s);b.setAttribute('aria-pressed',String(!!selected));b.onclick=onClick;return b;
}
// The board: one lane of 121 holes per player, in groups of five, with a front and a back peg.
function holeX(i){return 6+i*2.2+Math.floor(Math.max(0,i-1)/5)*1}
function boardSVG(n){
 let s='<svg class="crib-board-svg" viewBox="0 0 300 '+(n*14+4)+'" preserveAspectRatio="none" role="img" aria-label="'+esc(T('Cribbage board'))+'">';
 for(let p=0;p<n;p++){const y=9+p*14;
  s+='<rect x="1" y="'+(y-6)+'" width="298" height="12" rx="6" class="lane"/>';
  for(let i=1;i<=121;i++)s+='<circle cx="'+holeX(i).toFixed(1)+'" cy="'+y+'" r="'+(i%5===0?.75:.55)+'" class="hole'+(i===61||i===91?' mark':'')+'"/>';
  s+='<g class="peg back" data-peg="b'+p+'"><circle cx="0" cy="'+y+'" r="2" fill="'+COLORS[p]+'"/></g>';
  s+='<g class="peg front" data-peg="f'+p+'"><circle cx="0" cy="'+y+'" r="3" fill="'+COLORS[p]+'"/></g>';
 }
 return s+'</svg>';
}

function mount(root,opts={}){
 const C=E();if(!C)throw new Error('cribbage-engine.js is not loaded');
 const n=opts.players===3?3:2,level=opts.level||'normal';
 const names=(opts.names||['You','James','Michael']).slice(0,n),avatars=(opts.avatars||['🙂','🔥','❄️']).slice(0,n);
 let s,epoch=0,selected=new Set(),shownHand=0,seenEvent=0,bestHand=0,paused=false,ended=false,timer=null,destroyed=false;
 root.classList.add('cu-crib');
 root.innerHTML=
  '<div class="crib-top" data-region="opponents"></div>'+
  '<section class="crib-board" aria-label="'+esc(T('Scores'))+'"><div class="crib-scores"></div>'+boardSVG(n)+'</section>'+
  '<section class="crib-felt">'+
   '<div class="crib-side"><div class="crib-deck"><div class="crib-starter"></div><small class="crib-label">'+esc(T('Starter'))+'</small></div>'+
   '<div class="crib-cribpile"><div class="crib-cribcards"></div><small class="crib-label crib-owner"></small></div></div>'+
   '<div class="crib-play"><div class="crib-count" aria-live="polite"><small>'+esc(T('Count'))+'</small><b>0</b></div><div class="crib-seq"></div></div>'+
   '<div class="crib-toasts" aria-live="polite"></div>'+
  '</section>'+
  '<div class="crib-status status" aria-live="polite"></div>'+
  '<div class="crib-coach" hidden><img src="coach-max.png" alt="" width="36" height="36"><p aria-live="polite"></p></div>'+
  '<div class="crib-hand hand" role="group" aria-label="'+esc(T('Your hand'))+'"></div>'+
  '<div class="crib-actions actions"></div>'+
  '<div class="crib-sheet" hidden><div class="crib-sheet-card" role="dialog" aria-modal="true"></div></div>';
 const $=sel=>root.querySelector(sel);

 function start(seed){
  epoch++;clearTimeout(timer);ended=false;paused=false;selected.clear();
  s=C.create(n,seed??opts.seed);shownHand=0;seenEvent=0;bestHand=0;opts.onStart?.(s);render();
 }
 const V=()=>C.view(s,0);
 function toast(text,p){
  const box=$('.crib-toasts'),t=document.createElement('div');t.className='crib-toast';t.style.setProperty('--who',COLORS[p]);
  t.textContent=text;box.append(t);setTimeout(()=>t.remove(),1900);
 }
 function eventText(e){
  const kinds=e.items.map(k=>T(LABEL[k]||k));
  return (e.p===0?T('You'):names[e.p])+' · '+kinds.join(' + ')+' · +'+e.pts;
 }
 function renderBoard(v){
  root.querySelectorAll('.peg').forEach(g=>{
   const p=+g.dataset.peg.slice(1),front=g.dataset.peg[0]==='f',val=front?v.score[p]:v.prevScore[p];
   g.style.transform='translateX('+(val?holeX(val):2).toFixed(1)+'px)';g.style.opacity=!front&&!val?'0':'';
  });
  $('.crib-scores').innerHTML=v.score.map((x,p)=>'<div class="crib-score'+(p===v.dealer?' dealer':'')+'" style="--who:'+COLORS[p]+'"><i></i><span>'+esc(p===0?T('You'):names[p])+'</span><b>'+x+'</b>'+(p===v.dealer?'<em>'+esc(T('Dealer'))+'</em>':'')+'</div>').join('')+'<div class="crib-goal">'+esc(T('First to 121'))+'</div>';
 }
 function renderOpponents(v){
  $('.crib-top').innerHTML=names.map((nm,p)=>p===0?'':
   '<div class="crib-opp player'+(v.actor===p&&v.phase!=='end'?' current':'')+'" data-player="'+p+'"><span class="avatar">'+esc(avatars[p])+'</span><b data-user-text>'+esc(nm)+'</b>'+
   '<div class="backs">'+Array.from({length:v.counts[p]},()=>cardHTML(null,'mini')).join('')+'</div>'+
   '<small>'+(v.phase==='discard'?esc(v.discarded[p]?T('Ready'):T('Choosing…')):v.go[p]&&v.phase==='peg'?esc(T('Go')):esc(T(v.counts[p]+(v.counts[p]===1?' card':' cards'))))+'</small></div>').join('');
 }
 function renderFelt(v){
  $('.crib-starter').innerHTML=v.starter?cardHTML(v.starter,'reveal'):cardHTML(null);
  $('.crib-cribcards').innerHTML=v.cribCount?Array.from({length:Math.min(4,v.cribCount)},(_,i)=>cardHTML(null,'mini crib-c'+i)).join(''):'<div class="crib-empty"></div>';
  $('.crib-owner').textContent=v.dealer===0?T('Your crib'):T('Crib')+' · '+names[v.dealer];
  $('.crib-count b').textContent=v.phase==='peg'?v.count:'–';
  // Current count's cards, coloured by who played them.
  const who=id=>v.played.findIndex(list=>list.includes(id));
  $('.crib-seq').innerHTML=v.phase==='peg'||v.seq.length?v.seq.map((c,i)=>'<span class="crib-seq-card" style="--i:'+i+';--who:'+COLORS[Math.max(0,who(c.id))]+'">'+cardHTML(c,i===v.seq.length-1?'reveal':'')+'</span>').join(''):'';
 }
 function need(){return n===3?1:2}
 function renderHand(v){
  const hand=$('.crib-hand');hand.innerHTML='';
  const playable=new Set(v.legal.filter(a=>a.type==='play').map(a=>a.id));
  const cards=v.phase==='discard'||v.phase==='cut'||v.phase==='peg'?v.myHand:[];
  const sorted=cards.slice().sort((a,b)=>C.rank(a)-C.rank(b)||a.s.localeCompare(b.s));
  for(const c of sorted){
   let ok=false,sel=false;
   if(v.phase==='discard'&&!v.discarded[0]&&!paused){ok=true;sel=selected.has(c.id)}
   if(v.phase==='peg'&&v.actor===0&&!paused)ok=playable.has(c.id);
   hand.append(cardButton(c,{ok,selected:sel,onClick:()=>pick(c)}));
  }
  if(v.phase==='peg'&&!cards.length&&v.kept.length)hand.innerHTML='<div class="crib-kept"><small>'+esc(T('Your cards this hand'))+'</small>'+v.kept.map(id=>cardHTML(C.byId(id),'mini-face')).join('')+'</div>';
 }
 function renderActions(v){
  const bar=$('.crib-actions');bar.innerHTML='';
  const add=(text,fn,primary,disabled)=>{const b=document.createElement('button');b.type='button';b.textContent=text;if(primary)b.className='primary';b.disabled=!!disabled;b.onclick=fn;bar.append(b);return b};
  if(paused||ended)return;
  if(v.phase==='discard'&&!v.discarded[0]){
   const k=need();
   add(v.dealer===0?(k===1?T('Send 1 card to your crib'):T('Send 2 cards to your crib')):(k===1?T('Send 1 card to the crib'):T('Send 2 cards to the crib')),()=>{
    if(selected.size!==k)return;act({type:'discard',ids:[...selected]});selected.clear();
   },true,selected.size!==k);
  }
  if(v.phase==='cut'&&v.actor===0)add(T('Cut the deck'),()=>act({type:'cut'}),true);
  if(v.phase==='peg'&&v.actor===0&&v.legal[0]?.type==='go')add(T('Go'),()=>act({type:'go'}),true);
  const rules=add(T('Rules'),()=>showRules());rules.classList.add('crib-rules-btn');
 }
 function status(v){
  if(v.phase==='end')return v.winners[0]===0?T('You win!'):T('Winner: '+names[v.winners[0]]);
  if(paused)return T('The show');
  if(v.phase==='discard'){
   if(!v.discarded[0])return v.dealer===0?(need()===1?T('Choose 1 card for your crib'):T('Choose 2 cards for your crib')):(need()===1?T('Choose 1 card for the crib'):T('Choose 2 cards for the crib'));
   return T('Waiting for the others…');
  }
  if(v.phase==='cut')return v.actor===0?T('Cut the deck to turn up the starter'):T(names[v.actor]+' cuts the deck');
  if(v.phase==='peg'){
   if(v.actor===0)return v.legal[0]?.type==='go'?T('No card fits under 31 — say Go'):T('Your turn — play a card');
   return T(names[v.actor]+' is playing…');
  }
  return '';
 }
 const cardName=c=>c.r+c.s;
 // Tutorial: Coach Max explains each step and suggests a good move (opts.tutorial only; never in online or ranked play).
 let hintIds=new Set();
 function coachTip(v){
  hintIds=new Set();
  if(!opts.tutorial||paused||v.phase==='end')return '';
  if(v.phase==='discard'&&!v.discarded[0]){
   const best=C.discardScores(s,0).sort((a,b)=>b.value-a.value)[0];best.ids.forEach(id=>hintIds.add(id));
   const intro=v.dealer===0?T('You deal, so the crib is yours: good cards there score for you.'):T('The other player deals, so the crib scores for them: avoid giving away fives and pairs.');
   const ids=best.ids.map(id=>cardName(C.byId(id)));
   return intro+' '+(ids.length===2?T('Try sending '+ids[0]+' and '+ids[1]+' to the crib.'):T('Try sending '+ids[0]+' to the crib.'));
  }
  if(v.phase==='cut'&&v.actor===0)return T('The starter card counts in every hand and in the crib. A jack turned up scores 2 for the dealer.');
  if(v.phase==='peg'&&v.actor===0){
   if(v.legal[0]?.type==='go')return T('Every card in your hand would take the count past 31, so say Go. The other player keeps playing, and the last to play scores 1.');
   let best=null,pts=0;
   for(const a of v.legal){const c=v.myHand.find(k=>k.id===a.id),items=C.pegPoints(v.seq.concat([c]),v.count+C.pips(c)),p=items.reduce((t,x)=>t+x.pts,0);if(p>pts){pts=p;best=c}}
   if(best){hintIds.add(best.id);return T('Play '+cardName(best)+': it scores '+pts+'.')}
   if(v.count===0)return T('Lead a card below 5: the next player cannot make 15 with one card.');
   return T('Try not to leave the count at 5 or 21: a 10, jack, queen or king would make 15 or 31.');
  }
  return '';
 }
 function render(){
  if(destroyed)return;const v=V();
  renderOpponents(v);renderBoard(v);renderFelt(v);renderHand(v);renderActions(v);
  $('.crib-status').textContent=status(v);
  const tip=coachTip(v),coach=$('.crib-coach');coach.hidden=!tip;coach.querySelector('p').textContent=tip;
  root.querySelectorAll('.crib-hand .card').forEach(b=>b.classList.toggle('hint',hintIds.has(b.dataset.id)));
  // A finished hand: show the counting before the next deal.
  if(v.lastShow&&v.lastShow.hand>shownHand&&!paused){shownHand=v.lastShow.hand;openShow(v.lastShow,v,v.phase==='end');return}
  if(v.phase==='end'&&!ended){ended=true;finish(v);return}
  schedule(v);
 }
 function act(a,p=0){
  if(!C.apply(s,p,a))return false;
  opts.onAction?.(C.view(s,p),a,p);
  // Toast every scoring event since the last action (the show is listed in its own sheet).
  for(const e of s.events)if(e.n>seenEvent){seenEvent=e.n;if(e.why!=='hand'&&e.why!=='crib')toast(eventText(e),e.p)}
  if(a.type==='go'&&p!==0)toast(names[p]+' · '+T('Go'),p);
  render();return true;
 }
 function pick(c){
  const v=V();
  if(v.phase==='discard'){if(selected.has(c.id))selected.delete(c.id);else{if(selected.size>=need())selected.delete([...selected][0]);selected.add(c.id)}render();return}
  if(v.phase==='peg'&&v.actor===0)act({type:'play',id:c.id});
 }
 function schedule(v){
  clearTimeout(timer);if(paused||ended||s.phase==='end')return;
  let p=-1;
  if(s.phase==='discard'){p=s.discarded.findIndex((d,i)=>!d&&i!==0)}
  else if(s.actor!==0)p=s.actor;
  if(p<0)return;
  const e=epoch,ms=s.phase==='discard'?450:s.phase==='cut'?700:850+Math.random()*350;
  timer=setTimeout(()=>{if(e!==epoch||paused||destroyed)return;const a=C.botAction(s,p,level);if(a)act(a,p)},ms);
 }
 function openShow(show,v,isFinal){
  paused=true;clearTimeout(timer);
  for(const x of show.shows)if(x.p===0&&x.kind==='hand')bestHand=Math.max(bestHand,x.total);
  const box=$('.crib-sheet-card'),starter=C.byId(show.starter);
  const who=p=>p===0?T('You'):names[p];
  let html='<h2>'+esc(T('The show'))+'</h2><div class="crib-show-starter"><small>'+esc(T('Starter'))+'</small>'+cardHTML(starter,'mini-face')+'</div>';
  for(const x of show.shows){
   const title=x.kind==='crib'?(x.p===0?T('Your crib'):T('Crib')+' · '+names[x.p]):(x.p===0?T('Your hand'):who(x.p));
   html+='<section class="crib-show" style="--who:'+COLORS[x.p]+'"><header><b data-user-text>'+esc(title)+'</b><strong>'+x.total+'</strong></header>'+
    '<div class="crib-show-cards">'+x.cards.map(id=>cardHTML(C.byId(id),'mini-face')).join('')+'</div>'+
    (x.items.length?'<ul>'+x.items.map(it=>'<li><span>'+esc(it.kind==='run'?T('Run of '+it.cards.length):T(LABEL[it.kind]||it.kind))+'</span><span class="crib-show-ids">'+it.cards.map(id=>esc(id.slice(1)+id[0])).join(' ')+'</span><b>+'+it.pts+'</b></li>').join('')+'</ul>':'<p>'+esc(T('Nineteen — no points'))+'</p>')+
   '</section>';
  }
  if(opts.tutorial)html+='<div class="crib-coach"><img src="coach-max.png" alt="" width="36" height="36"><p>'+esc(T('Each hand is counted with the starter: 2 for every fifteen, 2 for each pair, 1 per card in a run, plus flushes and the jack of the starter’s suit.'))+'</p></div>';
  html+='<div class="actions"><button type="button" class="primary crib-continue">'+esc(isFinal?T('See result'):T('Next hand'))+'</button></div>';
  box.innerHTML=html;$('.crib-sheet').hidden=false;
  const go=box.querySelector('.crib-continue');go.focus();
  go.onclick=()=>{$('.crib-sheet').hidden=true;paused=false;if(isFinal){finish(V())}else render()};
 }
 function finish(v){
  clearTimeout(timer);ended=true;
  const won=v.winners[0]===0,res={game:'cribbage',won,draw:false,winners:v.winners,score:v.score.slice(),skunk:v.skunk,players:n,level,tutorial:!!opts.tutorial,
   bestHand};
  opts.onEnd?.(res);
  if(opts.hostEnd)return;
  const box=$('.crib-sheet-card');
  const skunk=v.skunk==='double'?T('Double skunk!'):v.skunk==='single'?T('Skunk!'):'';
  box.innerHTML='<h2>'+esc(won?T('You win!'):T('Winner: '+names[v.winners[0]]))+'</h2>'+(skunk?'<p class="crib-skunk">'+esc(skunk)+'</p>':'')+
   '<div class="crib-final">'+v.score.map((x,p)=>'<div style="--who:'+COLORS[p]+'"><span data-user-text>'+esc(p===0?T('You'):names[p])+'</span><b>'+x+'</b></div>').join('')+'</div>'+
   '<div class="actions"><button type="button" class="primary crib-again">'+esc(T('Play again'))+'</button><button type="button" class="crib-exit">'+esc(T('All games'))+'</button></div>';
  $('.crib-sheet').hidden=false;
  box.querySelector('.crib-again').onclick=()=>{$('.crib-sheet').hidden=true;start()};
  box.querySelector('.crib-exit').onclick=()=>{$('.crib-sheet').hidden=true;opts.onExit?.()};
 }
 function showRules(){
  if(opts.onRules)return opts.onRules();
  const box=$('.crib-sheet-card'),was=paused;paused=true;clearTimeout(timer);
  box.innerHTML='<h2>'+esc(T('Cribbage rules'))+'</h2>'+C.rules.text.map(p=>'<p>'+esc(T(p))+'</p>').join('')+'<div class="actions"><button type="button" class="primary crib-close">'+esc(T('Close'))+'</button></div>';
  $('.crib-sheet').hidden=false;box.querySelector('.crib-close').onclick=()=>{$('.crib-sheet').hidden=true;paused=was;render()};
 }
 start(opts.seed);
 return {destroy(){destroyed=true;epoch++;clearTimeout(timer);root.innerHTML='';root.classList.remove('cu-crib')},restart:()=>start(),view:V,state:()=>s};
}
window.CUCribbageTable={mount};
})();
