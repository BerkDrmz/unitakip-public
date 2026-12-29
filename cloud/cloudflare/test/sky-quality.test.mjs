import test from "node:test";
import assert from "node:assert/strict";
import {travelBuffer,travelQuality} from "../ui/src/ufuk/lib/sky-quality.js";

// A phone: the GPU cost follows the picture's area and every frame waits for the next refresh.
function phone({hz=60}={}){
  const q=travelQuality(),interval=1000/hz;
  let time=1000;
  return {
    rest(frames=80){for(let i=0;i<frames;i++)q.rest(time+=interval,i%Math.max(2,Math.ceil(63/interval))===0);},
    // Returns the sizes used, in order, and the average frame of the trip.
    trip(fullMs,{stall=()=>0}={}){
      const start=time,used=[q.begin()];
      let scale=used[0],n=0;
      while(time-start<1600){
        const cost=fullMs*scale*scale+stall(n,scale);
        time+=Math.max(1,Math.ceil(cost/interval-.001))*interval;n++;
        scale=q.sample(time);
        if(scale!==used.at(-1))used.push(scale);
      }
      q.end();this.rest();
      return {used,mean:1600/n};
    }
  };
}
test("a phone that keeps up stays at full size, whatever stalls the page has",()=>{
  const p=phone();p.rest();
  for(let i=0;i<40;i++)
    assert.deepEqual(p.trip(12,{stall:n=>n===17?70:n%23===0?18:0}).used,[1]);
});
test("a 30 Hz display (Low Power Mode) keeps full size",()=>{
  const p=phone({hz:30});p.rest();
  for(let i=0;i<30;i++)assert.deepEqual(p.trip(20).used,[1]);
});
test("a 120 Hz display is not asked for more than 60",()=>{
  const p=phone({hz:120});p.rest();
  for(let i=0;i<10;i++)assert.deepEqual(p.trip(14).used,[1]);
});
test("an overloaded phone reaches the size it can draw within two trips and stays there",()=>{
  for(const [cost,best] of [[22,.8],[28,.65],[33,.65],[60,.65],[90,.65]]){
    const p=phone();p.rest();
    p.trip(cost);p.trip(cost);
    for(let i=0;i<12;i++)assert.deepEqual(p.trip(cost).used,[best],cost+" ms, trip "+(i+3));
  }
});
test("one spoiled trial of a smaller size is looked at again instead of deciding for the session",()=>{
  const p=phone();p.rest();
  p.trip(33);p.trip(33);
  // Two whole trips during which the phone is busy with something else.
  p.trip(33,{stall:()=>40});p.trip(33,{stall:()=>40});
  const later=Array.from({length:12},()=>p.trip(33));
  assert.deepEqual(later.at(-1).used,[.65]);
  assert.ok(later.slice(-6).every(t=>t.mean<18));
});
test("a phone that was only busy for a while returns to full size",()=>{
  const p=phone();p.rest();
  for(let i=0;i<4;i++)p.trip(30);
  const later=Array.from({length:40},()=>p.trip(12));
  assert.deepEqual(later.at(-1).used,[1]);
});
test("a smaller picture that does not help is given up",()=>{
  const p=phone();p.rest();
  // Something other than the picture takes 30 ms in every frame.
  const trips=Array.from({length:40},()=>p.trip(4,{stall:()=>28}));
  assert.ok(trips.filter(t=>t.used.at(-1)===1).length>=28);
});
test("a hidden tab, a cancelled trip and a missing buffer leave a sane state",()=>{
  const q=travelQuality();
  assert.equal(q.begin(),1);
  assert.equal(q.sample(100),1);assert.equal(q.sample(100000),1);
  assert.equal(q.begin(),1);
  q.disable();
  assert.equal(q.begin(),1);assert.equal(q.sample(5),1);
});
test("one fixed buffer uses true rounded dimensions and restores the default target after each blit",()=>{
  const calls=[],gl=new Proxy({},{get(_,key){
    if(key===key.toUpperCase())return key;
    return (...args)=>{calls.push([key,...args]);return key;};
  }});
  const target=travelBuffer(gl,1170,2532);
  for(const scale of [.8,.65]){
    target.draw(scale,"pixel");
    const w=Math.round(1170*scale),h=Math.round(2532*scale);
    assert.deepEqual(calls.slice(-8),[
      ["viewport",0,0,w,h],["uniform2f","pixel",1170/w,2532/h],["drawArrays","TRIANGLES",0,3],
      ["bindFramebuffer","DRAW_FRAMEBUFFER",null],["blitFramebuffer",0,0,w,h,0,0,1170,2532,"COLOR_BUFFER_BIT","LINEAR"],
      ["bindFramebuffer","READ_FRAMEBUFFER",null],["viewport",0,0,1170,2532],["uniform2f","pixel",1,1]]);
  }
  target.release();
  assert.equal(calls.filter(([op])=>op==="renderbufferStorage").length,1);
  assert.equal(calls.filter(([op])=>op==="checkFramebufferStatus").length,0);
  assert.deepEqual(calls.slice(-2).map(([op])=>op),["deleteFramebuffer","deleteRenderbuffer"]);
});
