(()=>{'use strict';
const E=window.CUEconomy,C=window.CUCosmetics,V=window.CUAvatar;
if(!E)return;
let hud,last='',toast,timer,queue=[];
const T=(en,ru)=>E.T(en,ru);
function update(){if(!hud)return;const s=E.state();const ready=['day','week'].reduce((n,p)=>n+s[p].quests.filter(q=>!q.claimed&&E.progress(s,q,p)>=q.target).length,0);const key=JSON.stringify([s.coins,s.avatar,s.equip.frame,ready,s.chain.level,s.chain.progress,s.chain.metric,s.chain.target,T('en','ru')]);if(last===key)return;last=key;
 const p=hud.querySelector('[data-qh=profile]'),c=hud.querySelector('[data-qh=coins]'),q=hud.querySelector('[data-qh=quests]');
 p.innerHTML=(V?V.portrait(s.avatar,s.equip.frame,true):'👤')+'<span>'+T('Profile','Профиль')+'</span>';
 c.innerHTML=(C?C.icon(0):'🪙')+'<span><b>'+s.coins.toLocaleString(T('en-US','ru-RU'))+'</b><small>'+T('Coins','Монеты')+'</small></span>';
 q.innerHTML=(C?C.icon(3):'📅')+'<span>'+T('Quests','Задания')+'<small>'+T('Lv.','Ур.')+' '+s.chain.level+' · '+s.chain.progress+'/'+s.chain.target+'</small></span>'+(ready?'<b class="cu-qh-count">'+ready+'</b>':'');
 q.title=E.chainText(s.chain);q.setAttribute('aria-label',T('Quests','Задания')+' · '+E.chainText(s.chain)+' · '+s.chain.progress+'/'+s.chain.target+(ready?' · '+ready+' '+T('ready to claim','можно получить'):''));
 c.setAttribute('aria-label',s.coins+' '+T('coins · open shop','монет · магазин'));
}
function next(){if(!queue.length){toast?.remove();toast=null;return;}const items=queue.shift();if(!toast){toast=document.createElement('aside');toast.className='cu-quest-toast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');toast.setAttribute('translate','no');document.body.append(toast)}
 toast.replaceChildren();const icon=document.createElement('span');icon.className='cu-qh-toast-art';icon.innerHTML=C?C.icon(6):'🏆';toast.append(icon);const body=document.createElement('div');body.className='cu-qh-toast-copy';const title=document.createElement('strong');title.textContent=items.length>1?T('Quests completed!','Задания выполнены!'):T('Quest completed!','Задание выполнено!');body.append(title);for(const item of items){const line=document.createElement('div');line.className='cu-qh-toast-line';line.textContent=(item.period==='chain'?T('Endless','Бесконечное'):item.period==='day'?T('Daily','День'):T('Weekly','Неделя'))+' · '+item.text;body.append(line)}const reward=document.createElement('small');const auto=items.filter(i=>i.auto).reduce((n,i)=>n+i.reward,0),claim=items.filter(i=>!i.auto).reduce((n,i)=>n+i.reward,0);reward.textContent=[auto?'🪙 +'+auto+' '+T('coins added automatically','монет начислено'):null,claim?'🪙 '+claim+' '+T('coins ready to claim','монет к получению'):null].filter(Boolean).join(' · ');body.append(reward);toast.append(body);clearTimeout(timer);timer=setTimeout(next,items.length>2?7500:5000);
}
window.addEventListener('cu-quest-completed',e=>{if(!Array.isArray(e.detail)||!e.detail.length)return;queue.push(e.detail);if(!toast)next()});
function init(){const menu=document.getElementById('menu');if(menu){hud=document.createElement('nav');hud.className='cu-quest-hud';hud.setAttribute('aria-label','Player shortcuts');hud.setAttribute('translate','no');for(const [id,href] of [['profile','profile.html'],['coins','club.html#shop'],['quests','club.html#quests']]){let a=document.createElement('a');a.dataset.qh=id;a.href=href;hud.append(a)}menu.prepend(hud);update();window.addEventListener('cu-economy-change',update);window.addEventListener('app-language',update);window.addEventListener('pageshow',update);window.addEventListener('storage',e=>{if(!e.key||[E.KEY,'card-universe-app-language'].includes(e.key))update()});document.addEventListener('visibilitychange',()=>{if(!document.hidden)update()});setInterval(update,60000)}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
