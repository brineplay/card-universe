(()=>{'use strict';
const doc=document,root=doc.body,$=id=>doc.getElementById(id);
const page=location.pathname.split('/').pop()||'index.html',query=new URLSearchParams(location.search);
const solo=page==='party.html'&&query.get('solo')==='1',unoModes=new Set(['classic','mercy','flip','wild','attack','flex','go','junior','party','teams','chaos']);
const current=(page==='index.html'||page==='club.html')?'home':page==='uno.html'||solo&&unoModes.has(query.get('game'))?'uno':page==='library.html'||page==='solitaire.html'||page==='friend.html'||page==='tutorial.html'||solo?'cards':page==='party.html'?'party':'settings';
const icons={
 home:'<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
 cards:'<rect x="7" y="3" width="13" height="18" rx="2.5"/><path d="m7 5-4 1.5a2 2 0 0 0-1 2.5l4 12"/><path d="M13.5 8 10 12l3.5 4 3.5-4z"/>',
 uno:'<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M7.5 15.5c.5-5 4.5-8 9-7M8 16c4.5 1 8.5-2 9-7"/><path d="M10 15V10m4 4v-4" />',
 party:'<circle cx="9" cy="8" r="3"/><path d="M2.5 20v-2a6.5 6.5 0 0 1 13 0v2M17 5a3 3 0 0 1 0 6m1 2a5 5 0 0 1 4 5v2"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="M10 2h4l.7 2.7 2 .9 2.5-1.4 2.8 2.8-1.4 2.5.9 2L24 12l-2.5.5-.9 2 1.4 2.5-2.8 2.8-2.5-1.4-2 .9L14 22h-4l-.7-2.7-2-.9-2.5 1.4-2.8-2.8 1.4-2.5-.9-2L0 12l2.5-.5.9-2L2 7l2.8-2.8 2.5 1.4 2-.9z" transform="translate(1 1) scale(.9167)"/>'
};
const tabs=[['home','index.html','Home','Главная'],['cards','library.html','Cards','Карты'],['uno','uno.html','UNO','UNO'],['party','party.html','Party','Компания'],['settings','settings.html','Settings','Настройки']];
const labels={es:['Inicio','Cartas','UNO','Grupo','Ajustes'],uk:['Головна','Карти','UNO','Компанія','Налаштування'],cs:['Domů','Karty','UNO','Parta','Nastavení'],de:['Start','Karten','UNO','Party','Optionen'],fr:['Accueil','Cartes','UNO','Groupe','Réglages'],pt:['Início','Cartas','UNO','Grupo','Ajustes'],pl:['Start','Karty','UNO','Grupa','Ustawienia'],it:['Home','Carte','UNO','Gruppo','Impostazioni']};
const lang=()=>window.CardLocales?.get()||doc.documentElement.lang||'en';
let dock;
function visible(id){const e=$(id);return !!e&&!e.hidden&&e.style.display!=='none'&&!e.closest('[hidden]')}
function activeMatch(){return Array.from(doc.querySelectorAll?.('.dialog')||[]).some(e=>!e.hidden&&e.style.display!=='none')||(page==='uno.html'||page==='library.html')&&visible('game')||page==='party.html'&&(doc.querySelector('.party-app')?.dataset.screen==='match'||visible('spectatorScreen'))||page==='friend.html'&&(visible('match')||visible('handover'))||page==='solitaire.html'||page==='tutorial.html'&&visible('practiceArea')}
function update(){if(!dock)return;let hide=activeMatch();if(dock.hidden!==hide)dock.hidden=hide;if(root.classList.contains('cu-dock-visible')===hide)root.classList.toggle('cu-dock-visible',!hide);
 let l=lang();[...dock.children].forEach((a,i)=>{let value=l==='ru'?tabs[i][3]:(labels[l]?.[i]||tabs[i][2]);if(a.lastChild.textContent!==value)a.lastChild.textContent=value;if(a.getAttribute('aria-label')!==value)a.setAttribute('aria-label',value)});
}
function init(){if($('cuBottomNav'))return;root.classList.add('cu-app-nav');dock=doc.createElement('nav');dock.id='cuBottomNav';dock.className='cu-bottom-nav';dock.dataset.noTranslate='';dock.setAttribute('aria-label','Main navigation');
 tabs.forEach(([key,url,label])=>{let a=doc.createElement('a');a.href=url;a.className='cu-nav-item';a.dataset.tab=key;if(key===current)a.setAttribute('aria-current','page');a.innerHTML='<span class="cu-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[key]+'</svg></span><span>'+label+'</span>';a.addEventListener('click',e=>{if(page==='party.html'&&visible('room')){if(key==='party'&&!solo){e.preventDefault();return}if(!confirm(lang()==='ru'?'Выйти из комнаты?':'Leave this party?'))e.preventDefault()}else if(key===current&&((page==='index.html')||(page==='library.html')||(page==='uno.html')||(page==='settings.html'))){e.preventDefault();window.scrollTo({top:0,behavior:'smooth'})}});dock.append(a)});root.append(dock);update();
 const observer=new MutationObserver(update);observer.observe(root,{subtree:true,attributes:true,attributeFilter:['hidden','data-screen']});
 window.addEventListener('app-language',update);window.addEventListener('cu-cloud-applied',update);window.addEventListener('pageshow',update);
}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init);else init();
})();
