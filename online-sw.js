
const CACHE='kbr-online-google-link-guard-v127';
const ASSETS=[
  './online.html',
  './fruity-promos.js?v=managed-promo-v12',
  './images/fruity-trio-promo.svg?v=3',
  './images/fruity-3-fries-hero.svg?v=1',
  './images/fruity-2-fries-hero.svg?v=1',
  './online-orders.css?v=compact-months-v5',
  './online-orders.js?v=google-link-guard-v1',
  './virtual-rewards-card.js?v=google-link-guard-v1', './virtual-rewards-card.css?v=google-link-guard-v1',
  './rewards.html', './rewards.js?v=google-link-guard-v1', './rewards.css?v=73',
  './seasonal-promos.js?v=christmas-mango-image-v5', './images/christmas-frappe-promo-tile.png', './images/mango-strawberry-smoothie-v2.png',
  './shop-hours-client.js?v=1',
  './online-manifest.webmanifest?v=72-install', './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install',event=>{
  event.waitUntil(
    caches.open(CACHE)
      .then(cache=>cache.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'}))))
      .then(()=>self.skipWaiting())
  );
});

self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys()
      .then(keys=>Promise.all(keys.filter(k=>k.startsWith('kbr-online-')&&k!==CACHE).map(k=>caches.delete(k))))
      .then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(url.origin!==location.origin||!url.pathname.startsWith(new URL('./',self.registration.scope).pathname))return;

  event.respondWith(
    fetch(event.request,{cache:'no-store'})
      .then(response=>{
        if(response.ok){
          caches.open(CACHE).then(cache=>cache.put(event.request,response.clone())).catch(()=>{});
        }
        return response;
      })
      .catch(async error=>{const cache=await caches.open(CACHE);const saved=await cache.match(event.request);if(saved)return saved;if(event.request.mode==='navigate'){const shell=await cache.match('./online.html');if(shell)return shell;}throw error;})
  );
});
