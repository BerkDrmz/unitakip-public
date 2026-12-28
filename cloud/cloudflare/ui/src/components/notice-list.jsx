import { AnnouncementLinks, AnnouncementTitle } from "./announcement-links.jsx";
import { PlatformDot } from "./ui/primitives.jsx";
import { clean } from "../lib/format.js";
import { platformLabel } from "../lib/meta.js";

export function NoticeList({ announcements }) {
  return (
    <ul className="divide-y divide-rule/60">
      {announcements.map(({ id, title, course, date, url, files, links, platform, category, deadline }) => (
        <li key={id} className="py-4">
          <p className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs wrap-anywhere text-ink-3">
            <PlatformDot platform={platform} />
            {platformLabel(platform)}{course && <span>· {clean(course)}</span>}
            <span className="ml-auto tabular">{date || "Tarih belirtilmemiş"}</span>
            {category === "exam" && <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent">Sınav duyurusu</span>}
          </p>
          <h3 className="text-sm font-semibold wrap-anywhere">
            <AnnouncementTitle title={title} url={url} files={files} links={links} />
          </h3>
          {deadline && <p className="mt-1 text-[0.8125rem] text-ink-2">Duyuruda belirtilen son tarih · {deadline}</p>}
          <AnnouncementLinks url={url} files={files} links={links} />
        </li>
      ))}
    </ul>
  );
}
