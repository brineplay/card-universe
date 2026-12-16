(()=>{'use strict';
const $=id=>document.getElementById(id),form=$('policyForm'),E=window.CUEconomy,ADMIN='brineplaychannel@gmail.com';
let sdk,epoch=0,authorized=false,busy=false;
const defaults={daily:'balanced',weekly:'balanced',rewardPercent:100,announcement:''};
function status(t){$('status').hidden=!t;$('status').textContent=t}
function personalStatus(t){$('personalStatus').hidden=!t;$('personalStatus').textContent=t}
function gate(title,text){
 authorized=false;$('controls').hidden=true;$('gate').hidden=false;$('gateTitle').textContent=title;$('gateText').textContent=text;
 $('adminQuests').replaceChildren();$('adminBalance').textContent='—';personalStatus('');
}
function hint(){
 let d=form.elements.daily.value,w=form.elements.weekly.value;
 $('dailyHint').textContent=`Finish 1 favorite-game match, ${d==='relaxed'?1:d==='challenge'?3:2} matches total, and ${d==='relaxed'?2:d==='challenge'?4:3} matches total or one win. Goals overlap.`;
 $('weeklyHint').textContent=w==='relaxed'?'6 matches · 2 wins · 3 game types':w==='challenge'?'14 matches · 6 wins · 4 game types':'8–10 matches · 3–4 wins · 3 game types, based on recent activity';
 $('count').textContent=$('announcement').value.length+' / 240';
}
function fill(v){let a={...defaults,...v};for(let k of ['daily','weekly','rewardPercent']){form.elements[k].value=String(a[k]);if(!form.elements[k].value)form.elements[k].value=String(defaults[k])}$('announcement').value=typeof a.announcement==='string'?a.announcement.slice(0,240):'';hint()}
function ref(){return sdk.F.doc(sdk.db,'publicConfig','game')}
async function load(g=epoch){const snap=await sdk.F.getDocFromServer(ref());if(g!==epoch||!authorized)return;fill(snap.exists()?snap.data():defaults);status('Published settings loaded.')}
function personalReady(){return authorized&&!busy&&['saved','pending'].includes(CUCloud.state.kind)}
function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
function renderMyQuests(){
 if(!authorized||!E)return;
 let s=E.state(),ready=personalReady(),balance=$('adminBalance'),list=$('adminQuests');
 balance.textContent='🪙 '+s.coins.toLocaleString();list.replaceChildren();
 $('coinAmount').disabled=!ready;$('grantCoins').disabled=!ready;
 document.querySelectorAll('[data-amount]').forEach(b=>b.disabled=!ready);
 const note=$('personalSync');
 if(note){
  const k=CUCloud.state.kind;
  note.textContent=k==='conflict'?'Device and cloud saves differ. Resolve the conflict in Account first.':k==='denied'?'Cloud access denied. Publish Firestore rules and verify your account.':k==='offline'?'Cloud unavailable. Reconnect and wait for account sync.':busy||k==='saving'?'Saving or checking your account…':ready?'Ready to save to your account.':'Checking account synchronization…';
 }
 function row(parent,label,progress,reward,done,op){
  const r=el('div',undefined,'admin-q-row'),copy=el('div');
  copy.append(el('strong',label),el('small',progress+' · 🪙 '+reward.toLocaleString()));
  const button=el('button',done?'Completed ✓':'Complete + collect','club-gold');
  button.type='button';button.disabled=done||!ready;
  button.onclick=()=>{if(!personalReady())return;if(confirm('Complete this quest and collect '+reward.toLocaleString()+' coins?\n'+label))runPersonal(op)};
  r.append(copy,button);parent.append(r);
 }
 const chain=el('section',undefined,'admin-q-list'),c=s.chain;
 chain.append(el('h3','♾️ Endless · Level '+c.level));
 row(chain,E.chainText(c),c.progress+'/'+c.target,c.reward,false,{type:'quest',period:'chain',level:c.level});
 list.append(chain);
 for(const period of ['day','week']){
  let section=el('section',undefined,'admin-q-list'),group=s[period];
  section.append(el('h3',period==='day'?'📅 Daily quests':'🏆 Weekly quests'));
  for(const q of group.quests){
   let n=q.claimed?q.target:Math.min(q.target,E.progress(s,q,period));
   row(section,E.questText(q),n+'/'+q.target,q.reward,q.claimed,{type:'quest',period,id:q.id,periodId:group.id});
  }
  list.append(section);
 }
}
function setBusy(v){busy=v;$('savePolicy').disabled=v;$('reloadPolicy').disabled=v;renderMyQuests()}
async function runPersonal(op){
 if(!personalReady())return;let g=epoch;setBusy(true);personalStatus('Saving to your administrator account…');
 try{
  const result=await CUCloud.adminOwnChange(op);
  if(g!==epoch||!authorized)return;
  personalStatus(result.ok?(result.message||('✓ '+result.label+' · +'+result.added.toLocaleString()+' coins · Account saved.')):(result.message||'Could not confirm the save. Check Account before retrying.'));
  if(result.ok&&op.type==='coins')$('coinAmount').value='';
 }catch(e){if(g===epoch)personalStatus('Could not confirm the save. Check Account before retrying. '+(e.message||''))}
 finally{if(g===epoch)setBusy(false)}
}
$('coinForm').onsubmit=e=>{
 e.preventDefault();if(!personalReady()||!$('coinForm').reportValidity())return;
 const n=Number($('coinAmount').value);
 if(!Number.isSafeInteger(n)||n<1||n>1000000){personalStatus('Enter a whole number from 1 to 1,000,000.');return}
 if(confirm('Add '+n.toLocaleString()+' coins to '+ADMIN+'?'))runPersonal({type:'coins',amount:n});
};
document.querySelectorAll('[data-amount]').forEach(b=>b.onclick=()=>{$('coinAmount').value=b.dataset.amount});
async function identity(u){
 let g=++epoch;gate('Checking administrator…','Verifying Firebase identity.');setBusy(false);status('');
 if(!u){gate('Sign in required','Sign in with the authorized Google account.');return}
 try{
  let token=await sdk.A.getIdTokenResult(u,true);if(g!==epoch)return;
  if(token.claims.email!==ADMIN||token.claims.email_verified!==true){gate('Access denied','This account is not the verified administrator.');return}
  authorized=true;$('gate').hidden=true;$('controls').hidden=false;$('who').textContent=u.email;
  setBusy(true);
  try{await load(g)}catch(e){if(g===epoch)status('Global settings could not be loaded: '+e.message)}
 }catch(e){if(g===epoch){gate('Cannot verify administrator','Check your connection and sign in again.');status(e.message)}}
 finally{if(g===epoch)setBusy(false)}
}
form.addEventListener('input',hint);
$('reloadPolicy').onclick=async()=>{if(!authorized||busy)return;let g=epoch;setBusy(true);try{await load(g)}catch(e){if(g===epoch)status(e.message)}finally{if(g===epoch)setBusy(false)}};
form.onsubmit=async e=>{
 e.preventDefault();if(!authorized||busy)return;let g=epoch;setBusy(true);
 try{
  let v={daily:form.elements.daily.value,weekly:form.elements.weekly.value,rewardPercent:Number(form.elements.rewardPercent.value),announcement:$('announcement').value.trim()};
  await sdk.F.setDoc(ref(),{...v,updatedAt:sdk.F.serverTimestamp()});if(g!==epoch)return;
  localStorage.setItem('cu-public-policy-v1',JSON.stringify({checked:Date.now(),data:v}));status('Published successfully. Players receive new settings on their next refresh (up to 15 minutes cache). Quest changes take effect on the next reset.');
 }catch(e){if(g===epoch)status(e.code==='permission-denied'?'Permission denied. Publish the included v5.5 Firestore rules and verify this account.':e.message)}
 finally{if(g===epoch)setBusy(false)}
};
window.addEventListener('cu-cloud-status',renderMyQuests);
window.addEventListener('cu-economy-change',renderMyQuests);
window.addEventListener('storage',e=>{if(e.key===E.KEY)renderMyQuests()});
fill(defaults);
let watchingAuth=false;
async function connectAdmin(){if(watchingAuth)return;const s=await CUCloud.connection;if(watchingAuth)return;if(!s){gate('Connection unavailable','Admin requires an internet connection. Retrying when online.');return}watchingAuth=true;sdk=s;sdk.A.onAuthStateChanged(sdk.auth,identity)}
window.addEventListener('cu-auth-connection',connectAdmin);connectAdmin();
})();
