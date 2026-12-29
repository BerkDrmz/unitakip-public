import { createRenderer } from "./sky-render.js";
import { createPace } from "./sky-pace.js";
import { decodeFor, decodeWith } from "./sky-decode.js";

let renderer,follow=false;
const pace=createPace(()=>postMessage({want:true}));
self.onmessage=async ({data:{op,args}})=>{
  try{
    if(op==="init"){
      const [canvas,options]=args;
      renderer=createRenderer(canvas,{
        ...options,pace:options.paced?pace:null,decode:options.decoder?decodeWith(options.decoder):null,onReady:()=>postMessage({ready:true}),onLost:()=>postMessage({lost:true}),
        ride:(x,y)=>{if(follow)postMessage({offset:[x,y]});},
        measure:options.trace?()=>postMessage({metric:[performance.timeOrigin+performance.now()]}):null
      });
      postMessage({started:true});
    } else if(op==="decode") {
      decodeFor(args[0]);
    } else if(op==="frame") {
      pace.beat(args[0]-performance.timeOrigin);
    } else if(op==="follow") {
      // The worker sends offsets only for pages with anchored controls.
      follow=args[0];
    } else await renderer[op](...args);
  }catch{postMessage({lost:true});}
};
