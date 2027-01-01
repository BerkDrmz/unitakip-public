/*
  WebKit runs a worker's requestAnimationFrame on a plain timer, out of step with
  the screen (50-56 uneven frames). There the page lends its display clock:
  the worker asks for a frame, the page answers on its next refresh.
  If the page is busy, the worker carries on by itself.
*/
export function createPace(ask){
  let turn=null,guard=0,alone=false,last=0,gap=0,rendered=-Infinity;
  function run(now){
    if(!turn)return;
    rendered=now;
    clearTimeout(guard);
    const next=turn;turn=null;
    next?.(now);
  }
  return {
    frame(next){
      turn=next;
      ask();
      // Wait about half a refresh longer than the screen needs, no more: 26 ms at 60 Hz,
      // 52 ms at 30 Hz (Low Power Mode). Until the screen is known, leave room for 30 Hz.
      guard=setTimeout(()=>{alone=true;run(performance.now());},alone?16:gap?Math.min(55,gap*1.55):40);
      return 1;
    },
    cancel(){clearTimeout(guard);turn=null;},
    beat(now){
      // A delayed reply can arrive after the guard has drawn and requested
      // another frame. Do not spend that new request on an older timestamp.
      if(!turn||now<=rendered)return;
      const step=now-last;last=now;
      if(!alone&&step>4&&step<60)gap=gap?gap*.8+step*.2:step;
      alone=false;run(now);
    }
  };
}
