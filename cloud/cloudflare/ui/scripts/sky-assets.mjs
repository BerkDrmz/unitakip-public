// Run manually with the directory of original PNGs. Normal builds only need the exported images.
import sharp from "sharp";
import { readdir, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SCENES, cover } from "../src/ufuk/lib/scenes.js";
const source = process.argv[2];
if (!source) throw Error("4K PNG klasörünü belirtin");
const out=fileURLToPath(new URL("../public/manzara/",import.meta.url));
const names=["Bugün","Teslimler","Duyurular","Notlar","Dosyalar","Akış","Siteler","Bildirimler","Ayarlar"];
const routes=["bugun","teslimler","duyurular","notlar","dosyalar","akis","siteler","bildirimler","ayarlar"];
const times=["safak","sabah","oglen","aksam","gece"];
const pngs=(await readdir(source)).filter(x=>/\.png$/i.test(x));
await mkdir(join(out,"tel"),{recursive:true});
const clamp=(a,min,max)=>Math.min(max,Math.max(min,a));
function crop(scene) {
  if(scene.place==="notlar")return [0,3840];
  let l=1,r=0;
  for(let w=320;w<=440;w++)for(const h of [scene.place==="bugun"?748:760,844,900,968]) {
    const {x,W}=cover(w,h,scene);
    l=Math.min(l,-x/W);r=Math.max(r,(w-x)/W);
  }
  return [Math.max(0,Math.floor(3840*(l-.045)/2)*2),Math.min(3840,Math.ceil(3840*(r+.045)/2)*2)];
}
// Match LINEAR texture sampling at pixel centres, including the green fog mask.
async function sample(photo){
  const {data,info:{width:w,height:h,channels:k}}=await photo.removeAlpha().toColourspace("srgb").raw().toBuffer({resolveWithObject:true});
  return ([x,y])=>{
    const u=clamp(x*w-.5,0,w-1),v=clamp(y*h-.5,0,h-1);
    const a=Math.floor(u),b=Math.floor(v),s=u-a,t=v-b;
    return [0,1,2].map(i=>{
      const at=(p,q)=>data[(Math.min(q,h-1)*w+Math.min(p,w-1))*k+i]/255;
      return ((1-s)*at(a,b)+s*at(a+1,b))*(1-t)+((1-s)*at(a,b+1)+s*at(a+1,b+1))*t;
    });
  };
}
const round=x=>Number(x.toFixed(7));
const table={};
sharp.concurrency(2);
for (const [idx,route] of routes.entries()) for (const [n,time] of times.entries()) {
  const scene=SCENES[route+"@"+time], key=scene.src;
  const file=pngs.find(f=>f.normalize("NFC").startsWith(names[idx]+" - "+(n+1)+" "));
  if(!file)throw Error("Eksik PNG "+key);
  const full=sharp(join(source,file));
  const {width,height}=await full.metadata();
  if(width!==3840||height!==2400)throw Error("Boyut "+file);
  const rgb=await sample(full.clone()), mask=await sample(sharp(join(out,scene.depth+".webp")));
  const fog=[0,0,0];let sum=0;
  for(const q of [[.08,.64],[.3,.95],[.5,.93],[.72,.95],[.92,.6],[.5,.72]]) {
    const w=mask(q)[1]**3+.0001;
    rgb(q).forEach((c,i)=>fog[i]+=w*c);sum+=w;
  }
  const sun=rgb(scene.light.map(x=>clamp(x,.01,.99))).map((c,i)=>round((c+[1,.82,.62][i])/2));
  const [left,right]=crop(scene),wide=route==="notlar";
  const part=wide?full.clone().resize(1920,1200):full.clone().extract({left,top:0,width:right-left,height});
  const dest=join(out,"tel",key);
  const tiny=await part.clone().resize(wide?64:40,wide?40:60,{fit:"fill"}).webp({quality:52}).toBuffer();
  const av=await part.clone().avif({quality:62,effort:4,chromaSubsampling:"4:4:4"}).toFile(dest+".avif");
  const web=await part.clone().webp({quality:84}).toFile(dest+".webp");
  table[key]={crop:[left/width,(right-left)/width],sun,fog:fog.map(c=>round(c/sum)),tiny:tiny.toString("base64")};
  console.log(key,av.width,av.height,av.size,web.size,tiny.length);
}
await writeFile(new URL("../src/ufuk/lib/sky-meta.json",import.meta.url),JSON.stringify(table,null,1)+"\n");
