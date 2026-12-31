// KitOrder service worker: receives push without storing sales data.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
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
