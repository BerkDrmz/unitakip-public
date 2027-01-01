import test from "node:test";
import assert from "node:assert/strict";
import {createPace} from "../ui/src/ufuk/lib/sky-pace.js";

test("a frame runs once on the page's refresh, with the page's time",t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  let asked=0;const seen=[],pace=createPace(()=>asked++);
  pace.frame(now=>seen.push(now));
  pace.beat(100);pace.beat(116);
  t.mock.timers.tick(500);
  assert.equal(asked,1);
  assert.deepEqual(seen,[100]);
});
test("a 30 Hz page never triggers the worker's own clock",t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const seen=[],pace=createPace(()=>{});
  const next=now=>{seen.push(now);if(seen.length<10)pace.frame(next);};
  pace.frame(next);
  for(let i=1;i<=10;i++){t.mock.timers.tick(33);pace.beat(i*33);}
  assert.deepEqual(seen,Array.from({length:10},(_,i)=>(i+1)*33));
});
test("the worker keeps drawing while the page is busy and returns to its clock afterwards",t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  t.mock.method(performance,"now",()=>56);
  let frames=0;const pace=createPace(()=>{}),next=()=>{frames++;pace.frame(next);};
  pace.frame(next);
  t.mock.timers.tick(39);assert.equal(frames,0);
  t.mock.timers.tick(1);assert.equal(frames,1);
  t.mock.timers.tick(16);assert.equal(frames,2);
  pace.beat(60);assert.equal(frames,3);
  t.mock.timers.tick(39);assert.equal(frames,3);
});
test("a late page beat cannot rewind the fallback clock or use up the next frame",t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  t.mock.method(performance,"now",()=>140);
  const frames=[],pace=createPace(()=>{});
  const next=now=>{frames.push(now);pace.frame(next);};
  pace.frame(next);
  pace.beat(100);
  t.mock.timers.tick(40);
  pace.beat(116);pace.beat(140);
  assert.deepEqual(frames,[100,140]);
  pace.beat(150);
  assert.deepEqual(frames,[100,140,150]);
  pace.cancel();
});
test("a cancelled frame never runs",t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  let frames=0;const pace=createPace(()=>{});
  pace.frame(()=>frames++);pace.cancel();
  t.mock.timers.tick(100);pace.beat(100);
  assert.equal(frames,0);
});
test("once the screen is known, a busy page costs about one frame instead of two",t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  let frames=0;const pace=createPace(()=>{}),next=()=>{frames++;pace.frame(next);};
  pace.frame(next);
  for(let i=1;i<=20;i++)pace.beat(1000+i*16.7);
  assert.equal(frames,20);
  t.mock.timers.tick(24);assert.equal(frames,20);
  t.mock.timers.tick(3);assert.equal(frames,21);
});
