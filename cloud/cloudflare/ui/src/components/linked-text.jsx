import { plainTextLinks } from "../../../src/text-links.js";

// Render text nodes directly, including punctuation, without interpreting teacher-supplied HTML.
export function LinkedText({ text, files = [] }) {
  const parts = [];
  let cursor = 0;
  for (const { start, end, href, label } of plainTextLinks(text)) {
    const download = files.find(file => file.url === href)?.download;
    parts.push(text.slice(cursor, start), (
      <a key={start} href={download || href} {...(!download && { target: "_blank", rel: "noreferrer" })}
        className="wrap-anywhere font-medium text-accent underline underline-offset-2 hover:text-ink">
        {label}
      </a>
    ));
    cursor = end;
  }
  return cursor ? [...parts, text.slice(cursor)] : text;
}
