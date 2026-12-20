// 6.10 Reminders: a notification when the daily reward is ready (18:00 on this
// device's clock, skipped once claimed) and 10 minutes before the weekend Arena cup.
// Settings shows the switches (#cuReminders); other pages only refresh the
// subscription now and then, so the server knows the current language and account.
(()=>{'use strict';
const KEY='cu-reminders-v1',SYNC='cu-reminders-sync',root=document.getElementById('cuReminders');
const read=()=>{try{const v=JSON.parse(localStorage.getItem(KEY)||'{}');return{daily:v.daily===true,weekend:v.weekend===true}}catch(e){return{daily:false,weekend:false}}};
const write=v=>{try{localStorage.setItem(KEY,JSON.stringify(v))}catch(e){}};
const lang=()=>{try{return window.CardLocales?.get()||'en'}catch(e){return 'en'}};
const supported=()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window&&window.isSecureContext;
const ios=()=>/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
let backend=null;const sdk=()=>backend||(backend=import('./cu-backend.js?v=6100'));
async function key(){const m=await sdk();if(!m.api.base)return null;const r=await fetch(m.api.base+'/v1/push/key',{cache:'no-store'}).then(r=>r.json()).catch(()=>null);return r&&r.enabled?r.publicKey:null}
function bytes(b64){const s=atob((b64+'='.repeat((4-b64.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(s,c=>c.charCodeAt(0))}
async function post(path,body){const m=await sdk();if(window.CUCloud?.user){try{return await m.api.call('POST',path,body)}catch(e){if(e?.code!=='unauthenticated')throw e}}
 const r=await fetch(m.api.base+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw new Error('Request failed');return r.json()}
async function subscription(create){const reg=await navigator.serviceWorker.ready;let s=await reg.pushManager.getSubscription();if(s||!create)return s;const k=await key();if(!k)throw new Error('off');return reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(k)})}
async function sync(prefs=read(),create=false){
 if(!supported())return;
 if(!prefs.daily&&!prefs.weekend){const s=await subscription(false).catch(()=>null);if(s){await post('/v1/push/unsubscribe',{endpoint:s.endpoint}).catch(()=>{});await s.unsubscribe().catch(()=>{})}return}
 if(Notification.permission!=='granted')return;
 const s=await subscription(create);if(!s)return;
 await post('/v1/push/subscribe',{subscription:s.toJSON(),lang:lang(),tz:-new Date().getTimezoneOffset(),daily:prefs.daily,weekend:prefs.weekend});
 try{localStorage.setItem(SYNC,new Date().toISOString().slice(0,10)+'|'+lang()+'|'+(window.CUCloud?.user?.uid||''))}catch(e){}
}
// Every page: refresh once a day, or when the language or account changes.
function maybeSync(){const p=read();if(!p.daily&&!p.weekend||!supported()||Notification.permission!=='granted')return;let last='';try{last=localStorage.getItem(SYNC)||''}catch(e){}
 if(last!==new Date().toISOString().slice(0,10)+'|'+lang()+'|'+(window.CUCloud?.user?.uid||''))sync(p).catch(()=>{})}
window.addEventListener('app-language',()=>setTimeout(maybeSync,500));window.addEventListener('cu-cloud-status',()=>setTimeout(maybeSync,1500));setTimeout(maybeSync,3000);
if(!root)return;
let busy=false,note='';
function render(){
 const p=read(),ok=supported(),blocked=ok&&Notification.permission==='denied';
 let help='';
 if(!ok)help=ios()&&!standalone()?'On iPhone and iPad, add Card Universe to your Home Screen first (Share → Add to Home Screen), then open it from there and turn reminders on.':'This browser can’t show notifications.';
 else if(blocked)help='Notifications are blocked for Card Universe. Allow them in your browser or phone settings, then try again.';
 const row=(id,icon,title,sub,on)=>`<div class="cu-setting-row"><span class="cu-setting-icon">${icon}</span><div class="cu-setting-copy"><strong>${title}</strong><small>${sub}</small></div><button type="button" id="${id}" aria-pressed="${on}"${!ok||blocked||busy?' disabled':''}>${on?'On':'Off'}</button></div>`;
 root.innerHTML=`<h2>Reminders</h2>${row('cuRemindDaily','🎁','Daily reward','A reminder at 6 PM when you haven’t claimed it yet',p.daily&&ok)}${row('cuRemindWeekend','🏆','Weekend Arena cup','10 minutes before the Saturday and Sunday cups',p.weekend&&ok)}${help||note?`<p class="cu-reminder-note">${note||help}</p>`:''}`;
 root.querySelector('#cuRemindDaily').onclick=()=>toggle('daily');root.querySelector('#cuRemindWeekend').onclick=()=>toggle('weekend');
}
async function toggle(which){
 if(busy)return;const p=read();p[which]=!p[which];busy=true;note='';render();
 try{
  if(p[which]&&Notification.permission!=='granted'){const r=await Notification.requestPermission();if(r!=='granted'){p[which]=false;note=r==='denied'?'Notifications are blocked for Card Universe. Allow them in your browser or phone settings, then try again.':'Allow notifications to get reminders.'}}
  if(p[which]||(!p.daily&&!p.weekend)||Notification.permission==='granted')await sync(p,true);
  write(p);
 }catch(e){p[which]=false;write(p);note=e?.message==='off'?'Reminders aren’t available right now.':'Couldn’t turn reminders on. Check your connection and try again.'}
 busy=false;render();
}
root.hidden=true;key().then(k=>{if(!k)return;root.hidden=false;render()}).catch(()=>{});
})();
