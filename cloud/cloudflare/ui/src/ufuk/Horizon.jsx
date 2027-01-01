import { useCallback, useEffect, useMemo, useRef, useState, useDeferredValue } from "react";
import { RefreshCw } from "lucide-react";
import { MotionConfig } from "motion/react";
import { useVakit } from "../lib/vakit.js";
import { useTheme } from "../lib/theme.js";
import { DeadlinesPage } from "./components/Deadlines.jsx";
import { useDaypart } from "../lib/daypart.js";
import { examParts,platformHealth,platformLabel } from "../lib/meta.js";
import { time, relative, todayHeading } from "../lib/format.js";
import { gradeCards } from "../lib/peaks.js";
import { entries } from "../pages/updates.jsx";
import { fileCourses, filterFileCourses } from "../lib/files.js";
import { calendarDay } from "../dates.js";
import { SceneCtx, Shell, In } from "./components/shell.jsx";
import { Sky } from "./components/sky.jsx";
import { Road } from "./components/road.jsx";
import { Month } from "./components/Month.jsx";
import { Countdown } from "./components/Countdown.jsx";
import { Rise, Enter, Lanterns } from "./components/motion.jsx";
import { Button, Tabs } from "./components/ui/primitives.jsx";
import { Store } from "./lib/store.jsx";
import { sceneFor } from "./lib/scenes.js";
import { fraction, when, useTimestamp } from "./lib/time.js";
import { Panorama } from "./Panorama.jsx";
import "./ufuk.css";

function Clock({ event }) {
  const timestamp = useTimestamp();
  return <Countdown event={event} now={timestamp}/>;
}

