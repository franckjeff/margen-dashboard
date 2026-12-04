import { useId, useState, type ReactNode } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { cleanHtml, isHtml, plainToHtml } from "./RichText";

// The box for formatted text, with its toolbar (see RichText.tsx). It's large, so pages load it only when a form opens.

// Accepts a bare address ("margen.com") as https.
const withScheme = (url: string) => (/^(https?:|mailto:)/i.test(url) ? url : `https://${url}`);

function Tool({ label, active, onClick, children, shortcut }: { label: string; active?: boolean; onClick: () => void; children: ReactNode; shortcut?: string }) {
  return (
    <button
      type="button"
      className={`rich-tool${active ? " active" : ""}`}
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      // Keeps the text selected while the button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const [linking, setLinking] = useState<string | null>(null);
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      bullets: e.isActive("bulletList"),
      numbers: e.isActive("orderedList"),
      link: e.isActive("link"),
    }),
  });
  const chain = () => editor.chain().focus();
  const saveLink = () => {
    const url = (linking ?? "").trim();
    if (url) chain().extendMarkRange("link").setLink({ href: withScheme(url) }).run();
    else chain().extendMarkRange("link").unsetLink().run();
    setLinking(null);
  };

  return (
    <div className="rich-toolbar" role="toolbar" aria-label="Formatting">
      <Tool label="Bold" shortcut="Ctrl+B" active={on.bold} onClick={() => chain().toggleBold().run()}>
        <b>B</b>
      </Tool>
      <Tool label="Italic" shortcut="Ctrl+I" active={on.italic} onClick={() => chain().toggleItalic().run()}>
        <i>I</i>
      </Tool>
      <Tool label="Underline" shortcut="Ctrl+U" active={on.underline} onClick={() => chain().toggleUnderline().run()}>
        <u>U</u>
      </Tool>
      <Tool label="Strikethrough" shortcut="Ctrl+Shift+S" active={on.strike} onClick={() => chain().toggleStrike().run()}>
        <s>S</s>
      </Tool>
      <span className="rich-sep" aria-hidden />
      <Tool label="Bulleted list" active={on.bullets} onClick={() => chain().toggleBulletList().run()}>
        • List
      </Tool>
      <Tool label="Numbered list" active={on.numbers} onClick={() => chain().toggleOrderedList().run()}>
        1. List
      </Tool>
      <span className="rich-sep" aria-hidden />
      <Tool label="Link" active={on.link} onClick={() => setLinking((editor.getAttributes("link").href as string | undefined) ?? "")}>
        Link
      </Tool>
      {linking !== null && (
        <span className="rich-link">
          <input
            aria-label="Link address"
            placeholder="https://…"
            value={linking}
            autoFocus
            onChange={(e) => setLinking(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                saveLink();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setLinking(null);
                editor.commands.focus();
              }
            }}
          />
          <button type="button" className="small" onClick={saveLink}>
            {linking.trim() ? "Add link" : "Remove link"}
          </button>
        </span>
      )}
    </div>
  );
}

// A formatted text box for a form: what's typed goes in the form as `name`, as HTML, or empty.
export default function RichTextEditor({ name, label, initial, placeholder }: { name: string; label: ReactNode; initial?: string | null; placeholder?: string }) {
  const labelId = useId();
  const start = initial ? (isHtml(initial) ? cleanHtml(initial) : plainToHtml(initial)) : "";
  const [html, setHtml] = useState(start);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: false, code: false, codeBlock: false, blockquote: false, horizontalRule: false, link: { openOnClick: false, autolink: true, defaultProtocol: "https" } }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
    content: start,
    editorProps: {
      attributes: { class: "rich-input", role: "textbox", "aria-multiline": "true", "aria-labelledby": labelId },
    },
    // Empty lines at the end are left out.
    onUpdate: ({ editor: e }) => setHtml(e.isEmpty ? "" : cleanHtml(e.getHTML()).replace(/(<p><\/p>)+$/, "")),
  });

  return (
    <div className="rich-field">
      <span className="field-label" id={labelId}>
        {label}
      </span>
      <div className="rich-box">
        {editor && <Toolbar editor={editor} />}
        <EditorContent editor={editor} />
      </div>
      <input type="hidden" name={name} value={html} />
    </div>
  );
}
