import { useState } from "react";
import { Megaphone } from "lucide-react";
import { AnnouncementLinks, AnnouncementTitle } from "../components/announcement-links.jsx";
import { Card, Empty, FilterChips, PlatformDot, SearchField } from "../components/ui/primitives.jsx";
import { clean, search } from "../lib/format.js";
import { PageHeader, Toolbar } from "./page-header.jsx";

function dateKey(value) {
  const parts = /^(\d{1,2})[./](\d{1,2})[./](\d{4})(.*)$/.exec(value || "");
  return parts ? `${parts[3]}-${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}${parts[4]}` : value || "";
}

export function AnnouncementsPage({ sites }) {
  const [selected, setSelected] = useState("all");
  const [query, setQuery] = useState("");
  const activeSites = sites.map((site) => ({
    ...site, announcements: (site.announcements || []).filter((announcement) => !announcement.assignment),
  })).filter((site) => site.announcements.length);
  const platform = activeSites.some((site) => site.id === selected) ? selected : "all";
  const term = search(query.trim());
  const announcements = activeSites
    .filter((site) => platform === "all" || platform === site.id)
    .flatMap((site) => site.announcements.map((item) => ({ ...item, site })))
    .filter((item) => !term || search([item.title, item.course, item.site.name, ...(item.files || []).map((file) => file.title), ...(item.links || []).map((link) => link.title)].join(" ")).includes(term))
    .sort((a, b) => dateKey(b.date).localeCompare(dateKey(a.date)));

  return (
    <>
      <PageHeader title="Duyurular" />
      {activeSites.length > 0 && (
        <Toolbar>
          <SearchField value={query} onChange={setQuery} placeholder="Duyuru, ders veya dosya ara" />
          <FilterChips value={platform} onChange={setSelected}
            options={[["all", "Tümü"], ...activeSites.map((site) => [site.id, site.name, site.id])]} label="Duyuru kaynağı" />
        </Toolbar>
      )}
      <Card reveal={false}>
        {announcements.length ? (
          <ul className="divide-y divide-rule/60 px-4 sm:px-6">
            {announcements.map(({ id, title, course, date, url, files, links, site, category }) => (
              <li key={`${site.id}/${id}`} className="py-4">
                <p className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs wrap-anywhere text-ink-3">
                  <PlatformDot platform={site.id} />
                  {clean(site.name)}{course && <span>· {clean(course)}</span>}
                  {date && <span>· {date}</span>}
                  {category === "exam" && <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent">Sınav duyurusu</span>}
                </p>
                <h2 className="text-sm font-semibold break-words">
                  <AnnouncementTitle title={title} url={url} files={files} links={links} />
                </h2>
                <AnnouncementLinks url={url} files={files} links={links} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty icon={Megaphone} title={activeSites.length ? "Aramana uyan duyuru bulunamadı" : "Henüz duyuru yok"} />
        )}
      </Card>
    </>
  );
}
