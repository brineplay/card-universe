// Notifications (Web Push, no Firebase). 6.10 added two reminders (daily reward at 6 PM
// on this device's clock, weekend Arena cup 10 minutes before); 7.2 adds notifications
// about people (messages, friend requests, game challenges, club news) and new content
// (new quests around noon, season pass news), each with its own switch.
// Settings shows the switches (#cuReminders). Other pages refresh the subscription now
// and then (so the server knows the language and the account) and may show a friendly
// prompt once in a while, before the browser's own permission question.
// iPhone and iPad: notifications work only for the app added to the Home Screen
// (iOS 16.4 or later); there the prompt explains how to add it.
(()=>{'use strict';
const KEY='cu-reminders-v1',SYNC='cu-reminders-sync',ASK='cu-notify-ask',root=document.getElementById('cuReminders');
const SOCIAL=['messages','friends','challenges','club'],CONTENT=['quests','season'],ALL=['daily','weekend',...SOCIAL,...CONTENT];
const read=()=>{let v={};try{v=JSON.parse(localStorage.getItem(KEY)||'{}')||{}}catch(e){}const o={};for(const k of ALL)o[k]=v[k]===true;return o};
const write=v=>{try{localStorage.setItem(KEY,JSON.stringify(v))}catch(e){}};
const anyOn=p=>ALL.some(k=>p[k]);
const lang=()=>{try{return window.CardLocales?.get()||'en'}catch(e){return 'en'}};
const supported=()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window&&window.isSecureContext;
const ios=()=>/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
const user=()=>window.CUCloud?.user||null;
const member=()=>user()?.emailVerified===true;
// Signed out for sure (not just "the account is still loading").
const signedOut=()=>window.CUCloud?.authReady===true&&!user();
let backend=null;const sdk=()=>backend||(backend=import('./cu-backend.js?v=7102'));
let keyPromise=null;
function key(){return keyPromise||(keyPromise=(async()=>{const m=await sdk();if(!m.api.base)return null;const r=await fetch(m.api.base+'/v1/push/key',{cache:'no-store'}).then(r=>r.json()).catch(()=>null);return r&&r.enabled?r.publicKey:null})().catch(()=>null))}
function bytes(b64){const s=atob((b64+'='.repeat((4-b64.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(s,c=>c.charCodeAt(0))}
async function post(path,body){const m=await sdk();if(user()){try{return await m.api.call('POST',path,body)}catch(e){if(e?.code!=='unauthenticated')throw e}}
 const r=await fetch(m.api.base+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});if(!r.ok){const x=await r.json().catch(()=>({}));throw Object.assign(new Error(x.message||'Request failed'),{code:x.code})}return r.json()}
async function subscription(create){const reg=await navigator.serviceWorker.ready;let s=await reg.pushManager.getSubscription();if(s||!create)return s;const k=await key();if(!k)throw new Error('off');return reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(k)})}
const stamp=()=>new Date().toISOString().slice(0,10)+'|'+lang()+'|'+(user()?.uid||'');
async function sync(prefs=read(),create=false){
 if(!supported())return;
 if(!anyOn(prefs)){const s=await subscription(false).catch(()=>null);if(s){await post('/v1/push/unsubscribe',{endpoint:s.endpoint}).catch(()=>{});await s.unsubscribe().catch(()=>{})}return}
 if(Notification.permission!=='granted')return;
 const s=await subscription(create);if(!s)return;
 await post('/v1/push/subscribe',{subscription:s.toJSON(),lang:lang(),tz:-new Date().getTimezoneOffset(),daily:prefs.daily,weekend:prefs.weekend,topics:[...SOCIAL,...CONTENT].filter(k=>prefs[k]),...(signedOut()?{signedOut:true}:{})});
 try{localStorage.setItem(SYNC,stamp())}catch(e){}
}
// Every page: refresh once a day, or when the language or account changes.
function maybeSync(){const p=read();if(!anyOn(p)||!supported()||Notification.permission!=='granted')return;let last='';try{last=localStorage.getItem(SYNC)||''}catch(e){}
 if(last!==stamp())sync(p).catch(()=>{})}
window.addEventListener('app-language',()=>setTimeout(maybeSync,500));window.addEventListener('cu-cloud-status',()=>{setTimeout(maybeSync,1500);if(root)setTimeout(render,0)});setTimeout(maybeSync,3000);

// Turn notifications on from a tap (the browser asks only after a user gesture).
// Recommended set: everything, but the social types only for players with an account.
async function enable(picked){
 if(Notification.permission!=='granted'){const r=await Notification.requestPermission();if(r!=='granted')return r==='denied'?'denied':'dismissed'}
 const p=read();for(const k of picked||ALL)p[k]=true;
 await sync(p,true);write(p);return 'on';
}

// ---- the friendly prompt (Home, Arena, Clubs) -------------------------------------
// Shown at most every 14 days and at most 3 times, never during the app tour or on the
// first day, and never when notifications are already on or blocked.
function askState(){try{return JSON.parse(localStorage.getItem(ASK)||'{}')||{}}catch(e){return {}}}
function saveAsk(v){try{localStorage.setItem(ASK,JSON.stringify(v))}catch(e){}}
function firstSeen(){const a=askState();if(!a.first){a.first=Date.now();saveAsk(a)}return a.first}
function css(){if(document.getElementById('cuNotifyCss'))return;const s=document.createElement('style');s.id='cuNotifyCss';s.textContent=
`.cu-notify-ask{position:fixed;inset:0;z-index:1300;display:flex;align-items:flex-end;justify-content:center;background:#050b08b3;padding:12px;padding-bottom:max(12px,env(safe-area-inset-bottom));animation:cuNotifyFade .2s ease-out}
.cu-notify-ask>div{width:100%;max-width:440px;background:linear-gradient(165deg,#25392d,#18271f);border:1px solid #5d7563;border-radius:22px;padding:22px 20px 18px;box-shadow:0 20px 60px #000b;color:#f6efdf;animation:cuNotifyUp .25s ease-out}
.cu-notify-ask .cu-notify-bell{width:54px;height:54px;border-radius:16px;display:grid;place-items:center;font-size:30px;background:#344b39;border:1px solid #ffffff22;margin-bottom:12px}
.cu-notify-ask h2{margin:0 0 8px;font-size:22px;letter-spacing:-.5px}
.cu-notify-ask p{margin:0 0 12px;color:#d2dcd0;line-height:1.5;font-size:14px}
.cu-notify-ask ul,.cu-notify-ask ol{margin:0 0 16px;padding:0 0 0 2px;list-style:none;display:grid;gap:8px;font-size:14px;color:#e8ede4}
.cu-notify-ask li{display:flex;gap:10px;align-items:flex-start;line-height:1.4}.cu-notify-ask li b{flex:none;width:22px;text-align:center}
.cu-notify-ask .cu-notify-actions{display:flex;flex-direction:column;gap:8px}
.cu-notify-ask .cu-notify-actions button{width:100%;min-height:48px;font-size:15px;border-radius:13px}
.cu-notify-ask .cu-notify-later{background:transparent;border:1px solid #ffffff2a;color:#d2dcd0;box-shadow:none}
@media (min-width:700px){.cu-notify-ask{align-items:center}}
@media (prefers-reduced-motion:reduce){.cu-notify-ask,.cu-notify-ask>div{animation:none}}
@keyframes cuNotifyFade{from{opacity:0}}@keyframes cuNotifyUp{from{transform:translateY(30px);opacity:0}}
.cu-notify-row-test{display:flex;justify-content:flex-end;padding:0 15px 14px}.cu-notify-row-test button{flex:none;min-height:38px;font-size:13px;padding:6px 14px}
.cu-settings-group h3.cu-notify-sub{margin:0;font-size:11px;font-weight:750;color:#b9c8bb;padding:12px 15px 0;letter-spacing:.6px;text-transform:uppercase}`;document.head.appendChild(s)}
function sheet(html,wire){css();const el=document.createElement('div');el.className='cu-notify-ask';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-labelledby','cuNotifyTitle');el.innerHTML='<div>'+html+'</div>';
 const close=()=>{el.remove();document.removeEventListener('keydown',esc)},esc=e=>{if(e.key==='Escape'){later();close()}};
 let later=()=>{};el.addEventListener('click',e=>{if(e.target===el){later();close()}});document.addEventListener('keydown',esc);document.body.appendChild(el);
 wire(el,close,f=>later=f);el.querySelector('button')?.focus({preventScroll:true});return el}
const PERKS=()=>(member()?[['💬','When a friend sends you a message'],['👋','When someone sends you a friend request'],['⚔️','When a friend challenges you to a game'],['🛡️','When your club finishes a quest'],['📜','When new quests are ready']]
 :[['📜','When new quests are ready'],['🎁','When your daily reward is waiting'],['🏆','Before the weekend Arena cup'],['💬','Messages and friend requests too, once you sign in']]);
function showAsk(from){
 const a=askState();a.n=(a.n||0)+1;a.at=Date.now();saveAsk(a);
 if(ios()&&!standalone()){
  sheet(`<span class="cu-notify-bell" aria-hidden="true">📲</span><h2 id="cuNotifyTitle">Get notifications on your iPhone</h2><p>Apple only sends notifications to games added to the Home Screen. It takes a few seconds:</p><ol><li><b>1</b><span>Tap the Share button in Safari</span></li><li><b>2</b><span>Choose “Add to Home Screen”</span></li><li><b>3</b><span>Open Card Universe from your Home Screen and turn notifications on</span></li></ol><div class="cu-notify-actions"><button type="button" class="primary" data-ok>Got it</button></div>`,(el,close)=>{el.querySelector('[data-ok]').onclick=close});
  return}
 sheet(`<span class="cu-notify-bell" aria-hidden="true">🔔</span><h2 id="cuNotifyTitle">Don’t miss a thing</h2><p>Card Universe can let you know:</p><ul>${PERKS().map(([i,t])=>`<li><b aria-hidden="true">${i}</b><span>${t}</span></li>`).join('')}</ul><p>You choose exactly which ones in Settings, and you can turn them off at any time.</p><div class="cu-notify-actions"><button type="button" class="primary" data-ok>Turn on notifications</button><button type="button" class="cu-notify-later" data-later>Not now</button></div>`,(el,close,onLater)=>{
  el.querySelector('[data-later]').onclick=close;
  el.querySelector('[data-ok]').onclick=async e=>{e.target.disabled=true;let r='error';try{r=await enable(member()?ALL:['daily','weekend',...CONTENT])}catch(_){}
   if(r==='on'){const s=askState();s.done=true;saveAsk(s);close();return}
   const p=el.querySelector('p:last-of-type');if(p)p.textContent=r==='denied'?'Notifications are blocked for Card Universe. Allow them in your browser or phone settings, then try again.':r==='dismissed'?'No problem. You can turn them on later in Settings.':'Couldn’t turn notifications on. Check your connection and try again.';
   e.target.hidden=true;el.querySelector('[data-later]').textContent='Close'};
 });
}
async function maybeAsk(){
 if(root||!document.body.dataset||document.querySelector('.cu-notify-ask'))return;
 const a=askState(),now=Date.now();if(a.done||(a.n||0)>=3||(a.at&&now-a.at<14*86400000))return;
 if(now-firstSeen()<20*3600000&&!member())return;
 try{if(window.CUEconomy?.tourDone&&!window.CUEconomy.tourDone())return}catch(e){}
 if(document.visibilityState==='hidden'||document.querySelector('dialog[open],.cu-tour-open,.cu-tour-actions,body.cu-sheet-open'))return;
 const iosAdd=ios()&&!standalone();
 if(!iosAdd){if(!supported()||Notification.permission!=='default'||anyOn(read()))return}
 else if((a.n||0)>=2)return;
 if(!(await key()))return;
 showAsk();
}
if(!root){firstSeen();if(/(^|\/)(index\.html)?$|arena\.html$|clubs\.html$/.test(location.pathname))setTimeout(()=>maybeAsk().catch(()=>{}),6000);return}

// ---- Settings → Notifications ------------------------------------------------------
let busy=false,note='',testNote='';
const ROWS={messages:['💬','Messages','When someone sends you a private message'],friends:['👋','Friend requests','New requests, and when someone accepts yours'],challenges:['⚔️','Game invitations','When a friend invites you to a game or to their table'],club:['🛡️','Club','Club quests finished, invitations and join requests'],
 quests:['📜','New quests','Around noon, when new daily and weekly quests are ready'],daily:['🎁','Daily reward','A reminder at 6 PM when you haven’t claimed it yet'],weekend:['🏆','Weekend Arena cup','10 minutes before the Saturday and Sunday cups'],season:['⏳','Season pass','When a new season starts and 3 days before it ends']};
function render(){
 if(root.hidden)return;css();
 const p=read(),ok=supported(),perm=ok?Notification.permission:'default',blocked=ok&&perm==='denied',on=ok&&perm==='granted'&&anyOn(p);
 let help='';
 if(!ok)help=ios()&&!standalone()?'On iPhone and iPad, add Card Universe to your Home Screen first (Share → Add to Home Screen), then open it from there and turn notifications on.':'This browser can’t show notifications.';
 else if(blocked)help='Notifications are blocked for Card Universe. Allow them in your browser or phone settings, then try again.';
 const dis=!ok||blocked||busy?' disabled':'';
 const row=k=>{const [icon,title,sub]=ROWS[k],v=p[k]&&on;return `<div class="cu-setting-row"><span class="cu-setting-icon" aria-hidden="true">${icon}</span><div class="cu-setting-copy"><strong>${title}</strong><small>${sub}</small></div><button type="button" data-k="${k}" aria-pressed="${v}"${dis}>${v?'On':'Off'}</button></div>`};
 const master=on?'':`<div class="cu-setting-row"><span class="cu-setting-icon" aria-hidden="true">🔔</span><div class="cu-setting-copy"><strong>Turn on notifications</strong><small>${member()?'Messages, friends, challenges, your club and new quests':'New quests, your daily reward, the weekend cup and the season pass'}</small></div><button type="button" class="primary" data-all${dis}>Turn on</button></div>`;
 const people=member()?SOCIAL.map(row).join(''):`<a href="account.html" class="cu-setting-row"><span class="cu-setting-icon" aria-hidden="true">💬</span><div class="cu-setting-copy"><strong>Messages, friends and clubs</strong><small>Sign in to get notifications about messages, friend requests, challenges and your club</small></div><span class="cu-setting-end">›</span></a>`;
 root.innerHTML=`<h2>Notifications</h2>${master}<h3 class="cu-notify-sub">People</h3>${people}<h3 class="cu-notify-sub">Game</h3>${['quests','daily','weekend','season'].map(row).join('')}${on?`<div class="cu-notify-row-test"><button type="button" data-test${busy?' disabled':''}>Send a test notification</button></div>`:''}${help||note||testNote?`<p class="cu-reminder-note" role="status">${note||testNote||help}</p>`:''}`;
 root.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>toggle(b.dataset.k));
 const all=root.querySelector('[data-all]');if(all)all.onclick=turnOnAll;
 const t=root.querySelector('[data-test]');if(t)t.onclick=test;
}
const failText=e=>e?.message==='off'?'Notifications aren’t available right now.':'Couldn’t turn notifications on. Check your connection and try again.';
async function turnOnAll(){
 if(busy)return;busy=true;note=testNote='';render();
 try{const r=await enable(member()?ALL:['daily','weekend',...CONTENT]);if(r==='denied')note='Notifications are blocked for Card Universe. Allow them in your browser or phone settings, then try again.';else if(r==='dismissed')note='Allow notifications to get them.';else{const a=askState();a.done=true;saveAsk(a)}}
 catch(e){note=failText(e)}
 busy=false;render();
}
async function toggle(which){
 if(busy)return;const p=read(),was=Notification.permission==='granted'&&anyOn(p);
 // Off overall: every switch shows Off, so the first tap turns that one on.
 if(!was)for(const k of ALL)p[k]=false;
 p[which]=!(was&&read()[which]);busy=true;note=testNote='';render();
 try{
  if(p[which]&&Notification.permission!=='granted'){const r=await Notification.requestPermission();if(r!=='granted'){p[which]=false;note=r==='denied'?'Notifications are blocked for Card Universe. Allow them in your browser or phone settings, then try again.':'Allow notifications to get them.'}}
  if(p[which]||!anyOn(p)||Notification.permission==='granted')await sync(p,true);
  write(p);
 }catch(e){p[which]=false;write(p);note=failText(e)}
 busy=false;render();
}
async function test(){
 if(busy)return;busy=true;testNote='';render();
 try{const s=await subscription(false);if(!s)throw new Error('no');await post('/v1/push/test',{endpoint:s.endpoint,lang:lang()});testNote='Sent. It should arrive in a few seconds. On a phone, lock the screen to see it.'}
 catch(e){testNote=e?.code==='resource-exhausted'?'Wait a minute before sending another test.':'Couldn’t send a test notification. Turn notifications off and on again.'}
 busy=false;render();
}
root.hidden=true;key().then(k=>{if(!k)return;root.hidden=false;render()}).catch(()=>{});
})();
