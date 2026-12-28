import { ArrowUpRight, Download, FileText } from "lucide-react";
import { LinkedText } from "./linked-text.jsx";
import { clean } from "../lib/format.js";

const actionClass = "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-ink-2 hover:bg-wash hover:text-ink";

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

export function AnnouncementLinks({ url, files = [], links = [] }) {
  const hasResources = files.length + links.length > 0;
  if (!url && !hasResources) return null;
  // A class overview cannot open an individual announcement.
  const showSource = url && (!hasResources || !/\/AIS\/Student\/Class\/ClassDetail(?:[/?#]|$)/i.test(url));
  return (
    <ul className="mt-1 divide-y divide-rule/60">
      {files.map((file) => (
        <li key={file.url} className="flex flex-wrap items-center gap-x-2 py-1">
          {file.download ? (
            <>
              <a href={file.download}
                className="flex min-h-10 min-w-0 basis-56 grow items-center gap-2 rounded-lg px-2 text-sm font-medium text-ink hover:bg-wash"
                aria-label={`${clean(file.title)} ${file.archived ? "arşivden indir" : "indir"}`}>
                <Download className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 wrap-anywhere">{clean(file.title)}</span>
                <span className="shrink-0 text-xs text-ink-3">{file.pdf ? "PDF indir" : file.archived ? "Arşivden indir" : "İndir"}</span>
              </a>
              <a className={actionClass} href={file.url} target="_blank" rel="noreferrer" aria-label={`${clean(file.title)} bağlantısını kaynakta aç`}>
                <ArrowUpRight className="size-3.5" aria-hidden /> Kaynak
              </a>
            </>
          ) : (
            <a href={file.url} target="_blank" rel="noreferrer" className={`${actionClass} w-full`}>
              <FileText className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 wrap-anywhere">{clean(file.title)}</span>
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
