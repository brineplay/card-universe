// 6.7 Daily reward on the home page: claim coins once a UTC day, build a streak.
(()=>{'use strict';
const E=window.CUEconomy,root=document.getElementById('cuDaily');if(!E?.loginInfo||!root)return;
const T=(a,b)=>E.T(a,b),fmt=n=>Number(n||0).toLocaleString();let busy=false,flash='';
function untilReset(){const d=new Date(),next=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()+1),m=Math.max(1,Math.round((next-Date.now())/60000));return (m>=60?Math.floor(m/60)+T('h ','ч '):'')+m%60+T('m','м')}
function render(){
 let x;try{x=E.loginInfo()}catch(e){return}
 root.hidden=false;root.classList.toggle('done',x.claimed);
 const days=x.rewards.map((n,i)=>{const d=i+1,state=x.claimed?(d<=x.day?'got':d===x.day+1?'next':''):(d<x.nextDay?'got':d===x.nextDay?'today':'');return `<li class="${state}${d===7?' big':''}"><small>${T('Day','День')} ${d}</small><b>${d===7?'🎁':'🪙'}</b><span>${fmt(n)}</span></li>`}).join('');
 const streak=x.streak?`🔥 ${x.streak} ${T(x.streak===1?'day streak':'day streak','дн. подряд')}`:T('Start a streak today','Начните серию сегодня');
 root.innerHTML=`<div class="cu-daily-head"><div><strong>${T('Daily reward','Ежедневная награда')}</strong><small>${streak}${x.best>x.streak?' · '+T('best','рекорд')+' '+x.best:''}</small></div><button type="button" class="cu-daily-claim"${x.claimed||busy?' disabled':''}>${x.claimed?T('Next in ','Следующая через ')+untilReset():busy?T('Claiming…','Получение…'):T('Claim','Забрать')+' '+fmt(x.reward)+' 🪙'}</button></div><ol class="cu-daily-days" aria-label="${T('7-day reward cycle','Награды за 7 дней')}">${days}</ol><p class="cu-daily-note" role="status">${flash||(x.claimed?T('Come back tomorrow to keep your streak. Day 7 pays the most.','Возвращайтесь завтра, чтобы не прервать серию. На 7-й день награда больше всего.'):T('Claim every day in a row: the reward grows up to day 7. Missing a day starts again at day 1.','Забирайте награду каждый день подряд: она растёт до 7-го дня. Пропуск начинает серию заново.'))}</p>`;
 root.querySelector('.cu-daily-claim').onclick=claim;
}
async function claim(){
 if(busy)return;busy=true;flash='';render();let r;
 try{r=window.CUCloud?.claimReward?await window.CUCloud.claimReward({type:'login'}):E.claimRewardLocal({type:'login'})}catch(e){r={ok:false,message:e?.message}}
 busy=false;flash=r?.ok?T('+'+fmt(r.reward)+' coins! See you tomorrow.','+'+fmt(r.reward)+' монет! До завтра.'):(r?.message||T('Could not claim right now. Try again.','Не удалось получить награду. Попробуйте ещё раз.'));
 render();if(r?.ok)root.classList.add('pop'),setTimeout(()=>root.classList.remove('pop'),900);
}
window.addEventListener('cu-economy-change',()=>{if(!busy)render()});window.addEventListener('app-language',render);window.addEventListener('pageshow',render);
setInterval(()=>{if(!busy&&document.visibilityState!=='hidden')render()},60000);render();
})();
