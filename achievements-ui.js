// Mobile-first achievement cabinet, collection details and unlocked quest lines.
(()=>{'use strict';
const E=window.CUEconomy,A=E?.Achievements;if(!A)return;
const T=E.T,$=id=>document.getElementById(id),safe=v=>String(v).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const n=v=>Number(v).toLocaleString(T('en-US','ru-RU')),label=x=>T(x.name,x.ru);
let selected=null,filter='all',search='',badgeFilter='all',onChange=()=>{},announce=()=>{},claimBusy=false,claimNotice='';
const track=(v,max)=>'<div class="ach-track" role="progressbar" aria-label="'+T('Progress','Прогресс')+'" aria-valuemin="0" aria-valuemax="'+max+'" aria-valuenow="'+Math.min(max,v)+'"><i style="width:'+Math.min(100,v/max*100)+'%"></i></div>';
const medal=(icon,tier=0,unlocked=true,mini=false)=>'<span aria-hidden="true" class="ach-medal ach-tier-'+tier+(unlocked?'':' ach-locked')+(mini?' ach-mini':'')+'"><span>'+safe(icon)+'</span></span>';
function btn(text,fn,klass='ach-btn'){let b=document.createElement('button');b.type='button';b.className=klass;b.textContent=text;b.addEventListener('click',fn);if(klass.includes('ach-gold')){b.dataset.rewardClaim='';b.disabled=claimBusy}return b}
function claimStatus(){
 const box=$('achClaimStatus');if(!box)return;
 const cloud=window.CUCloud,kind=cloud?.state?.kind;
 const label=claimBusy?(cloud?.rewardPhase==='waiting'?T('Reward queued · finishing previous cloud save…','Награда в очереди · завершаем сохранение…'):T('Saving reward to your account…','Сохраняем награду в аккаунт…')):claimNotice||
  (kind==='saved'?T('☁ Account rewards synced','☁ Награды синхронизированы'):kind==='guest'?T('Rewards save on this device','Награды сохраняются на устройстве'):kind==='offline'||kind==='denied'?T('Account is offline. Reconnect to claim cloud rewards.','Аккаунт не в сети. Подключитесь для получения наград.'):T('☁ Connecting to account…','☁ Подключение к аккаунту…'));
 box.textContent=label;box.dataset.busy=String(claimBusy);
 for(const b of document.querySelectorAll('[data-reward-claim]'))b.disabled=claimBusy;
}
async function claimOperation(op){
 if(claimBusy)return;
 claimBusy=true;claimNotice='';claimStatus();
 let r;try{r=window.CUCloud?.claimReward?await window.CUCloud.claimReward(op):E.claimRewardLocal(op)}catch(e){r={ok:false,message:e?.message||T('Could not save reward.','Не удалось сохранить награду.')}}
 claimBusy=false;
 if(r.ok){
  claimNotice='✓ '+(r.cloud?T('Saved to cloud account','Сохранено в облаке'):T('Saved on this device','Сохранено на устройстве'))+' · +'+n(r.reward)+' 🪙';
  announce(claimNotice+(op.type==='collection'?' · '+T('Special quests unlocked!','Особые задания открыты!'):''))
 }else{
  claimNotice=r.message||T('Reward unavailable. Refresh and try again.','Награда недоступна. Повторите попытку.');announce(claimNotice)
 }
 onChange();claimStatus();
}
function claim(set,id){return claimOperation({type:'badge',setId:id==='all-global'?null:set,badgeId:id==='all-global'?null:id})}
function profile(){
 let root=$('achievements');if(!root)return;
 let s=E.state(),v=A.summary(s);
 root.innerHTML='<a class="ach-profile-link" href="club.html#achievements">'+medal('🏆',2,true,true)+'<div><strong>'+n(v.unlocked)+' / '+n(v.total)+' '+T('achievements','достижений')+'</strong><small>'+n(v.complete)+' / '+n(v.setTotal)+' '+T('collections completed','коллекций завершено')+'</small>'+track(v.unlocked,v.total)+'</div><span class="ach-chevron">›</span></a>'+(v.ready+v.available?'<p class="ach-ready-text">🪙 '+n(v.ready+v.available)+' '+T('rewards ready to claim','наград к получению')+'</p>':'');
}
function reset(){selected=null;filter='all';search='';badgeFilter='all'}
function overview(root,s){
 let v=A.summary(s);
 root.innerHTML='<section class="ach-hero"><div class="ach-hero-art">'+medal('🏆',4,true)+'</div><div class="ach-hero-copy"><h2>'+T('Achievement cabinet','Коллекция достижений')+'</h2><strong>'+n(v.unlocked)+' <span>/ '+n(v.total)+'</span></strong>'+track(v.unlocked,v.total)+'<p>'+n(v.complete)+' / '+n(v.setTotal)+' '+T('collections finished','коллекций завершено')+'</p></div></section><div class="ach-metrics"><div><b>'+n(v.claimed)+'</b><span>'+T('Rewards claimed','Награды получены')+'</span></div><div><b>'+n(v.ready+v.available)+'</b><span>'+T('Rewards ready','Награды готовы')+'</span></div><div><b>'+n(v.collections)+'</b><span>'+T('Quest lines unlocked','Линии заданий открыты')+'</span></div></div><div id="achGlobalClaim"></div><div class="ach-controls"><label class="ach-search-label"><span>🔎</span><input id="achSearch" type="search" placeholder="'+T('Search collections','Найти коллекцию')+'" aria-label="'+T('Search collections','Найти коллекцию')+'"></label><div class="ach-filters" id="achFilters"></div></div><div id="achGrid"></div>';
 const claimBox=$('achGlobalClaim');if(v.ready)claimBox.append(btn('🪙 '+T('Claim all achievement rewards','Получить все награды достижений')+' ('+v.ready+')',()=>claim(null,'all-global'),'ach-btn ach-gold ach-wide'));
 const input=$('achSearch');input.value=search;input.addEventListener('input',()=>{search=input.value;renderSets(s)});
 for(const [id,name,rn] of [['all','All','Все'],['ready','Rewards ready','Награды'],['progress','In progress','В процессе'],['complete','Completed','Готово']]){
  let b=btn(T(name,rn),()=>{filter=id;for(const c of $('achFilters').children){c.classList.toggle('on',c===b);c.setAttribute('aria-pressed',String(c===b))}renderSets(s)},'ach-filter'+(filter===id?' on':''));b.setAttribute('aria-pressed',String(filter===id));$('achFilters').append(b)
 }renderSets(s);
}
function renderSets(s){
 const grid=$('achGrid');grid.replaceChildren();let found=0;
 for(const [group,names] of Object.entries(A.groups)){
  const items=A.sets.filter(x=>x.category===group).map(x=>({x,v:A.completion(s,x)})).filter(({x,v})=>{
   if(filter==='ready'&&!v.ready&&!(v.complete&&!v.collectionClaimed)||filter==='progress'&&v.complete||filter==='complete'&&!v.complete)return false;
   return !search.trim()||(x.name+' '+x.ru+' '+names.join(' ')+' '+x.badges.map(b=>b.name+' '+b.ru+' '+A.text(b.metric,b.target)).join(' ')).toLowerCase().includes(search.trim().toLowerCase());
  });
  if(!items.length)continue;found+=items.length;
  const section=document.createElement('section');section.className='ach-group';const h=document.createElement('h2');h.textContent=T(...names);section.append(h);
  const list=document.createElement('div');list.className='ach-set-grid';
  for(const {x,v} of items){
   let card=btn('',()=>{selected=x.id;badgeFilter='all';onChange();window.scrollTo(0,0)},'ach-set-card'+(v.complete?' ach-set-finished':''));
   card.innerHTML='<div class="ach-set-top">'+medal(x.icon,v.complete?4:Math.min(4,Math.floor(v.unlocked/v.total*5)),true,true)+'<div>'+ (v.complete?'✓ '+T('Complete','Готово'):v.ready?'🪙 '+v.ready+' '+T('ready','готово'):n(v.unlocked)+' / '+n(v.total))+'</div></div><h3>'+safe(label(x))+'</h3>'+track(v.unlocked,v.total)+'<small>'+n(v.unlocked)+'/'+n(v.total)+' · 🪙 '+n(v.reward)+' '+T('set reward','за набор')+'</small>';
   list.append(card)
  }section.append(list);grid.append(section);
 }if(!found){let p=document.createElement('p');p.className='ach-empty';p.textContent=T('No matching collections. Try another search or filter.','Коллекции не найдены. Измените поиск или фильтр.');grid.append(p)}
}
function details(root,s,x){
 let v=A.completion(s,x),claimed=new Set(s.achievements?.claimed||[]);
 root.innerHTML='<div class="ach-detail-top" id="achBack"></div><section class="ach-hero ach-detail-hero"><div class="ach-hero-art">'+medal(x.icon,v.complete?4:2,true)+'</div><div class="ach-hero-copy"><h2>'+safe(label(x))+'</h2><strong>'+n(v.unlocked)+' <span>/ '+v.total+'</span></strong>'+track(v.unlocked,v.total)+'<p>'+n(v.claimed)+' '+T('rewards claimed','наград получено')+'</p></div></section><section class="ach-set-reward"><div><h3>🎁 '+T('Collection reward','Награда за коллекцию')+'</h3><strong>🪙 '+n(v.reward)+'</strong><p>'+T('Unlock every badge in this set to open a bonus quest line with 3 stages.','Откройте все значки набора, чтобы получить линию из 3 специальных заданий.')+'</p></div><div id="achSetClaim"></div></section><div class="ach-detail-actions" id="achDetailActions"></div><div class="ach-filters" id="achBadgeFilters"></div><div class="ach-badge-grid" id="achBadges"></div>';
 $('achBack').append(btn('← '+T('All collections','Все коллекции'),()=>{selected=null;onChange();window.scrollTo(0,0)}));
 const setClaim=$('achSetClaim');
 if(v.collectionClaimed){
  let a=document.createElement('a');a.href='club.html#quests';a.className='ach-btn ach-gold';a.textContent='✓ '+T('View special quests','Особые задания');setClaim.append(a)
 }else if(v.complete)setClaim.append(btn(T('Claim reward & unlock quests','Получить награду и задания'),()=>claimOperation({type:'collection',id:x.id}),'ach-btn ach-gold'));
 else {let p=document.createElement('span');p.className='ach-muted';p.textContent='🔒 '+n(v.total-v.unlocked)+' '+T('badges left','значков осталось');setClaim.append(p)}
 if(v.ready)$('achDetailActions').append(btn('🪙 '+T('Claim all ready rewards','Получить готовые награды')+' ('+v.ready+')',()=>claim(x.id),'ach-btn ach-gold'));
 function badges(){
  let list=$('achBadges');list.replaceChildren();
  for(const b of x.badges){
   let isClaimed=claimed.has(b.id),p=Math.min(b.target,A.value(s,b.metric)),unlocked=isClaimed||p>=b.target;
   if(badgeFilter==='locked'&&unlocked||badgeFilter==='unlocked'&&!unlocked||badgeFilter==='ready'&&(!unlocked||isClaimed))continue;
   if(isClaimed)p=b.target;
   let item=document.createElement('article');item.className='ach-badge-card'+(unlocked?' ach-earned':'');
   item.innerHTML='<div class="ach-badge-heading">'+medal(b.icon,b.tier,unlocked)+'<div><small class="ach-rarity ach-rarity-'+b.tier+'">'+safe(T(A.tiers[b.tier],A.tiersRU[b.tier]))+'</small><h3>'+safe(label(b))+'</h3></div></div><p>'+safe(A.text(b.metric,b.target))+'</p>'+track(p,b.target)+'<div class="ach-badge-bottom"><span>'+n(p)+' / '+n(b.target)+'</span><strong>🪙 '+n(b.reward)+'</strong></div><div class="ach-badge-state"></div>';
   const tail=item.lastElementChild;
   if(unlocked&&!isClaimed)tail.append(btn(T('Claim reward','Забрать награду'),()=>claim(x.id,b.id),'ach-btn ach-gold ach-wide'));
   else {let status=document.createElement('span');status.className='ach-status'+(isClaimed?' claimed':'');status.textContent=isClaimed?'✓ '+T('Claimed','Получено'):'🔒 '+T('Locked','Закрыто');tail.append(status)}
   list.append(item)
  }if(!list.children.length){let p=document.createElement('p');p.className='ach-empty';p.textContent=T('Nothing in this filter yet.','Пока здесь пусто.');list.append(p)}
 }
 for(const [id,name,rn] of [['all','All','Все'],['ready','Ready','Готовые'],['unlocked','Unlocked','Открытые'],['locked','Locked','Закрытые']]){
  let b=btn(T(name,rn),()=>{badgeFilter=id;for(const c of $('achBadgeFilters').children){c.classList.toggle('on',c===b);c.setAttribute('aria-pressed',String(c===b))}badges()},'ach-filter'+(badgeFilter===id?' on':''));b.setAttribute('aria-pressed',String(badgeFilter===id));$('achBadgeFilters').append(b)
 }badges()
}
function render(root,s,refresh,toast){
 onChange=refresh;announce=toast;
 const x=A.sets.find(x=>x.id===selected);if(x)details(root,s,x);else overview(root,s);let status=document.createElement('p');status.id='achClaimStatus';status.className='ach-claim-status';status.setAttribute('role','status');root.prepend(status);claimStatus();
}
function special(root,s){
 const panel=document.createElement('section');panel.className='club-panel ach-special-panel';
 const lines=A.specialList(s),active=lines.filter(x=>x.active),done=lines.filter(x=>!x.active);
 panel.innerHTML='<div class="ach-special-header">'+medal('✨',3,true,true)+'<div><h2>'+T('Special quest lines','Особые задания')+'</h2><small class="quiet">'+(active.length?n(active.length)+' '+T('active','активно')+' · '+n(done.length)+' '+T('finished','завершено'):T('Complete achievement collections to unlock these quests.','Завершайте коллекции достижений, чтобы открыть задания.'))+'</small></div><a class="ach-btn" href="club.html#achievements">'+T('Collections','Коллекции')+' ›</a></div>';
 for(const line of [...active,...done]){
  let x=line.set,q=line.active,card=document.createElement('article');card.className='ach-special-card';
  card.innerHTML='<div class="ach-special-title">'+medal(x.icon,3,true,true)+'<div><h3>'+safe(label(x))+'</h3><small class="quiet">'+(q?T('Stage','Этап')+' '+q.level+' / '+x.steps.length:'✓ '+T('Quest line complete','Линия завершена'))+'</small></div></div><div class="ach-steps">'+x.steps.map((step,i)=>'<span class="'+(i<line.stage?'done':i===line.stage?'current':'')+'" title="'+safe(A.text(step.metric,step.target))+'">'+(i<line.stage?'✓':i+1)+'</span>').join('')+'</div>';
  if(q){card.insertAdjacentHTML('beforeend','<strong class="ach-special-goal">'+safe(q.text)+'</strong>'+track(q.progress,q.target)+'<div class="ach-badge-bottom"><span>'+n(q.progress)+' / '+n(q.target)+'</span><strong>🪙 +'+n(q.reward)+' '+T('auto','авто')+'</strong></div>');
   let anchorId=({dailyClaim:'cuDailyQuests',weeklyClaim:'cuWeeklyQuests',chainComplete:'cuEndlessQuests'})[q.metric];
   if(anchorId){card.append(btn(T('Go to quest','К заданию')+' ›',()=>$(anchorId)?.scrollIntoView({behavior:'smooth',block:'start'}),'ach-btn ach-wide'))}
   else {const a=document.createElement('a'),d=E.questDestination(s,q,'special');a.href=d.href;a.className='ach-btn ach-gold ach-wide';a.textContent='▶ '+T('Play','Играть')+' '+d.label;card.append(a)}
  }
  panel.append(card)
 }
 root.append(panel);
}
window.CUAchievementsUI={render,profile,special,reset};window.addEventListener('cu-cloud-status',claimStatus);window.addEventListener('cu-reward-status',claimStatus);
if($('achievements')){profile();window.addEventListener('cu-economy-change',profile);window.addEventListener('cu-cloud-applied',profile);window.addEventListener('app-language',profile);window.addEventListener('pageshow',profile)}
})();
