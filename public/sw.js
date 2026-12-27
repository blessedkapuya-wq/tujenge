// Never cache financial data, private pages or payment requests.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 if(e.request.mode!=='navigate'||new URL(e.request.url).pathname.startsWith('/api/'))return;
 e.respondWith(fetch(e.request).catch(()=>new Response('<meta name="viewport" content="width=device-width"><main style="font:18px system-ui;color:#165432;margin:12%"><h1>Tujenge Hub</h1><p>Reconnect to view your savings.</p><p>Unganisha intaneti kuona akiba yako.</p><button onclick="location.reload()">Try again / Jaribu tena</button></main>',{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}})));
});
