import { SCENES, cover, fit } from "./scenes.js";
import { frameHeight, glide, journey } from "./sky-motion.js";
import { variants, horizontal, portrait } from "./sky-files.js";
import { travelBuffer, travelQuality } from "./sky-quality.js";

const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const PAN = .95;
/*
  Canlı manzara. Fotoğraf + derinlik haritası tek bir gölgelendiricide birleşir:
  - fare ve kaydırma: yakın sis çok, uzak dağ az kayar (gerçek derinlik),
  - sis ve bulut kendi yönünde akar, dağ yerinde durur,
  - sayfa değişince kamera sırt boyunca yana süzülür; iki dağ aynı sis denizinde birleşir, öbür fotoğraf bunun devamı gibi gelir,
    güneş ve ay yolda erir, varınca belirir,
  - vakit değişince kamera durur, ışık ufuktan başlayıp yavaşça döner,
  - Akış'ta gökyüzünde kutup ışığı dalgalanır,
  - giriş sayfasındaki "Kadran" yazısı gökyüzüyle dağların ARASINA çizilir.
*/
const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;

const FRAG = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D A,DA,B,DB,W,N;
uniform vec2 cutA,cutB;
uniform vec3 fogA,fogB,sunA,sunB;
uniform float sharpen,reveal;
uniform sampler2D oldSky;
uniform vec2 oldCut;
uniform vec2 res,m,air,fullPixel;
uniform float tall;
uniform vec4 rA,rB;
uniform float p,t,fA,fB,wA,wY;
uniform vec3 wC1,wC2,gA,gB;
uniform vec4 eA,eB;
uniform float cell;
uniform float zA,zB,kA,kB,yA,yB,yon,gecis;
uniform vec3 lA,lB;

