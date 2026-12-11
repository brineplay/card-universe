const CACHE='uno-universe-v3.6.0';
const ASSETS=['./','./index.html','./uno.html','./motion.js?v=36','./games.js?v=36','./i18n.js?v=36','./manifest.webmanifest','./icon-192.png','./icon-512.png','./design.css?v=36'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('uno-universe-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;let u=new URL(e.request.url);if(e.request.mode==='navigate'){e.respondWith(fetch(e.request,{cache:'no-cache'}).catch(()=>caches.open(CACHE).then(c=>c.match(u.pathname.endsWith('/uno.html')?'./uno.html':'./index.html'))));return}e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)));});
