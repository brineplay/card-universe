const CACHE='uno-universe-v7.9.0';
const ASSETS=["./admin.html","./admin.js?v=790","./club.html", "./economy.js?v=790", "./puzzle-core.js?v=790", "./pass-core.js?v=790", "./boxes-data.js?v=790", "./boxes-core.js?v=790", "./boxes-ui.js?v=790", "./boxes.css?v=790", "./club-core.js?v=790", "./cosmetic-assets.js?v=790", "./cosmetics.js?v=790", "./rarity.js?v=790", "./rarity.css?v=790", "./avatar-art.js?v=790", "./club.js?v=790", "./pass.html", "./pass.js?v=790", "./pass.css?v=790", "./club.css?v=790", "./cosmetics.css?v=790", "./cu-classic-casino-0.webp", "./cu-classic-casino-1.webp", "./cu-classic-casino-2.webp", "./cu-classic-casino-3.webp", "./cu-classic-casino-4.webp", "./cu-classic-casino-5.webp", "./cu-dark-marble-0.webp", "./cu-dark-marble-1.webp", "./cu-dark-marble-2.webp", "./cu-dark-marble-3.webp", "./cu-dark-marble-4.webp", "./cu-dark-marble-5.webp", "./cu-frames.webp", "./cu-gold-luxury-0.webp", "./cu-gold-luxury-1.webp", "./cu-gold-luxury-2.webp", "./cu-gold-luxury-3.webp", "./cu-gold-luxury-4.webp", "./cu-gold-luxury-5.webp", "./cu-icons.webp", "./cu-matte-black-0.webp", "./cu-matte-black-1.webp", "./cu-matte-black-2.webp", "./cu-matte-black-3.webp", "./cu-matte-black-4.webp", "./cu-matte-black-5.webp", "./cu-neon-cyber-0.webp", "./cu-neon-cyber-1.webp", "./cu-neon-cyber-2.webp", "./cu-neon-cyber-3.webp", "./cu-neon-cyber-4.webp", "./cu-neon-cyber-5.webp", "./cu-rustic-engraving-0.webp", "./cu-rustic-engraving-1.webp", "./cu-rustic-engraving-2.webp", "./cu-rustic-engraving-3.webp", "./cu-rustic-engraving-4.webp", "./cu-rustic-engraving-5.webp", "./cu-table-black-leather.webp", "./cu-table-blue-felt.webp", "./cu-table-dark-walnut.webp", "./cu-table-emerald-casino.webp", "./cu-table-green-felt.webp", "./cu-table-white-marble.webp"].concat(['./library.html','./cloud-sync.js?v=790','./coach-mastery.js?v=790','./polish.js?v=790','./polish.css?v=790','./account.html','./account-config.js?v=790','./account.js?v=790','./ACCOUNT_SETUP.txt','./locales.js?v=790','./invite-qr.js?v=790','./profile.html','./profile.js?v=790','./solitaire.html','./solitaire.js?v=790','./party.html','./party.css?v=790','./party-engine.js?v=790','./party.js?v=790','./hand-layout.css?v=790','./hand-layout.js?v=790','./','./index.html','./uno.html','./friend.html','./friend.css?v=790','./friend.js?v=790','./friend-engine.js?v=790','./motion.js?v=790','./games.js?v=790','./i18n.js?v=790','./manifest.webmanifest','./icon-192.png','./icon-512.png','./design.css?v=790']);
ASSETS.push('./quest-hud.js?v=790','./quest-hud.css?v=790');
ASSETS.push('./admin-items.js?v=790','./admin-items.css?v=790','./admin-perks.js?v=790','./admin-peek.js?v=790','./admin-pranks.js?v=790');
ASSETS.push('./cu-backend.js?v=790','./move-home.js?v=790');
ASSETS.push(...["./cu-texture-black-leather.webp", "./cu-texture-blue-felt.webp", "./cu-texture-burgundy-felt.webp", "./cu-texture-carbon-fiber.webp", "./cu-texture-dark-walnut.webp", "./cu-texture-emerald-casino.webp", "./cu-texture-green-felt.webp", "./cu-texture-honey-oak.webp", "./cu-texture-midnight-denim.webp", "./cu-texture-royal-velvet.webp", "./cu-texture-slate-stone.webp", "./cu-texture-white-marble.webp", "./cu-texture-platinum-arena.webp", "./cu-texture-diamond-arena.webp", "./cu-aurora-prism-0.webp", "./cu-aurora-prism-1.webp", "./cu-aurora-prism-2.webp", "./cu-aurora-prism-3.webp", "./cu-aurora-prism-4.webp", "./cu-aurora-prism-5.webp", "./cu-frosted-silver-0.webp", "./cu-frosted-silver-1.webp", "./cu-frosted-silver-2.webp", "./cu-frosted-silver-3.webp", "./cu-frosted-silver-4.webp", "./cu-frosted-silver-5.webp", "./cu-rose-gold-0.webp", "./cu-rose-gold-1.webp", "./cu-rose-gold-2.webp", "./cu-rose-gold-3.webp", "./cu-rose-gold-4.webp", "./cu-rose-gold-5.webp", "./cu-royal-sapphire-0.webp", "./cu-royal-sapphire-1.webp", "./cu-royal-sapphire-2.webp", "./cu-royal-sapphire-3.webp", "./cu-royal-sapphire-4.webp", "./cu-royal-sapphire-5.webp"]);
ASSETS.push('./tutorial.html','./coach-entry.js?v=790','./coach-lessons.js?v=790','./coach-beginner.js?v=790','./coach-paths.js?v=790','./tutorial.js?v=790','./coach.css?v=790','./coach-max.png');
ASSETS.push('./magic.html','./magic-engine.js?v=790','./magic-tricks.js?v=790','./magic-anim.js?v=790','./magic.js?v=790','./magic.css?v=790');
ASSETS.push('./favicon.ico','./settings.html','./nav.css?v=790','./nav.js?v=790','./app-ux.js?v=790','./app-ux.css?v=790','./tour.js?v=790','./tour.css?v=790','./daily-reward.js?v=790','./daily.css?v=790','./achievements-ui.js?v=790','./achievements.css?v=790');
ASSETS.push('./poker.html','./poker.css?v=790','./poker-engine.js?v=790','./poker-wallet.js?v=790','./poker.js?v=790');
ASSETS.push('./arena.html','./arena.css?v=790','./arena.js?v=790');
ASSETS.push('./stats.html','./stats.css?v=790','./stats.js?v=790','./stats-admin.js?v=790');
ASSETS.push('./reminders.js?v=790','./notify-badge.png');
ASSETS.push('./haptics.js?v=790');
// 7.2 game modules: registry, bot framework, engines and table UIs
ASSETS.push('./games-meta.js?v=790','./party-games/bots.js?v=790','./party-games/classic-bots.js?v=790','./party-games/gin.js?v=790','./party-games/gin-ui.js?v=790');
ASSETS.push('./ui-style.js?v=790','./ui-styles.css?v=790','./inter-latin.woff2','./inter-cyrillic.woff2');
ASSETS.push('./home-hub.js?v=790','./home-hub.css?v=790');
ASSETS.push('./puzzles.html','./puzzles.css?v=790','./puzzles.js?v=790','./puzzle-solver.js?v=790','./puzzle-coach.js?v=790','./puzzle-bank.js?v=790');
ASSETS.push('./clubs.html','./clubs.js?v=790','./clubs.css?v=790','./club-emblem.js?v=790','./admin-clubs.js?v=790');
ASSETS.push('./review.html','./review.js?v=790','./review.css?v=790','./coach-analyzer.js?v=790');
ASSETS.push('./ace-tear.js?v=790','./ace-tear.css?v=790');
ASSETS.push('./coach-hints.js?v=790','./coach-adapt.js?v=790','./coach-drills.js?v=790','./coach-academy.js?v=790','./coach-academy.css?v=790');
ASSETS.push('./party-games/cribbage.js?v=790','./party-games/cribbage-ui.js?v=790','./party-games/speed.js?v=790','./party-games/speed-ui.js?v=790'); // Cribbage, Speed (7.2)
ASSETS.push('./party-games/bridge.js?v=790','./party-games/bridge-ui.js?v=790');
ASSETS.push('./party-games/euchre.js?v=790','./party-games/pinochle.js?v=790','./party-games/euchre-pinochle-ui.js?v=790');
ASSETS.push('./party-games/canasta.js?v=790','./party-games/canasta-ui.js?v=790','./party-games/ratscrew.js?v=790','./party-games/ratscrew-ui.js?v=790');
ASSETS.push('./championships.html','./championship.js?v=790','./championship.css?v=790','./champ-art.js?v=790','./admin-champ.js?v=790');
ASSETS.push('./friends.html','./friends.js?v=790','./friends.css?v=790','./replay.html','./replay.js?v=790','./replay.css?v=790','./social-live.js?v=790','./social-live.css?v=790','./social-arena.js?v=790')
ASSETS.push('./support.html','./support.js?v=790','./support.css?v=790','./whats-new.html','./whats-new.js?v=790','./whats-new-data.js?v=790','./whats-new-latest.js?v=790','./help-notes.js?v=790','./admin-support.js?v=790'); // 7.4 Help & feedback, What's new
ASSETS.push('./history.html','./play-hub.js?v=790','./play-hub.css?v=790','./match-history.js?v=790'); // 7.4 play hub
ASSETS.push('./access.js?v=790','./access.css?v=790','./sound.js?v=790','./ux-kit.js?v=790','./offline.html');
ASSETS.push('./nearby.js?v=790','./nearby.css?v=790','./qr-scan-lib.js?v=790'); // 7.5 nearby play without internet
ASSETS.push('./offline-all.js?v=790'); // 7.5.2 keep everything on this device
ASSETS.push('./career.html','./career-core.js?v=790','./career.js?v=790','./career.css?v=790'); // 7.9 career: the Card Voyage
ASSETS.push('./challenges.html','./challenges-core.js?v=790','./challenges.js?v=790','./challenges.css?v=790'); // 7.9 daily challenges, card album, weekly modes
ASSETS.push('./custom.html','./custom.js?v=790','./custom.css?v=790','./custom-rules.js?v=790','./custom-party.js?v=790');
// 7.5.1: the icon and frame sprites are part of every page's look, so they are kept offline from the start (they
// used to be kept only once seen, and pages showed empty icons offline). The other art (card designs) is kept
// once it has shown, and the deck and back you play with are kept right away (message 'cu-keep-offline').
const UI_ART=['./cu-icons.webp','./cu-frames.webp'];
const CORE=ASSETS.filter(a=>!a.endsWith('.webp')||a.includes('cu-texture-')||UI_ART.includes(a)); const ART=ASSETS.filter(a=>a.endsWith('.webp'));

