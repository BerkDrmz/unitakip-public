import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync } from "node:fs";
import { conserveData } from "../ui/src/lib/display-budget.js";
import { fileCourses, fileTabs, filterFileCourses } from "../ui/src/lib/files.js";

import { SCENES,cover } from "../ui/src/ufuk/lib/scenes.js";
import { variants,portrait } from "../ui/src/ufuk/lib/sky-files.js";
import { staticFiles } from "../src/static-files.js";
import { readFileSync } from "node:fs";

test("all 45 skies have matched crops, full desktop photos, masks and offline fallbacks",()=>{
  const dir=new URL("../ui/public/manzara/",import.meta.url);
  const meta=JSON.parse(readFileSync(new URL("../ui/src/ufuk/lib/sky-meta.json",import.meta.url)));
  assert.equal(Object.keys(meta).length,45);
  assert.equal(readdirSync(new URL("tel/",dir)).filter(f=>/\.(avif|webp)$/.test(f)).length,90);
  for(const scene of Object.values(SCENES)){
    const rec=meta[scene.src];
    const files=variants({paths:{},meta},scene,true);
    for(const path of [...files.normal.map(x=>x.url),files.depth,files.full.url])
      assert.ok(readFileSync(new URL(path.slice(9),dir)).length>40,path);
    assert.equal(Buffer.from(rec.tiny,"base64").toString("ascii",8,12),"WEBP");
    assert.ok([...rec.fog,...rec.sun].every(c=>c>=0&&c<=1));
    if(scene.place==="notlar")assert.deepEqual(rec.crop,[0,1]);
    for(const [w,h] of [[360,760],[375,748],[390,844],[430,900],[440,760]]){
      const {x,W}=cover(w,h,scene), [left,width]=rec.crop;
      assert.ok(left<=-x/W && left+width>=(w-x)/W,scene.src);
    }
  }
  assert.equal(portrait(390,844),true);
  assert.equal(portrait(844,390),false);
  assert.equal(portrait(768,1024),false);
});
test("missing media never falls back to index.html or inherits immutable headers",async()=>{
  for(const route of ["assets/lost.js","manzara/tel/oops.avif"]){
    for(const status of [200,404]){
      const r=await staticFiles(new Request("https://demo.test/"+route),{fetch:async()=>new Response("html",{status,headers:{"content-type":"text/html","cache-control":"immutable"}})});
      assert.equal(r.status,404);assert.equal(r.headers.get("cache-control"),"no-store");
    }
  }
});

test("only limited speed and data saver suppress speculative downloads", (t) => {
  const viewport = { innerWidth: 390, matchMedia: () => ({ matches: false }) };
  const descriptors = ["window", "navigator"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  t.after(() => {
    for (const [key, desc] of descriptors) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    }
  });
  Object.defineProperty(globalThis, "window", {value: viewport, configurable:true});
  const client = {};
  Object.defineProperty(globalThis, "navigator", {value: client, configurable:true});
  assert.equal(conserveData(), false);
  viewport.innerWidth = 1440;
  assert.equal(conserveData(), false);
  for (const connection of [{ saveData: true }, { effectiveType: "3g" }, { downlink: 1.6 }]) {
    client.connection = connection;
    assert.equal(conserveData(), true);
  }
  client.connection = { effectiveType: "4g", downlink: 5 };
  assert.equal(conserveData(), false);
  viewport.matchMedia = () => ({matches: true});
  assert.equal(conserveData(), false);
});

test("filter counts and shelf order stay in sync even when the selected course has no matching files", () => {
  const files = [
    {course:"B", title:"Hafta 10", extension:"pdf"},
    {course:"A", title:"Slayt", extension:"PPTX"},
    {course:"B", title:"Hafta 2", extension:"PDF", assignmentTitle:"Ödev"},
  ];
  assert.deepEqual(fileCourses([]), []);
  assert.deepEqual(fileCourses(files)[0].files.map(f => f.title), ["Hafta 2", "Hafta 10"]);
  const slides = fileCourses(files, "sunum");
  assert.deepEqual(slides.map(c => [c.course, c.files.length]), [["B",0],["A",1]]);
  const shelf = fileCourses(files);
  assert.equal(filterFileCourses(shelf, "pdf")[0], shelf[0]);
  assert.equal(filterFileCourses(shelf, "sunum")[1], shelf[1]);
  for (const [id, label] of fileTabs(files)) {
    assert.deepEqual(filterFileCourses(shelf, id), fileCourses(files, id));
    assert.equal(fileCourses(files, id).flatMap(c => c.files).length, Number(label.split(" ").at(-1)));
  }
  assert.equal(filterFileCourses(shelf, "all"), shelf);
  assert.deepEqual(shelf[0].files.map(f=>f.title), ["Hafta 2","Hafta 10"]);
});
