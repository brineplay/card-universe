// Card Universe 6.8: easier navigation on phones.
//  - A "Play" switcher at the top of every game page (card games, UNO, poker,
//    solitaire, play with friends, lessons), so any game is one tap away.
//  - On phones, choosing a game opens its match setup as a sheet from the
//    bottom instead of scrolling down to the setup under the game list.
//  - Arena sections as an icon grid that fits on one screen.
(()=>{'use strict';
const doc=document,html=doc.documentElement,$=id=>doc.getElementById(id);
const page=location.pathname.split('/').pop()||'index.html',query=new URLSearchParams(location.search),solo=query.get('solo')==='1';
const ru=()=>(window.CardLocales?.get?.()||html.lang||'en')==='ru';
const T=(en,r)=>ru()?r:(window.CardLocales?CardLocales.t(en):en);
html.classList.add('cu-ux');
const visible=e=>!!e&&!e.hidden&&e.style.display!=='none'&&!e.closest('[hidden]');

// ---- Play switcher -------------------------------------------------------
const PLAY=[['library.html','♠','Card games','Карты'],['uno.html','🌈','UNO','UNO'],['poker.html','♦','Poker','Покер'],['solitaire.html','♣','Solitaire','Косынка'],['party.html','👥','With friends','С друзьями'],['puzzles.html','🧩','Puzzles','Головоломки'],['tutorial.html','🎓','Learn','Обучение']];
const unoGames=new Set(['classic','mercy','flip','wild','attack','flex','go','junior','party','teams','chaos']);
function activePlay(){if(page==='party.html'&&solo)return unoGames.has(query.get('game'))?'uno.html':'library.html';return page}
let switcher=null;
function buildSwitcher(){
 if(!['library.html','uno.html','poker.html','party.html','tutorial.html','puzzles.html'].includes(page))return;
 const main=doc.querySelector('main');if(!main)return;
 switcher=doc.createElement('nav');switcher.className='cu-play-switch';switcher.dataset.noTranslate='';switcher.setAttribute('aria-label','Games');
 for(const [href,icon,en,r] of PLAY){const a=doc.createElement('a');a.href=href;a.dataset.href=href;a.innerHTML=`<span class="cu-ps-icon" aria-hidden="true">${icon}</span><span class="cu-ps-label"></span>`;a.querySelector('.cu-ps-label').textContent=en;a.dataset.en=en;a.dataset.ru=r;if(href===activePlay())a.setAttribute('aria-current','page');switcher.append(a)}
 const head=main.querySelector(':scope>header');if(head)head.after(switcher);else main.prepend(switcher);
 const cur=switcher.querySelector('[aria-current]');if(cur)requestAnimationFrame(()=>{switcher.scrollLeft=Math.max(0,cur.offsetLeft-switcher.clientWidth/2+cur.offsetWidth/2)});
 refreshSwitcher();
}
function refreshSwitcher(){
 if(!switcher)return;
 const dock=$('cuBottomNav');let show=!dock||!dock.hidden;
 if(page==='party.html')show=show&&!solo&&visible($('entry'));
 if(switcher.hidden===show)switcher.hidden=!show;
 for(const a of switcher.children){const l=ru()?a.dataset.ru:(window.CardLocales?CardLocales.t(a.dataset.en):a.dataset.en),t=a.querySelector('.cu-ps-label');if(t.textContent!==l)t.textContent=l}
}

// ---- Match setup as a bottom sheet on phones ----------------------------
function setupSheet(){
 if(page!=='library.html'&&page!=='uno.html')return;
 const setup=$('setup');if(!setup)return;
 const mq=matchMedia('(max-width: 759px)');
 if(page==='uno.html'){const c=$('coachSetup');if(c&&c.parentNode!==setup)setup.append(c)}
 const bar=doc.createElement('div');bar.className='cu-sheet-bar';bar.innerHTML='<span class="cu-sheet-grip" aria-hidden="true"></span><button type="button" class="cu-sheet-close"></button>';setup.prepend(bar);
 const closeBtn=bar.querySelector('.cu-sheet-close');
 const back=doc.createElement('div');back.className='cu-sheet-backdrop';doc.body.append(back);
 const nativeScroll=setup.scrollIntoView.bind(setup);
 setup.scrollIntoView=(...a)=>{if(!mq.matches)nativeScroll(...a)};
 const open=()=>{if(!mq.matches||!visible($('menu')))return;doc.body.classList.add('cu-sheet-open');setup.setAttribute('role','dialog');setup.setAttribute('aria-modal','true');setup.scrollTop=0;closeBtn.focus({preventScroll:true})};
 const close=()=>{doc.body.classList.remove('cu-sheet-open');setup.removeAttribute('role');setup.removeAttribute('aria-modal')};
 const apply=()=>{html.classList.toggle('cu-sheet-mode',mq.matches);if(!mq.matches)close()};
 mq.addEventListener?.('change',apply);apply();
 const label=()=>{closeBtn.textContent='✕';closeBtn.setAttribute('aria-label',T('Close match setup','Закрыть настройки'))};label();window.addEventListener('app-language',label);
 doc.addEventListener('click',e=>{const t=e.target.closest?.(page==='library.html'?'button[data-game]':'[data-mode]');if(!t||page==='library.html'&&!t.closest('.tiles'))return;setTimeout(open,0)});
 closeBtn.addEventListener('click',close);back.addEventListener('click',close);
 doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&doc.body.classList.contains('cu-sheet-open'))close()});
 $('start')?.addEventListener('click',close,true);
 new MutationObserver(()=>{if(!visible($('menu')))close()}).observe($('menu')||doc.body,{attributes:true,attributeFilter:['hidden','style']});
 // Swipe the sheet down to close it.
 let y0=null;bar.addEventListener('touchstart',e=>{y0=e.touches[0].clientY},{passive:true});bar.addEventListener('touchend',e=>{if(y0!==null&&e.changedTouches[0].clientY-y0>60)close();y0=null},{passive:true});
 // A hint under the list on phones.
 const list=page==='library.html'?doc.querySelector('.tiles'):$('editions');
 // 7.1.1: a quest opened from Quests (?quest=) on a phone opens its match setup straight away;
 // the game list stays under the sheet, so closing the sheet never leaves an empty page.
 const questOpen=()=>{if(html.classList.contains('cu-quest-launch'))open()};if(doc.readyState==='complete')setTimeout(questOpen,0);else window.addEventListener('load',()=>setTimeout(questOpen,0),{once:true});
 if(list){const hint=doc.createElement('p');hint.className='cu-sheet-hint';const h=()=>{hint.textContent=T('Tap a game to set up your match.','Нажмите на игру, чтобы настроить партию.')};h();window.addEventListener('app-language',h);list.before(hint)}
}

