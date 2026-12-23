(()=>{'use strict';
const doc=document,root=doc.body,$=id=>doc.getElementById(id);
const page=location.pathname.split('/').pop()||'index.html',query=new URLSearchParams(location.search);
const solo=page==='party.html'&&query.get('solo')==='1',unoModes=new Set(['classic','mercy','flip','wild','attack','flex','go','junior','party','teams','chaos']);
const playPages=new Set(['career.html','story.html','library.html','uno.html','poker.html','solitaire.html','friend.html','tutorial.html','magic.html','party.html','puzzles.html','custom.html']);
const currentTab=()=>page==='index.html'?'home':page==='club.html'?(['#shop','#avatar','#inventory','#achievements'].includes(location.hash)?'menu':'quests'):playPages.has(page)?'play':(page==='arena.html'||page==='championships.html')?'arena':page==='pass.html'||page==='challenges.html'?'quests':'menu';
const icons={
 home:'<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
 play:'<rect x="7" y="3" width="13" height="18" rx="2.5"/><path d="m7 5-4 1.5a2 2 0 0 0-1 2.5l4 12"/><path d="M13.5 8 10 12l3.5 4 3.5-4z"/>',
 arena:'<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 17.5 21 6V3h-3L6.5 14.5M11 19l-6-6M8 16l-4 4M5 21l-2-2"/>',
 quests:'<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V3h6v1M8.5 10.5l2 2 5-5M8.5 16h7"/>',
 menu:'<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
 close:'<path d="M6 6l12 12M18 6 6 18"/>'
};
const tabs=[['home','index.html','Home','Главная'],['play','library.html','Play','Играть'],['arena','arena.html','Arena','Арена'],['quests','club.html#quests','Quests','Задания'],['menu','','Menu','Меню']];
const labels={es:['Inicio','Jugar','Arena','Misiones','Menú'],uk:['Головна','Грати','Арена','Завдання','Меню'],cs:['Domů','Hrát','Aréna','Úkoly','Menu'],de:['Start','Spielen','Arena','Aufgaben','Menü'],fr:['Accueil','Jouer','Arène','Quêtes','Menu'],pt:['Início','Jogar','Arena','Missões','Menu'],pl:['Start','Graj','Arena','Zadania','Menu'],it:['Home','Gioca','Arena','Missioni','Menu']};
const lang=()=>window.CardLocales?.get()||doc.documentElement.lang||'en';
let dock;
function visible(id){const e=$(id);return !!e&&!e.hidden&&e.style.display!=='none'&&!e.closest('[hidden]')}
function activeMatch(){return page==='arena.html'&&visible('arMatch')||page==='poker.html'&&visible('pkGame')||Array.from(doc.querySelectorAll?.('.dialog')||[]).some(e=>!e.hidden&&e.style.display!=='none')||(page==='uno.html'||page==='library.html')&&visible('game')||page==='party.html'&&(doc.querySelector('.party-app')?.dataset.screen==='match'||visible('spectatorScreen'))||page==='friend.html'&&(visible('match')||visible('handover'))||page==='solitaire.html'||page==='tutorial.html'&&(visible('practiceArea')||visible('pathPlay'))}
function update(){if(!dock)return;let hide=activeMatch();if(dock.hidden!==hide)dock.hidden=hide;if(hide)closeMenu(false,true);if(root.classList.contains('cu-dock-visible')===hide)root.classList.toggle('cu-dock-visible',!hide);
 let l=lang(),current=currentTab();[...dock.children].forEach((a,i)=>{let value=l==='ru'?tabs[i][3]:(labels[l]?.[i]||tabs[i][2]);let t=a.querySelector('.cu-nav-label');if(t.textContent!==value)t.textContent=value;if(a.getAttribute('aria-label')!==value)a.setAttribute('aria-label',value);if(a.dataset.tab===current){if(a.getAttribute('aria-current')!=='page')a.setAttribute('aria-current','page')}else if(a.hasAttribute('aria-current'))a.removeAttribute('aria-current')});
}
function readyQuests(){try{const E=window.CUEconomy;if(!E?.state||!E.progress)return 0;const s=E.state();let n=0;for(const p of ['day','week'])for(const q of s[p]?.quests||[])if(!q.claimed&&E.progress(s,q,p)>=q.target)n++;return n}catch(e){return 0}}
let badgeTimer=0;function refreshBadge(){clearTimeout(badgeTimer);badgeTimer=setTimeout(()=>{const b=dock?.querySelector('[data-tab=quests] .cu-nav-badge');if(!b)return;const n=readyQuests();b.hidden=!n;b.textContent=n>9?'9+':String(n||'');b.setAttribute('aria-label',n+(lang()==='ru'?' наград готово':' rewards ready'));
 // The Menu tab gets a dot when something inside it can be claimed (daily reward, season pass levels).
 const d=dock.querySelector('[data-tab=menu] .cu-nav-badge'),m=menuInfo(true),on=!!(m.daily||m.pass||m.holiday);d.hidden=!on;d.classList.add('cu-nav-dot');d.setAttribute('aria-label',on?T('Rewards to claim'):'')},150)}
function init(){if($('cuBottomNav'))return;root.classList.add('cu-app-nav');dock=doc.createElement('nav');dock.id='cuBottomNav';dock.className='cu-bottom-nav';dock.dataset.noTranslate='';dock.setAttribute('aria-label','Main navigation');
 const svg=k=>'<svg class="cu-nav-svg-'+k+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[k]+'</svg>';
 tabs.forEach(([key,url,label])=>{let a=doc.createElement(url?'a':'button');if(url)a.href=url;else{a.type='button';a.setAttribute('aria-haspopup','dialog');a.setAttribute('aria-expanded','false');a.setAttribute('aria-controls','cuMenu')}a.className='cu-nav-item';a.dataset.tab=key;a.innerHTML='<span class="cu-nav-icon" aria-hidden="true">'+svg(key)+(url?'':svg('close'))+'<b class="cu-nav-badge" hidden></b></span><span class="cu-nav-label">'+label+'</span>';
  a.addEventListener('click',e=>{if(!url){e.preventDefault();menu&&!menu.hidden&&menu.classList.contains('open')?closeMenu():openMenu();return}try{sessionStorage.setItem('cu-nav-root','1')}catch(_){}if(page==='party.html'&&visible('room')){if(!confirm(lang()==='ru'?'Выйти из комнаты?':'Leave this party?'))e.preventDefault()}else if(key===currentTab()&&['index.html','library.html','profile.html','club.html'].includes(page)){e.preventDefault();closeMenu(false);window.scrollTo({top:0,behavior:'smooth'})}else closeMenu(false)});dock.append(a)});
 menuBtn=dock.querySelector('[data-tab=menu]');root.append(dock);update();
 const observer=new MutationObserver(update);observer.observe(root,{subtree:true,attributes:true,attributeFilter:['hidden','data-screen']});
 window.addEventListener('app-language',update);window.addEventListener('cu-economy-change',refreshBadge);window.addEventListener('cu-cloud-applied',refreshBadge);setInterval(refreshBadge,60000);refreshBadge();window.addEventListener('cu-cloud-applied',update);window.addEventListener('pageshow',e=>{if(e.persisted)closeMenu(false,true);update()});window.addEventListener('hashchange',update);window.addEventListener('popstate',update);
 // Home: the menu's "Daily reward" opens index.html#cuDaily; the card is drawn after load, so scroll to it once it shows.
 if(page==='index.html'){const daily=()=>{if(location.hash!=='#cuDaily')return;let n=0;const go=()=>{if(visible('cuDaily'))$('cuDaily').scrollIntoView({block:'center'});else if(++n<20)setTimeout(go,100)};setTimeout(go,50)};daily();window.addEventListener('hashchange',daily)}
}

// ---- 7.1 Menu: every page and section in one sheet, opened from the bottom bar ----
// Nothing is built until the first tap, and the sheet reads only data already on the
// device (the save, the season pass and today's puzzles), so it opens instantly offline.
const T=s=>window.CardLocales?CardLocales.t(s):s,esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const MENU=[
 ['play','Play',[['library.html','♠','Card games'],['career.html','🧭','Career'],['story.html','🌍','World Tour'],['uno.html','🌈','UNO'],['poker.html','♦','Poker'],['solitaire.html','♣','Solitaire'],['party.html','👥','Play with friends'],['custom.html','✎','Custom games'],['friend.html','🃏','Durak for two'],['arena.html','⚔️','Arena'],['puzzles.html','🧩','Daily puzzles','puzzles']]],
 ['season','Season',[['holiday.html','🎄','Winter Festival','holiday'],['pass.html','🎟️','Season pass','pass'],['challenges.html','🔥','Daily challenges'],['club.html#quests','🎯','Quests','quests'],['index.html#cuDaily','🎁','Daily reward','daily']]],
 ['community','Community',[['clubs.html','🛡️','Clubs'],['championships.html','👑','Championships'],['friends.html','👫','Friends'],['friends.html#messages','💬','Messages']]],
 ['learn','Learn',[['tutorial.html','🎓','Coach Max'],['magic.html','🎩','Card magic'],['history.html','📜','Match history'],['review.html','📊','Match reviews'],['library.html#rules','📖','Game rules'],['index.html?tour=1','🧭','App tour'],['support.html','💬','Help & feedback','support'],['whats-new.html','✨','What’s new']]],
 ['me','Profile & settings',[['club.html#shop','🛍️','Shop'],['poker.html?shop=1','◉','Poker chips'],['club.html#avatar','👤','Avatar'],['lounge.html','🏠','My lounge & pet'],['club.html#inventory','🎒','Inventory'],['club.html#achievements','🏆','Achievements'],['settings.html','⚙️','Settings'],['account.html','☁️','Account'],['','🌐','Language','lang']]]
];
let menu=null,sheet=null,menuBtn=null,lastFocus=null,hideTimer=0,inerted=[];
function menuInfo(light){const r={},E=window.CUEconomy;if(!light)r.quests=readyQuests();
 try{const x=E?.loginInfo?.();if(x&&!x.claimed)r.daily=1}catch(e){}
 try{const v=window.CUPass?.info?.();if(v)r.pass=v.claimable.length}catch(e){}
 try{const h=window.CUHoliday?.ready?.();if(h)r.holiday=h}catch(e){}  try{r.support=(JSON.parse(localStorage.getItem('cu-support-unread')||'{}')||{}).n||0}catch(e){}
 if(!light)try{const Z=window.CUPuzzles;if(Z&&E?.read){const s=E.read(),d=Z.today();r.puzzles=Z.LEVELS.filter(l=>Z.solved(s,d,l)).length;r.levels=Z.LEVELS.length}}catch(e){}
 return r}
function here(href){const [p,h='']=href.split('#');return p===page&&(!h||'#'+h===(location.hash||(page==='club.html'?'#quests':'')))&&!href.includes('?')}
function badge(k,m){if(k==='puzzles'&&m.levels)return m.puzzles>=m.levels?'<b class="cu-menu-badge ok" aria-label="'+esc(T('All four solved!'))+'">✓</b>':'<b class="cu-menu-badge soft" aria-label="'+esc(T('{0} of 4 solved').replace('{0}',m.puzzles))+'">'+m.puzzles+'/'+m.levels+'</b>';
 const n=k==='holiday'?m.holiday:k==='pass'?m.pass:k==='quests'?m.quests:k==='daily'?m.daily:k==='support'?m.support:0;if(!n)return '';return '<b class="cu-menu-badge" aria-label="'+esc(T(k==='support'?'New replies':'Rewards to claim'))+'">'+(k==='daily'?'!':n>9?'9+':n)+'</b>'}
function meCard(){let p={};try{p=JSON.parse(localStorage.getItem('cu-profile')||'{}')||{}}catch(e){}
 let face='👤',coins='';try{const E=window.CUEconomy,s=E?.state?.();if(s){if(window.CUAvatar?.portrait)face=CUAvatar.portrait(s.avatar,s.equip?.frame,true);coins=(window.CUCosmetics?.icon?CUCosmetics.icon(0):'🪙')+' '+Number(s.coins||0).toLocaleString()}}catch(e){}
 return '<div class="cu-menu-me"><a class="cu-menu-profile" href="profile.html"'+(here('profile.html')?' aria-current="page"':'')+'><span class="cu-menu-face" aria-hidden="true">'+face+'</span><span class="cu-menu-who"><strong'+(p.name?' data-user-text>'+esc(p.name):'>'+esc(T('Your profile')))+'</strong><small>'+esc(T('Profile & stats'))+'</small></span></a>'+(coins?'<a class="cu-menu-coins" href="club.html#shop" aria-label="'+esc(T('Coins'))+' · '+esc(T('Shop'))+'">'+coins+'</a>':'')+'</div>'}
function renderMenu(){if(!menu)return;const m=menuInfo(),cur=lang(),open=!!menu.querySelector('.cu-menu-langs:not([hidden])');let h=meCard();
 for(const [g,title,items] of MENU){h+='<section class="cu-menu-group" data-group="'+g+'"><h3>'+esc(T(title))+'</h3><div class="cu-menu-grid">';
  for(const [href,icon,label,k] of items){if(k==='holiday'&&!window.CUHoliday?.active?.())continue;const inner='<span class="cu-menu-ico" aria-hidden="true">'+icon+'</span><span class="cu-menu-label">'+esc(T(label))+'</span>';
   if(k==='lang')h+='<button type="button" class="cu-menu-tile" data-act="lang" aria-expanded="'+open+'" aria-controls="cuMenuLangs">'+inner+'<b class="cu-menu-badge soft" data-no-translate>'+esc(cur.toUpperCase())+'</b></button>';
   else h+='<a class="cu-menu-tile" href="'+href+'"'+(here(href)?' aria-current="page"':'')+'>'+inner+(k?badge(k,m):'')+'</a>'}
  h+='</div>'+(g==='me'?'<div class="cu-menu-langs" id="cuMenuLangs" role="group" aria-label="'+esc(T('Language'))+'"'+(open?'':' hidden')+'>'+(window.CardLocales?.options||[['en','English']]).map(([v,n])=>'<button type="button" data-lang="'+v+'" aria-pressed="'+(v===cur)+'" lang="'+v+'">'+esc(n)+'</button>').join('')+'</div>':'')+'</section>'}
 const body=menu.querySelector('.cu-menu-body'),top=body.scrollTop;body.innerHTML=h;body.scrollTop=top;
 menu.querySelector('#cuMenuTitle').textContent=menuBtn?.querySelector('.cu-nav-label')?.textContent||T('Menu');menu.querySelector('.cu-menu-close').setAttribute('aria-label',T('Close menu'))}
function buildMenu(){menu=doc.createElement('div');menu.id='cuMenu';menu.className='cu-menu';menu.hidden=true;menu.dataset.noTranslate='';
 menu.innerHTML='<div class="cu-menu-backdrop"></div><section class="cu-menu-sheet" role="dialog" aria-modal="true" aria-labelledby="cuMenuTitle"><div class="cu-menu-bar"><span class="cu-menu-grip" aria-hidden="true"></span><h2 id="cuMenuTitle"></h2><button type="button" class="cu-menu-close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">'+icons.close+'</svg></button></div><div class="cu-menu-body"></div></section>';
 root.append(menu);sheet=menu.querySelector('.cu-menu-sheet');
 menu.querySelector('.cu-menu-backdrop').addEventListener('click',()=>closeMenu());menu.querySelector('.cu-menu-close').addEventListener('click',()=>closeMenu());
 menu.addEventListener('click',e=>{const t=e.target.closest('a,button[data-act],button[data-lang]');if(!t||!menu.contains(t))return;
  if(t.dataset.act==='lang'){const l=menu.querySelector('.cu-menu-langs'),o=l.hidden;l.hidden=!o;t.setAttribute('aria-expanded',String(o));if(o)l.scrollIntoView({block:'nearest',behavior:'smooth'});return}
  if(t.dataset.lang){const v=t.dataset.lang;if(v!==lang()&&window.CardLocales){CardLocales.set(v);location.reload()}else closeMenu();return}
  if(page==='party.html'&&visible('room')&&!confirm(lang()==='ru'?'Выйти из комнаты?':'Leave this party?')){e.preventDefault();return}
  closeMenu(false)});
 // Swipe the sheet down to close it (from the handle, or anywhere once the list is scrolled to the top).
 let y0=null,dy=0;const body=menu.querySelector('.cu-menu-body');
 sheet.addEventListener('touchstart',e=>{y0=e.target.closest('.cu-menu-bar')||body.scrollTop<=0?e.touches[0].clientY:null;dy=0},{passive:true});
 sheet.addEventListener('touchmove',e=>{if(y0===null)return;dy=e.touches[0].clientY-y0;if(dy>0){sheet.style.transition='none';sheet.style.transform='translateY('+dy+'px)'}},{passive:true});
 sheet.addEventListener('touchend',()=>{if(y0===null)return;sheet.style.transition='';sheet.style.transform='';if(dy>90)closeMenu();y0=null;dy=0},{passive:true});
 sheet.addEventListener('touchcancel',()=>{y0=null;sheet.style.transition='';sheet.style.transform=''},{passive:true});
}
function trap(e){if(!menu||menu.hidden)return;if(e.key==='Escape'){e.preventDefault();closeMenu();return}if(e.key!=='Tab')return;
 const f=[...sheet.querySelectorAll('a[href],button:not([disabled])')].filter(x=>!x.closest('[hidden]'));if(menuBtn)f.push(menuBtn);const i=f.indexOf(doc.activeElement);
 e.preventDefault();f[i<0?0:(i+(e.shiftKey?-1:1)+f.length)%f.length].focus()}
function openMenu(){if(!dock||dock.hidden)return;if(!menu)buildMenu();clearTimeout(hideTimer);renderMenu();
 const r=dock.getBoundingClientRect();menu.style.setProperty('--cu-menu-bottom',Math.max(0,Math.round(innerHeight-r.top))+'px');
 const wasHidden=menu.hidden;menu.hidden=false;if(wasHidden){lastFocus=doc.activeElement;menu.querySelector('.cu-menu-body').scrollTop=0;void menu.offsetWidth}menu.classList.add('open');
 doc.documentElement.classList.add('cu-menu-open');menuBtn?.setAttribute('aria-expanded','true');
 inerted=[...root.children].filter(x=>x!==menu&&x!==dock&&!x.inert&&!/^(SCRIPT|LINK|STYLE)$/.test(x.tagName));inerted.forEach(x=>x.inert=true);
 doc.addEventListener('keydown',trap,true);fit(menu.querySelectorAll('.cu-menu-label'));menu.querySelector('.cu-menu-close').focus({preventScroll:true})}
// A word longer than its tile (and not hyphenated by the browser) gets a smaller font instead of being cut.
function fit(list){for(const e of list)if(!e.classList.contains('cu-fit')&&e.scrollWidth>e.clientWidth+.5)e.classList.add('cu-fit')}
function closeMenu(restore=true,now=false){if(!menu||menu.hidden)return;menu.classList.remove('open');doc.documentElement.classList.remove('cu-menu-open');menuBtn?.setAttribute('aria-expanded','false');
 inerted.forEach(x=>x.inert=false);inerted=[];doc.removeEventListener('keydown',trap,true);
 const done=()=>{menu.hidden=true;const l=menu.querySelector('.cu-menu-langs');if(l)l.hidden=true};clearTimeout(hideTimer);if(now||matchMedia('(prefers-reduced-motion: reduce)').matches||doc.documentElement.dataset.cardMotion==='reduced')done();else hideTimer=setTimeout(done,240);
 if(restore)(lastFocus&&lastFocus!==doc.body&&doc.contains(lastFocus)?lastFocus:menuBtn)?.focus?.({preventScroll:true})}
// ---- 7.6.1 Back buttons go back where you came from ----
// Every page header has its own back link with a fixed target (Settings always went to Profile, Help to
// Settings, the shop to Profile...). Like a phone app, the pages now keep a small stack of where you have
// been in this tab: a header back link returns to the page you came from (restoring it from the browser's
// history when it can, so a game or a scrolled list is as you left it) and says where it goes. The bottom
// bar's tabs and Home start a new stack. Without a previous page (opened from a link or a bookmark) a back
// link keeps its own target.
const BACK='.cu-back,.backlink,.club-back,.ar-back,.ch-back,.cl-back,.fr-back,.pk-back';
const NAMES={'index.html':'Home','library.html':'Card games','career.html':'Career','story.html':'World Tour','uno.html':'UNO','poker.html':'Poker','solitaire.html':'Solitaire','party.html':'Play with friends','custom.html':'Custom games','friend.html':'Durak for two','arena.html':'Arena','puzzles.html':'Daily puzzles','holiday.html':'Winter Festival','pass.html':'Season pass','challenges.html':'Daily challenges','lounge.html':'My lounge','club.html':'Quests','club.html#quests':'Quests','club.html#shop':'Shop','club.html#avatar':'Avatar','club.html#inventory':'Inventory','club.html#achievements':'Achievements','clubs.html':'Clubs','championships.html':'Championships','friends.html':'Friends','friends.html#messages':'Messages','tutorial.html':'Coach Max','magic.html':'Card magic','review.html':'Match reviews','support.html':'Help & feedback','whats-new.html':'What’s new','settings.html':'Settings','account.html':'Account','profile.html':'Your profile','history.html':'Match history','replay.html':'Replays'};
let navMoved=false;
function navLoad(){try{const s=JSON.parse(sessionStorage.getItem('cu-nav-stack')||'[]');return Array.isArray(s)?s.filter(x=>x&&typeof x.p==='string'&&typeof x.u==='string'):[]}catch(e){return[]}}
function navSave(s){try{sessionStorage.setItem('cu-nav-stack',JSON.stringify(s.slice(-15)))}catch(e){}}
function navTrack(){let s=navLoad(),root=false;const cur={p:location.pathname+location.search,u:location.href};
 try{root=!!sessionStorage.getItem('cu-nav-root');sessionStorage.removeItem('cu-nav-root')}catch(e){}
 if(root||page==='index.html')s=[cur];else if(s.length>1&&s[s.length-2].p===cur.p){s.pop();s[s.length-1]=cur}else if(s.length&&s[s.length-1].p===cur.p)s[s.length-1]=cur;else s.push(cur);
 navSave(s)}
function navPrev(){const s=navLoad(),cur=location.pathname+location.search;return s.length>1&&s[s.length-1].p===cur&&s[s.length-2].p!==cur?s[s.length-2]:null}
function navName(prev){try{const u=new URL(prev.u),f=u.pathname.split('/').pop()||'index.html';if(f==='party.html'&&u.searchParams.get('solo')==='1')return 'Back';return NAMES[f+(u.hash||(f==='club.html'?'#quests':''))]||NAMES[f]||'Back'}catch(e){return 'Back'}}
const backWatch=new WeakSet();
function navLabels(){const prev=navPrev();if(!prev)return;const name=T(navName(prev));
 for(const a of doc.querySelectorAll(BACK)){if(a.tagName!=='A'||a.closest('#cuMenu'))continue;
  const text=a.textContent.replace(/\s+/g,' ').trim(),iconOnly=!/[\p{L}\p{N}]/u.test(text),want=iconOnly?text:'← '+name;
  if(!iconOnly&&a.textContent!==want){a.removeAttribute('data-cu-label');a.textContent=want}
  if(a.getAttribute('aria-label')!==name&&(iconOnly||a.hasAttribute('aria-label')))a.setAttribute('aria-label',name);
  if(!backWatch.has(a)){backWatch.add(a);let busy=false;new MutationObserver(()=>{if(busy)return;busy=true;navLabels();busy=false}).observe(a,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['aria-label']})}}}
navTrack();
window.addEventListener('pageshow',e=>{if(e.persisted){navTrack();navLabels()}});
window.addEventListener('hashchange',()=>{navMoved=true;const s=navLoad();if(s.length&&s[s.length-1].p===location.pathname+location.search){s[s.length-1].u=location.href;navSave(s)}});
window.addEventListener('app-language',()=>setTimeout(navLabels,0));
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',()=>{navLabels();setTimeout(navLabels,600)});else{navLabels();setTimeout(navLabels,600)}
doc.addEventListener('click',e=>{const a=e.target.closest?.(BACK);if(!a||a.tagName!=='A'||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
 const prev=navPrev();if(!prev)return;e.preventDefault();closeMenu(false,true);
 let ref='';try{const r=new URL(doc.referrer);if(r.origin===location.origin)ref=r.pathname+r.search}catch(_){}
 if(!navMoved&&ref===prev.p&&history.length>1)history.back();else location.href=prev.u});
window.CUNavBack={prev:navPrev,stack:navLoad};
window.CUMenu={open:openMenu,close:closeMenu,info:menuInfo};
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init);else init();
// Anonymous usage statistics (players can switch them off in Settings).
if(!window.CUStats&&!doc.querySelector('script[src*="stats.js"]')){const s=doc.createElement('script');s.src='stats.js?v=7121';s.async=true;doc.head.append(s)}
// 7.3: challenge toasts, friends' activity and party invitations on every page (social-live.js).
if(!window.CUSocialLive&&!doc.querySelector('script[src*="social-live.js"]')){const s=doc.createElement('script');s.src='social-live.js?v=7121';s.async=true;doc.head.append(s)}
// Invite rewards: counts a new player's games on this device (invite-rewards.js).
if(!window.CUInvites&&!doc.querySelector('script[src*="invite-rewards.js"]')){const s=doc.createElement('script');s.src='invite-rewards.js?v=7121';s.async=true;doc.head.append(s)}
})();
