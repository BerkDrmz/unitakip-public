/*
  Page travel only: a phone whose GPU cannot keep up draws the moving mountain
  smaller and returns to full size when it stops.

  - The display's own cadence is learned while nothing moves. A frame is late only
    against that, so a 30 Hz display (Low Power Mode) always keeps full size.
  - Each tier is scored over a whole trip, not over a few frames, and the score keeps
    moving with later trips. One noisy trip can never decide for the session.
*/
const scales=[1,.8,.65];
const FRAME=1000/60;
export function travelQuality(){
  const cost=[0,0,0],doubt=[0,0,0]; // Average frame per tier; trips to wait before trying a rejected one.
  let off=false,tier=0,last=0,warmup=0,frames=[],moving=false;
  let refresh=FRAME,seen=0,resting=[],sharper={wait:24,next:48};

  // The very slowest frames are page stalls, not the size of the picture.
  function average(list){
    const kept=[...list].sort((a,b)=>a-b).slice(0,Math.ceil(list.length*.95));
    return kept.reduce((sum,x)=>sum+x,0)/kept.length;
  }
  const late=value=>value>refresh*1.1;
  function score(){
    if(frames.length>=5){
      const value=average(frames);
      cost[tier]=cost[tier]?cost[tier]*.4+value*.6:value;
    }
    frames=[];last=0;
  }
  function choose(){
    if(!cost[0]||!late(cost[0]))return 0;
    // The sharpest tier that is as fast as any. A smaller one must clearly earn its place.
    const fastest=Math.min(...cost.filter(Boolean));
    const best=cost.findIndex(value=>value&&value<=fastest*1.12);
    if(!late(cost[best])){
      // The phone may only have been busy or hot. Look at full size again after 24, 48... trips;
      // if it is still too much, that trip returns to the known tier within a few frames.
      if(best&&--sharper.wait<=0){sharper={wait:sharper.next,next:Math.min(96,sharper.next*2)};cost[0]=0;return 0;}
      return best;
    }
    // Still slow. Try what has not been measured, then look again at a rejected tier after 2, 4, 8... trips.
    for(let i=best+1;i<scales.length;i++){
      if(!cost[i])return i;
      doubt[i]||={wait:2,next:4};
      if(--doubt[i].wait<=0){doubt[i]={wait:doubt[i].next,next:Math.min(32,doubt[i].next*2)};return i;}
    }
    return best;
  }
  function begin(){
    if(moving)score();
    if(off)return 1;
    moving=true;
    tier=choose();
    frames=[];last=0;
    // The first submissions run at display speed while the GPU queue fills.
    warmup=6;
    return scales[tier];
  }
  function sample(now){
    if(off)return 1;
    const elapsed=now-last,first=!last;
    last=now;
    if(first||elapsed<=0||elapsed>250)return scales[tier];
    if(warmup){
      if(elapsed<refresh*3){warmup--;return scales[tier];}
      warmup=0;
    }
    frames.push(Math.min(elapsed,100));
    // Do not finish a trip at a size that is plainly too much: most of the recent frames were late.
    const recent=frames.slice(-10),spent=recent.reduce((sum,x)=>sum+x,0);
    if(tier<scales.length-1&&(recent.length===10||(recent.length>=5&&spent>=400))&&recent.filter(late).length>recent.length/2){
      const mean=average(recent);
      const smaller=cost.slice(tier+1),fastest=Math.min(...smaller);
      const next=fastest?tier+1+smaller.indexOf(fastest):tier+1;
      if(!cost[next]||cost[next]<mean*.8){
        score();
        tier=next;
        // Frames queued at the old size finish after the switch.
        warmup=3;
      }
    }
    return scales[tier];
  }
  function end(){
    if(moving)score();
    moving=false;seen=0;
  }
  // Called on every frame while the page is still. Only frames that draw nothing count:
  // their distance from the one before is the display itself.
  function rest(now,drew=false){
    const elapsed=now-seen;
    if(!drew&&seen&&elapsed>4&&elapsed<60)resting.push(elapsed);
    seen=now;
    if(resting.length<24)return;
    refresh=Math.max(FRAME,resting.sort((a,b)=>a-b)[6]);
    resting=[];
  }
  return {begin,sample,end,rest,disable(){off=true;tier=0;}};
}

// One reusable, non-multisampled target. Its top capacity is the 80% tier.
// No allocation, framebuffer binding or blit on a full-resolution device.
export function travelBuffer(gl,width,height){
  const fb=gl.createFramebuffer(),color=gl.createRenderbuffer();
  const release=()=>{gl.deleteFramebuffer(fb);gl.deleteRenderbuffer(color);};
  if(!fb||!color){release();return null;}
  gl.bindRenderbuffer(gl.RENDERBUFFER,color);
  // RGBA8 is a core WebGL2 color target. A synchronous framebuffer query
  // here would drain the entire GPU queue on the first overloaded frame.
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA8,Math.round(width*.8),Math.round(height*.8));
  gl.bindRenderbuffer(gl.RENDERBUFFER,null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,color);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  return {release,draw(scale,coord){
    const w=Math.round(width*scale),h=Math.round(height*scale);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.viewport(0,0,w,h);
    gl.uniform2f(coord,width/w,height/h);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
    gl.blitFramebuffer(0,0,w,h,0,0,width,height,gl.COLOR_BUFFER_BIT,gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
    gl.viewport(0,0,width,height);
    gl.uniform2f(coord,1,1);
  }};
}