float h(vec2 q){q=fract(q*vec2(123.34,456.21));q+=dot(q,q+45.32);return fract(q.x*q.y);}
float n(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return textureLod(N,(i+f+.5)/256.,0.).r;}
float fbm(vec2 q){return .5*n(q)+.3*n(q*2.1+7.)+.2*n(q*4.3+3.);}
// Kutup ışığı: alttan keskin başlayıp yukarı eriyen, ağır ağır dalgalanan üç perde.
vec4 aurora(vec2 u){
  vec3 col=vec3(0.);float sum=0.;
  for(int i=0;i<3;i++){
    float f=float(i),x=u.x*(1.+f*.22)+f*1.7;
    float foot=.5-f*.085+.085*sin(x*2.3+t*.13+f*2.1)+.04*sin(x*5.3-t*.19+f)+.03*(n(vec2(x*3.,t*.08+f))-.5);
    float up=foot-u.y;
    float body=smoothstep(-.012,.03,up)*exp(-max(up,0.)*(5.2-f));
    float ray=.45+.55*n(vec2(x*30.+3.*sin(t*.1+up*3.),t*.22+f*9.))*(.6+.8*n(vec2(x*9.-t*.12,f*4.)));
    float part=smoothstep(.22,.72,n(vec2(x*1.5-t*.045,f*5.+t*.025)));
    float v=body*ray*part*(1.-.22*f);
    col+=v*mix(vec3(.16,1.,.62),mix(vec3(.2,.72,1.),vec3(.62,.36,1.),f*.5),smoothstep(.02,.34,up));sum+=v;
  }
  return vec4(col,sum);
}
float open(sampler2D D,vec2 q){vec3 d=texture(D,q).rgb;return clamp(1.-d.b-d.g,0.,1.);}
// Göz kırpan yıldızlar ve on üç saniyede bir kayan yıldız.
vec3 stars(vec2 q){
  vec2 x=q*vec2(1.6,1.)*92.,i=floor(x);float r=h(i+3.);vec3 c=vec3(0.);
  if(r>.93){
    float d=length(fract(x)-vec2(h(i+1.7),h(i+9.2))*.7-.15),w=.5+.5*sin(t*(.9+2.4*h(i+5.))+r*400.);
    c+=mix(vec3(.75,.87,1.),vec3(1.,.93,.82),h(i+7.))*(smoothstep(.1,0.,d)+.22*exp(-d*13.))*w*w;
  }
  float k=floor(t/13.),f=fract(t/13.)*13.;
  if(f<1.1){
    vec2 a=vec2(.25+.95*h(vec2(k,1.)),.04+.16*h(vec2(k,2.))),v=normalize(vec2(h(vec2(k,3.))>.5?1.:-1.,.36+.3*h(vec2(k,4.))));
    vec2 e=q*vec2(1.6,1.)-a-v*f*.42;float s=-dot(e,v),o=length(e+v*clamp(s,0.,.16));
    c+=vec3(.9,.95,1.)*smoothstep(.0022,0.,o)*exp(-max(s,0.)*15.)*smoothstep(0.,.12,f)*smoothstep(1.1,.6,f)*1.3;
  }
  return c;
}
// kay: sayfa geçişinde kameranın yana süzülüşü (ekran eni oranında); yakındaki sis uzaktaki dağdan hızlı geçer.
// Fotoğrafın bittiği yerde sırt aynalanarak sürer; orası zaten sisin içindedir.
vec4 photoAt(sampler2D S,vec2 uv,float level,vec2 cut){return textureLod(S,vec2((uv.x-cut.x)/cut.y,uv.y),level);}
vec3 view(sampler2D S,sampler2D D,vec4 r,vec2 px,float kay,float flow,float kutup,vec3 isik,float yildiz,float batik,bool word,float atmosphere,vec2 cut,vec3 sun){
  vec2 uv=(px-r.xy)/r.zw;float yol=kay*res.x/r.z;
  vec2 q=uv;for(int i=0;i<3;i++){float z=texture(D,q).r;q=uv+m*(z-.1);q.x+=yol*(.8+.45*z);}
  vec3 d=texture(D,q).rgb;
  float fog=smoothstep(.55,1.,d.g),sky=clamp(1.-d.b-d.g,0.,1.);
  // İki fazlı akış: biri sıfırlanırken öbürü görünür, dikiş belli olmaz.
  float a=fract(t*.052),b=fract(a+.5),w=abs(1.-2.*a);
  // Bulutlar yalnız açık gökte kayar: sırtın kıyısında, güneşin ve ayın çevresinde yavaşlar.
  float far=length((q-isik.xy)*vec2(1.6,1.)),bulut=sky>.01?min(sky,min(open(D,q+vec2(.012,0.)),open(D,q-vec2(.012,0.))))*smoothstep(.04,.15,far)*.0125*step(yildiz,.9):0.;
  float hiz=(fog*(.017+.07*d.r)+bulut)*flow;
  vec3 c;
  if(hiz>.0002){vec2 v=vec2(1.,fog>.01?.45*(n(q*vec2(5.,9.)+t*.02)-.5):0.)*hiz;c=mix(photoAt(S,q-v*(a-.5),0.,cut).rgb,photoAt(S,q-v*(b-.5),0.,cut).rgb,w);}
  else c=photoAt(S,q,0.,cut).rgb; // Kaya ve kar yerinde durur: tek okuma yeter.
  // Sayfa geçişinde güneş ve ay kendi ışığının içinde erir: aynı gökte iki tane görünmez.
  if(batik>0.&&far<.11&&sky>.3){vec2 y=isik.xy+(q-isik.xy)/max(far,.0005)*(.055+far*far/.22);if(open(D,y)>.6)c=mix(c,photoAt(S,y,0.,cut).rgb,batik*smoothstep(.3,.7,sky));}
  if(kutup>0.){
    vec4 k=aurora(vec2(px.x/res.y,px.y/res.y));
    c=mix(c,c*vec3(.62,1.06,1.02),.8*kutup*kutup);c+=k.rgb*smoothstep(.2,.8,sky)*kutup*1.05;c+=vec3(.02,.1,.085)*kutup*fog*(.6+.4*sin(t*.2+q.x*5.));
  }
  if(fog>.01)c*=1.+fog*flow*.46*(fbm(q*vec2(5.,13.)+vec2(-t*.065,t*.015))-.5);
  if(isik.z>0.&&far<1.5){ // Güneşten süzülen ışık: göğe ve sise düşer, dağın önünde sönükleşir.
    vec2 e=(q-isik.xy)*vec2(1.6,1.),y=e/max(far,.001);
    float ray=.6*n(y*4.5+vec2(t*.07,-t*.05)+20.)+.4*n(y*12.-t*.09+40.);
    vec3 renk=mix(vec3(1.,.82,.62),sun,.5);
    c+=(1.-c)*renk*isik.z*(sky+.75*fog+.12)*(smoothstep(.4,.78,ray)*exp(-far*2.1)*smoothstep(.02,.2,far)*.34+exp(-far*6.)*(.07+.05*sin(t*.6)));
  }
  // Dosyalar: yükseklerde daha koyu gök, ufukta saçılan ışık ve ince bir bulut örtüsü.
  // Derinlik maskesi sırtları korur. Gece yıldızlar yalnız bulut aralarında görünür.
  float starLight=yildiz;
  if(atmosphere>0.){
    // Ayın çevresindeki parlama ve diski biraz daralt; beyazını gök rengine boyama.
    if(atmosphere>2.5 && far<.115 && batik==0.){
      float lens=1.+.38*(1.-smoothstep(.012,.115,far));
      c=photoAt(S,isik.xy+(q-isik.xy)*lens,0.,cut).rgb;
    }
    float horizon=smoothstep(.03,.48,q.y);
    bool night=atmosphere>2.5,day=atmosphere<1.5;
    float luma=dot(c,vec3(.2126,.7152,.0722));
    vec3 base=mix(c,vec3(luma),day?.24:.46);
    base*=night?vec3(.76,1.,1.08):vec3(.98,1.,1.01);
    if(sky>.01){
      vec2 wind=vec2(q.x*6.-t*.012,(q.y+.024*q.x)*23.);
      float vapour=smoothstep(.33,.82,fbm(wind+vec2(0.,1.5*n(wind*.42))));
      float haze=smoothstep(.15,.95,sky);
      float mist=night?.75:day?.45:.32;
      vec3 zenith=night?vec3(.035,.093,.195):day?vec3(.32,.59,.82):vec3(.15,.21,.42);
      vec3 rim=night?vec3(.29,.39,.56):day?vec3(.95,.94,.92):vec3(.90,.57,.44);
      vec3 clearAir=mix(zenith,rim,horizon);
      vec3 sunlit=night?vec3(.68,.76,.85):vec3(1.,.97,.93);
      float light=night?exp(-far*8.):0.;
      float keep=night?smoothstep(.018,.11,far):1.;
      if(night)base=mix(vec3(luma)*vec3(1.,.99,.965),base,smoothstep(.019,.058,far));
      vec3 skyColor=mix(base,clearAir,mist*keep);
      skyColor=mix(skyColor,sunlit,vapour*(night?.09+.20*light:day?.23:.13));
      base=mix(base,skyColor,haze);
      starLight*=.38*(1.-vapour)*(1.-horizon);
    }
    c=base;
  }
  if(starLight>0.&&sky>.6&&q.y<.62)c+=stars(q)*starLight*smoothstep(.6,1.,sky)*(1.-smoothstep(.22,.62,q.y))*smoothstep(.05,.1,far)*(1.-smoothstep(.35,.7,dot(c,vec3(.33))));
  if(word&&wA>0.){
    float e=texture(W,vec2(px.x/res.x,(px.y-wY)/res.y)+m*.05).a*smoothstep(.25,.8,sky)*wA;
    c=mix(c,mix(wC1,wC2,smoothstep(.12,.62,px.y/res.y)),e);
  }
  return c;
}
// Yarım ton kenar: fotoğraf sayfanın zeminine noktalar küçülerek karışır.
float cover(vec2 px,vec4 e){
  vec2 q=px/cell,id=floor(q)+.5;float y=id.y*cell/res.y,x=id.x*cell/res.x;
  if(y>e.y+.09&&y<e.z-.06)return 1.; // Ortası hep dolu: dalga yalnız kıyıda hesaplanır.
  if(y>e.w+.06)return 0.;
  float wob=(fbm(vec2(x*5.5,y*3.)+vec2(t*.03,4.))-.5);
  float k=min(smoothstep(e.x,e.y,y+wob*.16),1.-smoothstep(e.z,e.w,y+wob*.1));
  float r=k*.78,d=length(q-id),aa=1.2/cell;
  return smoothstep(r+aa*.5,r-aa*.5,d)*step(.045,k);
}
// Manzaranın kendi sis rengi: vaktin ışığını taşır.
void main(){
  // Work in full canvas pixels, including res, cell, crop and grain.
  vec2 frag=gl_FragCoord.xy*fullPixel;
  vec2 px=vec2(frag.x,tall-frag.y); // From the top: the canvas may be taller than the landscape (res).
  vec3 c;
  float y=px.y/res.y,k=1.,sis=0.;
  if(sharpen>=0.)k=sharpen;
  else if(p<1.){
    if(yon==0.)k=smoothstep(0.,1.,p*1.45-.45*min(1.,abs(y-.52)*1.7)); // Işık ufuktan döner.
    else{
      // İki dağın birleştiği yer kamerayla birlikte ekranı geçer; üstünü yüksek bir sis örter.
      float u=yon>0.?px.x/res.x:1.-px.x/res.x,bulut=fbm(vec2(u*2.6+gecis*yon*1.4,y*3.4)+vec2(3.,t*.05));
      float d=(u-1.+.95*gecis-.42*pow(1.-gecis,10.)+.47*pow(gecis,10.)+(bulut-.5)*.2)/.32; // Sis hep fotoğrafların birleştiği yerdedir.
      k=smoothstep(-1.,1.,d);
      sis=exp(-d*d*1.5)*smoothstep(.16,.62,y+(bulut-.5)*.3)*(.5+.9*bulut);
    }
  }
  vec3 x=gA,z=gB;float oA=0.,oB=0.;
  // Geçişte ekranın çoğu tek manzaradadır; öbürü ve zeminde kalan yerler hiç hesaplanmaz.
  if(k<1.){oA=cover(px,eA);if(oA>0.)x=mix(gA,view(A,DA,rA,px,zA,fA,kA,lA,yA,yon==0.?0.:smoothstep(0.,.3,gecis),false,air.x,cutA,sunA),oA);}
  if(k>0.){oB=cover(px,eB);if(oB>0.)z=mix(gB,view(B,DB,rB,px,zB,fB,kB,lB,yB,yon==0.||p>=1.?0.:1.-smoothstep(.72,1.,gecis),true,air.y,cutB,sunB),oB);}
  // Only blend the incoming mountain as the detailed texture becomes available.
  if(reveal>=0.&&k>0.&&oB>0.){
    vec3 low=photoAt(oldSky,(px-rB.xy)/rB.zw+vec2(zB*res.x/rB.z,0.),0.,oldCut).rgb;
    z=mix(mix(gB,low,oB),z,reveal);
  }
  c=mix(x,z,k);
  if(sis>.003)c=mix(c,mix(fogA,fogB,k),min(sis,.96)*mix(oA,oB,k));
  c+=(h(frag+fract(t)*61.)-.5)/110.;
  o=vec4(c,1.);
}`;

// Sayfa zemini (styles.css'teki --ground ile aynı).
const GROUND = { koyu: [0.024, 0.027, 0.047], acik: [0.98, 0.98, 0.98] };

// Store lattice values at texel centres. Signed coordinates around zero wrap to the same samples.
function noiseTable(){
  const bytes=new Uint8Array(65536), f=Math.fround, fract=x=>x-Math.floor(x);
  for(let i=-128;i<128;i++)for(let j=-128;j<128;j++){
    const a=fract(f(i*f(123.34))), b=fract(f(j*f(456.21)));
    const n=f(f(a*f(a+f(45.32)))+f(b*f(b+f(45.32))));
    bytes[(i&255)+256*(j&255)]=Math.round(255*fract(f(f(a+n)*f(b+n))));
  }
  return bytes;
}
const previewBitmap = str => createImageBitmap(new Blob([Uint8Array.from(atob(str), c=>c.charCodeAt(0))],{type:"image/webp"}));
async function readImage(files,signal,priority,decode){
  for(const file of files){
    try{
      if(decode){
        const bitmap=await decode(file.url,signal,priority);
        if(bitmap)return {bitmap,crop:file.crop};
        continue;
      }
      const res=await fetch(file.url,{signal,priority});
      if(!res.ok||!res.headers.get("content-type")?.startsWith("image/"))continue;
      return {bitmap:await createImageBitmap(await res.blob()),crop:file.crop};
    }catch(e){if(signal.aborted)throw e;}
  }
  throw Error("Manzara yüklenemedi");
}

export function createRenderer(canvas,{data,env,still,onReady,onLost,ride,measure,pace,decode}){
  const {frame,cancel}=pace||{frame:cb=>requestAnimationFrame(cb),cancel:id=>cancelAnimationFrame(id)};
  const g=canvas.getContext("webgl2",{alpha:false,antialias:false,depth:false,powerPreference:"low-power"});
  if(!g) throw Error("WebGL2");
  const cache=new Map(), pending=new Map(), waiters=new Set();
  let prog,loc,noise,prev=null,cur=null,target=null,way=1,p=1,clock=0,scroll=0;
  let ground=[...GROUND.acik],want=GROUND.acik,dead=false,raf=0,last=0,trip,framing;
  let fading=null,blend=0,fadeTime=0,serial=0,timer=0,queued=null,ready=false;
  let phone=portrait(env.width,env.height);
  let previews,depths;
  const quality=travelQuality();
  let buffer=null,scale=1,high=0;
  const adaptive=()=>prev&&way&&env.compact&&Math.min(env.width,env.height)<=760;
  const ptr={x:0,y:0,tx:0,ty:0};
  const word={tex:null,a:0,target:0,y:0,c1:[0,0,0],c2:[0,0,0]};
  const build = () => {
    const sh = (type, src) => {
      const x = g.createShader(type);
      g.shaderSource(x, src); g.compileShader(x);
      if (!g.getShaderParameter(x, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(g.getShaderInfoLog(x));
      return x;
    };
    prog = g.createProgram();
    g.attachShader(prog, sh(g.VERTEX_SHADER, VERT)); g.attachShader(prog, sh(g.FRAGMENT_SHADER, FRAG));
    g.linkProgram(prog); g.useProgram(prog);
    loc = Object.fromEntries(["A", "DA", "B", "DB", "W", "air", "res", "m", "rA", "rB", "p", "t", "fA", "fB", "wA", "wY", "wC1", "wC2", "gA", "gB", "eA", "eB", "cell", "zA", "zB", "kA", "kB", "yA", "yB", "yon", "gecis", "lA", "lB","cutA","cutB","fogA","fogB","sunA","sunB","N","sharpen","reveal","oldCut","oldSky"].map((k) => [k, g.getUniformLocation(prog, k)]));
    ["A", "DA", "B", "DB", "W"].forEach((k, i) => g.uniform1i(loc[k], i));
    if(!g.getProgramParameter(prog,g.LINK_STATUS)) throw Error(g.getProgramInfoLog(prog));
    loc.fullPixel=g.getUniformLocation(prog,"fullPixel");
    loc.tall=g.getUniformLocation(prog,"tall");
    g.uniform2f(loc.fullPixel,1,1);
    g.uniform1i(loc.oldSky,7);
    noise=g.createTexture();
    g.activeTexture(g.TEXTURE6);
    g.bindTexture(g.TEXTURE_2D,noise);
    g.uniform1i(loc.N,6);
    g.texImage2D(g.TEXTURE_2D,0,g.R8,256,256,0,g.RED,g.UNSIGNED_BYTE,noiseTable());
    for(const a of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D,a,g.REPEAT);
    for(const a of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D,a,g.LINEAR);
    g.activeTexture(g.TEXTURE5);
  };
  const upload = (source, w, h) => {
    g.activeTexture(g.TEXTURE5);
    const x = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, x);
    if (source) g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, source); else g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA8, w, h);
    for (const [k, v] of [[g.TEXTURE_WRAP_S, g.MIRRORED_REPEAT], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, v);
    return x;
  };
  const bind = (unit, x) => { g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_2D, x); };

  const size = (animate=false) => {
    const scale = Math.min(env.dpr,3), w = Math.round(env.w*scale), h = Math.round(env.h*scale);
    // Pages differ in height, the canvas does not: resizing it makes the browser wait for the whole GPU queue.
    const room = Math.max(h, Math.round((env.room || 0)*scale));
    if (!w || !h) return;
    if (animate && canvas.width === w && canvas.height === room) {
      if (h !== (framing?.to ?? high)) framing = {from:high, to:h, start:performance.now()};
      return;
    }
    framing = null;
    high = h;
    if (canvas.width !== w || canvas.height !== room) {
      buffer?.release();buffer=null;
      canvas.width = w; canvas.height = room; g.viewport(0, 0, w, room);
    }
  };
  const rect = (id) => { const r = cover(canvas.width, high, SCENES[id]); return [r.x, r.y, r.W, r.H]; };

  const draw = () => {
    if (dead || !cur || !env.visible || g.isContextLost()) return;
    const a = prev || cur;
    const first = (!prev && fading) || cache.get(a), second = cache.get(cur);
    if (!first || !second) return;
    bind(0,first.image); bind(1,first.depth); bind(2,second.image); bind(3,second.depth);
    g.uniform2fv(loc.cutA,first.crop); g.uniform2fv(loc.cutB,second.crop);
    g.uniform1f(loc.sharpen,!prev && fading ? blend : -1);
    g.uniform1f(loc.reveal,prev && fading ? blend : -1);
    bind(7,prev && fading ? fading.image : second.image);
    g.uniform2fv(loc.oldCut,fading?.crop||horizontal);
    const ma=data.meta[SCENES[a].src], mb=data.meta[SCENES[cur].src];
    g.uniform3fv(loc.sunA,ma.sun); g.uniform3fv(loc.sunB,mb.sun);
    g.uniform3fv(loc.fogA,ma.fog); g.uniform3fv(loc.fogB,mb.fog);
    if (word.tex) bind(4, word.tex);
    g.uniform2f(loc.air, SCENES[a].air, SCENES[cur].air);
    g.uniform2f(loc.res, canvas.width, high); g.uniform1f(loc.tall, canvas.height);
    // Kaydırdıkça bakış yükselir: yakındaki sis dağlardan önce aşağı iner.
    // Fare durduğunda da manzara çok hafif süzülür.
    const mx = (ptr.x + (still ? 0 : 0.13 * Math.sin(clock * 0.24))) * 0.055;
    const my = (ptr.y + (still ? 0 : 0.14 * Math.sin(clock * 0.17 + 1))) * 0.03 - clamp(scroll / env.h, 0, 1) * 0.07;
    g.uniform2f(loc.m, mx, my);
    if (!still) ride(mx, my);
    g.uniform4fv(loc.rA, rect(a)); g.uniform4fv(loc.rB, rect(cur));
    const { width: cw, height: ch } = canvas; g.uniform4fv(loc.eA, fit(SCENES[a], cw, high).edge); g.uniform4fv(loc.eB, fit(SCENES[cur], cw, high).edge); g.uniform3fv(loc.gA, ground); g.uniform3fv(loc.gB, ground);
    g.uniform1f(loc.cell, (env.w < 760 ? 7 : 9) * canvas.width / env.w);
    g.uniform1f(loc.p, prev ? p : 1); g.uniform1f(loc.t, still ? 40 : clock);
    // Yumuşak kalkar, uzun uzun durulur.
    const e = glide(p);
    g.uniform1f(loc.yon, prev ? way : 0); g.uniform1f(loc.gecis, e);
    g.uniform1f(loc.zA, prev ? way * e * PAN : 0); g.uniform1f(loc.zB, prev ? -way * (1 - e) * PAN : 0);
    g.uniform1f(loc.kA, SCENES[a].aurora || 0); g.uniform1f(loc.kB, SCENES[cur].aurora || 0);
    g.uniform3fv(loc.lA, SCENES[a].light); g.uniform3fv(loc.lB, SCENES[cur].light); g.uniform1f(loc.yA, SCENES[a].stars); g.uniform1f(loc.yB, SCENES[cur].stars);
    g.uniform1f(loc.fA, SCENES[a].flow); g.uniform1f(loc.fB, SCENES[cur].flow);
    g.uniform1f(loc.wA, word.tex ? word.a : 0); g.uniform1f(loc.wY, (1 - word.y) * high * 0.3);
    g.uniform3fv(loc.wC1, word.c1); g.uniform3fv(loc.wC2, word.c2);
    const reduced=scale<1&&adaptive();
    if(reduced){
      buffer ||= travelBuffer(g,cw,ch);
      if(!buffer){quality.disable();scale=1;}
      else buffer.draw(scale,loc.fullPixel);
    }
    if(!reduced||!buffer)g.drawArrays(g.TRIANGLES, 0, 3);
    if (prev && way && measure) measure();
  };

  function release(item){
    if(!item)return;
    g.deleteTexture(item.image);g.deleteTexture(item.depth);
  }
  function clearFade(){release(fading);fading=null;}
  function trim(){
    for(const [id,item] of cache){
      if(cache.size<=3)break;
      if(id!==cur&&id!==prev&&id!==target){release(item);cache.delete(id);}
    }
  }
  function commit(id,item){
    const old=cache.get(id);
    if(old&&id===cur&&!still&&env.visible){
      clearFade();fading=old;fadeTime=performance.now();blend=0;
    }else release(old);
    cache.delete(id);cache.set(id,item);trim();
    if(id===cur){if(!prev)draw();sync();}
  }
  function resumeUploads(){
    for(const r of waiters)r();waiters.clear();
  }
  // During motion keep transfers bounded. Retain a complete preview until all strips are resident.
  async function uploadPair(id,job,images,crop,level){
    let x;
    const stopped=()=>dead||job.signal.aborted;
    try{
      while(!stopped() && (!env.visible || (prev && (cur!==id || level===2))))
        await new Promise(ok=>waiters.add(ok));
      if(stopped())return;
      const [photo,mask]=images;
      const {width:w,height:h}=photo;
      if(cur && (prev || level===2)){
        x=upload(null,w,h);
        const step=Math.max(1,Math.floor(262144/w));
        for(let y=0;y<h;y+=step){
          while(!stopped() && (!env.visible || (prev && (cur!==id || level===2))))
            await new Promise(ok=>waiters.add(ok));
          if(stopped())return;
          const part=await createImageBitmap(photo,0,y,w,Math.min(step,h-y));
          try{
            if(stopped())return;
            bind(5,x);
            g.texSubImage2D(g.TEXTURE_2D,0,0,y,g.RGBA,g.UNSIGNED_BYTE,part);
          }finally{part.close();}
          if(y+step<h)await new Promise(ok=>setTimeout(ok,prev?8:4));
        }
      }else x=upload(photo);
      if(stopped())return;
      commit(id,{image:x,depth:upload(mask),crop,level,phone});
      x=null;
    }finally{if(x)g.deleteTexture(x);for(const b of images)b.close();}
  }
  function load(id,level=1,speculative=false){
    const s=SCENES[id], files=variants(data,s,phone);
    const saved=cache.get(id);
    if(saved?.level>=level&&saved.phone===phone)return Promise.resolve();
    if(pending.has(id))return pending.get(id).promise;
    if(speculative&&(prev||pending.size>=2||!env.visible||env.slow))return Promise.resolve();
    const job=new AbortController(), priority=speculative||level===2?"low":"high";
    const work=async()=>{
      const parts=await Promise.allSettled([readImage(level===2?[files.full]:files.normal,job.signal,priority,decode),
        readImage([{url:files.depth}],job.signal,priority,decode)]);
      if(parts.some(r=>r.status==="rejected")){
        for(const r of parts)r.value?.bitmap.close();
        if(!job.signal.aborted)throw Error("Manzara yüklenemedi");
        return;
      }
      await uploadPair(id,job,parts.map(r=>r.value.bitmap),parts[0].value.crop,level);
    };
    job.promise=work().finally(()=>{if(pending.get(id)===job)pending.delete(id);});
    pending.set(id,job);return job.promise;
  }
  function refine(){
    clearTimeout(timer);
    timer=setTimeout(()=>{
      if(dead||!env.visible||env.slow||prev||!cur||phone||!cache.get(cur)?.level)return;
      if(cover(canvas.width,high,SCENES[cur]).W>2560 && g.getParameter(g.MAX_TEXTURE_SIZE)>=3840)
        load(cur,2,true).catch(()=>{});
    },400);
  }
  function sync(){
    if(dead||still||!cur||!env.visible){
      if(raf)cancel(raf);
      raf=0;return;
    }
    if(!raf)raf=frame(tick);
  }
  function tick(now){
    raf=0;
    if(!env.visible||dead)return;
    sync(); // Ask for the next frame before drawing so a slow draw cannot miss it.
    if(now<=last)return;
    const moving=prev||framing||fading||Math.abs(ptr.tx-ptr.x)+Math.abs(ptr.ty-ptr.y)>.002||
      Math.abs(word.target-word.a)>.01||Math.abs(ground[0]-want[0])>.002||Math.abs(scroll-env.scroll)>.2;
    // Gentle drift still needs an even cadence. Don't run the full travel
    // rate while reading, or paint at all in a hidden tab.
    if(!moving&&now-last<30){quality.rest(now);return;}
    if(!prev)quality.rest(now,true);
    const dt=clamp((now-last)/1000,0,.1);
    last=now;clock+=dt;scroll+=(env.scroll-scroll)*Math.min(1,dt*12);
    if(framing){
      high=frameHeight(framing.from,framing.to,framing.start,now);
      if(high===framing.to)framing=null;
    }
    ptr.x+=(ptr.tx-ptr.x)*Math.min(1,dt*4.5);ptr.y+=(ptr.ty-ptr.y)*Math.min(1,dt*4.5);
    for(let i=0;i<3;i++)ground[i]+=(want[i]-ground[i])*Math.min(1,dt*5);
    if(prev){
      p=trip.progress(now);
      scale=p<1&&adaptive()?quality.sample(now):1;
      if(p>=1 || (trip.returning && p===0)){
        quality.end();
        if(trip.returning){
          [prev,cur]=[cur,prev];
          clearFade();scale=1;p=1;
        }
        const previous=prev;
        prev=null;
        // A dormant tab should not retain a second full 4K texture.
        if(cache.get(previous)?.level===2 && previous!==target){
          release(cache.get(previous)); cache.delete(previous);
        }
        trim();
        if(queued){const [id,dir]=queued;queued=null;show(id,dir).catch(onLost);}
        if(prev)return; // begin already drew the first frame of the next trip.
        resumeUploads();refine();
      }
    }
    if(fading){blend=clamp((now-fadeTime)/255,0,1);if(blend===1)clearFade();}
    word.a=Math.abs(word.target-word.a)<.01?word.target:word.a+(word.target-word.a)*Math.min(1,dt*2.6);
    word.y+=(word.target-word.y)*Math.min(1,dt*1.7);
    draw();sync();
  }
  function begin(id,dir){
    clearFade();prev=cur;cur=id;
    way=prev&&SCENES[prev].place===SCENES[cur].place?0:dir;
    if(still||!env.visible||prev===cur)prev=null;
    p=prev?0:1;trip=prev?journey(performance.now(),way):null;
    scale=adaptive()?quality.begin():1;
    const item=cache.get(id);cache.delete(id);cache.set(id,item);
    // A queued destination may already have decoded while another scene
    // was current. Wake its upload now, not at the end of this new trip.
    resumeUploads();
    if(!prev)refine();
    draw();sync();
    if(!ready){ready=true;onReady();}
  }
  async function preview(id,ticket){
    if(cache.has(id))return;
    const {src}=SCENES[id],wide=!phone&&previews?.[src]?.[0];
    const {tiny,crop}=data.meta[src];
    const depth=previews?.[src]?.[1]||depths?.[src];
    if(!depth)return load(id);
    const bitmaps=await Promise.all([previewBitmap(wide||tiny),previewBitmap(depth)]);
    try{
      if(ticket===serial&&!dead&&!cache.has(id))
        commit(id,{image:upload(bitmaps[0]),depth:upload(bitmaps[1]),crop:wide?horizontal:crop,level:0,phone});
    }finally{bitmaps.forEach(b=>b.close());}
  }
  async function show(id,dir=1){
    if(!SCENES[id]||dead)return;
    const ticket=++serial,origin=target;
    target=id;queued=null;
    for(const [k,job] of pending)if(k!==id&&k!==cur){job.abort();pending.delete(k);}
    if(cur===id&&!(prev&&trip.returning)){if(!cache.get(id)?.level)load(id).catch(()=>{});return;}
    if(prev){
      queued=[id,dir];
      trip.redirect(performance.now(),id===prev);
      if(!cache.has(id))preview(id,ticket).catch(()=>{});
      load(id).catch(()=>{});
      return;
    }
    if(!cur&&origin&&origin!==id&&!still&&env.visible){
      // A tap can beat the initial photograph. Start from its poster without
      // waiting for either full texture or the deferred wide previews.
      await Promise.all([preview(origin,ticket),preview(id,ticket)]);
      if(ticket!==serial||dead)return;
      cur=origin;
    }else if(!cur){
      try{await load(id);}catch{if(ticket===serial&&!dead)onLost();return;}
    }else if(!cache.has(id))await preview(id,ticket);
    if(ticket!==serial||dead||!cache.has(id))return;
    begin(id,dir);
    load(id).catch(()=>{if(!dead&&cur===id&&target===id)onLost();});
  }
  const lost=e=>{e.preventDefault();onLost();};
  canvas.addEventListener("webglcontextlost",lost);
  build();size();
  return {
    show,
    masks(value){depths=value;},
    previews(value){previews=value;},
    initial(id,image,mask,crop){
      if(!dead&&id===target&&!cur){
        commit(id,{image:upload(image),depth:upload(mask),crop,level:1,phone});
        begin(id,1);
      }
      image.close();mask.close();
    },
    prepare(id){target=id;},
    warm(id){if(id!==cur&&SCENES[id])load(id,1,true).catch(()=>{});},
    resize(next){
      const mode=portrait(next.width,next.height);
      const changed=phone!==mode;
      const travel=prev&&!still&&env.visible&&next.visible&&env.width===next.width&&
        env.height===next.height&&env.dpr===next.dpr&&env.w===next.w;
      env=next;
      if(!travel)scroll=next.scroll;
      if(!env.visible){
        for(const [id,job] of pending)if(id!==target&&id!==cur){job.abort();pending.delete(id);}
        sync();return;
      }
      if(changed){
        phone=mode;
        for(const job of pending.values())job.abort();
        pending.clear();
        for(const [id,item] of cache)if(id!==cur&&id!==prev){release(item);cache.delete(id);}
        if(cur)load(cur).catch(()=>{});
        else if(target)show(target);
      }
      size(travel);
      // The next scheduled frame already includes the new dimensions.
      if(!travel)draw();
      sync();resumeUploads();refine();
    },
    ground(tone){want=GROUND[tone];if(still||!cur){ground=[...want];draw();}},
    pointer(x,y){ptr.tx=x;ptr.ty=y;},
    scroll(y){env.scroll=y;if(still){scroll=y;draw();}},
    word(image,c1,c2){
      word.target=image?1:0;
      if(image){
        if(word.tex)g.deleteTexture(word.tex);
        word.tex=upload(image);image.close?.();word.c1=c1;word.c2=c2;
      }
      if(still){word.a=word.target;word.y=1;draw();}
    },
    destroy(){
      dead=true;serial++;clearTimeout(timer);cancel(raf);
      for(const job of pending.values())job.abort();
      resumeUploads();clearFade();cache.forEach(release);cache.clear();
      canvas.removeEventListener("webglcontextlost",lost);
      if(word.tex)g.deleteTexture(word.tex);
      buffer?.release();g.deleteTexture(noise);g.deleteProgram(prog);
    }
  };
}
