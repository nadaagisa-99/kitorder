// KitOrder v5: cache only public application shell, never API or customer data.
const SHELL_CACHE='kitorder-shell-v5';
const STATIC_PATHS=['/','/manifest.webmanifest','/kitorder-icon.svg'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(SHELL_CACHE);
 await Promise.allSettled(STATIC_PATHS.map(path=>cache.add(new Request(path,{cache:'reload'}))));
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith('kitorder-shell-')&&name!==SHELL_CACHE)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||url.search)return;
 const navigation=request.mode==='navigate'&&['/','/index.html','/admin','/admin/'].includes(url.pathname);
 if(navigation){
  event.respondWith((async()=>{
   try{
    const response=await fetch(request);
    if(response.ok&&url.pathname==='/'){const cache=await caches.open(SHELL_CACHE);await cache.put('/',response.clone());}
    return response;
   }catch(error){
    const cached=await caches.match('/',{cacheName:SHELL_CACHE});
    return cached||new Response('KitOrder belum dapat dibuka tanpa koneksi. Sambungkan internet dan coba lagi.',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});
   }
  })());return;
 }
 if(!STATIC_PATHS.includes(url.pathname)||url.pathname==='/')return;
 event.respondWith((async()=>{try{const response=await fetch(request);if(response.ok){const cache=await caches.open(SHELL_CACHE);await cache.put(request,response.clone());}return response;}catch(error){return await caches.match(request,{cacheName:SHELL_CACHE})||Response.error();}})());
});
self.addEventListener('push',event=>{
 let n={};try{n=event.data?event.data.json():{};}catch(_){}
 event.waitUntil(self.registration.showNotification(String(n.title||'KitOrder'),{
  body:String(n.body||'Ada pesanan yang perlu diperiksa.'),tag:String(n.tag||'kitorder'),renotify:true,requireInteraction:true,vibrate:[200,100,200],data:{url:'/'}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const active=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const c of active)if(new URL(c.url).origin===self.location.origin&&!new URL(c.url).pathname.startsWith('/admin')){await c.focus();return;}
  await self.clients.openWindow('/');
 })());
});
