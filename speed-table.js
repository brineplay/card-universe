/* Card Universe — Speed table (7.2 plug-in game). Real time, phone-first.
   CUSpeedTable.mount(el, opts) draws a match against one bot into el and runs the bot's clock.
   opts: {level:'casual'|'normal'|'strong'|'expert', seed, names:[], avatars:[], onEnd(result), onExit(), onAction(view, action, seat)}.
   Returns {destroy(), restart(), view()}. Needs speed-engine.js (window.CUSpeed). */
(function(){'use strict';
const E=()=>window.CUSpeed;
const T=s=>window.CardLocales?.t?CardLocales.t(s):s;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const RED='♥♦',SUITCLASS={'♠':'suit-spade','♣':'suit-club','♥':'suit-heart','♦':'suit-diamond'};
const now=()=>(typeof performance!=='undefined'?performance.now():Date.now());

function cardHTML(c,extra=''){
 if(!c)return '<div class="card back '+extra+'"><b>♠</b>'+(window.CUCosmetics?.back?.()||'')+'</div>';
 const art=window.CUCosmetics?.hand?.(c)||'';
 return '<div class="card '+(RED.includes(c.s)?'red ':'')+(SUITCLASS[c.s]||'')+' '+extra+'" data-id="'+esc(c.id)+'"><span class="corner">'+c.r+'<br>'+c.s+'</span><span class="pip"><span class="rank-mark">'+c.r+'</span><span class="suit-mark">'+c.s+'</span></span><span class="corner br">'+c.r+'<br>'+c.s+'</span>'+art+'</div>';
}

function mount(root,opts={}){
 const S=E();if(!S)throw new Error('speed-engine.js is not loaded');
 const level=opts.level||'normal',names=(opts.names||['You','James']).slice(0,2),avatars=(opts.avatars||['🙂','🔥']).slice(0,2);
 let s,epoch=0,botTimer=null,flipTimer=null,countTimer=null,selected=null,live=false,ended=false,destroyed=false,startedAt=0,stuckSince=0,misses=0;
 root.classList.add('cu-speed');
 root.innerHTML=
  '<div class="speed-opp player" data-player="1"><span class="avatar">'+esc(avatars[1])+'</span><div class="speed-who"><b data-user-text>'+esc(names[1])+'</b><small class="speed-left1"></small></div><div class="speed-opp-hand backs"></div></div>'+
  '<section class="speed-felt" aria-label="'+esc(T('Table'))+'">'+
   '<div class="speed-side" data-side="0"><div class="speed-side-stack"></div><small></small></div>'+
   '<button type="button" class="speed-pile" data-pile="0" aria-label="'+esc(T('Left pile'))+'"></button>'+
   '<button type="button" class="speed-pile" data-pile="1" aria-label="'+esc(T('Right pile'))+'"></button>'+
   '<div class="speed-side" data-side="1"><div class="speed-side-stack"></div><small></small></div>'+
   '<div class="speed-banner" aria-live="assertive" hidden></div>'+
  '</section>'+
  '<div class="speed-status status" aria-live="polite"></div>'+
  '<div class="speed-coach" hidden><img src="coach-max.png" alt="" width="36" height="36"><p aria-live="polite"></p></div>'+
  '<div class="speed-me"><div class="speed-hand hand" role="group" aria-label="'+esc(T('Your hand'))+'"></div>'+
  '<div class="speed-mystock"><div class="speed-stock-stack"></div><small class="speed-left0"></small></div></div>'+
  '<div class="speed-actions actions"><button type="button" class="speed-rules">'+esc(T('Rules'))+'</button></div>'+
  '<div class="speed-sheet" hidden><div class="speed-sheet-card" role="dialog" aria-modal="true"></div></div>';
 const $=sel=>root.querySelector(sel);
 root.querySelectorAll('.speed-pile').forEach(b=>b.onclick=()=>tapPile(+b.dataset.pile));
 $('.speed-rules').onclick=()=>showRules();

 function stopTimers(){clearTimeout(botTimer);clearTimeout(flipTimer);clearInterval(countTimer);clearTimeout(tipTimer)}
 function start(seed){
  epoch++;stopTimers();ended=false;live=false;selected=null;misses=0;
  s=S.create(2,seed??opts.seed);opts.onStart?.(s);render();countdown();
 }
 function countdown(){
  // "3, 2, 1, Speed!" — the first two center cards are face down until the race starts.
  const e=epoch,banner=$('.speed-banner');let k=3;banner.hidden=false;banner.textContent=String(k);root.classList.add('speed-waiting');
  countTimer=setInterval(()=>{if(e!==epoch)return clearInterval(countTimer);k--;
   if(k>0){banner.textContent=String(k);return}
   clearInterval(countTimer);banner.textContent=T('Speed!');root.classList.remove('speed-waiting');live=true;startedAt=lastMoveAt=now();
   setTimeout(()=>{if(e===epoch&&!s.stuck)banner.hidden=true},600);render();botLoop();
  },700);
 }
 const V=()=>S.view(s,0);
 // Tutorial: Coach Max explains the race, and points at a playable card when the player waits (opts.tutorial only).
 let lastMoveAt=0,tipTimer=null,hintId='';
 function coachTip(v){
  hintId='';
  if(!opts.tutorial||v.phase==='end')return '';
  if(!live)return T('Watch the two center cards. When they turn over, play any card one rank higher or lower. Suits do not matter.');
  if(v.stuck)return T('Nobody can play, so both players turn a new card from the side piles.');
  if(now()-lastMoveAt>3500){for(const c of v.hand)for(let i=0;i<2;i++)if(S.fits(c,v.tops[i])){hintId=c.id;return T('Your '+c.r+c.s+' fits on the '+v.tops[i].r+v.tops[i].s+'.')}}
  return T('Be quick: the bot plays too. After each card your hand fills back up to 5 from your pile.');
 }
 function render(){
  if(destroyed)return;const v=V();
  $('.speed-opp-hand').innerHTML=Array.from({length:v.oppHand},()=>cardHTML(null,'mini')).join('');
  $('.speed-left1').textContent=T(v.left[1]+(v.left[1]===1?' card left':' cards left'));
  $('.speed-left0').textContent=T(v.left[0]+(v.left[0]===1?' card left':' cards left'));
  $('.speed-stock-stack').innerHTML=v.stock?cardHTML(null,'stack'):'<div class="speed-empty"></div>';
  root.querySelectorAll('.speed-side').forEach(el=>{const i=+el.dataset.side,k=v.side[i];el.querySelector('.speed-side-stack').innerHTML=k?cardHTML(null,'stack'):'<div class="speed-empty"></div>';el.querySelector('small').textContent=k});
  root.querySelectorAll('.speed-pile').forEach(el=>{
   const i=+el.dataset.pile,top=v.tops[i],fits=selected&&top&&S.fits(selected,top);
   el.innerHTML=root.classList.contains('speed-waiting')?cardHTML(null):(top?cardHTML(top,v.lastPile===i?'reveal':''):'<div class="speed-empty"></div>');
   el.classList.toggle('target',!!fits);el.disabled=!fits;
   el.setAttribute('aria-label',(i?T('Right pile'):T('Left pile'))+(top?': '+top.r+' '+top.s:''));
  });
  const hand=$('.speed-hand');hand.innerHTML='';
  for(const c of v.hand){
   const ok=live&&!v.stuck&&v.tops.some(t=>S.fits(c,t));
   const b=document.createElement('button');b.type='button';
   b.className='card '+(RED.includes(c.s)?'red ':'')+(SUITCLASS[c.s]||'')+(ok?' legal':'')+(selected&&selected.id===c.id?' selected':'');
   b.innerHTML=cardHTML(c).replace(/^<div[^>]*>|<\/div>$/g,'');b.dataset.id=c.id;b.setAttribute('aria-label',c.r+' '+c.s);
   b.setAttribute('aria-disabled',String(!ok));b.onclick=()=>tapCard(c,b);hand.append(b);
  }
  for(let i=v.hand.length;i<5;i++)hand.insertAdjacentHTML('beforeend','<div class="speed-slot"></div>');
  $('.speed-status').textContent=status(v);
  const tip=coachTip(v),coach=$('.speed-coach');coach.hidden=!tip;coach.querySelector('p').textContent=tip;
  if(hintId){const b=$('.speed-hand [data-id="'+CSS.escape(hintId)+'"]');if(b)b.classList.add('hint')}
  if(opts.tutorial&&live&&v.phase==='play'){clearTimeout(tipTimer);tipTimer=setTimeout(()=>{if(!destroyed&&live)render()},3600)}
  if(v.phase==='end'&&!ended)finish(v);
 }
 function status(v){
  if(v.phase==='end')return v.winners.length?(v.winners[0]===0?T('You win!'):T('Winner: '+names[1])):T('It’s a draw');
  if(!live)return T('Get ready…');
  if(v.stuck)return T('Nobody can play — turning new cards');
  if(selected)return T('Tap a pile to play your card');
  return T('Play any card one higher or lower — ace and king connect');
 }
 function play(c,pile){
  const a={type:'play',id:c.id,pile};
  if(!S.apply(s,0,a)){miss();return false}
  selected=null;lastMoveAt=now();opts.onAction?.(S.view(s,0),a,0);afterMove();return true;
 }
 function miss(card){misses++;const b=card&&$('.speed-hand [data-id="'+CSS.escape(card.id)+'"]');if(b){b.classList.remove('shake');void b.offsetWidth;b.classList.add('shake')}}
 function tapCard(c,btn){
  if(!live||s.phase!=='play'||s.stuck)return;
  const v=V(),fits=[0,1].filter(i=>S.fits(c,v.tops[i]));
  if(!fits.length){selected=null;miss(c);render();return}
  if(fits.length===1||(selected&&selected.id===c.id)){play(c,fits[0]);return}
  selected=c;render();
 }
 function tapPile(i){if(!selected||!live)return;const c=selected;if(!S.fits(c,V().tops[i])){miss(c);return}play(c,i)}
 function afterMove(){
  render();if(s.phase!=='play')return;
  if(s.stuck)scheduleFlip();
 }
 function scheduleFlip(){
  // Neither player can move: both turn over a side card after a short pause, like players nodding "flip".
  clearTimeout(flipTimer);const e=epoch,banner=$('.speed-banner');banner.hidden=false;banner.textContent=T('No moves — flip!');
  flipTimer=setTimeout(()=>{if(e!==epoch||destroyed||s.phase!=='play'||!s.stuck)return;
   S.apply(s,0,{type:'flip'});S.apply(s,1,{type:'flip'});banner.hidden=true;selected=null;render();
   if(s.stuck)scheduleFlip();else botLoop();
  },1100);
 }
 function botLoop(){
  clearTimeout(botTimer);if(!live||ended||s.phase!=='play')return;const e=epoch;
  botTimer=setTimeout(()=>{if(e!==epoch||destroyed||s.phase!=='play')return;
   if(!s.stuck){const a=S.botAction(s,1,level);if(a&&a.type==='play'&&S.apply(s,1,a)){
    // A card the player had selected may no longer fit after the bot's move.
    if(selected&&!s.h[0].some(c=>c.id===selected.id))selected=null;
    if(selected&&!V().tops.some(t=>S.fits(selected,t)))selected=null;
    opts.onAction?.(S.view(s,1),a,1);afterMove()}}
   botLoop();
  },S.botDelay(s,level)*(opts.tutorial?2:1));
 }
 function finish(v){
  ended=true;live=false;stopTimers();$('.speed-banner').hidden=true;
  const won=v.winners[0]===0,secs=Math.round((now()-startedAt)/1000);
  const res={game:'speed',won,draw:!v.winners.length,winners:v.winners,seconds:secs,left:v.left.slice(),plays:v.plays.slice(),level,misses,tutorial:!!opts.tutorial};
  opts.onEnd?.(res);if(opts.hostEnd)return;
  const box=$('.speed-sheet-card');
  box.innerHTML='<h2>'+esc(res.draw?T('It’s a draw'):won?T('You win!'):T('Winner: '+names[1]))+'</h2>'+
   '<div class="speed-final"><div><span>'+esc(T('Time'))+'</span><b>'+Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0')+'</b></div>'+
   '<div><span>'+esc(T('Cards played'))+'</span><b>'+v.plays[0]+'</b></div>'+
   '<div><span data-user-text>'+esc(names[1])+'</span><b>'+v.left[1]+'</b><small>'+esc(T('Cards left'))+'</small></div></div>'+
   '<div class="actions"><button type="button" class="primary speed-again">'+esc(T('Play again'))+'</button><button type="button" class="speed-exit">'+esc(T('All games'))+'</button></div>';
  $('.speed-sheet').hidden=false;
  box.querySelector('.speed-again').onclick=()=>{$('.speed-sheet').hidden=true;start()};
  box.querySelector('.speed-exit').onclick=()=>{$('.speed-sheet').hidden=true;opts.onExit?.()};
 }
 function showRules(){
  if(opts.onRules)return opts.onRules();
  // Rules pause the race: the bot's clock stops while the sheet is open.
  const was=live;live=false;clearTimeout(botTimer);
  const box=$('.speed-sheet-card');
  box.innerHTML='<h2>'+esc(T('Speed rules'))+'</h2>'+S.rules.text.map(p=>'<p>'+esc(T(p))+'</p>').join('')+'<div class="actions"><button type="button" class="primary speed-close">'+esc(T('Close'))+'</button></div>';
  $('.speed-sheet').hidden=false;
  box.querySelector('.speed-close').onclick=()=>{$('.speed-sheet').hidden=true;if(was&&!ended){live=true;botLoop()}render()};
 }
 start(opts.seed);
 return {destroy(){destroyed=true;epoch++;stopTimers();root.innerHTML='';root.classList.remove('cu-speed','speed-waiting')},restart:()=>start(),view:V,state:()=>s};
}
window.CUSpeedTable={mount};
})();
