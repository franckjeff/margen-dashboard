import DOMPurify from "dompurify";
import { useEffect, useRef } from "react";
import { isPictureId, pictureLink } from "../lib/pictures";

// Formatted text (bold, italic, underline, strikethrough, lists, links, pictures), saved as a little HTML. RichText shows what
// was saved; RichTextEditor.tsx is the box with its toolbar, loaded only when a form needs it. Text saved before
// formatting existed is plain: it's shown as typed and opens in the editor with its line breaks.

const TAGS = ["p", "br", "strong", "em", "u", "s", "ul", "ol", "li", "a", "img"];

// Anyone can save anything through the database, so what's shown keeps only the formatting above, and links open
// in a new tab. A picture is only ever its id (data-file): its address is filled in when it's shown, so a saved
// <img> can't load anything from elsewhere.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
  if (node.tagName === "IMG" && !isPictureId(node.getAttribute("data-file"))) node.remove();
});
export const cleanHtml = (html: string) =>
  DOMPurify.sanitize(html, {
    ALLOWED_TAGS: TAGS,
    ALLOWED_ATTR: ["href", "target", "rel", "data-file"],
    ALLOW_DATA_ATTR: false,
    // A picture's id isn't an address, so it isn't held to the link rule below; the hook above checks it instead.
    ADD_URI_SAFE_ATTR: ["data-file"],
    ALLOWED_URI_REGEXP: /^(https?:|mailto:)/i,
  });

// The editor saves HTML that starts with a paragraph, a list or a picture; anything else is plain text from before.
export const isHtml = (text: string) => /^<(p|ul|ol|img)[\s>]/i.test(text.trim());

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Plain text as paragraphs, one per line, for the editor.
export const plainToHtml = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => `<p>${escape(line)}</p>`)
    .join("");

// Fills in each picture's link once the text is on the page. One that can't be shown says so.
export function showPictures(root: HTMLElement) {
  for (const img of root.querySelectorAll<HTMLImageElement>("img[data-file]")) {
    const id = img.dataset.file;
    if (!isPictureId(id) || img.getAttribute("src")) continue;
    img.alt = "Picture";
    img.loading = "lazy";
    img.className = "rich-picture loading";
    void pictureLink(id).then((link) => {
      if (link) {
        img.src = link;
        img.className = "rich-picture";
      } else {
        img.alt = "Picture not available";
        img.className = "rich-picture missing";
      }
    });
  }
}

export function RichText({ value }: { value: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const html = isHtml(value) ? cleanHtml(value) : null;
  useEffect(() => {
    if (ref.current) showPictures(ref.current);
  }, [html]);
  if (html === null) return <p className="notes">{value}</p>;
  return <div ref={ref} className="rich-text" dangerouslySetInnerHTML={{ __html: html }} />;
}
