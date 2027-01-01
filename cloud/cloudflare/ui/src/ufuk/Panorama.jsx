import { memo, useState, useRef, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Pause, Pencil, Play, Plus, RefreshCw } from "lucide-react";
import { FEATURE_NAMES, healthColor, platformHealth, platformLabel } from "../lib/meta.js";
import { combinedRecords, deadlineKind, deadlineView } from "../lib/deadlines.js";
import { shortDate, day, time, relative, clean } from "../lib/format.js";
import { latestNotifications } from "../lib/today.js";
import { entries, articleURL } from "../pages/updates.jsx";
import { ACTIVITY_TABS, inTab } from "../lib/activity.js";
import { fileTabs, isSlide } from "../lib/files.js";
import { AnnouncementLinks } from "../components/announcement-links.jsx";
import { Button, Tabs } from "./components/ui/primitives.jsx";
import { Rise, Enter, EASE, SPRING } from "./components/motion.jsx";
import { Pill } from "./components/pill.jsx";
import { In } from "./components/shell.jsx";
import { Dots } from "./components/dots.jsx";
import { usePlace } from "./lib/use-place.js";
import { Pager } from "./components/Pager.jsx";
import { Stream } from "./components/Stream.jsx";
import { useStore } from "./lib/store.jsx";
import { useVisible } from "./lib/use-visible.js";
import { rnd, calm } from "./lib/utils.js";
import { now as dayClock } from "./lib/time.js";