// Pages that open from the cache when offline (any other address falls back to Home).
const OFFLINE_PAGES=['career','review','magic','arena','poker','settings','tutorial','admin','stats','club','clubs','puzzles','pass','library','account','profile','solitaire','party','friend','uno','index','custom','history','support','whats-new','championships','friends','replay','challenges'];
// One failing or repeated file must never block an update: cache.addAll() rejects the whole list then (7.1.5 listed
// locales.js twice), the new version never installs and an offline player keeps getting the old copy. So the list is
// de-duplicated, and if adding it in one go fails, each file is added on its own and a missing one is skipped.
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>{const list=[...new Set(CORE)];return c.addAll(list).catch(()=>Promise.all(list.map(a=>c.add(a).catch(()=>{}))))}).then(()=>self.skipWaiting())));
// Only old app-resource caches are removed. Never clear sign-in or game storage.
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('uno-universe-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;let u=new URL(e.request.url);if(/\/v\/(\d+\.\d+\/|$)/.test(u.pathname))return;if(u.pathname.endsWith('/account-config.js')){e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){let copy=r.clone();return caches.open(CACHE).then(c=>c.put(e.request,copy)).then(()=>r)}return r}).catch(()=>caches.open(CACHE).then(c=>c.match(e.request))));return}if(e.request.mode==='navigate'){e.respondWith(fetch(e.request,{cache:'no-cache'}).catch(()=>caches.open(CACHE).then(c=>c.match(OFFLINE_PAGES.includes((u.pathname.match(/\/([a-z-]+)\.html$/)||[])[1])?'./'+u.pathname.match(/\/([a-z-]+)\.html$/)[1]+'.html':'./index.html').then(r=>r||c.match('./offline.html')))));return}e.respondWith(caches.open(CACHE).then(async c=>{let r=await c.match(e.request);if(r)return r;let fresh=await fetch(e.request);if(fresh.ok&&(ART.some(a=>u.pathname.endsWith('/'+a.slice(2)))||/\/lang\/[a-z]{2}\.js$/.test(u.pathname))){try{await c.put(e.request,fresh.clone())}catch(_){}}return fresh}));});
// A page asks to keep the art of the player's deck and back (cosmetics.js) or its language pack (locales.js). Only
// files of this version's art list or a language pack, one at a time, and never one that is kept already.
self.addEventListener('message',e=>{const d=e.data;if(!d||d.type!=='cu-keep-offline'||!Array.isArray(d.files))return;const want=d.files.slice(0,24).map(f=>'./'+String(f)).filter(a=>ART.includes(a)||/^\.\/lang\/[a-z]{2}\.js\?v=\d+$/.test(a));if(!want.length)return;e.waitUntil(caches.open(CACHE).then(async c=>{for(const a of want){try{if(!await c.match(a,{ignoreSearch:true}))await c.add(a)}catch(_){}}}))});
// 7.5.2: Settings → "Keep everything on this device" asks for every card design and every language pack
// ('cu-keep-all'; 'cu-keep-all-status' only counts). The page is told how far it got ('cu-keep-all-progress').
const LANG_PACKS=['cs','de','es','fr','it','pl','pt','ru','uk'].map(l=>'./lang/'+l+'.js?v='+CACHE.replace(/\D/g,''));
let keepingAll=null;
self.addEventListener('message',e=>{const d=e.data;if(!d||d.type!=='cu-keep-all'&&d.type!=='cu-keep-all-status')return;const src=e.source,all=[...new Set([...ART,...LANG_PACKS])],tell=(done,busy)=>{try{src&&src.postMessage({type:'cu-keep-all-progress',done,total:all.length,busy})}catch(_){}};
 e.waitUntil(caches.open(CACHE).then(async c=>{
  const have=async a=>!!await c.match(a,{ignoreSearch:!a.includes('/lang/')});
  if(d.type==='cu-keep-all-status'||keepingAll){let n=0;for(const a of all)if(await have(a))n++;tell(n,!!keepingAll);if(keepingAll)await keepingAll;return}
  keepingAll=(async()=>{let n=0;for(const a of all){try{if(!await have(a))await c.add(a);n++}catch(_){}tell(n,true)}tell(n,false)})();
  try{await keepingAll}finally{keepingAll=null}
 }));
});
// Notifications (Web Push): show what the API sends; a tap opens the page it names. 7.2 payloads use the
// Declarative Web Push format ({web_push:8030, notification:{title, body, navigate, tag}}) and keep the older
// fields (title, body, url, tag). A newer notification with the same tag replaces the older one and alerts again.
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(_){d={body:e.data&&e.data.text()}}d=d||{};const n=d.notification&&typeof d.notification==='object'?d.notification:{};const tag=n.tag||d.tag||'cu';e.waitUntil(self.registration.showNotification(n.title||d.title||'Card Universe',{body:n.body||d.body||'',tag,renotify:tag!=='cu',lang:n.lang||undefined,icon:'./icon-192.png',badge:'./notify-badge.png',data:{url:n.navigate||d.url||'./index.html'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=new URL((e.notification.data&&e.notification.data.url)||'./index.html',self.location.href);if(url.origin!==self.location.origin)url.href=new URL('./index.html',self.location.href).href;e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{for(const c of list){if(new URL(c.url).origin===url.origin&&'navigate'in c){return c.focus().then(()=>c.navigate(url.href)).catch(()=>self.clients.openWindow(url.href))}}return self.clients.openWindow(url.href)}))});
