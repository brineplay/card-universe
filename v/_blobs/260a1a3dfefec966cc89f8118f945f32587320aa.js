(()=>{'use strict';
const doc=document,root=doc.body,$=id=>doc.getElementById(id);
const page=location.pathname.split('/').pop()||'index.html',query=new URLSearchParams(location.search);
const solo=page==='party.html'&&query.get('solo')==='1',unoModes=new Set(['classic','mercy','flip','wild','attack','flex','go','junior','party','teams','chaos']);
const playPages=new Set(['library.html','uno.html','poker.html','solitaire.html','friend.html','tutorial.html','party.html','puzzles.html']);
const currentTab=()=>page==='index.html'?'home':page==='club.html'?(['#shop','#avatar','#inventory','#achievements'].includes(location.hash)?'profile':'quests'):playPages.has(page)?'play':page==='arena.html'||page==='clubs.html'?'arena':page==='pass.html'?'quests':'profile';
const icons={
 home:'<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
 play:'<rect x="7" y="3" width="13" height="18" rx="2.5"/><path d="m7 5-4 1.5a2 2 0 0 0-1 2.5l4 12"/><path d="M13.5 8 10 12l3.5 4 3.5-4z"/>',
 arena:'<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 17.5 21 6V3h-3L6.5 14.5M11 19l-6-6M8 16l-4 4M5 21l-2-2"/>',
 quests:'<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V3h6v1M8.5 10.5l2 2 5-5M8.5 16h7"/>',
 profile:'<circle cx="12" cy="7.5" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2z"/>'
};
const tabs=[['home','index.html','Home','Главная'],['play','library.html','Play','Играть'],['arena','arena.html','Arena','Арена'],['quests','club.html#quests','Quests','Задания'],['profile','profile.html','Profile','Профиль']];
const labels={es:['Inicio','Jugar','Arena','Misiones','Perfil'],uk:['Головна','Грати','Арена','Завдання','Профіль'],cs:['Domů','Hrát','Aréna','Úkoly','Profil'],de:['Start','Spielen','Arena','Aufgaben','Profil'],fr:['Accueil','Jouer','Arène','Quêtes','Profil'],pt:['Início','Jogar','Arena','Missões','Perfil'],pl:['Start','Graj','Arena','Zadania','Profil'],it:['Home','Gioca','Arena','Missioni','Profilo']};
const lang=()=>window.CardLocales?.get()||doc.documentElement.lang||'en';
let dock;
function visible(id){const e=$(id);return !!e&&!e.hidden&&e.style.display!=='none'&&!e.closest('[hidden]')}
function activeMatch(){return page==='arena.html'&&visible('arMatch')||page==='poker.html'&&visible('pkGame')||Array.from(doc.querySelectorAll?.('.dialog')||[]).some(e=>!e.hidden&&e.style.display!=='none')||(page==='uno.html'||page==='library.html')&&visible('game')||page==='party.html'&&(doc.querySelector('.party-app')?.dataset.screen==='match'||visible('spectatorScreen'))||page==='friend.html'&&(visible('match')||visible('handover'))||page==='solitaire.html'||page==='tutorial.html'&&visible('practiceArea')}
function update(){if(!dock)return;let hide=activeMatch();if(dock.hidden!==hide)dock.hidden=hide;if(root.classList.contains('cu-dock-visible')===hide)root.classList.toggle('cu-dock-visible',!hide);
 let l=lang(),current=currentTab();[...dock.children].forEach((a,i)=>{let value=l==='ru'?tabs[i][3]:(labels[l]?.[i]||tabs[i][2]);let t=a.querySelector('.cu-nav-label');if(t.textContent!==value)t.textContent=value;if(a.getAttribute('aria-label')!==value)a.setAttribute('aria-label',value);if(a.dataset.tab===current){if(a.getAttribute('aria-current')!=='page')a.setAttribute('aria-current','page')}else if(a.hasAttribute('aria-current'))a.removeAttribute('aria-current')});
}
function readyQuests(){try{const E=window.CUEconomy;if(!E?.state||!E.progress)return 0;const s=E.state();let n=0;for(const p of ['day','week'])for(const q of s[p]?.quests||[])if(!q.claimed&&E.progress(s,q,p)>=q.target)n++;return n}catch(e){return 0}}
let badgeTimer=0;function refreshBadge(){clearTimeout(badgeTimer);badgeTimer=setTimeout(()=>{const b=dock?.querySelector('[data-tab=quests] .cu-nav-badge');if(!b)return;const n=readyQuests();b.hidden=!n;b.textContent=n>9?'9+':String(n||'');b.setAttribute('aria-label',n+(lang()==='ru'?' наград готово':' rewards ready'))},150)}
function init(){if($('cuBottomNav'))return;root.classList.add('cu-app-nav');dock=doc.createElement('nav');dock.id='cuBottomNav';dock.className='cu-bottom-nav';dock.dataset.noTranslate='';dock.setAttribute('aria-label','Main navigation');
 tabs.forEach(([key,url,label])=>{let a=doc.createElement('a');a.href=url;a.className='cu-nav-item';a.dataset.tab=key;a.innerHTML='<span class="cu-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[key]+'</svg><b class="cu-nav-badge" hidden></b></span><span class="cu-nav-label">'+label+'</span>';a.addEventListener('click',e=>{if(page==='party.html'&&visible('room')){if(!confirm(lang()==='ru'?'Выйти из комнаты?':'Leave this party?'))e.preventDefault()}else if(key===currentTab()&&['index.html','library.html','profile.html','club.html'].includes(page)){e.preventDefault();window.scrollTo({top:0,behavior:'smooth'})}});dock.append(a)});root.append(dock);update();
 const observer=new MutationObserver(update);observer.observe(root,{subtree:true,attributes:true,attributeFilter:['hidden','data-screen']});
 window.addEventListener('app-language',update);window.addEventListener('cu-economy-change',refreshBadge);window.addEventListener('cu-cloud-applied',refreshBadge);setInterval(refreshBadge,60000);refreshBadge();window.addEventListener('cu-cloud-applied',update);window.addEventListener('pageshow',update);window.addEventListener('hashchange',update);window.addEventListener('popstate',update);
}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init);else init();
// Anonymous usage statistics (players can switch them off in Settings).
if(!window.CUStats&&!doc.querySelector('script[src*="stats.js"]')){const s=doc.createElement('script');s.src='stats.js?v=700';s.async=true;doc.head.append(s)}
})();
