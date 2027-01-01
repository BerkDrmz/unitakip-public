import { ArrowUpRight, Download } from "lucide-react";
import { isSlide } from "../lib/files.js";
import { clean, fileSize, longDay, time } from "../lib/format.js";
import { platformLabel } from "../lib/meta.js";
import { Ground, Nothing, useMore } from "../ufuk/ground.jsx";
import { useStore } from "../ufuk/lib/store.jsx";

/** Dosyalar'ın altı: yukarıda seçilen yığının dosyaları. */
export function FilesPage({ data, now }) {
  const { link, fileGroups: courses } = useStore(), { course, filter = "all" } = link.dosyalar || {};
  const at = courses.find((c) => c.course === course) || courses[0];
  return (
    <Ground view="files" style={{ paddingTop: 48 }}>
      {data.pdfChanges?.length > 0 && (
        <details className="mb-8 border-b border-rule pb-3">
          <summary className="cursor-pointer py-2 text-lg font-medium">Sessiz değişiklikler · {data.pdfChanges.length}</summary>
          <p className="dim small mb-3">Aynı adreste içeriği değişen PDF’ler. Metin karşılaştırması ilk iki sayfanın başıyla sınırlı.</p>
          {data.pdfChanges.map(change => (
            <div key={change.id} className="py-3 wrap-anywhere">
              <strong>{change.title}</strong>
              <p className="dim small">{[platformLabel(change.site), change.course, longDay(change.at), time(change.at)].filter(Boolean).join(" · ")}</p>
              <p className="mt-1 text-sm whitespace-pre-line">{change.summary}</p>
            </div>
          ))}
        </details>
      )}
      {!at ? <Nothing>Henüz dosya yok. Yeni yüklenen sunum ve dokümanlar burada ve e-posta kutunda görünür.</Nothing> : <>
      <div className="sec"><h2 className="min-w-0 wrap-anywhere">{at.course}</h2><span className="dim whitespace-nowrap">{at.files.length} dosya</span></div>
      {at.files.length ? <FileList key={`${filter}/${at.course}`} files={at.files} now={now} /> : <Nothing>Bu derste seçtiğin türde dosya yok.</Nothing>}
      </>}
    </Ground>
  );
}

function FileList({ files, now }) {
  const [shown, more] = useMore(files, 24);
  return (
    <>
      <div className="docs">
        {shown.map(f => {
          const notes = [platformLabel(f.platform), fileSize(f.size), f.assignmentTitle && "ödev dosyası", f.publishedAt && now - f.publishedAt < 7 * 86400000 && "bu hafta eklendi"].filter(Boolean).join(", ");
          const source = f.download && f.sourceUrl && (f.opensSource || f.extension === "pdf");
          return (
            <div key={f.id} className="flex items-stretch">
              <a className="row min-w-0 flex-1" href={f.download || f.url} {...(!f.download && { target: "_blank", rel: "noreferrer" })}>
                <span className={`doc ${isSlide(f) ? "d" : ""}`}>{(f.extension || "dosya").slice(0, 5).toUpperCase()}</span>
                <span className="grow"><strong className="wrap-anywhere">{clean(f.title)}</strong><span className="dim small">{notes}</span></span>
                {f.download ? <Download size={18} strokeWidth={1.75} aria-label="İndir" /> : <ArrowUpRight size={18} strokeWidth={1.75} aria-label="Yeni sekmede aç" />}
              </a>
              {source && <a className="grid w-11 shrink-0 place-items-center border-b border-[var(--line)]" href={f.sourceUrl} target="_blank" rel="noreferrer" title="Kaynakta aç" aria-label={`${clean(f.title)}, kaynakta aç`}><ArrowUpRight size={18} strokeWidth={1.75} /></a>}
            </div>
          );
        })}
      </div>
      {more}
    </>
  );
}
