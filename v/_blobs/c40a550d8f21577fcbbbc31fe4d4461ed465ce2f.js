// Card Universe 6.8: first-time app tour on the home page.
// Shows once per player: it is remembered on this device (a key that signing in
// or out never clears) and in the save, so it follows the account to other
// devices. Menu > App tour opens it again (index.html?tour=1).
(()=>{'use strict';
const doc=document,html=doc.documentElement,$=s=>doc.querySelector(s);
const KEY='cu-app-tour-v1';
const E=()=>window.CUEconomy;
const ru=()=>(window.CardLocales?.get?.()||html.lang||'en')==='ru';
const T=(en,r)=>ru()?r:(window.CardLocales?CardLocales.t(en):en);
const deviceSeen=()=>{try{return !!localStorage.getItem(KEY)}catch(e){return false}};
const accountSeen=()=>{try{return !!E()?.tourDone?.()}catch(e){return false}};
function remember(){try{localStorage.setItem(KEY,JSON.stringify({v:1,done:new Date().toISOString()}))}catch(e){}try{E()?.markTour?.()}catch(e){}}
// Keep the two copies in step.
function syncSeen(){const d=deviceSeen(),a=accountSeen();if(d&&!a)try{E()?.markTour?.()}catch(e){}if(a&&!d)try{localStorage.setItem(KEY,JSON.stringify({v:1,done:new Date().toISOString(),from:'account'}))}catch(e){}}

const STEPS=[
 {title:['Welcome to Card Universe!','Добро пожаловать в Card Universe!'],text:['Card games, UNO, poker and online play, all in one app. Take a one-minute tour?','Карточные игры, UNO, покер и игра онлайн в одном приложении. Пройти короткую экскурсию?'],welcome:true},
 {sel:'#cuQuick',title:['Shortcuts','Быстрый доступ'],text:['Today’s puzzles, the season pass, clubs, Coach Max and the shop are one tap away at the top of Home.','Головоломки дня, сезонный пропуск, клубы, тренер Макс и магазин — в одно касание вверху главной.']},
 {sel:'.cu-launch',title:['Play anything','Играйте во что угодно'],text:['Every game is here: 18 card games, 11 UNO editions, Poker, Solitaire and lessons with Coach Max. You play against friendly bots.','Здесь все игры: 18 карточных игр, 11 версий UNO, покер, косынка и уроки с Максом. Вы играете против ботов.']},
 {sel:'#cuBottomNav [data-tab=play]',title:['The Play tab','Вкладка «Играть»'],text:['Play always brings you back to the games. On every game page, the bar at the top jumps between card games, UNO, poker, solitaire, friends and lessons. Tap a game and its setup slides up: pick opponents and press Start.','«Играть» всегда возвращает к играм. На страницах игр полоска сверху переключает карты, UNO, покер, косынку, игру с друзьями и уроки. Нажмите на игру, и снизу появятся настройки: выберите соперников и нажмите «Старт».']},
 {sel:'.cu-hero-button',title:['Play with friends','Играйте с друзьями'],text:['Make a party room and share its code, or pass one phone around the table.','Создайте комнату и поделитесь кодом или играйте по очереди на одном телефоне.']},
 {sel:'#cuBottomNav [data-tab=arena]',title:['Arena: play real people','Арена: игра с людьми'],text:['Ranked matches with monthly seasons and rewards, private tables for friends, weekend tournaments with coin prizes, chat and messages. Needs a free account.','Рейтинговые матчи с сезонами и наградами, свои столы для друзей, турниры выходных с призами, чат и сообщения. Нужен бесплатный аккаунт.']},
 {sel:'#cuDaily',title:['Daily reward','Ежедневная награда'],text:['Free coins every day. Come back days in a row and the reward grows, up to 400 coins on day 7.','Бесплатные монеты каждый день. Заходите несколько дней подряд, и награда растёт до 400 монет на 7-й день.']},
 {sel:'#cuBottomNav [data-tab=quests]',title:['Quests','Задания'],text:['Daily, weekly and endless quests pay coins for playing. A red number here means a reward is ready to claim.','Ежедневные, недельные и бесконечные задания приносят монеты за игру. Красное число здесь значит, что награду можно забрать.']},
 {sel:'.cu-wallet-pill',title:['Your coins','Ваши монеты'],text:['Earn coins by playing, finishing quests and claiming daily rewards. Tap here to open the Shop.','Монеты дают за игры, задания и ежедневные награды. Нажмите сюда, чтобы открыть магазин.']},
 {sel:'.cu-home-club',title:['Your club','Ваш клуб'],text:['Spend coins in the Shop on card designs, tables and UI styles, build your avatar, and see everything you own in Inventory.','Тратьте монеты в магазине на колоды, столы и стили, создайте аватар и смотрите свои вещи в коллекции.']},
 {sel:'#cuBottomNav [data-tab=menu]',title:['Menu: everything in one place','Меню: всё в одном месте'],text:['Every page is in the Menu: all games, the season pass, clubs, Coach Max, your profile, the shop, settings and language. Sign in under Account to keep your progress in the cloud.','В меню есть всё: все игры, сезонный пропуск, клубы, тренер Макс, профиль, магазин, настройки и язык. Войдите в аккаунт, чтобы прогресс сохранялся в облаке.']},
 {title:['You’re all set!','Всё готово!'],text:['Have fun! You can see this tour again any time in Menu › App tour.','Удачной игры! Экскурсию можно открыть снова: Меню › Экскурсия.'],last:true}
];

let root,hole,card,steps=[],i=0,open=false,lastFocus=null;
const target=st=>{if(!st.sel)return null;const e=$(st.sel);if(!e||e.hidden||e.closest('[hidden]'))return null;const r=e.getBoundingClientRect();return r.width&&r.height?e:null};
function build(){
 root=doc.createElement('div');root.className='cu-tour';root.dataset.noTranslate='';
 hole=doc.createElement('div');hole.className='cu-tour-hole';
 card=doc.createElement('div');card.className='cu-tour-card';card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-labelledby','cuTourTitle');card.tabIndex=-1;
 root.append(hole,card);doc.body.append(root);
 root.addEventListener('click',e=>{if(e.target===root||e.target===hole)e.preventDefault()});
}
function place(){
 if(!open)return;const st=steps[i],el=target(st);
 if(!el){root.classList.add('cu-tour-center');hole.style.cssText='';return}
 root.classList.remove('cu-tour-center');
 const r=el.getBoundingClientRect(),pad=6,vw=innerWidth,vh=innerHeight;
 const x=Math.max(4,r.left-pad),y=Math.max(4,r.top-pad),w=Math.min(vw-8,r.width+pad*2),h=Math.min(vh-8,r.height+pad*2);
 hole.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-radius:${Math.min(20,h/2)}px`;
 const ch=card.offsetHeight||200,cw=card.offsetWidth||320,gap=12;
 let top=y+h+gap>vh-ch-8?y-ch-gap:y+h+gap;top=Math.max(8,Math.min(vh-ch-8,top));
 let left=Math.max(8,Math.min(vw-cw-8,x+w/2-cw/2));
 card.style.top=top+'px';card.style.left=left+'px';
}
function show(n){
 i=Math.max(0,Math.min(steps.length-1,n));const st=steps[i],el=target(st);
 const count=steps.length-2,num=st.welcome||st.last?'':`<span class="cu-tour-count">${i} / ${count}</span>`;
 card.innerHTML=`<div class="cu-tour-top">${num}${st.last?'':`<button type="button" class="cu-tour-skip">${T(st.welcome?'Not now':'Skip tour','Пропустить')}</button>`}</div><h2 id="cuTourTitle">${T(...st.title)}</h2><p>${T(...st.text)}</p><div class="cu-tour-dots" aria-hidden="true">${steps.map((_,k)=>`<i class="${k===i?'on':''}"></i>`).join('')}</div><div class="cu-tour-actions">${i>0&&!st.last?`<button type="button" class="cu-tour-back">${T('Back','Назад')}</button>`:''}<button type="button" class="cu-tour-next">${st.welcome?T('Start the tour','Начать'):st.last?T('Start playing','Играть'):T('Next','Далее')}</button></div>`;
 card.querySelector('.cu-tour-skip')?.addEventListener('click',()=>finish(true));
 card.querySelector('.cu-tour-back')?.addEventListener('click',()=>show(i-1));
 card.querySelector('.cu-tour-next').addEventListener('click',()=>st.last?finish(false):show(i+1));
 card.style.top=card.style.left='';
 // Scroll the page only: scrollIntoView would also scroll boxes with overflow:hidden
 // (like the home banner) and leave their content shifted out of view.
 if(el&&getComputedStyle(el).position!=='fixed'&&!el.closest('#cuBottomNav')){const r=el.getBoundingClientRect();scrollTo({top:Math.max(0,scrollY+r.top-(innerHeight-r.height)/2),behavior:'auto'})}
 place();requestAnimationFrame(place);setTimeout(place,120);
 card.focus({preventScroll:true});
}
function start(){
 if(open)return;
 steps=STEPS.filter(st=>!st.sel||target(st));
 if(!root)build();open=true;lastFocus=doc.activeElement;html.classList.add('cu-tour-open');root.hidden=false;
 show(0);
 addEventListener('resize',place);addEventListener('scroll',place,true);doc.addEventListener('keydown',keys,true);
}
function finish(){remember();close()}
function close(){if(!open)return;open=false;html.classList.remove('cu-tour-open');root.hidden=true;removeEventListener('resize',place);removeEventListener('scroll',place,true);doc.removeEventListener('keydown',keys,true);scrollTo({top:0});lastFocus?.focus?.({preventScroll:true})}
function keys(e){if(!open)return;if(e.key==='Escape'){e.preventDefault();finish()}else if(e.key==='ArrowRight'&&!steps[i].last){e.preventDefault();show(i+1)}else if(e.key==='ArrowLeft'&&i>0){e.preventDefault();show(i-1)}else if(e.key==='Tab'){const f=[...card.querySelectorAll('button')];if(!f.length)return;const a=f[0],b=f.at(-1);if(e.shiftKey&&doc.activeElement===a){e.preventDefault();b.focus()}else if(!e.shiftKey&&doc.activeElement===b){e.preventDefault();a.focus()}}}

// Open from Settings with ?tour=1, otherwise the first time on this device and account.
function boot(){
 const page=location.pathname.split('/').pop()||'index.html';if(page!=='index.html')return;
 const q=new URLSearchParams(location.search),forced=q.get('tour')==='1';
 if(forced){q.delete('tour');history.replaceState(null,'',location.pathname+(q.toString()?'?'+q:'')+location.hash)}
 syncSeen();
 if(!forced&&(deviceSeen()||accountSeen()))return;
 // Give a signed-in account a moment to bring its save (and its "seen" mark) first.
 setTimeout(()=>{syncSeen();if(forced||!(deviceSeen()||accountSeen()))start()},forced?250:1200);
 addEventListener('cu-cloud-applied',()=>{syncSeen();if(open&&!forced&&i===0&&accountSeen())close()});
}
window.CUTour={start,seen:()=>deviceSeen()||accountSeen()};
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',boot);else boot();
})();
