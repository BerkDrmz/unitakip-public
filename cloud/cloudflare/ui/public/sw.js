const prefix="kadran-static-";
const version=prefix+"__SKY_VERSION__";
const enabled=true;
const clean=async()=>Promise.all((await caches.keys()).filter(k=>k.startsWith(prefix)&&(!enabled||k!==version)).map(k=>caches.delete(k)));
self.addEventListener("install",e=>e.waitUntil(self.skipWaiting()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{
  await clean();
  if(enabled)await self.clients.claim();
  else await self.registration.unregister();
})()));
const types={avif:"image/avif",webp:"image/webp",js:"text/javascript",css:"text/css",woff2:"font/woff2",svg:"image/svg+xml"};
self.addEventListener("fetch",e=>{
  const r=e.request,u=new URL(r.url);
  if(!enabled||r.method!=="GET"||u.origin!==self.location.origin||u.search||r.headers.has("range")||r.headers.has("authorization"))return;
  if(!/^\/(?:assets\/[\w.-]+-[\w-]{8,}\.[\w]+|manzara\/(?:tel\/)?[\w-]+\.[a-f0-9]{16}\.(?:avif|webp))$/.test(u.pathname))return;
  const ext=u.pathname.split(".").pop();
  if(!Object.hasOwn(types,ext))return;
  e.respondWith((async()=>{
    let cache;
    try{cache=await caches.open(version);const hit=await cache.match(r);if(hit)return hit;}catch{}
    const res=await fetch(r);
    const mime=res.headers.get("content-type")?.split(";")[0].trim();
    if(cache&&res.status===200&&!res.redirected&&res.type==="basic"&&
      (mime===types[ext]||ext==="js"&&mime==="application/javascript")&&
      /immutable/i.test(res.headers.get("cache-control")||"")){
      try{await cache.put(r,res.clone());}catch{ /* Quota or private mode. */ }
    }
    return res;
  })());
});
