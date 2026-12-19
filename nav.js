(()=>{'use strict';
const doc=document,root=doc.body,$=id=>doc.getElementById(id);
const page=location.pathname.split('/').pop()||'index.html',query=new URLSearchParams(location.search);
const solo=page==='party.html'&&query.get('solo')==='1',unoModes=new Set(['classic','mercy','flip','wild','attack','flex','go','junior','party','teams','chaos']);
const currentTab=()=>page==='index.html'?'home':page==='club.html'?(['#shop','#avatar','#inventory','#achievements'].includes(location.hash)?'profile':'quests'):page==='uno.html'||solo&&unoModes.has(query.get('game'))?'uno':page==='library.html'||page==='poker.html'||page==='solitaire.html'||page==='friend.html'||page==='tutorial.html'||solo?'cards':page==='arena.html'?'arena':page==='party.html'?'party':'profile';
const icons={
 home:'<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
 cards:'<rect x="7" y="3" width="13" height="18" rx="2.5"/><path d="m7 5-4 1.5a2 2 0 0 0-1 2.5l4 12"/><path d="M13.5 8 10 12l3.5 4 3.5-4z"/>',
 uno:'<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M7.5 15.5c.5-5 4.5-8 9-7M8 16c4.5 1 8.5-2 9-7"/><path d="M10 15V10m4 4v-4" />',
 arena:'<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 17.5 21 6V3h-3L6.5 14.5M11 19l-6-6M8 16l-4 4M5 21l-2-2"/>',
 party:'<circle cx="9" cy="8" r="3"/><path d="M2.5 20v-2a6.5 6.5 0 0 1 13 0v2M17 5a3 3 0 0 1 0 6m1 2a5 5 0 0 1 4 5v2"/>',
 quests:'<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V3h6v1M8.5 10.5l2 2 5-5M8.5 16h7"/>',
 profile:'<circle cx="12" cy="7.5" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2z"/>'
};
const tabs=[['home','index.html','Home','Главная'],['cards','library.html','Cards','Карты'],['uno','uno.html','UNO','UNO'],['arena','arena.html','Arena','Арена'],['party','party.html','Party','Компания'],['quests','club.html#quests','Quests','Задания'],['profile','profile.html','Profile','Профиль']];
const labels={es:['Inicio','Cartas','UNO','Arena','Grupo','Misiones','Perfil'],uk:['Головна','Карти','UNO','Арена','Компанія','Завдання','Профіль'],cs:['Domů','Karty','UNO','Aréna','Parta','Úkoly','Profil'],de:['Start','Karten','UNO','Arena','Party','Aufgaben','Profil'],fr:['Accueil','Cartes','UNO','Arène','Groupe','Quêtes','Profil'],pt:['Início','Cartas','UNO','Arena','Grupo','Missões','Perfil'],pl:['Start','Karty','UNO','Arena','Grupa','Zadania','Profil'],it:['Home','Carte','UNO','Arena','Gruppo','Missioni','Profilo']};
const lang=()=>window.CardLocales?.get()||doc.documentElement.lang||'en';
let dock;
function visible(id){const e=$(id);return !!e&&!e.hidden&&e.style.display!=='none'&&!e.closest('[hidden]')}
function activeMatch(){return page==='arena.html'&&visible('arMatch')||page==='poker.html'&&visible('pkGame')||Array.from(doc.querySelectorAll?.('.dialog')||[]).some(e=>!e.hidden&&e.style.display!=='none')||(page==='uno.html'||page==='library.html')&&visible('game')||page==='party.html'&&(doc.querySelector('.party-app')?.dataset.screen==='match'||visible('spectatorScreen'))||page==='friend.html'&&(visible('match')||visible('handover'))||page==='solitaire.html'||page==='tutorial.html'&&visible('practiceArea')}
function update(){if(!dock)return;let hide=activeMatch();if(dock.hidden!==hide)dock.hidden=hide;if(root.classList.contains('cu-dock-visible')===hide)root.classList.toggle('cu-dock-visible',!hide);
 let l=lang(),current=currentTab();[...dock.children].forEach((a,i)=>{let value=l==='ru'?tabs[i][3]:(labels[l]?.[i]||tabs[i][2]);if(a.lastChild.textContent!==value)a.lastChild.textContent=value;if(a.getAttribute('aria-label')!==value)a.setAttribute('aria-label',value);if(a.dataset.tab===current){if(a.getAttribute('aria-current')!=='page')a.setAttribute('aria-current','page')}else if(a.hasAttribute('aria-current'))a.removeAttribute('aria-current')});
}
function init(){if($('cuBottomNav'))return;root.classList.add('cu-app-nav');dock=doc.createElement('nav');dock.id='cuBottomNav';dock.className='cu-bottom-nav';dock.dataset.noTranslate='';dock.setAttribute('aria-label','Main navigation');
 tabs.forEach(([key,url,label])=>{let a=doc.createElement('a');a.href=url;a.className='cu-nav-item';a.dataset.tab=key;a.innerHTML='<span class="cu-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[key]+'</svg></span><span>'+label+'</span>';a.addEventListener('click',e=>{if(page==='party.html'&&visible('room')){if(key==='party'&&!solo){e.preventDefault();return}if(!confirm(lang()==='ru'?'Выйти из комнаты?':'Leave this party?'))e.preventDefault()}else if(key===currentTab()&&['index.html','library.html','uno.html','profile.html'].includes(page)){e.preventDefault();window.scrollTo({top:0,behavior:'smooth'})}});dock.append(a)});root.append(dock);update();
 const observer=new MutationObserver(update);observer.observe(root,{subtree:true,attributes:true,attributeFilter:['hidden','data-screen']});
 window.addEventListener('app-language',update);window.addEventListener('cu-cloud-applied',update);window.addEventListener('pageshow',update);window.addEventListener('hashchange',update);window.addEventListener('popstate',update);
}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init);else init();
// Anonymous usage statistics (players can switch them off in Settings).
if(!window.CUStats&&!doc.querySelector('script[src*="stats.js"]')){const s=doc.createElement('script');s.src='stats.js?v=650';s.async=true;doc.head.append(s)}
})();