const KINDS = {assignment:"Ödev",quiz:"Kısa sınav",exam:"Sınav",event:"Etkinlik"};
/** Kaydın ekrandaki adı, altındaki satır ve türü. Bölüm sınavında ad dersin kendisidir, altında derslik yazar. */
function wording(t) {
  const exam = examParts(t);
  return exam ? {t:exam.name, c:exam.place, k:exam.type} : {t:t.title || t.course || "Etkinlik", c:t.course, k:KINDS[t.kind]};
}
function useEvents(tasks,now) {
  const day = calendarDay(now);
  const events = useMemo(() => tasks.filter(t => ["assignment","quiz","exam","event"].includes(t.kind) && t.dueAt &&
    (t.allDay ? calendarDay(t.dueAt) >= day : t.dueAt > now))
    .sort((a,b) => a.dueAt - b.dueAt)
    .map(t => ({id:t.id,record:t,...wording(t), s:t.allDay ? "Tüm gün" : time(t.dueAt), d:fraction(t.dueAt, day)})),[tasks,now,day]);
  return events;
}
/** Tarihi geçen ve tarihi belirtilmemiş kayıtlar; en yakın geçmiş başta. */
function usePast(tasks,events) {
  return useMemo(() => {
    const ahead=new Set(events.map(e=>e.id)), today=calendarDay(Date.now());
    return tasks.filter(t => ["assignment","quiz","exam","event"].includes(t.kind) && !ahead.has(t.id))
      .sort((a,b) => (b.dueAt||Infinity)-(a.dueAt||Infinity) || 0)
      .map(t => ({id:t.id,record:t,past:true,...wording(t),s:t.dueAt&&!t.allDay?time(t.dueAt):"",d:t.dueAt?fraction(t.dueAt,today):null}));
  },[tasks,events]);
}
const VIEW_KEY="kadran-takvim";
const savedView=()=>{try{return localStorage.getItem(VIEW_KEY)==="ay"?"ay":"14"}catch{return "14"}};
function Today({ events,tasks,routeParam,now,onOpen,data,active,working,checkBusy,onCheck,navigate }) {
  const [picked,setPicked]=useState(0);
  const day=calendarDay(now);
  const part=useDaypart();
  // Takvimin iki görünümü: 14 günlük yol ve ay. Seçim bu tarayıcıda hatırlanır; #/bugun/ay doğrudan ayı açar.
  const [cal,setCal]=useState(()=>routeParam==="ay"?"ay":savedView());
  useEffect(()=>{if(routeParam==="ay")setCal("ay")},[routeParam]);
  // Yol ve ay, başlık çizildikten sonraki boş anda kurulur; sayfa gelirken kare atlamasın.
  const settled=useDeferredValue(true,false);
  // #/bugun/ay ile gelinmişse 14 güne geçince adres de değişir; yoksa yenileyince ay geri gelirdi.
  const chooseCal=id=>{setCal(id);try{localStorage.setItem(VIEW_KEY,id)}catch{} if(id!=="ay"&&routeParam==="ay")navigate("bugun")};
  const switcher=<Tabs className="cal-switch" label="Takvim görünümü" items={[["14","14 gün"],["ay","Ay"]]} value={cal} onChange={chooseCal}/>;

  const road = useMemo(() => events.filter(e=>e.d>=0 && e.d<14),[events]);
  const open = events.filter(e=>!e.record.done);
  const next = open.find(e=>!e.record.allDay);
  const due=open.filter(e=>e.d<1);
  const today=due.length;
  const label=due.every(e=>e.record.kind==="assignment")?"teslimin":due.every(e=>["quiz","exam"].includes(e.record.kind))?"sınavın":"etkinliğin";
  const status=<span className="dim">{!active?"Takip kapalı":data.lastFullAt?"Son kontrol "+relative(data.lastFullAt,now):"İlk kontrol bekleniyor"}{active&&data.nextFullAt&&!working?" · Sonraki "+time(data.nextFullAt):""}</span>;
  const check = <Button size="sm" disabled={!active||working||checkBusy} icon={RefreshCw} busy={working||checkBusy} onClick={onCheck}>{working||checkBusy?"Kontrol ediliyor":"Şimdi kontrol et"}</Button>;
  return <div className="today">
    <In as="section" className="hero">
      <In className="today-head">
        <div>
          <div className="greeting">{part.greeting} · {todayHeading(now)}</div>
          <h1><Rise text="Bugün" /><br/>
            <span key={today}>{today ? <><em><Rise text={today+" "+label} delay={.25}/></em> <Rise text="var." delay={.5}/></> : <Rise text="kaydın yok." delay={.25}/>}</span></h1>
          <Enter i={4} className="now-check mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            {check}{status}
          </Enter>
        </div>
        {next ? <Enter i={2} className="count">
          <div className="greeting">{examParts(next.record)?.type || `${next.record.kind==="assignment"?"Sıradaki teslim":next.k} · ${platformLabel(next.record.platform)}`}</div>
          <Clock event={next}/>
          <div className="elapsed"><i style={{width:Math.max(1,100-(next.record.dueAt-now)/6048000)+"%"}}/></div>
          <button type="button" className="meta w-full text-left" onClick={()=>onOpen(next.record)}>
            <div className="min-w-0"><div className="truncate text-[19px] font-medium tracking-[-.02em]">{next.t}</div><div className="dim truncate">{next.c && next.c+", "}{when(next.d)} {next.s}</div></div>
          </button>
        </Enter> : <Enter className="blank-clock"><p className="greeting">Sıradaki teslim</p><h2>Bekleyen teslim yok</h2><p className="dim mt-3">Yeni bir ödev ya da sınav eklendiğinde sayaç burada başlar.</p></Enter>}
      </In>
      {!settled?null:cal==="ay"?<Month key={day} tasks={tasks} now={now} onOpen={onOpen} switcher={switcher}/>:<In><Road key={day} switcher={switcher} events={road} picked={picked} onPick={setPicked} onOpen={onOpen} onMore={()=>navigate("teslimler")}/></In>}
    </In>
    <div className="phone-check">{check}{status}</div>
  </div>
}

