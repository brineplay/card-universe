(()=>{'use strict';
const E=window.CUEconomy,C=window.CUCosmetics,V=window.CUAvatar;
if(!E)return;
let hud,last='',toast,timer,queue=[];
const T=(en,ru)=>E.T(en,ru),L=x=>window.CardLocales&&CardLocales.t?CardLocales.t(String(x)):String(x);
function update(){if(!hud)return;const s=E.state();const ready=['day','week'].reduce((n,p)=>n+s[p].quests.filter(q=>!q.claimed&&E.progress(s,q,p)>=q.target).length,0);const key=JSON.stringify([s.coins,s.avatar,s.equip.frame,ready,s.chain.level,s.chain.progress,s.chain.metric,s.chain.target,T('en','ru')]);if(last===key)return;last=key;
 const p=hud.querySelector('[data-qh=profile]'),c=hud.querySelector('[data-qh=coins]'),q=hud.querySelector('[data-qh=quests]');
 p.innerHTML=(V?V.portrait(s.avatar,s.equip.frame,true):'👤')+'<span>'+T('Profile','Профиль')+'</span>';
 c.innerHTML=(C?C.icon(0):'🪙')+'<span><b>'+s.coins.toLocaleString(T('en-US','ru-RU'))+'</b><small>'+T('Coins','Монеты')+'</small></span>';
 q.innerHTML=(C?C.icon(3):'📅')+'<span>'+T('Quests','Задания')+'<small>'+T('Lv.','Ур.')+' '+s.chain.level+' · '+s.chain.progress+'/'+s.chain.target+'</small></span>'+(ready?'<b class="cu-qh-count">'+ready+'</b>':'');
 q.title=E.chainText(s.chain);q.setAttribute('aria-label',T('Quests','Задания')+' · '+E.chainText(s.chain)+' · '+s.chain.progress+'/'+s.chain.target+(ready?' · '+ready+' '+T('ready to claim','можно получить'):''));
 c.setAttribute('aria-label',s.coins+' '+T('coins · open shop','монет · магазин'));
}
function next(){if(!queue.length){toast?.remove();toast=null;return;}const items=queue.shift();if(!toast){toast=document.createElement('aside');toast.className='cu-quest-toast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');toast.setAttribute('translate','no');document.body.append(toast)}
 toast.replaceChildren();const icon=document.createElement('span');icon.className='cu-qh-toast-art';icon.innerHTML=C?C.icon(6):'🏆';toast.append(icon);const body=document.createElement('div');body.className='cu-qh-toast-copy';const title=document.createElement('strong');let achievement=items[0]?.period==='achievement';title.textContent=items[0]?.title?L(items[0].title):achievement?(items.length>1?T('Achievements unlocked!','Достижения открыты!'):T('Achievement unlocked!','Достижение открыто!')):items.length>1?T('Quests completed!','Задания выполнены!'):T('Quest completed!','Задание выполнено!');body.append(title);for(const item of items.slice(0,4)){const line=document.createElement('div');line.className='cu-qh-toast-line';line.textContent=(item.label?L(item.label):item.period==='achievement'?item.icon||'🏆':item.period==='special'?T('Special quest','Особое задание'):item.period==='chain'?T('Endless','Бесконечное'):item.period==='day'?T('Daily','День'):T('Weekly','Неделя'))+' · '+item.text;body.append(line)}if(items.length>4){const extra=document.createElement('small');extra.textContent='+'+(items.length-4)+' '+T('more','ещё');body.append(extra)}const reward=document.createElement('small');const auto=items.filter(i=>i.auto).reduce((n,i)=>n+i.reward,0),claim=items.filter(i=>!i.auto).reduce((n,i)=>n+i.reward,0);reward.textContent=[auto?'🪙 +'+auto+' '+T('coins added automatically','монет начислено'):null,claim?'🪙 '+claim+' '+T('coins ready to claim','монет к получению'):null].filter(Boolean).join(' · ');body.append(reward);toast.append(body);clearTimeout(timer);timer=setTimeout(next,items.length>2?7500:5000);
}
window.addEventListener('cu-quest-completed',e=>{if(!Array.isArray(e.detail)||!e.detail.length)return;queue.push(e.detail);if(!toast)next()});
window.addEventListener('cu-achievement-unlocked',e=>{if(!Array.isArray(e.detail)||!e.detail.length)return;queue.push(e.detail.map(i=>({...i,period:'achievement'})));if(!toast)next()});
function init(){const menu=document.getElementById('menu');if(menu){hud=document.createElement('nav');hud.className='cu-quest-hud';hud.setAttribute('aria-label','Player shortcuts');hud.setAttribute('translate','no');for(const [id,href] of [['profile','profile.html'],['coins','club.html#shop'],['quests','club.html#quests']]){let a=document.createElement('a');a.dataset.qh=id;a.href=href;hud.append(a)}menu.prepend(hud);update();window.addEventListener('cu-economy-change',update);window.addEventListener('app-language',update);window.addEventListener('pageshow',update);window.addEventListener('storage',e=>{if(!e.key||[E.KEY,'card-universe-app-language'].includes(e.key))update()});document.addEventListener('visibilitychange',()=>{if(!document.hidden)update()});setInterval(update,60000)}}
function questSetup(){
 const param=new URLSearchParams(location.search).get('quest');if(!param)return;
 const q=E.activeQuest(param);if(!q)return;
 const target=document.getElementById('setup')||document.getElementById('directSolo')||document.getElementById('top');if(!target)return;
 const root=document.documentElement;root.classList.add('cu-quest-launch');
 const box=document.createElement('aside');box.className='cu-quest-context';
 const title=document.createElement('strong');title.textContent='🎯 '+q.text;
 const info=document.createElement('small');info.textContent=(q.period==='special'?T('Special quest','Особое задание'):q.period==='chain'?T('Endless quest','Бесконечное задание'):q.period==='day'?T('Daily quest','Ежедневное задание'):T('Weekly quest','Еженедельное задание'))+' · '+q.progress+'/'+q.q.target;
 const links=document.createElement('div');links.className='cu-quest-context-links';
 let back=document.createElement('a');back.href='club.html#quests';back.textContent=T('← Quests','← Задания');links.append(back);
 let all=document.createElement('a');all.href='library.html';all.textContent=T('All games','Все игры');links.append(all);
 box.append(title,info,links);
 if(target.id==='top')target.before(box);else target.prepend(box);
 const match=document.getElementById('game')||document.getElementById('match');
 let mini=null;if(match){mini=document.createElement('div');mini.className='cu-quest-mini';mini.setAttribute('aria-label',T('Current quest progress','Прогресс текущего задания'));match.prepend(mini)}
 const initialLevel=['chain','special'].includes(q.period)?q.q.level:null;
 const refresh=()=>{
  let a=E.activeQuest(param),done=!a||(initialLevel!==null&&a.q.level!==initialLevel)||a.progress>=a.q.target;
  if(done){
   title.textContent='✓ '+T('Quest completed!','Задание выполнено!');
   info.textContent=a&&initialLevel!==null?T('Next: ','Далее: ')+a.text:T('Open Quests to collect or continue.','Откройте задания, чтобы продолжить.');
   if(mini)mini.textContent='✓ '+T('Quest completed!','Задание выполнено!');
   if(initialLevel!==null&&a){all.href=E.questDestination(E.state(),a.q,a.period).href;all.textContent=T('Next challenge →','Следующее задание →')}
  }else{
   title.textContent='🎯 '+a.text;info.textContent=(a.period==='special'?T('Special quest','Особое задание'):a.period==='chain'?T('Endless quest','Бесконечное задание'):a.period==='day'?T('Daily quest','Ежедневное задание'):T('Weekly quest','Еженедельное задание'))+' · '+a.progress+'/'+a.q.target;
   if(mini)mini.textContent='🎯 '+a.text+' · '+a.progress+'/'+a.q.target;
  }
 };
 refresh();window.addEventListener('cu-economy-change',refresh);window.addEventListener('app-language',refresh);
 // Compact setup opens immediately, but still waits for the user to choose rules and press Start.
 if(target.id==='setup')window.scrollTo(0,0);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{init();questSetup()});else {init();questSetup()}
})();
