import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";
import { loadDashboard } from "../ui/src/lib/api.js";

function fixture(enabled=true) {
  const origin="https://preview.invalid";
  const handlers={}, writes=[], removed=[];
  const cache={match:async()=>undefined,put:async req=>writes.push(req.url)};
  let current,unregistered=false;
  const self={
    location:{origin},clients:{claim:async()=>{}},
    registration:{unregister:async()=>{unregistered=true;}},
    addEventListener:(name,fn)=>{handlers[name]=fn;}
  };
  const caches={open:async()=>cache,keys:async()=>["other-app","kadran-static-old","kadran-static-new"],delete:async key=>removed.push(key)};
  const src=readFileSync(new URL("../ui/public/sw.js",import.meta.url),"utf8")
    .replace("__SKY_VERSION__","new").replace("const enabled=true","const enabled="+enabled);
  runInNewContext(src,{self,caches,URL,fetch:async()=>current});
  return {
    writes,removed,disabled:()=>unregistered,
    activate:()=>new Promise(resolve=>handlers.activate({waitUntil:resolve})),
    async request(path,status=200,type="image/avif",control="public, immutable") {
      current={type:"basic",status,headers:new Headers({"Content-Type":type,"Cache-Control":control}),clone:()=>current};
      let response;
      handlers.fetch({request:new Request(new URL(path,origin)),respondWith:p=>{response=p;}});
      return response;
    }
  };
}

test("cache admits only complete, fingerprinted, same-origin static content",async()=>{
  const sw=fixture();
  const img="/manzara/tel/bugun-gece.f0123456789abcde.avif";
  for(const url of ["/","/api/dashboard","/auth/code","/theme-init.js","/sw.js","/assets/missing.js",
      "/assets/index-12345678.py","/manzara/avatar.jpg",img+"?token=1","https://other.invalid"+img])
    assert.equal(await sw.request(url),undefined);
  await sw.request(img,404);
  await sw.request(img,200,"text/html");
  await sw.request(img,200,"image/avif","private, no-store");
  assert.equal(sw.writes.length,0);
  await sw.request(img);
  await sw.request("/assets/index-Abc_1234.js",200,"text/javascript; charset=utf-8");
  assert.equal(sw.writes.length,2);
  await sw.activate();
  assert.deepEqual(sw.removed,["kadran-static-old"]);
});
test("disabled cache unregisters and clears only Kadran assets",async()=>{
  const sw=fixture(false);
  await sw.activate();
  assert.ok(sw.disabled());
  assert.deepEqual(sw.removed,["kadran-static-old","kadran-static-new"]);
});
test("the initial dashboard response is consumed once, subsequent reads go to the network",async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;delete globalThis.__initialDashboard;});
  let calls=0;
  globalThis.fetch=async()=>{calls++;return Response.json({id:2});};
  globalThis.__initialDashboard={controller:new AbortController(),first:Promise.resolve(Response.json({id:1}))};
  assert.equal((await loadDashboard()).id,1);
  assert.equal((await loadDashboard()).id,2);
  assert.equal(calls,1);
});
