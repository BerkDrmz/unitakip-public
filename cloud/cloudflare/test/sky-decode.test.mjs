import test from "node:test";
import assert from "node:assert/strict";
import {decodeFor,decodeWith} from "../ui/src/ufuk/lib/sky-decode.js";

// Two ends of a channel, without real threads.
function pair(){
  const a={},b={},sent=[];
  a.postMessage=data=>{sent.push(data);queueMicrotask(()=>b.onmessage?.({data}));};
  b.postMessage=data=>{queueMicrotask(()=>a.onmessage?.({data}));};
  return {a,b,sent};
}
function setup(t,answer){
  const {a,b,sent}=pair(),closed=[];
  t.mock.method(globalThis,"fetch",answer);
  globalThis.createImageBitmap=async blob=>({name:await blob.text(),close(){closed.push(this.name);}});
  t.after(()=>{delete globalThis.createImageBitmap;});
  decodeFor(b);
  return {open:decodeWith(a),sent,closed};
}
const picture=name=>new Response(name,{headers:{"content-type":"image/avif"}});

test("photographs come back to the request that asked for them",async t=>{
  const {open}=setup(t,async url=>picture(url));
  const {signal}=new AbortController();
  const [x,y]=await Promise.all([open("/a.avif",signal,"high"),open("/b.avif",signal,"low")]);
  assert.equal(x.name,"/a.avif");assert.equal(y.name,"/b.avif");
});
test("a missing file and a page in place of a picture give null, so the next format is tried",async t=>{
  const {open}=setup(t,async url=>url==="/yok"?new Response("",{status:404}):new Response("<html>",{headers:{"content-type":"text/html"}}));
  const {signal}=new AbortController();
  assert.equal(await open("/yok",signal),null);
  assert.equal(await open("/sayfa",signal),null);
});
test("an abandoned request is cancelled on the other side and never delivers",async t=>{
  let stopped=false;
  const {open,sent}=setup(t,(url,{signal})=>new Promise((ok,fail)=>signal.addEventListener("abort",()=>{stopped=true;fail(signal.reason);})));
  const job=new AbortController(),wait=open("/a.avif",job.signal);
  await new Promise(setImmediate);
  job.abort();
  await assert.rejects(wait);
  await new Promise(setImmediate);
  assert.ok(stopped);assert.ok(sent.at(-1).cancel);
});
test("a silent decoder does not hold the scene for ever",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const open=decodeWith({postMessage(){}}),wait=open("/a.avif",new AbortController().signal);
  t.mock.timers.tick(15000);
  assert.equal(await wait,null);
});
