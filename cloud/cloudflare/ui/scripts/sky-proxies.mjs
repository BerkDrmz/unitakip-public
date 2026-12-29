import sharp from "sharp";
import {writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {SCENES} from "../src/ufuk/lib/scenes.js";
// A small full-width preview and depth field let the camera start on a cache miss.
const base=fileURLToPath(new URL("../public/manzara/",import.meta.url));
const table={};
for(const {src,depth} of Object.values(SCENES)){
  if(table[src])continue;
  const encode=async (file,w,q)=>(await sharp(base+file+".webp").resize(w).webp({quality:q}).toBuffer()).toString("base64");
  table[src]=[await encode(src+"-m",80,54),await encode(depth,64,76)];
}
await writeFile(new URL("../src/ufuk/lib/sky-proxies.json",import.meta.url),JSON.stringify(table,null,1)+"\n");