/** Başlık solda, süzgeç sağda. */
function Heading({title,children,aside}){
 const head=<><h1><Rise text={title}/></h1>{children&&<Enter as="p" i={2} className="lede">{children}</Enter>}</>;
 return aside?<div className="headrow"><div>{head}</div><Enter i={3} y={0}>{aside}</Enter></div>:head;
}
const TILT = [3,-5,6,-3];
/** "06.01.2027 16:30" ise gün ve ay noktalı yazılır; başka biçimler düz metin kalır. */
function DueDate({record}){
 const text=record.deadline||(record.dueAt?day(record.dueAt)+" "+time(record.dueAt):"");
 if(!text)return null;
 const m=/^(\d{2})\.(\d{2})\.\d{4}\s*(.*)$/.exec(text);
 const at=m&&new Date(Date.UTC(2000,m[2]-1,m[1]));
 const big=at?at.toLocaleDateString("tr-TR",{timeZone:"UTC",day:"numeric",month:"long"}):"";
 return <div className="due-date">{record.kind==="exam"?"Sınav":"Son tarih"}{big?<><Dots text={big} rows={17} label={text}/><b>{m[3]}</b></>:<b>{text}</b>}</div>
}
function Papers({data,tasks,now,routeParam,onOpen,navigate}){
 const {link,setLink}=useStore(), {narrow}=usePlace();
 const kind=({odev:"assignment",sinav:"exam",duyuru:"announcement"})[routeParam]||"all";
 const query=routeParam?.startsWith("ara/")?routeParam.slice(4):"";
 const {counts,filtered,partial}=useMemo(()=>deadlineView(combinedRecords(data.sites,tasks),{kind,query}),[data.sites,tasks,kind,query]);
 const list=useMemo(()=>{
  if(kind!=="exam"&&kind!=="assignment")return filtered;
  const order=t=>!t.dueAt?1:t.dueAt>=now&&!t.done?0:2;
  return [...filtered].sort((a,b)=>order(a)-order(b)||(order(a)===2?-1:1)*(a.dueAt-b.dueAt));
 },[filtered,kind,now]);
 const at=Math.max(0,list.findIndex(t=>t.id===link.duyurular?.sel)), setSel=i=>setLink("duyurular",{sel:list[Math.max(0,Math.min(list.length-1,i))]?.id});
 const box=useVisible(at), dated=list.filter(t=>t.deadline||t.dueAt).length;
 const lede=query?`“${query}” için ${list.length} kayıt. ${partial?"Tam eşleşme yok, benzerleri gösteriliyor.":""}`:!list.length?"Henüz kayıt yok.":`${list.length} kayıt var.${dated?` ${dated} tanesinde tarih geçiyor.`:""}`;
 return <div className="news"><In as="section" className="hero">
  <div className="split" ref={box}>
   <div className="side">
    <Heading title="Duyurular">{lede}</Heading>
    <Enter i={2} className="mt-6 max-w-full"><Tabs label="Süz" items={[["",`Tümü ${counts.all}`],["duyuru",`Duyuru ${counts.announcement}`],["odev",`Ödev ${counts.assignment}`],["sinav",`Sınav ${counts.exam}`]]} value={query?null:kind==="all"?"":routeParam} onChange={key=>navigate("duyurular"+(key?"/"+key:""))}/></Enter>
    {list.length>0&&<Enter i={3} className="list glass">{list.map((a,i)=>
      <button key={a.id} type="button" className="pick" aria-pressed={at===i} onClick={()=>{setSel(i);if(narrow)document.getElementById("paper-stack")?.scrollIntoView({behavior:calm()?"instant":"smooth"})}}>
        {at===i&&<Pill id="ann"/>}
        <b>{clean(a.title)}</b><span className="r">{shortDate(a.date)|| (a.dueAt?day(a.dueAt):"")}</span>
        <span>{[platformLabel(a.platform),clean(a.course)].filter(Boolean).join(", ")}</span><span className="r" style={{color:"var(--t1)"}}>{a.category==="exam"?"Sınav duyurusu":({assignment:"Ödev",exam:"Sınav",announcement:a.deadline?"Son tarih":""})[deadlineKind(a)]}</span>
      </button>)}</Enter>}
   </div>
  <div id="paper-stack" className="papers" role="region" aria-label="Seçili kayıt" aria-live="polite">
            {list.map((a, i) => {
              const k = i - at, front = k === 0;
              if (k < -1 || k > 4) return null;
              return (
                <motion.article key={a.id} className="paper" aria-hidden={!front} inert={!front} style={{ zIndex: k < 0 ? 12 : 9 - k }}
                  initial={{ opacity: 0, x: 300, y: 420, rotateX: 40, rotateY: -30, rotateZ: 20 }}
                  animate={k < 0 ? { opacity: 0, x: -260, y: -820, z: 280, rotateX: 34, rotateY: 24, rotateZ: -26 } : { opacity: 1, x: k * (narrow ? 8 : 30), y: k * 15, z: -k * 130, rotateX: front ? 3 : 0, rotateY: narrow ? 0 : -9, rotateZ: front ? 1.2 : TILT[k % 4], filter: `brightness(${1 - k * 0.09}) sepia(${k * 0.12})` }}
                  transition={{ type: "spring", stiffness: 95, damping: 17, delay: k > 0 ? k * 0.05 : 0 }}
                  whileHover={front && !narrow ? { rotateY: -4, rotateX: 0, y: -8 } : undefined}
                  drag={front ? "x" : false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.4} onDragEnd={(_, d) => { if (d.offset.x < -80) setSel(Math.min(at + 1, list.length - 1)); if (d.offset.x > 80) setSel(Math.max(0, at - 1)); }}>
                  {front && (
                    <div key={a.id}>
                      <div className="flex justify-between gap-4 text-[14.5px]"><span className="font-medium">{a.course||platformLabel(a.platform)}</span><span>{shortDate(a.date)}</span></div>
                      <h2>{clean(a.title)}</h2>
                      <p>{clean(a.body||a.description||a.siteName||"")}</p>
                      <DueDate record={a}/>
                      {deadlineKind(a)==="announcement"?<AnnouncementLinks url={a.url} files={a.files} links={a.links}/>:<Button onClick={()=>onOpen(a)}>Ayrıntıları aç</Button>}
                    </div>)}
                </motion.article>);})}
   </div>
  </div>
 </In></div>
}
function Grades(){
 const {at,phone,w,end}=usePlace(), {link,setLink,courses:all}=useStore();
 const slots=[[.527,.468],[.236,.50],[.812,.616]];
 const sel=all.find(c=>c.id===link.notlar?.courseId)?.id || all[0]?.id;
 const page=Math.max(0,Math.floor(all.findIndex(c=>c.id===sel)/3)), last=Math.max(0,Math.ceil(all.length/3)-1), list=all.slice(page*3,page*3+3);
 const go=p=>setLink("notlar",{courseId:all[p*3].id,jump:0});
 return <div className="grades"><In as="section" className="hero" style={{height:end}}>
  <Heading title="Notlar" aside={last>0&&<Pager label="Dağlardaki dersler" text={`${page*3+1}–${page*3+list.length} / ${all.length} ders`} first={!page} last={page===last} onPrev={()=>go(page-1)} onNext={()=>go(page+1)}/>}>{all.length?"Sonuçlarını görmek için bir ders seç.":"Henüz açıklanmış notun yok."}</Heading>
  <AnimatePresence initial={false}>{list.map((g,i)=>{
   const [px,y]=at(...slots[i]), x=phone?Math.min(w*.835,Math.max(w*.165,px)):px;
   return <motion.button key={g.id} type="button" className="zirve" aria-pressed={sel===g.id} aria-label={clean(g.course)+" ayrıntılarına git"} style={{left:x,top:y,x:"-50%",y:"-100%"}} title={clean(g.course)}
    onClick={()=>setLink("notlar",{courseId:g.id,jump:Date.now()})} initial={{opacity:0,y:"-70%"}} animate={{opacity:1,y:"-100%",transition:{duration:.9,ease:EASE,delay:.18+i*.1}}} exit={{opacity:0,y:"-128%",transition:{duration:.3}}}>
    <span className="zirve-ad"><span className="zirve-ders">{clean(g.course)}</span></span>
    <i className="zirve-cizgi" aria-hidden="true" />
   </motion.button>
  })}</AnimatePresence>
 </In></div>
}
// Yığının gövdesi ve üst sayfası iki katman halinde iner. Kâğıtların derinliği sabit.
const FileStack = memo(function FileStack({ course, index, selected, setLink }) {
 const pile=course.files.slice(0,9);
 const gap=Math.min(selected?30:25,170/Math.max(1,pile.length-1));
 return (
  <button type="button" className={`stack ${selected?"on":""}`} aria-pressed={selected}
   onClick={()=>setLink("dosyalar",{course:course.course})}>
   <span className="pile" aria-hidden="true">
    {pile.map((f,j)=>(
     <span key={j} className={`leaf ${isSlide(f)?"d":""}`}
      style={{transform:`translateZ(${gap*j}px) rotateZ(${(rnd(index*9+j)-.5)*7}deg)`}}>
      {j===pile.length-1&&<><i>{f.extension?.toUpperCase()}</i><u style={{top:66}}/><u style={{top:82}}/><u style={{top:98,right:52}}/></>}
     </span>
    ))}
   </span>
   <span className="cap glass"><b style={{"--n":String(course.files.length).length}}><Dots text={String(course.files.length)} rows={14} mono instant label={`${course.files.length} dosya`} /></b><span className="n">{course.course}</span></span>
  </button>
 );
});

