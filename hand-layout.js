(function(){'use strict';
const KEY='card-universe-hand-layout',valid=['row','rows','fan'];let mode='row',hand,bar,note,lastWidth=-1;
try{let stored=localStorage.getItem(KEY);if(valid.includes(stored))mode=stored}catch(e){}
const ru=()=>document.documentElement.lang==='ru';
const icons={row:'<rect x="1" y="4" width="6" height="10" rx="1"/><rect x="9" y="4" width="6" height="10" rx="1"/>',rows:'<rect x="2" y="1" width="5" height="6" rx="1"/><rect x="9" y="1" width="5" height="6" rx="1"/><rect x="2" y="9" width="5" height="6" rx="1"/><rect x="9" y="9" width="5" height="6" rx="1"/>',fan:'<rect x="1.5" y="5" width="5" height="9" rx="1" transform="rotate(-17 4 12)"/><rect x="5.5" y="2" width="5" height="10" rx="1"/><rect x="10" y="5" width="5" height="9" rx="1" transform="rotate(17 12 12)"/>'};
function text(){if(!bar)return;const names=ru()?['Ряд','Ряды','Веер']:['Row','Rows','Fan'];bar.querySelector('.hand-layout-label').textContent=ru()?'Вид карт':'Card layout';bar.querySelector('.hand-layout-options').setAttribute('aria-label',ru()?'Вид карт':'Card layout');bar.querySelectorAll('button').forEach((b,i)=>{b.querySelector('span').textContent=names[i];b.setAttribute('aria-pressed',String(b.dataset.layout===mode));b.title=names[i]});let display=hand.dataset.handLayout||mode;note.textContent=(ru()?{row:'Листайте вбок, чтобы увидеть все карты.',rows:'Карты переносятся на новые ряды. Листайте вниз.',fan:'Карты веером. Листайте вбок, если рука большая.'}:{row:'Swipe or scroll sideways to see every card.',rows:'Cards wrap into new rows. Scroll down for larger hands.',fan:'Curved hand. Scroll sideways when you have lots of cards.'})[display]}
function refresh(){if(!hand)return;let children=Array.from(hand.children),cards=children.filter(e=>e.matches('.card,.fcard'));let effective=mode==='fan'&&children.length!==cards.length?'row':mode;hand.dataset.handLayout=effective;cards.forEach(c=>['--fan-angle','--fan-drop','--fan-margin','--fan-z','--fit-margin','--fit-top'].forEach(k=>c.style.removeProperty(k)));delete hand.dataset.handFit;if(effective==='fan'&&cards.length&&hand.clientWidth){let css=getComputedStyle(hand),available=hand.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight),width=cards[0].offsetWidth,n=cards.length;let spacing=n===1?width:Math.min(width+4,Math.max(Math.min(width,Math.max(36,width*.57)),(available-width)/(n-1)));let angleMax=Math.min(13,(n-1)*2.4),dropMax=Math.min(18,(n-1)*3);cards.forEach((c,i)=>{let v=n===1?0:2*i/(n-1)-1;c.style.setProperty('--fan-angle',(v*angleMax).toFixed(2)+'deg');c.style.setProperty('--fan-drop',(v*v*dropMax).toFixed(2)+'px');c.style.setProperty('--fan-margin',(i?spacing-width:0).toFixed(2)+'px');c.style.setProperty('--fan-z',String(i+1))})}// 7.12.1: on a phone a hand in a row never runs off the screen: when the cards don't fit side by side they
// overlap just enough to fit, like a hand held in mobile card games, and a mostly covered card shows its corner.
cards.forEach(c=>c.style.removeProperty('--fit-top'));
if(effective==='row'&&cards.length>1&&children.length===cards.length&&fitPhone()&&hand.clientWidth){let css=getComputedStyle(hand),available=hand.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)-2,width=cards[0].offsetWidth,n=cards.length,gap=parseFloat(css.columnGap)||0;if(width&&n*width+(n-1)*gap>available){let step=Math.max(12,(available-width)/(n-1));
// 7.13: a big hand (Hearts, Spades, President, Cheat...) never squeezes into slivers. When the cards would show less
// than about a third of their width, the hand becomes two overlapping rows (low cards on top, like a hand held in two
// layers), so every card's corner stays big and readable.
if(n>=8&&step<Math.max(26,width*.48)){const m=Math.ceil(n/2),s2=(available-width-1)/(m-1),h=cards[0].offsetHeight;hand.dataset.handFit='2';cards.forEach((c,i)=>{c.style.setProperty('--fit-margin',(i===0||i===m?0:s2-width).toFixed(2)+'px');if(i>=m)c.style.setProperty('--fit-top',(-Math.round(h*.42))+'px')})}
else{hand.dataset.handFit='';cards.forEach((c,i)=>c.style.setProperty('--fit-margin',(i?step-width:0).toFixed(2)+'px'))}}}
markHand();lastWidth=hand.clientWidth;text()}
const fitPhone=()=>true;
function markHand(){if(!hand)return;const cards=Array.from(hand.children).filter(e=>e.matches('.card,.fcard'));cards.forEach((c,i)=>{const n=cards[i+1];let covered=false;if(n&&hand.dataset.handLayout!=='fan'){const a=c.getBoundingClientRect(),b=n.getBoundingClientRect();covered=Math.abs(a.top-b.top)<8&&b.left>a.left&&b.left<a.left+a.width*.72}c.classList.toggle('cu-covered',covered)})}
function select(m){if(!valid.includes(m))return;mode=m;try{localStorage.setItem(KEY,m)}catch(e){}refresh();hand.scrollLeft=0;hand.scrollTop=0}
function init(){hand=document.getElementById('hand')||document.getElementById('friendHand');if(!hand||bar)return;bar=document.createElement('div');bar.className='hand-layout-bar';bar.setAttribute('data-no-translate','');bar.innerHTML='<span class="hand-layout-label"></span><div class="hand-layout-options" role="group">'+valid.map(m=>'<button type="button" data-layout="'+m+'" aria-pressed="false"><svg viewBox="0 0 16 16" aria-hidden="true">'+icons[m]+'</svg><span></span></button>').join('')+'</div>';hand.before(bar);note=document.createElement('div');note.className='hand-layout-note';note.setAttribute('data-no-translate','');hand.after(note);bar.querySelectorAll('button').forEach(b=>b.onclick=()=>select(b.dataset.layout));let lastLang=document.documentElement.lang;new MutationObserver(()=>{if(document.documentElement.lang!==lastLang){lastLang=document.documentElement.lang;text()}}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});if(typeof ResizeObserver==='function')new ResizeObserver(()=>{if(hand.clientWidth!==lastWidth)refresh()}).observe(hand);else window.addEventListener('resize',refresh);dock();window.addEventListener('storage',e=>{if(e.key===KEY&&valid.includes(e.newValue)){mode=e.newValue;refresh()}});refresh()}
// 6.2.1: on phones held upright the hand, its heading and the action buttons are grouped
// into one panel that hand-layout.css keeps at the bottom of the screen, and a new game
// scrolls the table into view, so players no longer scroll down every turn to see their cards.
const phone=window.matchMedia?matchMedia('(max-width:700px) and (orientation:portrait)'):{matches:false,addEventListener(){}};
function dock(){if(!hand||!bar)return;const parent=hand.parentElement;if(!parent||parent.querySelector(':scope>.cu-hand-dock'))return;
const items=Array.from(parent.children).filter(e=>e===hand||e.matches('.hand-heading,.hand-head,.hand-hint,#choices,.actions'));if(items.length<2)return;
const d=document.createElement('div');d.className='cu-hand-dock';items[0].before(d);d.append(...items);d.before(bar);bar.after(note);
const root=document.documentElement,board=parent.querySelector(':scope>.cu-table-surface,:scope>.party-board,:scope>.board');let shown=false;
const sync=()=>{const top=d.getBoundingClientRect().top,h=phone.matches&&parent.offsetHeight&&top>innerHeight*.35&&top<innerHeight?Math.round(innerHeight-top):0;root.style.setProperty('--cu-hand-dock-h',h+'px');root.classList.toggle('cu-hand-docked',h>0);
 const now=parent.offsetHeight>0;if(now&&!shown&&phone.matches&&board){const top=board.getBoundingClientRect().top+scrollY-8;if(scrollY<top)requestAnimationFrame(()=>window.scrollTo({top,behavior:'smooth'}))}shown=now};
if(typeof ResizeObserver==='function'){const ro=new ResizeObserver(sync);ro.observe(d);ro.observe(parent)}else window.addEventListener('resize',sync);
let raf=0;window.addEventListener('scroll',()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;sync()})},{passive:true});window.addEventListener('resize',sync);phone.addEventListener&&phone.addEventListener('change',sync);sync()}
// 7.12: overlapping cards (Gin Rummy melds and deadwood, the knock summary, the Canasta hand) are spread as wide
// as the space allows: the overlap is only as tight as it must be to keep the fewest rows, a group wider than the
// hand gets its own tighter overlap, and a card mostly covered by the next one hides its big middle mark
// (class cu-covered) so only its clear corner shows.
const STACKS='.gin-groups,.gin-arranged',FLAT='.cn-cards';
const cardsOf=e=>Array.from(e.children).filter(c=>c.matches('.fcard,.card'));
// The room there is: the box itself, but never more than the hand area it sits in (a box inside a sideways-scrolling
// hand grows with its cards, so its own width alone is not the space on screen).
const roomOf=box=>{const h=box.closest('#friendHand,#hand');if(!h)return box.clientWidth;const cs=getComputedStyle(h);return Math.min(box.clientWidth,h.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight))};
function fitGroups(box){const groups=Array.from(box.children).filter(g=>cardsOf(g).length);if(!groups.length)return;
 const W=roomOf(box),w=cardsOf(groups[0])[0].offsetWidth;if(!W||!w)return;
 const gap=parseFloat(getComputedStyle(box).columnGap)||0;
 const info=groups.map(g=>{const cs=getComputedStyle(g);return {g,n:cardsOf(g).length,e:parseFloat(cs.paddingLeft)+parseFloat(cs.paddingRight)+parseFloat(cs.borderLeftWidth)+parseFloat(cs.borderRightWidth)}});
 const own=(x,s)=>x.n<2?s:Math.min(s,(W-x.e-w)/(x.n-1));
 const rows=s=>{let r=1,line=0;for(const x of info){const gw=x.e+w+(x.n-1)*own(x,s);if(line&&line+gap+gw>W+.5){r++;line=gw}else line+=(line?gap:0)+gw}return r};
 const hi=w+4,lo=Math.max(18,Math.min(30,w*.5)),best=rows(lo);let s=lo;for(let t=hi;t>=lo;t-=1)if(rows(t)<=best){s=t;break}
 for(const x of info){x.g.style.setProperty('--stack-ml',(Math.max(10,own(x,s))-w).toFixed(1)+'px');x.g.classList.add('cu-stack-fit')}}
