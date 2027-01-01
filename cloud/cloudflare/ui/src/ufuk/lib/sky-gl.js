import {compactDisplay,conserveData} from "../../lib/display-budget.js";
import {vakitAt} from "../../lib/daylight.js";
import {SCENES,sceneFor} from "./scenes.js";
import {variants,portrait,position} from "./sky-files.js";

const riders=new Set(), trackers=new Set();
export function followLandscape(fn) {
  riders.add(fn);
  for(const update of trackers)update();
  return () => {
    riders.delete(fn);
    for(const update of trackers)update();
  };
}
const listeners=new Set();
export const warm=id=>{if(!document.hidden && !conserveData())for(const fn of listeners)fn(id);};
const table=()=>window.__skyFiles;
const isPhone=()=>portrait(innerWidth,innerHeight);
const palette=new Map();
export function fetchImage(name){
  const url="/manzara/"+(table().paths[name+"-m.webp"]||name+"-m.webp");
  if(!palette.has(url)){
    const img=new Image();
    img.src=url;
    palette.set(url,img.decode().then(()=>img).catch(e=>{palette.delete(url);throw e;}));
    if(palette.size>3)palette.delete(palette.keys().next().value);
  }
  return palette.get(url);
}
const routes=["bugun","teslimler","duyurular","notlar","dosyalar","akis","siteler","bildirimler","ayarlar"];
const ride=(x,y)=>{for(const fn of riders)fn(x,y);};
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
const idle=()=>new Promise(ok=>window.requestIdleCallback?window.requestIdleCallback(ok,{timeout:1200}):setTimeout(ok,160));

// Safari, and every browser on iPhone and iPad.
const paced=/AppleWebKit/.test(navigator.userAgent)&&!/Chrom(e|ium)\//.test(navigator.userAgent);

const skyWorker=()=>new Worker(new URL("./sky-worker.js",import.meta.url),{type:"module"});

