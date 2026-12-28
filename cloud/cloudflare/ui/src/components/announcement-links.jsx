import { ArrowUpRight, Download, FileText } from "lucide-react";
import { LinkedText } from "./linked-text.jsx";
import { clean } from "../lib/format.js";

const actionClass = "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-ink-2 hover:bg-wash hover:text-ink";

export function singleResource({ files = [], links = [] }) {
  return files.length + links.length === 1 ? files[0] || links[0] : null;
}

export function AnnouncementTitle({ title, url, files = [], links = [] }) {
  const only = singleResource({ files, links });
  const href = files.length || links.length ? only?.download || only?.url : url;
  return href
    ? <a href={href} {...(!only?.download && { target: "_blank", rel: "noreferrer" })}
        className="wrap-anywhere underline-offset-4 hover:underline">{clean(title)}</a>
    : <LinkedText text={clean(title)} files={files} />;
}

function linkLabel(link) {
  let host = "";
  try { host = new URL(link.url).hostname; } catch { /* Göreli bağlantıda alan adı yok. */ }
  const title = clean(link.title);
  const label = !title || title === link.url || title === host ? "" : title;
  return [link.type, label, host].filter(Boolean).join(" · ");
}

// Dosya uzantısını son birkaç karakterle birlikte tut.
function FileName({ title, desktop }) {
  const name = clean(title);
  const tail = name.match(/[^\s.]{1,8}\.[a-z0-9]{1,8}$/i)?.[0];
  return (
    <span className={desktop ? "hidden min-w-0 flex-1 wrap-anywhere @min-[30rem]:block" : "min-w-0 wrap-anywhere"}>
      {tail ? <>{name.slice(0, -tail.length)}<wbr /><span className="whitespace-nowrap">{tail}</span></> : name}
    </span>
  );
}

export function AnnouncementLinks({ url, files = [], links = [] }) {
  const hasResources = files.length + links.length > 0;
  if (!url && !hasResources) return null;
  // A class overview cannot open an individual announcement.
  const showSource = url && (!hasResources || !/\/AIS\/Student\/Class\/ClassDetail(?:[/?#]|$)/i.test(url));
  return (
    <ul className="@container mt-1 divide-y divide-rule/60">
      {files.map((file) => (
        <li key={file.url} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 py-1">
          <span className="col-span-2 flex min-w-0 items-center gap-2 px-2 pt-2 text-sm font-medium @min-[30rem]:hidden">
            <FileText className="size-4 shrink-0" aria-hidden />
            <FileName title={file.title} />
          </span>
          {file.download ? (
            <>
              <a href={file.download}
                className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 text-sm font-medium text-ink hover:bg-wash"
                aria-label={`${clean(file.title)} ${file.archived ? "arşivden indir" : "indir"}`}>
                <Download className="size-4 shrink-0" aria-hidden />
                <FileName title={file.title} desktop />
                <span className="text-xs text-accent @min-[30rem]:text-ink-3">{file.pdf ? "PDF indir" : file.archived ? "Arşivden indir" : "İndir"}</span>
              </a>
              <a className={actionClass} href={file.url} target="_blank" rel="noreferrer" aria-label={`${clean(file.title)} bağlantısını kaynakta aç`}>
                <ArrowUpRight className="size-3.5" aria-hidden /> Kaynak
              </a>
            </>
          ) : (
            <a href={file.url} target="_blank" rel="noreferrer" className={`${actionClass} col-span-2 w-full`}
              aria-label={`${clean(file.title)} ${file.pdf ? "PDF’yi aç" : "ekini aç"}`}>
              <FileText className="hidden size-4 shrink-0 @min-[30rem]:block" aria-hidden />
              <FileName title={file.title} desktop />
              <span className="shrink-0 text-accent">{file.pdf ? "PDF’yi aç" : file.type ? file.type + " aç" : "Eki aç"}</span>
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
            </a>
          )}
        </li>
      ))}
      {links.map((link) => (
        <li key={link.url}>
          <a href={link.url} target="_blank" rel="noreferrer" className={`${actionClass} max-w-full text-accent`}>
            <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 wrap-anywhere">{linkLabel(link)}</span>
          </a>
        </li>
      ))}
      {showSource && (
        <li>
          <a href={url} target="_blank" rel="noreferrer" className={actionClass}>
            {hasResources ? "Duyuru metni" : "Duyuruyu aç"} <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        </li>
      )}
    </ul>
  );
}
