/* Shared cosmetic renderer for all game surfaces. Atlases are clipped inside each card. */
(()=>{
'use strict';
const E=window.CUEconomy,A=window.CUArt||{};
if(!E)return;
const suits={'♠':'S','♥':'H','♦':'D','♣':'C'};
const sheet=(style,key)=>Object.prototype.hasOwnProperty.call(A,style)?A[style][key]:null;
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let selected=E.read().equip,context={uno:false,side:false},signature='';
function sprite(style,key,alt=''){
 const p=sheet(style,key);
 if(!p)return '';
 // Use a real image with a clipped viewport rather than oversized composited
 // CSS backgrounds (mobile WebKit can paint their tiles outside the card).
 return '<span class="cu-card-art" role="img" aria-label="'+escape(alt||key)+'" data-cu-art="'+escape(key)+'"><img class="cu-atlas" src="./'+p[0]+'" alt="" aria-hidden="true" draggable="false" style="left:'+(-100*p[1])+'%;top:'+(-100*p[2])+'%"></span>';
}
function hand(c){return c?sprite(selected.deck,'p/'+c.r+suits[c.s],c.r+' '+c.s):back(false)}
function uno(c,mode){
 if(!c)return '';
 const k=c.c+'-'+c.t,style=selected.deck,alt=c.c+' '+c.t;
 return (c.flex&&sprite(style,'f/'+k+'-'+c.flex,alt+' / '+c.flex))||
 (['mercy','chaos'].includes(mode)&&sprite(style,'m/'+k,alt))||sprite(style,'u/'+k,alt);
}
function back(isUno=context.uno,dark=context.side){return sprite(selected.back,isUno?'u/'+(dark?'back-flip-dark':'back'):'p/back','Card back')}
function append(e,c,opts={}){
 const x=c?(c.c?uno(c,opts.mode):hand(c)):back(opts.uno??context.uno,opts.dark??context.side);
 if(x){e.insertAdjacentHTML('beforeend',x);e.classList.add('cu-skinned')}
 return e;
}
function profileName(fallback='You'){
 try{let p=JSON.parse(localStorage.getItem('cu-profile')||'{}');return typeof p.name==='string'&&p.name.trim()?p.name.trim().slice(0,40):fallback}catch(_){return fallback}
}
function identity(mount,name=profileName(),own=true){
 if(!mount)return;
 const s=E.read(),key=JSON.stringify([name,own,s.avatar,s.equip.frame]);
 if(mount.dataset.cuIdentity===key)return;
 mount.dataset.cuIdentity=key;mount.classList.add('cu-player-id');
 // Only the device owner's seat uses the saved avatar in local pass-and-play.
 mount.replaceChildren();
 const pic=document.createElement('span');pic.className='cu-player-picture';
 if(own&&window.CUAvatar)pic.innerHTML=window.CUAvatar.portrait(s.avatar,s.equip.frame,true);
 else {pic.classList.add('cu-guest-picture');pic.textContent='👤'}
 const label=document.createElement('span');label.className='cu-player-name';label.textContent=name;
 mount.append(pic,label);
}
function apply(){
 const s=E.read(),root=document.documentElement;
 selected=s.equip;
 const validTable=E.tables.includes(selected.table);
 const table=validTable?selected.table:'original';
 root.dataset.cuTable=table;
 root.style.setProperty('--cu-table-img',table!=='original'?'url("./cu-table-'+table+'.webp")':'none');
 const next=JSON.stringify([selected,s.avatar,profileName()]);
 const changed=signature&&next!==signature;signature=next;
 if(changed)window.dispatchEvent(new CustomEvent('cu-style-change'));
}
function setContext(isUno=false,side=false){context={uno:!!isUno,side:!!side};apply()}
function frame(i){i=Math.max(0,Math.min(11,Number(i)||0));return '<span class="cu-frame-art" style="background-position:'+(i%4)*100/3+'% '+Math.floor(i/4)*50+'%"></span>'}
function icon(i){return '<span class="cu-reward-icon" style="background-position:'+(i%4)*100/3+'% '+Math.floor(i/4)*50+'%"></span>'}
window.CUCosmetics={sprite,hand,uno,back,append,setContext,frame,icon,apply,identity,profileName,escape};
apply();
window.addEventListener('cu-economy-change',apply);
window.addEventListener('storage',e=>{if(!e.key||[E.KEY,'cu-profile'].includes(e.key))apply()});
window.addEventListener('pageshow',apply);
window.addEventListener('cu-cloud-status',e=>{if(e.detail?.kind==='saved')apply()});
})();
