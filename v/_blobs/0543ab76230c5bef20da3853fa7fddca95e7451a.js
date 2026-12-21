(function(root){
'use strict';
const key='cu-profile',ids=new Set(['durak-throw','durak-transfer','durak-combined','classic','mercy','flip','wild','attack','flex','go','junior','party','teams','chaos','eights','fish','war','ochko','blackjack','nine','akulina','101','cheat','president','hearts','spades','rummy','thousand','solitaire']);
const names={'durak-throw':'Durak · Throw-in','durak-transfer':'Durak · Transfer','durak-combined':'Durak · Combined',classic:'Classic UNO',mercy:'UNO No Mercy',flip:'UNO Flip!',wild:'UNO All Wild!',attack:'UNO Attack',flex:'UNO Flex!',go:'UNO Go! / Mini',junior:'UNO Junior',party:'UNO Party!',teams:'UNO Teams',chaos:'Ultimate Chaos',eights:'Crazy Eights',fish:'Go Fish',war:'War',ochko:'Russian Twenty-One',blackjack:'Blackjack',nine:'Devyatka',akulina:'Akulina','101':'101',cheat:'Cheat',president:'President',hearts:'Hearts',spades:'Spades',rummy:'Rummy',thousand:'1000',solitaire:'Klondike Solitaire'};
function load(){try{const p=JSON.parse(localStorage.getItem(key)||'{}');return p&&typeof p==='object'&&!Array.isArray(p)?p:{}}catch{return {}}}
function progress(){let c=load().coach||{};return Object.fromEntries(['seen','completed','practiced','guidedWins'].map(k=>[k,Array.isArray(c[k])?[...new Set(c[k].filter(x=>ids.has(x)))]:[]]))}
function mark(id,field='seen'){if(!ids.has(id))return;let p=load(),c=progress();if(!c[field]||c[field].includes(id))return;c[field].push(id);p.coach=c;try{localStorage.setItem(key,JSON.stringify(p));root.dispatchEvent(new CustomEvent('cu-coach-progress'));root.dispatchEvent(new CustomEvent('cu-economy-change'))}catch{}}
const ru=()=>document.documentElement.lang==='ru'||root.CardLocales?.get()==='ru',tr=(a,b)=>ru()?b:(window.CardLocales?CardLocales.t(a):a);
// 7.2: games from the registry (games-meta.js) that ship Coach Max content
if(root.CUGames&&root.CUGames.all)for(const m of root.CUGames.all())if(m.coach){ids.add(m.id);names[m.id]=m.name}
const name=id=>names[id]||id;
function href(id){return './tutorial.html'+(ids.has(id)?'?game='+encodeURIComponent(id):'')}
function link(id,newTab=false){let a=document.createElement('a');a.href=href(id);a.className='cu-coach-link';a.textContent=tr('🎓 Learn with Coach Max','🎓 Урок с тренером Максом');if(newTab){a.target='_blank';a.rel='noopener'}return a}
function mountLink(container,id,newTab=false){if(!container||!ids.has(id))return;let old=container.querySelector('.cu-coach-link');if(old)old.replaceWith(link(id,newTab));else container.append(link(id,newTab))}
function portrait(){let im=document.createElement('img');im.src='./coach-max.png';im.alt='Coach Max';im.className='cu-coach-portrait';im.width=96;im.height=96;return im}
function button(label,fn,cls){let b=document.createElement('button');b.type='button';b.className=cls||'';b.textContent=label;b.onclick=fn;return b}
let current=null;
function offer(id,continuePlay){
 if(!ids.has(id)||progress().seen.includes(id)||progress().completed.includes(id))return false;
 if(current?.open)return true;
 let d=document.createElement('dialog');d.className='cu-coach-offer';d.setAttribute('aria-labelledby','cuCoachOfferTitle');let row=document.createElement('div');row.className='cu-coach-offer-row';let bubble=document.createElement('div');bubble.className='cu-coach-offer-bubble';let title=document.createElement('h2');title.id='cuCoachOfferTitle';title.textContent=tr('Hi, I’m Max!','Привет, я Макс!');let p=document.createElement('p');p.textContent=tr('First time in '+name(id)+'? We’ll play a real game together. Follow my highlighted moves and I’ll explain each one in simple words.','Первый раз в '+name(id)+'? Мы сыграем вместе. Я покажу, куда нажимать, и объясню каждый ход простыми словами.');bubble.append(title,p);row.append(portrait(),bubble);let actions=document.createElement('div');actions.className='cu-coach-offer-actions';let learn=link(id);learn.textContent=tr('Start tutorial','Начать урок');learn.onclick=()=>mark(id);
 function dismiss(){mark(id);d.close();d.remove();current=null;continuePlay?.()}
 actions.append(learn,button(tr('Play now','Играть сейчас'),dismiss,'cu-coach-secondary'));d.append(row,actions);d.addEventListener('cancel',e=>{e.preventDefault();dismiss()});document.body.append(d);current=d;try{d.showModal()}catch{d.remove();current=null;return false}return true
}
// Online and same-device live rounds must never be blocked by a tutorial modal.
function notice(id){if(!ids.has(id)||progress().seen.includes(id)||progress().completed.includes(id))return;
 mark(id);let prior=document.getElementById('cuCoachNotice');prior?.remove();let n=document.createElement('aside');n.id='cuCoachNotice';n.className='cu-coach-notice';let body=document.createElement('div');let p=document.createElement('b');p.textContent=tr('New game? Coach Max can help.','Новая игра? Макс поможет.');body.append(p,link(id,true));let close=button('×',()=>n.remove(),'cu-coach-dismiss');close.setAttribute('aria-label',tr('Dismiss','Закрыть'));n.append(portrait(),body,close);document.body.append(n);setTimeout(()=>n.remove(),12000)
}
root.CUCoach={ids,names,name,href,link,mountLink,portrait,offer,notice,progress,mark};
})(window);