function Files({data}){
 const {link,setLink,fileGroups:all}=useStore(), {filter="all",course}=link.dosyalar||{};
 const tabs=useMemo(()=>fileTabs(data.materials||[]),[data.materials]);
 const sel=all.some(c=>c.course===course)?course:all[0]?.course;
 const many=all.length>5, shelf=useRef(null), [edge,setEdge]=useState([true,false]);
 useEffect(()=>{
  const el=shelf.current;
  if (!many || !el) return;
  let first, last;
  const read=()=>{
   const start=el.scrollLeft<8, end=el.scrollLeft>el.scrollWidth-el.clientWidth-8;
   if(start!==first||end!==last){ first=start; last=end; setEdge([start,end]); }
  };
  read();
  const resize=new ResizeObserver(read);
  resize.observe(el);
  el.addEventListener("scroll",read,{passive:true});
  return ()=>{resize.disconnect();el.removeEventListener("scroll",read)};
 },[many,all.length]);
 useEffect(()=>{
  const el=shelf.current;
  if (!el || calm() || !window.IntersectionObserver) return;
  // Yalnız ilk açılışta görünen yığınlara hareket ver. Raf kayarken kâğıtlar yerinde durur.
  const io=new IntersectionObserver(entries=>{
   let n=0;
   for(const {target,isIntersecting} of entries) if(isIntersecting){
    target.style.setProperty("--arrival",Math.min(n++,5)*38+"ms");
    target.classList.add("arrive");
   }
   io.disconnect();
  },{root:el});
  for (const stack of el.children) io.observe(stack);
  return ()=>io.disconnect();
 },[]);
 const chooseFilter=id=>{
  if(id===filter)return;
  for(const stack of shelf.current.querySelectorAll(".arrive"))stack.classList.remove("arrive");
  setLink("dosyalar",{filter:id});
 };
 const slide=d=>shelf.current.scrollBy({left:d*shelf.current.clientWidth*.78,behavior:calm()?"instant":"smooth"});
 useEffect(()=>{
  const el=shelf.current,on=el?.querySelector(".on");
  if(!on||!many)return;
  const a=on.offsetLeft-60,b=on.offsetLeft+on.offsetWidth+60;
  const left=a<el.scrollLeft?a:b>el.scrollLeft+el.clientWidth?b-el.clientWidth:null;
  if(left!==null)el.scrollTo({left,behavior:calm()?"instant":"smooth"});
 },[sel,many]);
 return <div className="files"><In as="section" className="hero">
   <Heading title="Dosyalar" aside={(many||tabs.length>1)&&<div className="flex flex-wrap items-center gap-3">{many&&<Pager label="Raftaki dersler" text={`${all.length} ders`} first={edge[0]} last={edge[1]} onPrev={()=>slide(-1)} onNext={()=>slide(1)}/>}{tabs.length>1&&<Tabs label="Dosya türü" items={tabs} value={filter} onChange={chooseFilter}/>}</div>}>{all.length?"Her yığın bir ders. Yükseldikçe dosyası artıyor.":"Henüz dosya yok."}</Heading>
   <div className={many?"stacks shelf":"stacks"} ref={shelf}>
    {all.map((c,i)=><FileStack key={c.course} course={c} index={i} selected={c.course===sel} setLink={setLink}/>)}
   </div> </In></div>
}

