import { createHash } from "node:crypto";
import { readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join,resolve } from "node:path";
import { buildSync } from "esbuild";

const hash = b => createHash("sha256").update(b).digest("hex").slice(0,16);
export function skyBuild(preview) {
  const dir="public/manzara";
  const paths={};
  const script=(production,worker,depths)=>{
    if(production)for(const f of readdirSync(dir,{recursive:true})){
      const name=f.replaceAll("\\","/");
      if(!/\.(webp|avif)$/.test(name))continue;
      const digest=hash(readFileSync(join(dir,name)));
      paths[name]=name.replace(/\.(webp|avif)$/, "."+digest+".$1");
    }
    const meta=JSON.parse(readFileSync("src/ufuk/lib/sky-meta.json","utf8"));
    const init=buildSync({entryPoints:["src/sky-start.js"],bundle:true,format:"iife",minify:true,write:false,
      define:{__LOCAL_PREVIEW__:JSON.stringify(preview)},target:"es2020"}).outputFiles[0].text;
    return "window.__skyFiles="+JSON.stringify({paths,meta,worker,depths})+";\n"+init;
  };
  return {
    name:"sky-immutable",
    configureServer(server){
      server.middlewares.use("/theme-init.js",(_,res)=>{
        res.setHeader("Content-Type","text/javascript");res.setHeader("Cache-Control","no-cache");res.end(readFileSync("public/theme-init.js","utf8")+"\n"+script(false));
      });
    },
    writeBundle(opts){
      const out=resolve(opts.dir);
      const worker=readdirSync(join(out,"assets")).find(name=>/^sky-worker-[\w-]+\.js$/.test(name));
      // Only the current time's exact masks are needed for a cold first tap.
      const groups={},depths={};
      const proxies=JSON.parse(readFileSync("src/ufuk/lib/sky-proxies.json","utf8"));
      for(const [id,[,mask]] of Object.entries(proxies)){
        const time=id.split("-").at(-1);
        (groups[time]??={})[id]=mask;
      }
      for(const [time,group] of Object.entries(groups)){
        const source="export default "+JSON.stringify(group)+";";
        const name="sky-depth-"+hash(source)+".js";
        writeFileSync(join(out,"assets",name),source);
        depths[time]="/assets/"+name;
      }
      const code=readFileSync("public/theme-init.js","utf8")+"\n"+script(true,worker&&"/assets/"+worker,depths);
      for(const [src,target] of Object.entries(paths))renameSync(join(out,"manzara",src),join(out,"manzara",target));
      // Cache the public catalogue independently. Start the session read while it downloads.
      const file="sky-start-"+hash(code)+".js";
      writeFileSync(join(out,"assets",file),code);
      const index=join(out,"index.html");
      const html=readFileSync(index,"utf8").replace('<script src="/theme-init.js"></script>',
        '<script async fetchpriority="high" src="/theme-init.js"></script>\n    <script fetchpriority="high" src="/assets/'+file+'"></script>')
        .replace('<script type="module" crossorigin','<script type="module" fetchpriority="low" crossorigin')
        .replace(/<link rel="modulepreload"[^>]*href="\/assets\/format-[^"]+\.js"[^>]*>/g,"");
      writeFileSync(index,html);
      const sw=join(out,"sw.js");
      const tag=hash(code+readFileSync(join(out,"index.html"),"utf8"));
      writeFileSync(sw,readFileSync("public/sw.js","utf8").replace("__SKY_VERSION__",tag));
    }
  };
}
