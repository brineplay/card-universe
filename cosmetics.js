/* Shared cosmetic renderer for all game surfaces. Atlases are clipped inside each card. */
(()=>{
'use strict';
const E=window.CUEconomy,A=window.CUArt||{};
if(!E)return;
const suits={'♠':'S','♥':'H','♦':'D','♣':'C'};
const sheet=(style,key)=>Object.prototype.hasOwnProperty.call(A,style)?A[style][key]:null;
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let selected=E.read().equip,context={uno:false,side:false},signature='';
const TABLES=Object.freeze({
 'green-felt':['#235941','#90ac86',0],
 'dark-walnut':['#503120','#ad8257',.05],
 'black-leather':['#30313a','#858d9d',0],
 'emerald-casino':['#12634e','#c4ad72',.05],
 'blue-felt':['#204c77','#8aaed0',0],
 'white-marble':['#c2c6c9','#b2bcc5',.58],
 'burgundy-felt':['#702b3d','#c38b98',0],
 'royal-velvet':['#432b74','#ab92d3',0],
 'carbon-fiber':['#252a32','#8291a6',0],
 'slate-stone':['#45515d','#9aabb9',.04],
 'honey-oak':['#946238','#d9ba84',.33],
 'midnight-denim':['#233f57','#8aa6bb',0],
 // 6.7 Arena season reward tables (not sold in the shop).
 'platinum-arena':['#4a505a','#dfe5ee',.05],
 'diamond-arena':['#123a56','#8fd8f2',0]
});
const TILE_SIZE='256px 256px';
function resolveTable(id){
 if(Object.prototype.hasOwnProperty.call(TABLES,id))return id;
 if(id==='original'){
  try{const theme=JSON.parse(localStorage.getItem('cu-profile')||'{}').theme;
   if(theme==='midnight')return 'blue-felt';if(theme==='ruby')return 'burgundy-felt'
  }catch(_){}
 }
 return 'green-felt';
}
function material(id){
 // 7.0 season pass tables (table:s<n>-<i>) are procedural tiles from pass-core.js.
 const season=window.CUPassArt?.table(id);
 if(season)return {...season,layer:'linear-gradient(rgba(9,14,20,0),rgba(9,14,20,0)), '+season.url,size:TILE_SIZE+', '+TILE_SIZE};
 const key=resolveTable(id),[base,edge,shade]=TABLES[key];
 const url='url("./cu-texture-'+key+'.webp")';
 // A flat shade, not a stretched overlay or viewport-dependent vignette.
 const layer='linear-gradient(rgba(9,14,20,'+shade+'),rgba(9,14,20,'+shade+')), '+url;
 return {key,base,edge,shade,url,layer,size:TILE_SIZE+', '+TILE_SIZE};
}
function surface(el,id){
 if(!el)return;
 const t=material(id);
 // 7.3: the table's rarity drives its living effect in rarity.css (sheen; animated felt for Mythic).
 const rar=window.CURarity?window.CURarity.slot('table',id):'common';
 if(el.dataset.cuRarity!==rar)el.dataset.cuRarity=rar;
 if(el.dataset.cuTexture===t.key)return;
 el.dataset.cuTexture=t.key;
 const style=el.style;
 for(const [key,val] of Object.entries({
  'background-color':t.base,'background-image':t.layer,'background-size':t.size,
  'background-position':'0px 0px, 0px 0px','background-repeat':'repeat, repeat',
  'background-attachment':'scroll, scroll','background-origin':'padding-box',
  'background-clip':'padding-box','border-color':t.edge,
  'box-shadow':'inset 0 0 0 4px rgba(0,0,0,.23), inset 0 0 0 6px '+t.edge+'55, 0 8px 20px #0004'
 }))style.setProperty(key,val,'important');
 style.setProperty('--cu-table-edge',t.edge);
}
function applyTables(){
 const t=material(selected.table),root=document.documentElement;
 root.dataset.cuTable=selected.table==='original'?'original':t.key;
 root.dataset.cuMaterial=t.key;
 root.style.setProperty('--cu-table-img',t.url);
 root.style.setProperty('--cu-table-edge',t.edge);
 document.querySelectorAll?.('.cu-table-surface').forEach(el=>surface(el,selected.table));
}
function tablePreview(id){
 const t=material(id);
 return '<div class="item-art table cu-material-swatch" role="img" aria-label="'+escape(t.key.replace(/-/g,' '))+'" style="background-color:'+t.base+';background-image:'+escape(t.layer)+';background-size:'+t.size+';background-position:0 0;background-repeat:repeat;border-color:'+t.edge+'"></div>';
}
let prefetched='';
function warmSelected(){
 // Existing SW stores art on demand. Fetch the complete equipped sets, including
 // rare action / Flip sides, before a game so those cards also work offline.
 if(typeof fetch!=='function')return;
 const key=selected.deck+'|'+selected.back;
 if(key===prefetched)return;prefetched=key;
 let urls=new Set();
 for(const id of [selected.deck,selected.back])if(Object.prototype.hasOwnProperty.call(A,id))for(const p of Object.values(A[id]))urls.add(p[0]);
 for(const url of urls){fetch('./'+url,{cache:'force-cache'}).then(r=>{if(r.body)r.body.cancel().catch(()=>{})}).catch(()=>{})}
}

function sprite(style,key,alt=''){
 // 7.0 season pass decks and backs are drawn by pass-core.js; it returns '' for UNO faces so UNO keeps its own look.
 if(window.CUPassArt?.has(style))return window.CUPassArt.sprite(style,key,alt);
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
function back(isUno=context.uno,dark=context.side){const h=sprite(selected.back,isUno?'u/'+(dark?'back-flip-dark':'back'):'p/back','Card back'),R=window.CURarity,r=R?R.slot('back',selected.back):'common';
 // 7.3: Epic and higher backs get a gentle in-game sheen (rarity.css .cu-back-fx).
 return h&&R&&R.rank(r)>=2?h.replace('class="cu-card-art','class="cu-card-art cu-back-fx cu-rarity-'+r):h}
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
 const s=E.read(),key=JSON.stringify([name,own,s.avatar,s.equip.frame,own?look():null]);
 if(mount.dataset.cuIdentity===key)return;
 mount.dataset.cuIdentity=key;mount.classList.add('cu-player-id');
 // Only the device owner's seat uses the saved avatar in local pass-and-play.
 mount.replaceChildren();
 const pic=document.createElement('span');pic.className='cu-player-picture';
 if(own&&window.CUAvatar)pic.innerHTML=window.CUAvatar.portrait(s.avatar,s.equip.frame,true);
 else {pic.classList.add('cu-guest-picture');pic.textContent='👤'}
 const label=document.createElement('span');label.className='cu-player-name';label.textContent=name;
 mount.append(pic,label);
 // 7.4: the equipped title under the player's name, as on the profile.
 const chip=own?titleChip(look()?.title,'cu-badge-chip'):'';
 if(chip){const box=document.createElement('span');box.className='cu-player-text';const tt=document.createElement('span');tt.className='cu-badge-title';tt.innerHTML=chip;label.replaceWith(box);box.append(label,tt)}
}
function apply(){
 const s=E.read(),root=document.documentElement;
 selected=s.equip;
 applyTables();warmSelected();
 const next=JSON.stringify([selected,s.avatar,profileName()]);
 const changed=signature&&next!==signature;signature=next;
 if(changed)window.dispatchEvent(new CustomEvent('cu-style-change'));
}
function setContext(isUno=false,side=false){context={uno:!!isUno,side:!!side};apply()}
// 7.3: a rarity aura sits under the frame art (rarity.css .cu-frame-aura); Common frames have none.
function frame(i){const R=window.CURarity,r=R?R.slot('frame',String(i??0)):'common';return (R&&R.rank(r)>=1?'<span class="cu-frame-aura cu-rarity-'+r+'" aria-hidden="true"></span>':'')+frameArt(i)}
function frameArt(i){if(typeof i==='string'&&!/^\d+$/.test(i))return window.CUPassArt?.frame(i)||frameArt(0);i=Math.max(0,Math.min(11,Number(i)||0));return '<span class="cu-frame-art" style="background-position:'+(i%4)*100/3+'% '+Math.floor(i/4)*50+'%"></span>'}
function icon(i){return '<span class="cu-reward-icon" style="background-position:'+(i%4)*100/3+'% '+Math.floor(i/4)*50+'%"></span>'}
// 7.2 "Tear the ace" after a match: the end screen gets the button here; ace-tear.js loads on the first tap.
const TEAR_V=(()=>{try{return (document.currentScript?.src.match(/[?&]v=([^&]+)/)||[])[1]||''}catch(_){return ''}})();
const tearAsset=f=>'./'+f+(TEAR_V?'?v='+TEAR_V:'');
let tearLoad=null;
function tearCss(){if(!document.querySelector('link[href*="ace-tear.css"]')){const l=document.createElement('link');l.rel='stylesheet';l.href=tearAsset('ace-tear.css');document.head.append(l)}}
function tearLoadUI(){if(window.CUAceTear)return Promise.resolve(window.CUAceTear);if(tearLoad)return tearLoad;
 tearLoad=new Promise((res,rej)=>{const s=document.createElement('script');s.src=tearAsset('ace-tear.js');s.onload=()=>window.CUAceTear?res(window.CUAceTear):rej(Error('ace-tear'));s.onerror=()=>rej(Error('ace-tear'));document.head.append(s)}).catch(e=>{tearLoad=null;throw e});return tearLoad}
function tearAce(container,opts={}){
 if(!container)return null;let b=container.querySelector(':scope > .cu-tear-btn');
 if(opts.show===false){b?.remove();return null}
 tearCss();
 if(!b){b=document.createElement('button');b.type='button';b.className='cu-tear-btn '+(opts.className||'');
  const i=document.createElement('span');i.className='cu-tear-icon';i.setAttribute('aria-hidden','true');i.textContent='🂡';
  const t=document.createElement('span');t.textContent='Tear the ace';b.append(i,t);
  if(opts.before&&opts.before.parentNode===container)container.insertBefore(b,opts.before);else container.append(b)}
 b.onclick=()=>{b.disabled=true;tearLoadUI().then(m=>{
  // A results <dialog> sits in the top layer: the tearing table opens above it as its own modal dialog.
  m.open({onClose(){if(b.isConnected)b.focus({preventScroll:true})}})}).catch(()=>{}).finally(()=>{b.disabled=false})};
 return b}
// 7.4 banners and titles wherever a player is shown (profile, Arena, friends, party seats), drawn by pass-core.js.
// look(): this player's equipped and owned {title, banner} season ids ('s3-2'), the part other players may see.
// cleanLook(x): a look received from someone else, keeping only well-formed ids (unknown seasons draw nothing).
// titleChip(id) / bannerArt(id): the chip and the banner scene for anyone's ids; '' when there is nothing to show.
// badge(mount, look, opts): puts the title chip (and with opts.banner the banner behind it) into a seat or a row.
const LOOK_TITLE=/^(?:s\d{1,4}|x\d{1,3})-[1-4]$/,LOOK_BANNER=/^(?:s\d{1,4}|x\d{1,3})-[123]$/;
function cleanLook(x){
 if(!x||typeof x!=='object')return null;
 const o={};
 if(typeof x.title==='string'&&LOOK_TITLE.test(x.title))o.title=x.title;
 if(typeof x.banner==='string'&&LOOK_BANNER.test(x.banner))o.banner=x.banner;
 return o.title||o.banner?o:null;
}
function look(){
 try{const s=E.read(),q=s.equip||{};
  return cleanLook({title:q.title&&q.title!=='original'&&E.owns(s,'title:'+q.title)?q.title:'',banner:q.banner&&q.banner!=='original'&&E.owns(s,'banner:'+q.banner)?q.banner:''});
 }catch(_){return null}
}
function titleChip(id,cls=''){return typeof id==='string'&&LOOK_TITLE.test(id)&&window.CUPassArt?window.CUPassArt.titleHtml(id,cls):''}
function bannerArt(id,opts={}){return typeof id==='string'&&LOOK_BANNER.test(id)&&window.CUPassArt?window.CUPassArt.banner(id,{animate:false,...opts}):''}
function badge(mount,lk,opts={}){
 if(!mount)return mount;
 lk=cleanLook(lk);
 const key=JSON.stringify([lk,!!opts.banner]);
 if(mount.dataset.cuBadge===key)return mount;
 mount.dataset.cuBadge=key;
 mount.querySelectorAll(':scope>.cu-badge-title,:scope>.cu-badge-banner').forEach(e=>e.remove());
 mount.classList.remove('cu-has-banner');delete mount.dataset.bannerRarity;
 if(!lk)return mount;
 const chip=titleChip(lk.title,'cu-badge-chip');
 if(chip){const t=document.createElement('span');t.className='cu-badge-title';t.innerHTML=chip;mount.append(t)}
 const art=opts.banner?bannerArt(lk.banner):'';
 if(art){const b=document.createElement('span');b.className='cu-badge-banner';b.setAttribute('aria-hidden','true');b.innerHTML=art;mount.prepend(b);mount.classList.add('cu-has-banner');if(window.CURarity)mount.dataset.bannerRarity=window.CURarity.of('banner:'+lk.banner)}
 return mount;
}
window.CUCosmetics={sprite,hand,uno,back,append,setContext,frame,icon,apply,identity,profileName,escape,material,surface,tablePreview,TILE_SIZE,tearAce,look,cleanLook,titleChip,bannerArt,badge};
apply();
window.addEventListener('cu-economy-change',apply);
window.addEventListener('storage',e=>{if(!e.key||[E.KEY,'cu-profile'].includes(e.key))apply()});
window.addEventListener('pageshow',apply);
document.addEventListener?.('DOMContentLoaded',apply,{once:true});
// If an art asset cannot load, keep the original playable card visible.
document.addEventListener?.('error',e=>{const target=e.target;if(target?.classList?.contains('cu-atlas')){const art=target.closest('.cu-card-art');art?.parentElement?.classList.remove('cu-skinned');art?.remove()}},true);
window.addEventListener('cu-cloud-status',e=>{if(e.detail?.kind==='saved')apply()});
})();
// 7.5.1 offline: ask the service worker (sw.js, 'cu-keep-offline') to keep the card art of the deck and the
// card back you play with, so your cards look the same without internet. Other art is kept once it has shown.
(()=>{
const E=window.CUEconomy,ART=window.CUArt;
if(!E||!ART||!('serviceWorker'in navigator)||!window.isSecureContext)return;
let last='',timer=0;
function files(){
 const s=E.read(),eq=s.equip||{},out=new Set();
 const deck=ART[eq.deck],back=ART[eq.back];
 if(deck)for(const v of Object.values(deck))out.add(v[0]);
 if(back)for(const [k,v] of Object.entries(back))if(/back/.test(k))out.add(v[0]);
 return [...out].sort();
}
function send(){
 let list;try{list=files()}catch(_){return}
 const key=list.join(',');if(!list.length||key===last)return;
 navigator.serviceWorker.ready.then(r=>{if(r.active){r.active.postMessage({type:'cu-keep-offline',files:list});last=key}}).catch(()=>{});
}
const later=()=>{clearTimeout(timer);timer=setTimeout(()=>(window.requestIdleCallback||setTimeout)(send),4000)};
window.addEventListener('cu-economy-change',later);
if(document.readyState==='complete')later();else window.addEventListener('load',later,{once:true});
})();
