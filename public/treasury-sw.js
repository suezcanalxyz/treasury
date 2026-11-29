const CACHE='treasury-mobile-public-v3';
const PUBLIC=['/mobile.html','/treasury-mobile.css','/treasury-mobile-install.js','/treasury-mobile-tools.js','/treasury.webmanifest','/treasury-icon-192.png','/treasury-icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(PUBLIC.map(path=>new Request(path,{credentials:'omit',cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('treasury-mobile-public-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method==='GET'&&req.mode==='navigate'&&url.origin===self.location.origin&&url.pathname==='/'&&!url.search){event.respondWith(fetch(req).catch(()=>caches.open(CACHE).then(c=>c.match('/mobile.html'))));return;}
 if(req.method!=='GET'||url.origin!==self.location.origin||url.search||!PUBLIC.includes(url.pathname))return;
 // Exact public static allowlist only: never intercept or cache authenticated pages, API, callbacks, POSTs or user data.
 event.respondWith(caches.open(CACHE).then(cache=>cache.match(url.pathname)).then(hit=>hit||fetch(new Request(req,{credentials:'omit'}))));
});
