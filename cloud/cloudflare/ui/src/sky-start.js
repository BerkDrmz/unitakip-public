import { SCENES,sceneFor } from "./ufuk/lib/scenes.js";
import { position,variants,portrait,tinyURL } from "./ufuk/lib/sky-files.js";
import { vakitAt } from "./lib/daylight.js";
import { openingHint, discardPoster } from "./lib/opening.js";

function pageFor(type){
  if(type==="giris")return "giris";
  const [page,arg]=location.hash.replace(/^#\/?/,"").split(/[/?]/);
  if(page==="siteler"&&arg==="haberler")return "akis";
  if(page==="duyurular"&&arg==="not")return "notlar";
  if(page==="duyurular"&&["bildirimler","okunmamis"].includes(arg))return "bildirimler";
  if(page==="teslimler"&&arg&&!["odev","sinav","gecmis"].includes(arg))return "duyurular";
  return (page!=="giris"&&SCENES[page+"@gece"])||page==="baglan"?page:"bugun";
}
function timeOfDay(){
  try{if(__LOCAL_PREVIEW__)return sessionStorage.getItem("kadran-vakit")||vakitAt();}catch{}
  return vakitAt();
}

// Reuse the existing frame until the replacement has decoded, even if auth changes.
function paint(type){
  const data=window.__skyFiles,previous=window.__skyPoster;
  const page=pageFor(type),time=timeOfDay(),scene=SCENES[sceneFor(page,time)];
  const phone=portrait(innerWidth,innerHeight);
  if(previous?.src===scene.src&&previous.phone===phone)return;
  previous?.cancel();
  const files=variants(data,scene,phone);
  const frame=previous?.frame||document.createElement("div");
  frame.setAttribute("aria-hidden","true");
  frame.style.cssText="position:fixed;inset:0 0 auto;overflow:hidden;pointer-events:none;height:"+
    (innerWidth<=760?(page==="bugun"?"clamp(748px,100svh,968px)":"clamp(760px,100svh,900px)"):(page==="bugun"?"clamp(752px,100svh,1400px)":"clamp(920px,100svh,1400px)"));
  if(!previous)document.documentElement.append(frame);
  const controller=new AbortController(),{signal}=controller;
  let pending;
  const current=window.__skyPoster={frame,src:scene.src,phone,cancel(){
    controller.abort();
    pending?.removeAttribute("src");
    current.worker?.terminate();
  }};
  function display(img,crop,mark){
    position(img,scene,frame.clientWidth,frame.clientHeight,crop);
    frame.replaceChildren(img);
    requestAnimationFrame(()=>{if(!signal.aborted)performance.mark(mark);});
  }
  if(phone){
    const tiny=new Image();tiny.alt="";tiny.src=tinyURL(data.meta[scene.src].tiny);
    tiny.decode().then(()=>{
      if(!signal.aborted&&!current.img)display(tiny,data.meta[scene.src].crop,"sky:tiny");
    }).catch(()=>{});
  }
  // Only the nine small masks for this time of day. The full catalogue is idle work.
  current.masks=()=>{
    if(!signal.aborted&&data.depths?.[time])
      return current.group??=import(data.depths[time]).then(m=>m.default).catch(()=>null);
  };
  function launch(){
    current.masks();
    if(signal.aborted||window.__skyPoster!==current||current.worker||!data.worker||
       !window.Worker||!HTMLCanvasElement.prototype.transferControlToOffscreen||!window.createImageBitmap)return;
    try{
      const client=current.worker=new Worker(data.worker,{type:"module"});
      client.onerror=()=>{client.terminate();current.worker=null;};
    }catch{ /* createSky handles unsupported workers. */ }
  }
  current.photo=(async()=>{
    for(const variant of files.normal){
      if(signal.aborted)return;
      const img=pending=new Image();img.alt="";img.fetchPriority="high";img.onload=launch;img.src=variant.url;
      try{await img.decode();}catch{continue;}
      if(signal.aborted)return;
      pending=null;
      launch();
      current.img=img;current.crop=variant.crop;
      display(img,variant.crop,"sky:photo");
      return img;
    }
  })();
  current.depth=fetch(files.depth,{priority:"high",signal}).then(r=>r.ok?r.blob():null).catch(()=>null);
}

// Share the one dashboard request with React. Already-resolved responses win
// before the speculative microtask. No panel content is mounted by this script.
const first=window.__initialDashboard?.first;
if(first){
  let answered=false;
  first.then(response=>{
    answered=true;
    if(response.ok||response.status===401)paint(response.ok?"panel":"giris");
    else discardPoster();
  },()=>{answered=true;discardPoster();});
  queueMicrotask(()=>{if(!answered)paint(openingHint());});
}
