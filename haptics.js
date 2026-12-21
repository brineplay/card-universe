/* Card Universe haptics: a short vibration when you play a card.
   Android (Chrome, Samsung Internet, Firefox, the installed app): navigator.vibrate.
   iPhone and iPad: Safari has no vibration API in any version. Since iOS 17.4 a checkbox with the
   `switch` attribute plays the system haptic tick when it is toggled. From iOS 26.5 only the user's
   own tap counts, so CardHaptics.mark(el) puts a transparent label for a shared switch over a tappable
   card: the finger's tap lands on the label, ticks the switch and still reaches the card's handler.
   On iOS 17.4–26.4 play() can also tick from script, which covers plays that have no marked element.
   The on/off choice is a device preference (localStorage), not part of the cloud save. */
(()=>{'use strict';
const KEY='card-universe-haptics',MS=22;
let on=true;try{on=localStorage.getItem(KEY)!=='off'}catch(e){}
const nav=typeof navigator!=='undefined'?navigator:{};
const canVibrate=typeof nav.vibrate==='function';
// Touch device with the WebKit switch control and no vibration API: iPhone, iPad.
const tick=!canVibrate&&typeof HTMLInputElement!=='undefined'&&'switch' in HTMLInputElement.prototype&&(nav.maxTouchPoints||0)>0;
const support=canVibrate?'vibrate':tick?'tap':'none';
let sw=null,scriptLabel=null,lastTap=-1e9;
function now(){return typeof performance!=='undefined'?performance.now():Date.now()}
function style(){if(document.getElementById('cuHapticStyle'))return;let s=document.createElement('style');s.id='cuHapticStyle';s.textContent=':where(.cu-haptic-host){position:relative}.cu-haptic-hit{position:absolute;inset:0;z-index:6;display:block;margin:0;padding:0;background:transparent;border-radius:inherit;cursor:inherit;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}.cu-haptic-hit.cu-haptic-parked{position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none}.cu-haptic-switch{position:fixed!important;left:0;top:0;opacity:0;pointer-events:none;z-index:-1;margin:0}.cu-haptic-label{position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;overflow:visible}';(document.head||document.documentElement).appendChild(s)}
function ensure(){if(sw&&sw.isConnected)return sw;if(!document.body)return null;style();sw=document.getElementById('cuHapticSwitch');if(!sw){sw=document.createElement('input');sw.type='checkbox';sw.setAttribute('switch','');sw.id='cuHapticSwitch';sw.className='cu-haptic-switch';sw.tabIndex=-1;sw.setAttribute('aria-hidden','true');document.body.appendChild(sw)}
 // The label forwards a second click to the switch. Keep it away from page-wide click handlers.
 sw.addEventListener('click',e=>{e.stopPropagation();restore()});return sw}
// A tap on a marked card: note it before the card's own click handler asks for a vibration, and park the label
// in <body> for the rest of this click. The card's handler often redraws the hand and removes the card; a label
// that left the page can no longer find its switch, so the tick would be lost. The click still reaches the card:
// the event's path was fixed when the tap was dispatched.
let parked=null;
function restore(){if(!parked)return;let {l,host}=parked;parked=null;l.classList.remove('cu-haptic-parked');if(on&&host.isConnected&&!host.disabled)host.appendChild(l);else l.remove()}
document.addEventListener('click',e=>{let l=e.target;if(!e.isTrusted||!l?.classList?.contains('cu-haptic-hit')||!l.parentNode)return;lastTap=now();restore();parked={l,host:l.parentNode};l.classList.add('cu-haptic-parked');document.body.appendChild(l);setTimeout(restore,0)},true);
function scriptTick(){if(!ensure())return false;if(!scriptLabel||!scriptLabel.isConnected){scriptLabel=document.createElement('label');scriptLabel.htmlFor='cuHapticSwitch';scriptLabel.className='cu-haptic-label';scriptLabel.setAttribute('aria-hidden','true');scriptLabel.addEventListener('click',e=>e.stopPropagation());document.body.appendChild(scriptLabel)}try{scriptLabel.click();return true}catch(e){return false}}
function vibrate(ms=MS){if(!on||document.hidden)return false;if(canVibrate){try{return nav.vibrate(ms)}catch(e){return false}}
 // A marked element already ticked from the finger's own tap: don't tick twice.
 if(tick&&now()-lastTap>600)return scriptTick();return false}
// The tap on `el` plays a card. On iPhone the tap itself ticks; elsewhere this only adds a class.
function mark(el){if(!el||el.nodeType!==1)return el;if(!on||!tick)return el;if(el.disabled||el.querySelector(':scope>.cu-haptic-hit'))return el;if(!ensure())return el;let l=document.createElement('label');l.htmlFor='cuHapticSwitch';l.className='cu-haptic-hit';l.setAttribute('aria-hidden','true');el.classList.add('cu-haptic-host');el.appendChild(l);return el}
// Moves from the shared game engines that count as playing a card: any move with a card id (play, attack,
// beat, transfer, meld…), plus the card moves of games without a hand to play from: War's reveal, Old Maid's
// pick, Go Fish's ask and Blackjack/21's hit and stand.
const CARD_MOVES=new Set(['reveal','pick','ask','hit','stand']);
function isPlay(a){return !!a&&(a.id!==undefined&&a.id!==null||CARD_MOVES.has(a.type))}
function move(a){if(!isPlay(a))return false;window.CUSound?.play('card');return vibrate()}
// 7.4: every card you play also makes the shared card sound (sound.js). The vibration itself is unchanged.
function played(ms){window.CUSound?.play('card');return vibrate(ms)}
function set(v){on=!!v;try{localStorage.setItem(KEY,on?'on':'off')}catch(e){}if(!on)document.querySelectorAll('.cu-haptic-hit').forEach(l=>l.remove());sync();if(on)vibrate(30)}
function sync(){let b=document.getElementById('cuHaptics');if(!b)return;let st=document.getElementById('cuHapticsState'),note=document.getElementById('cuHapticsNote');b.setAttribute('aria-pressed',String(on));if(st)st.textContent=on?'On':'Off';if(note){note.textContent=support==='vibrate'?'A short vibration when you play a card':support==='tap'?'iPhone: a light tap when you tap a card to play it':'This device can’t vibrate from a web app';}}
window.CardHaptics={play:played,move,mark,isPlay,set,enabled:()=>on,support};
function init(){let b=document.getElementById('cuHaptics');if(b){sync();b.addEventListener('click',()=>set(!on))}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