// ---- Arena sections as an icon grid -------------------------------------
function arenaTabs(){
 if(page!=='arena.html')return;
 for(const b of doc.querySelectorAll('.ar-tabs button')){const t=b.firstChild;if(!t||t.nodeType!==3)continue;const m=/^\s*(\S+)\s+(.+?)\s*$/u.exec(t.textContent);if(!m)continue;const i=doc.createElement('span');i.className='ar-tab-ico';i.setAttribute('aria-hidden','true');i.textContent=m[1];const l=doc.createElement('span');l.className='ar-tab-label';l.textContent=m[2];b.replaceChild(l,t);b.prepend(i)}
}

// Elements with both data-en and data-ru show the text for the chosen language.
function bilingual(){for(const e of doc.querySelectorAll('[data-en][data-ru]')){if(e.closest('.cu-play-switch'))continue;const t=ru()?e.dataset.ru:(window.CardLocales?CardLocales.t(e.dataset.en):e.dataset.en);if(e.textContent!==t)e.textContent=t}}
// 7.1: library.html#rules (Menu › Game rules, Settings › Game rules) opens the rules straight away.
function rulesLink(){if(page!=='library.html'||location.hash!=='#rules')return;const b=$('rules');if(!b)return;history.replaceState(null,'',location.pathname+location.search);setTimeout(()=>b.click(),0)}
function init(){bilingual();rulesLink();window.addEventListener('hashchange',rulesLink);window.addEventListener('app-language',bilingual);buildSwitcher();setupSheet();arenaTabs();
 const dock=$('cuBottomNav');const mo=new MutationObserver(refreshSwitcher);if(dock)mo.observe(dock,{attributes:true,attributeFilter:['hidden']});
 if(page==='party.html'){const e=$('entry');if(e)mo.observe(e,{attributes:true,attributeFilter:['hidden','style']})}
 window.addEventListener('app-language',refreshSwitcher);window.addEventListener('pageshow',refreshSwitcher);
}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init);else init();
})();