// A flat row that wraps (Canasta): every card, also the first of a line, is pulled left by the overlap, and the
// row's left padding gives that back. A card that starts a new rank keeps 12px more room.
function fitFlat(box){const cards=cardsOf(box);if(!cards.length)return;const w=cards[0].offsetWidth,R=roomOf(box);if(!w||R<=0)return;
 const fresh=cards.map(c=>c.classList.contains('cn-newrank'));
 const rows=s=>{const W=R-(w-s)-8;let r=1,line=0;cards.forEach((c,i)=>{const add=s+(fresh[i]&&line?12:0);if(line&&line+add>W+.5){r++;line=s}else line+=add});return r};
 const lo=Math.max(18,w-30),hi=w+3,best=rows(lo);let s=lo;for(let t=hi;t>=lo;t-=1)if(rows(t)<=best){s=t;break}
 box.style.setProperty('--stack-ml',(s-w).toFixed(1)+'px');box.style.setProperty('--stack-pad',(w-s+4).toFixed(1)+'px');box.classList.add('cu-stack-fit')}
function markCovered(root){root.querySelectorAll('.gin-group,'+FLAT).forEach(g=>{const cards=cardsOf(g);cards.forEach((c,i)=>{const n=cards[i+1];let covered=false;if(n){const a=c.getBoundingClientRect(),b=n.getBoundingClientRect();covered=Math.abs(a.top-b.top)<6&&b.left>a.left&&b.left<a.left+a.width*.72}c.classList.toggle('cu-covered',covered)})})}
// 7.12.1: on a phone held upright the game is one screen and the table gets the room between the title and your
// hand. When a table holds more than fits (a short phone, many players), everything on it is drawn a little smaller
// (down to 62%) so the whole table stays in view without scrolling.
const TABLES='#game:not([hidden])>.board,#playArea:not([hidden])>.party-board';
function fitTable(){document.querySelectorAll('[data-table-fit]').forEach(b=>{if(!b.matches(TABLES)||!fitTablePhone()){delete b.dataset.tableFit;b.style.removeProperty('--cu-table-zoom')}});if(!fitTablePhone())return;document.querySelectorAll(TABLES).forEach(b=>{b.style.removeProperty('--cu-table-zoom');delete b.dataset.tableFit;const want=()=>{const f=b.style.flex,h=b.style.height,o=b.style.overflow;b.style.setProperty('flex','none','important');b.style.setProperty('height','auto','important');b.style.setProperty('overflow','visible','important');const n=Math.max(b.scrollHeight,b.offsetHeight);b.style.flex=f;b.style.height=h;b.style.overflow=o;if(!f)b.style.removeProperty('flex');if(!h)b.style.removeProperty('height');if(!o)b.style.removeProperty('overflow');return n};let room=b.clientHeight,need=want();if(!room)return;if(need<=room+1){grow(b,room,need,want);return}let css=getComputedStyle(b),pad=parseFloat(css.paddingTop)+parseFloat(css.paddingBottom),z=Math.max(tableMin(),(room-pad)/Math.max(1,need-pad));b.dataset.tableFit='';b.style.setProperty('--cu-table-zoom',z.toFixed(3));need=want();if(need>room+1&&z>tableMin()){z=Math.max(tableMin(),z*(room-pad)/Math.max(1,need-pad));b.style.setProperty('--cu-table-zoom',z.toFixed(3))}})}
const fitTablePhone=()=>true,tableMin=()=>innerHeight<500?.5:.62;
// 7.13: on a bigger screen (an iPad, a computer) a table with room to spare is drawn bigger, up to filling the space
// between the top bar and your hand, so the cards on it are never tiny. A phone keeps its size.
const tableMax=()=>Math.max(1,Math.min(1.7,innerWidth/440,innerHeight/700));
function grow(b,room,need,want){const max=tableMax();if(max<=1.01)return;const css=getComputedStyle(b),pad=parseFloat(css.paddingTop)+parseFloat(css.paddingBottom);let z=Math.min(max,(room-pad)/Math.max(1,need-pad));if(z<=1.02)return;b.dataset.tableFit='';b.style.setProperty('--cu-table-zoom',z.toFixed(3));for(let k=0;k<3;k++){const n=want();if(n<=room+1)break;z=Math.max(1,z*(room-pad)/Math.max(1,n-pad)-.01);b.style.setProperty('--cu-table-zoom',z.toFixed(3));if(z<=1){delete b.dataset.tableFit;b.style.removeProperty('--cu-table-zoom');break}}}
function fitStacks(root){root=root||document;root.querySelectorAll(STACKS).forEach(fitGroups);root.querySelectorAll(FLAT).forEach(fitFlat);markCovered(root);if(root===document)fitTable()}
let fitRaf=0;const fitSoon=()=>{if(!fitRaf)fitRaf=requestAnimationFrame(()=>{fitRaf=0;fitStacks()})};
function watchStacks(){if(typeof MutationObserver!=='function')return;new MutationObserver(fitSoon).observe(document.body,{childList:true,subtree:true});window.addEventListener('resize',fitSoon);fitSoon()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watchStacks);else watchStacks();window.addEventListener('cu-cloud-applied',()=>{let m=localStorage.getItem(KEY);mode=valid.includes(m)?m:'row';refresh()});window.CardHand={refresh,select,get:()=>mode,fitStacks};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
