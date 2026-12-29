import { cover, fit } from "./scenes.js";

export const horizontal = [0,1];
export function variants(data, scene, phone) {
  const {src,depth} = scene;
  const path = key => "/manzara/" + (data.paths[key] || key);
  const wide = {url:path(src+"-m.webp"),crop:horizontal};
  const file = ext => ({url:path("tel/"+src+ext),crop:data.meta[src].crop});
  return {
    normal:phone ? [file(".avif"),file(".webp"),wide] : [wide],
    depth:path(depth+".webp"),full:{url:path(src+".webp"),crop:horizontal}
  };
}
export const portrait = (w,h) => w<=440 && w<h;
export function position(img,scene,w,h,[left,span]){
  const {x,y,W,H}=cover(w,h,scene);
  const [a,b,c,d]=fit(scene,w,h).edge.map(v=>(v*h-y)*100/H+"%");
  const mask="linear-gradient(transparent "+a+",black "+b+",black "+c+",transparent "+d+")";
  Object.assign(img.style,{position:"absolute",inset:"auto",left:x+W*left+"px",top:y+"px",width:W*span+"px",height:H+"px",maxWidth:"none",objectFit:"fill",maskImage:mask,webkitMaskImage:mask});
}
export const tinyURL = text => "data:image/webp;base64,"+text;
