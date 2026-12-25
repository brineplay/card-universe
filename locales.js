/* Card Universe languages.
   English is written in the code. Every other language lives in lang/<code>.js
   (window.CU_LANG_PACK = {lang, s:{english:translation}}), loaded before the page's scripts run.
   CardLocales.t(text) translates one string; the page translator below also translates
   everything that reaches the screen (text, placeholders, tooltips, alerts and confirms). */
(function(){if(window.CardLocales)return;
const KEY='card-universe-app-language',V='7123';
const options=[['en','English'],['ru','Русский'],['uk','Українська'],['es','Español'],['pt','Português'],['fr','Français'],['de','Deutsch'],['it','Italiano'],['pl','Polski'],['cs','Čeština']];
const names={"es":["Carlos","Miguel","Alejandro","Daniel","David"],"uk":["Іван","Дмитро","Олександр","Андрій","Максим"],"cs":["Jan","Michal","Tomáš","Petr","Martin"],"de":["Lukas","Michael","Alexander","Daniel","David"],"fr":["Jean","Michel","Alexandre","Louis","Hugo"],"pt":["João","Miguel","Alexandre","Daniel","Pedro"],"pl":["Jan","Michał","Aleksander","Piotr","Adam"],"it":["Giovanni","Michele","Alessandro","Luca","Marco"]};
// 7.6.1: a first visit opens in the phone's or computer's language when the game has it (English otherwise),
// like other mobile games, instead of always starting in English. The choice is saved, so it stays until changed.
function detect(){try{for(const l of navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||'']){const c=String(l).toLowerCase().split(/[-_]/)[0],m=c==='be'||c==='kk'?'ru':c;if(options.some(a=>a[0]===m))return m}}catch(e){}return'en'}
function get(){try{let x=localStorage.getItem(KEY);if(options.some(a=>a[0]===x))return x;if(x===null){const d=detect();if(d!=='en')set(d);return d}return'en'}catch(e){return'en'}}
function set(x){try{localStorage.setItem(KEY,x);localStorage.setItem('card-universe-rules-language',x==='ru'?'ru':'en')}catch(e){}}
const lang=get();try{document.documentElement.lang=lang}catch(e){}
let S=null,N=null,P=[],cache=new Map(),plural=null;
const LETTERS=/[A-Za-z]{2}/,NUM=/\d+(?:[.,\u00a0\u202f ]\d{3})*(?:[.,]\d+)?/g;
function esc(s){return s.replace(/[.*+?^$()|[\]\\]/g,'\\$&')}
function load(pack){if(!pack||pack.lang!==lang)return;S=new Map(Object.entries(pack.s||{}));N=new Map();P=[];
 try{plural=new Intl.PluralRules(lang)}catch(e){plural={select:n=>n===1?'one':'other'}}
 for(const [k,v] of S){if(/\{\d+\}/.test(k)){const parts=k.split(/(\{\d+\})/),lit=parts.filter((p,i)=>i%2===0).join('');if(!LETTERS.test(lit))continue;
   const order=[];const re=new RegExp('^'+parts.map((p,i)=>i%2?(order.push(+p.slice(1,-1)),'(.+?)'):esc(p)).join('')+'$','s');
   const longest=parts.filter((p,i)=>i%2===0).sort((a,b)=>b.length-a.length)[0];P.push({re,order,v,longest,score:lit.length})}
  else if(/\d/.test(k))N.set(k.replace(NUM,'{#}'),v)}
 P.sort((a,b)=>b.score-a.score);cache.clear()}
function fill(v,args){return v.replace(/\{(\d+)(?:\|([^}]*))?\}/g,(m,i,forms)=>{const a=args[+i]??'';if(!forms)return a;let ns=String(a).replace(/[^\d.,-]/g,'');ns=/^-?\d{1,3}([.,]\d{3})+$/.test(ns)?ns.replace(/[.,]/g,''):ns.replace(',','.');const n=parseFloat(ns);const cat=isNaN(n)?'other':plural.select(n);const map={};for(const f of forms.split('|')){const j=f.indexOf(':');if(j>0)map[f.slice(0,j)]=f.slice(j+1)}return (map[cat]??map.other??'').replace(/#/g,a)})}
function core(t,depth){
 let v=S.get(t);if(v!==undefined)return v;
 if(/\d/.test(t)){const nums=t.match(NUM)||[];v=N.get(t.replace(NUM,'{#}'));if(v!==undefined){let i=0;return v.replace(NUM,()=>nums[i++]??'')}}
 for(const p of P){if(p.longest&&!t.includes(p.longest))continue;const m=p.re.exec(t);if(!m)continue;const args=[];p.order.forEach((slot,i)=>{args[slot]=depth<5?tr(m[i+1],depth+1):m[i+1]});return fill(p.v,args)}
 return undefined}
// 7.11.0: only whole strings are kept in the cache. A piece looked up deep inside a sentence keeps its card names
// untranslated (depth limit), and caching that piece made the same card show in English everywhere afterwards.
function tr(text,depth=0){if(!S||typeof text!=='string'||!LETTERS.test(text))return text;
 const c=cache.get(text);if(c!==undefined)return c;
 const lead=text.match(/^\s*/)[0],trail=text.match(/\s*$/)[0],t=text.trim();let out;
 if(depth<4&&/ · | — | – | \+ |\n/.test(t)&&!S.has(t)){const parts=t.split(/( · | — | – | \+ |\n)/);const done=parts.map((p,i)=>{if(i%2||!LETTERS.test(p))return p;const q=p.trim(),x=core(q,depth+1);return x===undefined?undefined:p.replace(q,()=>x)});if(done.every(p=>p!==undefined))out=done.join('')}
 if(out===undefined&&depth<3&&!S.has(t)){const parts=t.split(/(?<=[.!?…])\s+(?=[A-Z0-9¡¿"“‘(♠♥♦♣★])/);if(parts.length>1){const done=parts.map(p=>LETTERS.test(p)?tr(p,depth+1):p);if(done.every((p,i)=>!LETTERS.test(parts[i])||p!==parts[i]))out=done.join(' ')}}
 if(out===undefined)out=core(t,depth);
 if(out===undefined){const m=/^([^A-Za-z0-9¡¿"'“‘(]*)(.*?)([\s:：·…→←!?.,;)]*)$/s.exec(t);if(m&&(m[1]||m[3])&&LETTERS.test(m[2])){const x=core(m[2],depth);if(x!==undefined)out=m[1]+x+m[3]}}
 if(out===undefined&&/ · | — | – | \+ |\n/.test(t)){const parts=t.split(/( · | — | – | \+ |\n)/);if(parts.length>1){const done=parts.map((p,i)=>i%2?p:tr(p,depth+1));if(done.some((p,i)=>p!==parts[i]))out=done.join('')}}
 if(out===undefined&&depth<3){const parts=t.split(/(?<=[.!?…])\s+(?=[A-Z0-9¡¿"“‘(♠♥♦♣])/);if(parts.length>1){const done=parts.map(p=>tr(p,depth+1));if(done.some((p,i)=>p!==parts[i]))out=done.join(' ')}}
 const res=out===undefined?text:lead+out+trail;if(!depth){if(cache.size>5000)cache.clear();cache.set(text,res)}return res}
function t(s,l){if(l&&l!==lang)return s;return tr(s)}
/* page translator */
const SKIP=new Set(['SCRIPT','STYLE','TEXTAREA','CODE','PRE','NOSCRIPT','svg','SVG']),ATTRS=['placeholder','title','aria-label','alt','data-tip'],done=new WeakMap();
function blocked(el){for(let e=el;e&&e.nodeType===1;e=e.parentNode){if(SKIP.has(e.nodeName)||e.isContentEditable||e.hasAttribute('data-no-translate')||e.hasAttribute('data-user-text'))return true}return false}
function textNode(n){const v=n.nodeValue;if(!v||!LETTERS.test(v)||done.get(n)===v)return;if(blocked(n.parentNode))return;const x=tr(v);if(x!==v){n.nodeValue=x}done.set(n,x)}
function attrs(el){if(el.nodeType!==1||blocked(el))return;for(const a of ATTRS){const v=el.getAttribute(a);if(v&&LETTERS.test(v)){const x=tr(v);if(x!==v)el.setAttribute(a,x)}}if(el.tagName==='INPUT'&&/^(button|submit|reset)$/i.test(el.type)&&el.value){const x=tr(el.value);if(x!==el.value)el.value=x}}
const FILTER={acceptNode(n){if(n.nodeType===3)return 1;return SKIP.has(n.nodeName)||n.isContentEditable||n.hasAttribute('data-no-translate')||n.hasAttribute('data-user-text')?2:1}};
function walk(root){if(!root)return;if(root.nodeType===3)return textNode(root);if(root.nodeType!==1&&root.nodeType!==11)return;if(root.nodeType===1){if(blocked(root))return;attrs(root)}
 const w=document.createTreeWalker(root,5,FILTER);let n;while(n=w.nextNode()){if(n.nodeType===3)textNode(n);else attrs(n)}}
let queue=new Set(),pending=false;
function flush(){pending=false;const items=[...queue];queue.clear();for(const n of items)if(n.isConnected!==false)walk(n);if(document.title){const x=tr(document.title);if(x!==document.title)document.title=x}}
function schedule(n){queue.add(n);if(!pending){pending=true;queueMicrotask(flush)}}
function start(){if(!S)return;walk(document.body);flush();new MutationObserver(list=>{for(const m of list){if(m.type==='characterData')schedule(m.target);else if(m.type==='attributes')schedule(m.target);else for(const n of m.addedNodes)schedule(n)}}).observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:ATTRS})}
function wrapDialogs(){for(const k of ['alert','confirm','prompt']){const f=window[k];if(typeof f!=='function'||f.__cu)return;const g=function(msg,...rest){return f.call(window,typeof msg==='string'?tr(msg):msg,...rest)};g.__cu=true;window[k]=g}}
function ready(){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start()}
if(lang!=='en'){
 window.CU_LANG_LOADED=load;
 if(window.CU_LANG_PACK)load(window.CU_LANG_PACK);
 const src=(document.currentScript&&document.currentScript.src||'').replace(/locales\.js.*$/,'')+'lang/'+lang+'.js?v='+V;
 if(!S&&document.readyState==='loading'&&document.currentScript&&!document.currentScript.async&&!document.currentScript.defer){document.write('<script src="'+src+'"><\/script>');document.write('<script>window.CardLocales&&CardLocales.__boot()<\/script>')}
 else if(!S){const s=document.createElement('script');s.src=src;s.onload=()=>{load(window.CU_LANG_PACK);ready()};document.head.append(s)}
 else ready();
 wrapDialogs();
 // 7.5.1 offline: keep this language pack for offline play right away (sw.js 'cu-keep-offline'), not only from
 // the second visit on.
 try{if('serviceWorker'in navigator&&window.isSecureContext)window.addEventListener('load',()=>setTimeout(()=>navigator.serviceWorker.ready.then(r=>r.active&&r.active.postMessage({type:'cu-keep-offline',files:['lang/'+lang+'.js?v='+V]})).catch(()=>{}),3000),{once:true})}catch(_){}
}
function mount(button,callback){if(!button)return;button.hidden=true;button.style.display='none';let select=document.getElementById(button.id+'Select');const change=()=>{const v=select.value;if(v===lang)return;set(v);location.reload()};if(select?.tagName==='SELECT'){select.value=get();select.onchange=change;return select}select=document.createElement('select');select.setAttribute('aria-label','Language');select.setAttribute('data-no-translate','');select.className='locale-picker';select.id=button.id+'Select';select.style.cssText='max-width:125px;min-width:0;font:inherit;font-size:12px;padding:8px;border-radius:8px;';for(let [v,n]of options){let o=document.createElement('option');o.value=v;o.textContent=n;select.append(o)}select.value=get();select.onchange=change;button.after(select);return select}
window.CardLocales={get,set,t,tr,mount,names,options,lang,__boot(){if(window.CU_LANG_PACK&&!S)load(window.CU_LANG_PACK);ready()}};
})();