/** Noktalar ekran pikseliyle çizilir; böylece dar ekranda ezilmez. Yaylar ışıkların altından geçer, adlar üstte temiz kalır. */
function Beams({points,curve=false}){
 const box=useRef(null),[{w,h},setSize]=useState({w:0,h:0});
 useEffect(()=>{
  const ro=new ResizeObserver(([e])=>setSize({w:e.contentRect.width,h:e.contentRect.height}));
  ro.observe(box.current);
  return ()=>ro.disconnect();
 },[]);
 return <div ref={box} className="beams" aria-hidden="true">{w>0&&<svg width={w} height={h}>
  {points.slice(1).map(([l,t],i)=>{
   const [x0,y0]=[points[i][0]*w/100,points[i][1]*h/100],[x1,y1]=[l*w/100,t*h/100];
   const path=curve?"Q"+(x0+x1)/2+" "+(Math.max(y0,y1)+Math.min(70,Math.abs(x1-x0)*.24))+" ":"L";
   return <motion.path key={i} d={"M"+x0+" "+y0+path+x1+" "+y1} fill="none" stroke={curve?"var(--beam)":"var(--star)"} strokeWidth="2.8" strokeLinecap="round" strokeDasharray=".1 10" initial={{opacity:0}} animate={{opacity:.8}} transition={{delay:.3+i*.12}}/>
  })}
 </svg>}</div>
}
/** Komşularından yukarıda duran yıldızın yazısı üstte, ötekilerin altta: çizgi yazının üstünden geçmez. */
const peak=(points,i)=>[points[i-1],points[i+1]].filter(Boolean).every(p=>p[1]>points[i][1]);
const KIND={moodle:"Moodle",webpages:"Web sayfası",classroom:"Google Classroom"};
function Sites({data,active,now,onCheck,checkBusy,working}){
 const {narrow}=usePlace(), {link,setLink}=useStore();
 const all=data.platforms.map(p=>({...(data.sites||[]).find(s=>s.id===p.id),...p}));
 // Sorunlu kaynak varsa ilk o gösterilir.
 const site=all.find(s=>s.id===link.siteler?.sel)||all.find(s=>s.error&&!s.paused)||all[0];
 const points=narrow?[[24,20],[66,31],[25,49],[76,61],[36,77],[72,93]]:[[10,57],[26,70],[39,50],[52,66],[64,77],[40,84]];
 const list=all.slice(0,points.length), lit=all.filter(s=>platformHealth(s,active).tone==="cool").length, login=all.filter(s=>s.error==="auth"&&!s.paused);
 const act=kind=>setLink("siteler",{cmd:{kind,id:site?.id}}), busy=link.siteler?.busy?.[site?.id], checking=checkBusy||working;
 const lede=!all.length?"İlk siteni ekle, ışığı burada yansın.":!active?"Takip kapalı. Işıklar son bilinen durumu gösterir.":lit===all.length?`${all.length} sitenin hepsi yanıyor.`:`${all.length} siteden ${lit} tanesi yanıyor.${login.length===1?` ${login[0].name} yeniden giriş bekliyor.`:login.length?` ${login.length} site yeniden giriş bekliyor.`:""}`;
 const tone=s=>healthColor(platformHealth(s,active));
 const scope=site&&Object.keys(FEATURE_NAMES).filter(k=>["full","partial"].includes(site.capabilities?.[k]?.level)).map(k=>FEATURE_NAMES[k]).join(", ");
 return <div className="sites"><In as="section" className="hero">
   <Heading title="Siteler">{lede}</Heading>
   <Enter i={3} className="relative z-4 mt-6 flex w-fit flex-wrap gap-2.5">
   <Button onClick={onCheck} busy={checking} disabled={!active||checking} icon={RefreshCw}>{checking?"Kontrol ediliyor":"Şimdi kontrol et"}</Button>
   <Button variant="line" icon={Plus} onClick={()=>act("add")}>Site ekle</Button>
   </Enter>
   <In><div className={narrow?"field-of-lights":""}><Beams curve points={points.slice(0,list.length)}/>
   {list.map((s,i)=><motion.button type="button" key={s.id} className={"light"+(s.error?" off":"")} aria-label={s.name+", "+platformHealth(s,active).label} aria-pressed={s===site} onClick={()=>setLink("siteler",{sel:s.id})}
     style={{left:points[i][0]+"%",top:points[i][1]+"%"}} initial={{scale:0}} animate={{scale:1,opacity:s.paused?.5:1}} transition={{delay:.28+i*.1}}>
    <i/><span>{s.name}</span>
   </motion.button>)}</div>
   {site&&<Enter as="aside" className="panel glass" aria-live="polite">
    <motion.div key={site.id} initial={{opacity:0,x:12}} animate={{opacity:1,x:0}}>
     <div className="font-medium" style={{color:tone(site)}}>{platformHealth(site,active).label}</div>
     <h2 className="wrap-anywhere">{site.name}</h2><div className="dim mt-1 wrap-anywhere">{site.url?<a className="hover:underline" href={site.url} target="_blank" rel="noreferrer">{site.hostname||site.url}</a>:site.hostname}</div>
     <dl><dt>Tür</dt><dd>{site.trackingMode==="point"?"Nokta takibi":site.trackingMode==="news"?"Haber akışı":site.trackingMode==="page"?"Sayfa takibi":KIND[site.type]||"Web sayfası"}</dd><dt>Son kontrol</dt><dd>{site.lastSuccess?relative(site.lastSuccess,now):"Bekleniyor"}</dd>
     <dt>Kayıt</dt><dd>{site.counts?.items??site.items??"Yok"}</dd>{scope&&<><dt>Kapsam</dt><dd>{scope}</dd></>}</dl>
     {site.error==="auth"&&!site.paused&&<Button as="a" className="mb-2.5 w-full" href={"#/baglan/"+encodeURIComponent(site.id)}>Yeniden bağlan</Button>}
     <div className="flex flex-wrap gap-2">
      <Button variant="line" size="sm" busy={busy==="test"} icon={busy==="test"?RefreshCw:undefined} disabled={!!busy} onClick={()=>act("test")}>{busy==="test"?"Test ediliyor":"Bağlantıyı test et"}</Button>
      <Button variant="line" size="sm" icon={Pencil} onClick={()=>act("edit")}>Düzenle</Button>
      <Button variant="line" size="sm" icon={site.paused?Play:Pause} disabled={!!busy} onClick={()=>act("pause")}>{site.paused?"Sürdür":"Duraklat"}</Button>
      <Button variant="line" size="sm" onClick={()=>act("detail")}>{site.error && site.alternatives?.links?.length ? "Alternatifler ("+site.alternatives.links.length+")" : "Ayrıntılar"}</Button>
     </div>
    </motion.div></Enter>}
   </In>
 </In></div>
}
function Stars({data}){
 const {link,setLink}=useStore(),{narrow}=usePlace(), filter=link.bildirimler?.filter||"all";
 const list=latestNotifications(data.activity), sel=list.some(x=>x.id===link.bildirimler?.sel)?link.bildirimler.sel:list[0]?.id;
 const points=(narrow?[[11,40],[17,51],[9,62],[16,73],[11,84]]:[[8,59],[23,45],[47,58],[68,46],[88,70]]).slice(0,list.length);
 return <div className="updates"><In as="section" className="hero">
  <Heading title="Bildirimler" aside={<Tabs label="Bildirim türü" items={ACTIVITY_TABS} value={filter} onChange={id=>setLink("bildirimler",{filter:id})}/>}>{list.length?"E-postana giden her değişiklik gökyüzünde bir yıldız.":"Henüz bildirim yok."}</Heading>
  <Beams points={points}/>
  {list.map((x,i)=>{
    const [l,t]=points[i], on=x.id===sel, size=on?19:12;
    return <motion.button key={x.id||i} type="button" className={"star "+(narrow?"side":peak(points,i)?"above":"below")+(!narrow&&l>76?" left":"")+(inTab(x,filter)?"":" mute")} style={{left:l+"%",top:t+"%","--h":size*(narrow?5:10)+"px"}} aria-pressed={on} aria-label={x.title} onClick={()=>setLink("bildirimler",{sel:x.id})} initial={{scale:0}} animate={{scale:1}} transition={{type:"spring",delay:.25+i*.16}}>
      <i style={{width:size,height:size}}/><span>{x.title}<em>{on&&x.course?x.course+", ":""}{time(x.sentAt)}</em></span>
    </motion.button>
  })}
 </In></div>
}
function Settings({data,active}){
 const nowBar=Math.floor(dayClock()*144),tracking=active,every=data.intervalMinutes||60;
 const {end}=usePlace();
 return <div className="settings"><In as="section" className="hero" style={{height:end}}>
   <Heading title="Ayarlar">{active?`Kadran günde ${1440/every} kez kontrol eder. Her çizgi bir kontrol.`:"Takip kapalı. Yeni değişikliklerden haberin olmaz."}</Heading>
   <Enter i={3} className="tally"><span style={{width:46*String(data.usage?.runs??0).length}}><Dots text={String(data.usage?.runs??0)} rows={19} mono/></span><em>kontrol, bugün</em></Enter>
        <In aria-hidden="true"><Enter i={3} className="chart"><div className="bars">{Array.from({ length: 144 }, (_, i) => { const on = tracking && i % (every / 10) === 0; return <i key={i} className={i === nowBar ? "now" : ""} style={{ "--i": i, "--h": i === nowBar ? 1 : on ? (i % 36 === 0 ? 0.7 : 0.48) : 0.08, "--o": on ? (i < nowBar ? 1 : 0.55) : 0.25 }} />; })}</div><div className="hours mt-2.5 flex justify-between text-[14px]"><span>00.00</span><span>06.00</span><span>12.00</span><span>18.00</span><span>24.00</span></div></Enter></In>
 </In></div>
}
function News({data,now,routeParam}){
 const {link,setLink}=useStore(), filter=link.akis?.filter||"all", source=routeParam.split("/")[1];
 const all=entries((data.sites||[]).filter(site=>!source||source===site.id)), n=k=>all.filter(x=>x.kind===k).length;
 const list=all.filter(x=>filter==="all"||x.kind===filter).slice(0,9);
 return <div className="akis"><In as="section" className="hero">
  <Heading title="Akış" aside={<Tabs label="İçerik türü" items={[["all",`Tümü ${all.length}`],["news",`Haberler ${n("news")}`],["page",`Değişiklikler ${n("page")}`]]} value={filter} onChange={id=>setLink("akis",{filter:id})}/>}>{source?<>Yalnızca {platformLabel(source)}. <a className="underline underline-offset-4" href="#/akis">Tüm kaynaklar</a></>:all.length?"En yeni haber önde. Kaydırdıkça ötekiler öne gelir.":"Henüz haber yok."}</Heading>
  {list.length?<Stream key={filter} items={list} now={now}/>:<p className="dim relative z-4 mt-8">Yeni haber ya da sayfa değişikliği gelince burada döner.</p>}
 </In></div>
}
export function Panorama(props){
 const View=({duyurular:Papers,notlar:Grades,dosyalar:Files,siteler:Sites,akis:News,bildirimler:Stars,ayarlar:Settings})[props.view];
 return View?<View key={props.routeParam} {...props}/>:<In className="connect-head"><Heading title={platformLabel(props.routeParam)||"Yeniden bağlan"}>{props.preview?"Önizleme · Gerçek giriş bilgilerini kullanma.":""}</Heading></In>
}
