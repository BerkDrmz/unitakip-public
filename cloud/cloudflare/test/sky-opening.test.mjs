import test from "node:test";
import assert from "node:assert/strict";
import {runInNewContext} from "node:vm";
import {buildSync} from "esbuild";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {openingHint,rememberOpening} from "../ui/src/lib/opening.js";

const src=new URL("../ui/src/",import.meta.url);
const boot=buildSync({entryPoints:[fileURLToPath(new URL("sky-start.js",src))],bundle:true,
  write:false,format:"iife",define:{__LOCAL_PREVIEW__:"false"}}).outputFiles[0].text;
const meta=JSON.parse(readFileSync(new URL("ufuk/lib/sky-meta.json",src)));
const settle=()=>new Promise(resolve=>setImmediate(resolve));

async function open(value){
  const {promise:first,resolve,reject}=Promise.withResolvers();
  const window={__initialDashboard:{first},__skyFiles:{paths:{},meta}};
  const requests=[],photos=[],frames=[];
  class Image {
    style={};
    set src(url){this.url=url;if(!url.startsWith("data:"))photos.push(this);}
    decode(){return this.url.startsWith("data:")?Promise.resolve():new Promise(ok=>{this.finish=ok;});}
    removeAttribute(name){if(name==="src")this.cancelled=true;}
  }
  const document={
    documentElement:{append(frame){frames.push(frame);}},
    createElement(){return {style:{},clientWidth:390,clientHeight:844,setAttribute(){},
      replaceChildren(child){this.child=child;},remove(){this.removed=true;}};}
  };
  runInNewContext(boot,{window,document,Image,location:{hash:"#/bugun"},innerWidth:390,innerHeight:844,
    localStorage:{getItem:()=>value},queueMicrotask,requestAnimationFrame:fn=>fn(),performance:{mark(){}},
    AbortController,fetch:async(url,{signal})=>{requests.push({url,signal});return {ok:true,blob:async()=>({})};}});
  await settle();
  return {window,photos,requests,frames,resolve,reject};
}
test("first visit requests the public login image before the one shared dashboard read resolves",async()=>{
  const x=await open(null);
  assert.match(x.photos[0].url,/\/tel\/vadi-/);
  assert.ok(x.frames[0].child.url.startsWith("data:"));
  x.resolve({status:401,ok:false});await settle();
  assert.equal(x.photos.length,1);
  assert.equal(x.requests.length,1);
  assert.match(x.requests[0].url,/d_vadi-/);
});
test("panel opening starts before auth and matching response does not refetch",async()=>{
  const x=await open("panel");
  assert.match(x.photos[0].url,/\/tel\/bugun-/);
  x.resolve({status:200,ok:true});await settle();
  assert.equal(x.photos.length,1);
  assert.equal(x.requests.length,1);
  assert.ok(x.window.__initialDashboard.first);
});
for(const hint of ["panel","giris"])test("wrong "+hint+" hint cancels stale photo/depth and never replaces the new scene",async()=>{
  const x=await open(hint);
  x.resolve(hint==="panel"?{status:401,ok:false}:{status:200,ok:true});
  await settle();
  assert.equal(x.photos[0].cancelled,true);
  assert.equal(x.requests[0].signal.aborted,true);
  assert.equal(x.frames.length,1);
  assert.ok(x.frames[0].child);
  assert.match(x.photos[1].url,hint==="panel"?/\/vadi-/:/\/bugun-/);
  x.photos[1].finish();await settle();x.photos[0].finish();await settle();
  assert.equal(x.frames[0].child,x.photos[1]);
  assert.equal(x.photos.length,2);
});
test("network failure releases the poster without persisting a new hint",async()=>{
  const x=await open("panel");x.reject(Error("offline"));await settle();
  assert.ok(x.frames[0].removed&&x.requests[0].signal.aborted&&x.photos[0].cancelled);
  assert.equal(x.window.__skyPoster,undefined);
});
test("opening storage accepts only panel or giris and tolerates disabled storage",t=>{
  const saved=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  t.after(()=>{if(saved)Object.defineProperty(globalThis,"localStorage",saved);else delete globalThis.localStorage;});
  const map=new Map();
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)}});
  assert.equal(openingHint(),"giris");
  rememberOpening("panel");rememberOpening({profile:{}});rememberOpening("offline");
  assert.equal(openingHint(),"panel");
  rememberOpening("giris");
  assert.deepEqual([...map],[["kadran-acilis","giris"]]);
  Object.defineProperty(globalThis,"localStorage",{configurable:true,get(){throw Error("blocked");}});
  rememberOpening("panel");assert.equal(openingHint(),"giris");
});
