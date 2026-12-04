import DOMPurify from "dompurify";

// Formatted text (bold, italic, underline, strikethrough, lists, links), saved as a little HTML. RichText shows what
// was saved; RichTextEditor.tsx is the box with its toolbar, loaded only when a form needs it. Text saved before
// formatting existed is plain: it's shown as typed and opens in the editor with its line breaks.

const TAGS = ["p", "br", "strong", "em", "u", "s", "ul", "ol", "li", "a"];

// Anyone can save anything through the database, so what's shown keeps only the formatting above, and links open
// in a new tab.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
});
export const cleanHtml = (html: string) =>
  DOMPurify.sanitize(html, { ALLOWED_TAGS: TAGS, ALLOWED_ATTR: ["href", "target", "rel"], ALLOWED_URI_REGEXP: /^(https?:|mailto:)/i });

// The editor saves HTML that starts with a paragraph or a list; anything else is plain text from before.
export const isHtml = (text: string) => /^<(p|ul|ol)[\s>]/i.test(text.trim());

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Plain text as paragraphs, one per line, for the editor.
export const plainToHtml = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => `<p>${escape(line)}</p>`)
    .join("");

export function RichText({ value }: { value: string }) {
  if (!isHtml(value)) return <p className="notes">{value}</p>;
  return <div className="rich-text" dangerouslySetInnerHTML={{ __html: cleanHtml(value) }} />;
}