// A renderer owns exactly one canvas. On transfer failure/context loss start fresh.
export function createSky(box,{still,onReady,onLost}){
  const data=table();
  let canvas,worker,decoder,local,disposed=false,active=true,attempt=0,queue=[],last,heading,ground="acik";
  let timer,removePoster,boot=window.__skyPoster,opening,poster,posterScene,watchdog,scroll=window.scrollY;
  let loading=true,controller=null,loaded=false,seen=false,tracking=false;
  let mouse=[0,0],update=0,beat=0;
  const env=()=>({w:box.clientWidth,h:box.clientHeight,room:canvas?.offsetHeight||0,width:innerWidth,height:innerHeight,dpr:devicePixelRatio||1,
    compact:compactDisplay(),slow:conserveData(),visible:active&&!document.hidden,scroll});
  function send(op,args=[],transfer=[]){
    if(disposed)return;
    if(worker)worker.postMessage({op,args},transfer);
    else if(local)Promise.resolve(local[op](...args)).catch(()=>fail(attempt));
    else if(loading)queue.push([op,args,transfer]);
  }
  function clearPoster(){
    clearTimeout(removePoster);poster?.remove();poster=null;posterScene=null;
  }
  function fallback(id){
    clearPoster();
    const scene=SCENES[id],files=variants(data,scene,isPhone()).normal;
    const img=new Image();img.alt="";img.fetchPriority="high";
    poster=img;box.prepend(img);
    const next=()=>{
      const item=files.shift();if(!item||poster!==img)return;
      position(img,scene,box.clientWidth,box.clientHeight,item.crop);
      img.src=item.url;
    };
    img.onerror=next;next();
  }
  function ready(){
    if(disposed)return;
    loaded=true;
    canvas.classList.add("on");onReady?.();
    // WebKit can signal ready before the first worker frame is composited.
    // Keep the already decoded photograph underneath this scene only.
    if(!paced||!worker||!posterScene||posterScene!==last?.[0])removePoster=setTimeout(clearPoster,700);
    prefetch();
    // Full previews are not on the first-paint path.
    const version=attempt;
    idle().then(async()=>{
      if(disposed||version!==attempt)return;
      const {default:previews}=await import("./sky-proxies.json");
      if(!disposed&&version===attempt)send("previews",[previews]);
    }).catch(()=>{}); // Offline transitions can always use the embedded poster.
  }
  function lend(){
    beat||=requestAnimationFrame(now=>{beat=0;if(worker)send("frame",[performance.timeOrigin+now]);});
  }
  function follow(){
    if(!worker||tracking===!!riders.size)return;
    tracking=!!riders.size;send("follow",[tracking]);
  }
  trackers.add(follow);
  function stop(){
    clearTimeout(watchdog);worker?.terminate();worker=null;
    decoder?.terminate();decoder=null;
    local?.destroy();local=null;
    for(const [, ,items] of queue)for(const image of items)image.close?.();
    queue=[];canvas?.remove();
  }
  function fail(version){
    if(disposed||attempt!==version)return;
    const retry=!!worker||attempt<2;
    ++attempt;stop();loading=loaded=false;onLost?.();
    if(last)fallback(last[0]);
    if(retry)start(false);
  }
  // The same worker file in a second role: it only opens photographs (sky-decode.js).
  function openDecoder(){
    try{
      const {port1,port2}=new MessageChannel();
      decoder=skyWorker();
      decoder.postMessage({op:"decode",args:[port2]},[port2]);
      return port1;
    }catch{return null;}
  }
  async function start(remote){
    const version=++attempt;
    loading=true;tracking=false;
    canvas=document.createElement("canvas");box.append(canvas);
    const options={data,env:env(),still,trace:window.__skyMeasure===true,paced};
    try{
      if(remote&&window.Worker&&canvas.transferControlToOffscreen&&window.createImageBitmap){
        const client=worker=boot?.worker||skyWorker();
        if(boot)boot.worker=null;
        client.onmessage=({data:msg})=>{
          if(disposed||version!==attempt)return;
          if(msg.want)return lend();
          if(msg.started)clearTimeout(watchdog);
          if(msg.ready)ready();
          if(msg.offset)ride(...msg.offset);
          if(msg.lost)fail(version);
        };
        client.onerror=()=>fail(version);
        const off=canvas.transferControlToOffscreen();
        const moved=[off],channel=paced&&openDecoder();
        if(channel){options.decoder=channel;moved.push(channel);}
        send("init",[off,options],moved);canvas.dataset.render="worker";
        watchdog=setTimeout(()=>fail(version),12000);
        follow();
      }else{
        const {createRenderer}=await import("./sky-render.js");
        if(disposed||version!==attempt)return;
        local=createRenderer(canvas,{...options,onReady:ready,onLost:()=>fail(version),ride});
        canvas.dataset.render="main";
      }
      loading=false;
      if(version>1&&last){
        send("ground",[ground]);send("show",last);
        if(heading)setWord(...heading);
      }
      for(const packet of queue)send(...packet);
      queue=[];
    }catch{fail(version);}
  }
  function resize(){
    if(disposed)return;
    send("resize",[env()]);
    if(!local&&!worker&&!loading&&last)fallback(last[0]);
    if(!active||document.hidden)controller?.abort();
    else if(loaded)prefetch();
  }
  const observer=new ResizeObserver(resize);observer.observe(box);
  const visibility=new IntersectionObserver(es=>{
    active=es.at(-1).isIntersecting;resize();
  });visibility.observe(box);
  const events=new AbortController();
  window.addEventListener("online",()=>{if(last&&!loaded&&!loading&&!worker&&!local)start(false);},{signal:events.signal});
  for(const [item,event] of [[window,"resize"],[document,"visibilitychange"],[navigator.connection,"change"]])
    item?.addEventListener(event,resize,{signal:events.signal});
  const intent=id=>{if(SCENES[id]&&loaded&&active)send("warm",[id]);};
  listeners.add(intent);
  function hint(e){
    const page=e.target.closest?.('a[href^="#/"]')?.hash.slice(2).split("/")[0];
    if(page&&last)warm(sceneFor(page,last[0].split("@")[1]));
  }
  document.addEventListener("pointerdown",hint,{passive:true,capture:true,signal:events.signal});
  function prefetch(){
    clearTimeout(timer);controller?.abort();
    if(!last||!loaded||document.hidden||!active||conserveData())return;
    const [place,time]=last[0].split("@");
    if(!routes.includes(place))return;
    const at=routes.indexOf(place);
    const near=place==="bugun"?["notlar","teslimler"]:[routes[at-1]||"bugun",routes[at+1]||"bugun"];
    const {signal}=controller=new AbortController();
    timer=setTimeout(async()=>{
      for(const id of new Set([...near,...routes])){
        if(id===place)continue;
        await idle();
        if(signal.aborted||document.hidden||conserveData())return;
        const key=sceneFor(id,time),scene=SCENES[key];
        if(near.includes(id))intent(key);
        else{
          const files=variants(data,scene,isPhone());
          for(const url of [files.depth,files.normal[0].url]){
            if(signal.aborted||document.hidden||conserveData())return;
            try{await (await fetch(url,{priority:"low",signal})).arrayBuffer();}catch{if(signal.aborted)return;}
          }
        }
        await pause(550);
      }
    },seen?1900:450);
    seen=true;
  }
  const clock=setInterval(()=>{
    if(!last||document.hidden||!active||conserveData())return;
    const [page,time]=last[0].split("@"),next=vakitAt(Date.now()+600000);
    if(page!=="giris"&&time===vakitAt()&&time!==next)intent(sceneFor(page,next));
  },30000);
  async function setWord(source,c1,c2){
    heading=source?[source,c1,c2]:null;
    const version=attempt,entry=heading;
    if(!source)return send("word",[null]);
    try{
      const bitmap=await createImageBitmap(source);
      if(disposed||version!==attempt||entry!==heading){bitmap.close();return;}
      send("word",[bitmap,c1,c2],[bitmap]);
    }catch{if(local)local.word(source,c1,c2);}
  }
  // Don't require an image decode before the first navigation. An aborted
  // image can leave decode() pending indefinitely in some browsers.
  start(true);
  return {
    async show(id,dir){
      if(loaded&&posterScene&&posterScene!==id)clearPoster();
      const entry=last=[id,dir];
      opening?.cancel();opening=null;
      clearTimeout(timer);controller?.abort();
      if(!worker&&!local&&!loading){fallback(id);return;}
      const first=boot;boot=null;
      if(first && first===window.__skyPoster)delete window.__skyPoster;
      if(first&&first.src===SCENES[id].src&&first.phone===isPhone()){
        opening=first;
        poster=first.frame;posterScene=id;box.prepend(poster);poster.style.position="absolute";
        send("prepare",[id]);
        first.masks()?.then(value=>{if(value&&!disposed)send("masks",[value]);});
        try{
          const [image,depth]=await Promise.all([first.photo,first.depth]);
          if(image&&depth&&entry===last&&!disposed){
            const [photo,mask]=await Promise.all([createImageBitmap(image),createImageBitmap(depth)]);
            if(entry===last&&!disposed&&first.phone===isPhone()){
              send("initial",[id,photo,mask,first.crop],[photo,mask]);return;
            }
            photo.close();mask.close();
          }
        }catch{ /* Retry from the HTTP cache, or use the poster. */ }
        finally{if(opening===first)opening=null;}
      }else{
        first?.cancel();first?.frame.remove();if(!loaded&&!poster)fallback(id);
      }
      if(disposed||last!==entry)return;
      send("show",entry);if(loaded)prefetch();
    },
    ground(value){ground=value;send("ground",[value]);},
    scroll(y){scroll=y;send("scroll",[y]);follow();},
    pointer(x,y){mouse=[x,y];if(!update)update=requestAnimationFrame(()=>{update=0;follow();send("pointer",mouse);});},
    word:setWord,
    destroy(){
      opening?.cancel();
      disposed=true;events.abort();listeners.delete(intent);trackers.delete(follow);controller?.abort();
      clearTimeout(timer);clearInterval(clock);cancelAnimationFrame(update);cancelAnimationFrame(beat);
      observer.disconnect();visibility.disconnect();stop();clearPoster();
    }
  };
}