export function UfukShell(props) {
  const {route,routeParam,target=route,targetParam=routeParam,way=1,data,active,onMark,tasks,statusBusy,children} = props;
  // Manzara her zaman günün vaktindedir; altındaki zemini tema seçer (Gün akışı'nda o da vakte uyar).
  const tone=useTheme().resolved==="dark"?"koyu":"acik", vakit=useVakit();
  const look=(id,param)=>{
    const view=id==="siteler" && param?.startsWith("haberler")?"akis":id;
    return {view,scene:sceneFor(view,vakit)};
  };
  const {view,scene}=look(route,routeParam);
  // Gökyüzü tıklandığı anda yola çıkar; yazılar arkadan yetişir.
  const ahead=look(target,targetParam);
  // Üst sahne ile altındaki bölümün ortak seçimi (süzgeç, seçili ders, site…).
  const [link,setLinks]=useState({});
  const setLink=useCallback((id,patch)=>setLinks(all=>({...all,[id]:{...all[id],...patch}})),[]);
  const events=useEvents(tasks,props.now), past=usePast(tasks,events);
  const [lanterns,setLanterns]=useState([]);
  const done=Object.fromEntries(tasks.map(t=>[t.id,t.done===true]));
  async function toggle(id,box,color) {
    if (statusBusy) return;
    const result=await onMark(id,done[id]?null:true);
    if (box && result?.ok) setLanterns(all=>[...all,{id:id+Date.now(),x:box.left+box.width/2,y:box.top,color}]);
  }
  const issues=data.platforms.filter(s=> active && !s.paused && platformHealth(s,active).tone!=="cool").length;
  // Raf ile alt liste aynı sıralamayı ve dosya gruplarını paylaşır.
  const fileFilter=link.dosyalar?.filter;
  const shelf=useMemo(()=>view==="dosyalar"?fileCourses(data.materials):[],[view,data.materials]);
  const fileGroups=useMemo(()=>filterFileCourses(shelf,fileFilter),[shelf,fileFilter]);
  const courses=useMemo(()=>view==="notlar"?gradeCards(data.grades || []):[],[view,data.grades]);
  const source=view==="akis"?routeParam?.split("/")[1]:null;
  const feed=useMemo(()=>view==="akis"?entries((data.sites||[]).filter(site=>!source||site.id===source)):[],[view,source,data.sites]);
  const store={courses,fileGroups,feed,vakit,tone,link,setLink,issues,pending:data.pending,done,toggle,statusBusy,lanterns,landed:id=>setLanterns(all=>all.filter(l=>l.id!==id))};
  const page=view==="bugun"?<Today key={calendarDay(props.now)} events={events} {...props}/>:view==="teslimler"?<DeadlinesPage key={routeParam} events={events} past={past} {...props}/>:<Panorama {...props} view={view}/>;
  // Tıklanınca yalnız gökyüzü ve menü çizilir; giden sayfa olduğu gibi durur, boşuna yeniden hesaplanmaz.
  const still=useRef(null);
  if (target===route || !still.current) still.current={store,page,children};
  const kept=still.current;
  return <Store.Provider value={kept.store}><SceneCtx.Provider value={scene}>
    <MotionConfig reducedMotion="user">
      <div className="ufuk" data-tone={tone} data-place={view}>
        <Sky scene={ahead.scene} tone={tone} way={way}/>
        <Shell {...props} view={view} next={ahead.view}/>
        <div className="page" key={view}>{kept.page}</div>
        <Lanterns/>
      </div>
    </MotionConfig>
    <main tabIndex={-1} id="main" data-view={view} className={view==="baglan"?"relative mx-auto w-full pt-6 pb-28 focus:outline-none lg:pt-10 lg:pb-16":"relative w-full focus:outline-none"}>
      {kept.children}
    </main>
  </SceneCtx.Provider></Store.Provider>
}
