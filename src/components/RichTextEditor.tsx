import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Node } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { BUG_FILE_KINDS, PICTURE_TYPES, holdPicture, isBugDocument, uploadPicture, type PictureOwner } from "../lib/pictures";
import { messageOf } from "../lib/supabase";
import { useNotice } from "./Notice";
import { cleanHtml, isHtml, plainToHtml, showPictures } from "./RichText";

// The box for formatted text, with its toolbar (see RichText.tsx). It's large, so pages load it only when a form opens.

// A picture on a line of its own. The text keeps only its id; the editor shows it from a link it asks for.
const Picture = Node.create({
  name: "picture",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { file: { default: null, parseHTML: (el) => el.getAttribute("data-file"), renderHTML: (attrs) => ({ "data-file": attrs.file }) } };
  },
  parseHTML() {
    return [{ tag: "img[data-file]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["img", HTMLAttributes];
  },
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("div");
      dom.className = "rich-picture-box";
      const img = document.createElement("img");
      img.dataset.file = node.attrs.file as string;
      dom.append(img);
      showPictures(dom);
      return { dom };
    };
  },
});

const imagesIn = (files: FileList | null | undefined) => [...(files ?? [])].filter((f) => PICTURE_TYPES.includes(f.type));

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

function Toolbar({ editor, onPictures, adding }: { editor: Editor; onPictures?: (files: File[]) => void; adding: number }) {
  const picker = useRef<HTMLInputElement>(null);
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
      {onPictures && (
        <>
          <Tool label="Picture" onClick={() => picker.current?.click()}>
            Picture
          </Tool>
          <input
            ref={picker}
            type="file"
            accept={PICTURE_TYPES.join(",")}
            multiple
            hidden
            onChange={(e) => {
              onPictures(imagesIn(e.target.files));
              e.target.value = "";
            }}
          />
        </>
      )}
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
      {adding > 0 && (
        <span className="muted small rich-adding" role="status">
          Adding {adding === 1 ? "the picture" : `${adding} pictures`}…
        </span>
      )}
    </div>
  );
}

// A formatted text box for a form: what's typed goes in the form as `name`, as HTML, or empty. `pictures` is the call
// or task pictures belong to; without it (a record not saved yet), pictures show at once and wait, to be stored with
// storeHeldPictures once the record is saved. With `noPictures`, there's no Picture button and pasted pictures are
// ignored. `onDocuments` takes the documents dropped or pasted, which a task keeps beside its text; without it only
// pictures are taken. `onChange` and `onBlur` let a box that saves itself (the Scrapbook) follow what's typed.
export default function RichTextEditor({
  name,
  label,
  initial,
  placeholder,
  pictures,
  noPictures = false,
  onDocuments,
  onChange,
  onBlur,
  minHeight,
}: {
  name: string;
  label: ReactNode;
  initial?: string | null;
  placeholder?: string;
  pictures?: PictureOwner;
  noPictures?: boolean;
  onDocuments?: (files: File[]) => void;
  onChange?: (html: string) => void;
  onBlur?: () => void;
  minHeight?: string;
}) {
  const labelId = useId();
  const { notify } = useNotice();
  const [adding, setAdding] = useState(0);
  // Pictures pasted or dropped: stored one by one, each added where the cursor is once it's stored.
  const addPictures = useRef<(files: File[]) => void>(() => {});
  // Whatever is dropped or pasted: pictures go in the text, documents to onDocuments, and anything else is named.
  const takeFiles = useRef<(files: FileList | null | undefined) => void>(() => {});
  const start = initial ? (isHtml(initial) ? cleanHtml(initial) : plainToHtml(initial)) : "";
  const [html, setHtml] = useState(start);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: false, code: false, codeBlock: false, blockquote: false, horizontalRule: false, link: { openOnClick: false, autolink: true, defaultProtocol: "https" } }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
      Picture,
    ],
    content: start,
    editorProps: {
      attributes: {
        class: "rich-input",
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelId,
        ...(minHeight ? { style: `min-height: ${minHeight}` } : {}),
      },
      handlePaste: (_view, event) => {
        if (noPictures) return false;
        const files = event.clipboardData?.files;
        if (!files?.length) return false;
        takeFiles.current(files);
        return true;
      },
      handleDrop: (_view, event, _slice, moved) => {
        if (noPictures) return false;
        const files = moved ? null : (event as DragEvent).dataTransfer?.files;
        if (!files?.length) return false;
        event.preventDefault();
        takeFiles.current(files);
        return true;
      },
    },
    // Empty lines at the end are left out.
    onUpdate: ({ editor: e }) => {
      const next = e.isEmpty ? "" : cleanHtml(e.getHTML()).replace(/(<p><\/p>)+$/, "");
      setHtml(next);
      onChange?.(next);
    },
    onBlur: () => onBlur?.(),
  });

  useEffect(() => {
    takeFiles.current = (dropped) => {
      const all = [...(dropped ?? [])];
      const images = imagesIn(dropped);
      const documents = onDocuments ? all.filter((f) => !images.includes(f) && isBugDocument(f)) : [];
      const refused = all.filter((f) => !images.includes(f) && !documents.includes(f)).map((f) => f.name);
      if (images.length) addPictures.current(images);
      if (documents.length) onDocuments?.(documents);
      if (refused.length) {
        notify("error", `${refused.join(", ")} ${refused.length === 1 ? "isn't" : "aren't"} added: only ${onDocuments ? BUG_FILE_KINDS : "pictures (JPEG, PNG, WebP or GIF)"} can be.`);
      }
    };
    addPictures.current = async (files: File[]) => {
      if (!files.length || !editor) return;
      if (!pictures) {
        for (const file of files) {
          try {
            editor.chain().focus().insertContent({ type: "picture", attrs: { file: holdPicture(file) } }).run();
          } catch (error) {
            notify("error", `Couldn't add the picture: ${messageOf(error)}`);
          }
        }
        return;
      }
      for (const file of files) {
        setAdding((n) => n + 1);
        try {
          const id = await uploadPicture(file, pictures);
          editor.chain().focus().insertContent({ type: "picture", attrs: { file: id } }).run();
        } catch (error) {
          notify("error", `Couldn't add the picture: ${messageOf(error)}`);
        } finally {
          setAdding((n) => n - 1);
        }
      }
    };
  });

  return (
    <div
      className="rich-field"
      // A file dropped beside the text, such as on the toolbar, counts too, instead of opening in place of the app.
      onDragOver={(e) => {
        if (!noPictures && e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (noPictures || e.defaultPrevented || !e.dataTransfer.files.length) return;
        e.preventDefault();
        takeFiles.current(e.dataTransfer.files);
      }}
    >
      <span className="field-label" id={labelId}>
        {label}
      </span>
      <div className="rich-box">
        {editor && <Toolbar editor={editor} onPictures={noPictures ? undefined : (files) => addPictures.current(files)} adding={adding} />}
        <EditorContent editor={editor} />
      </div>
      <input type="hidden" name={name} value={html} />
    </div>
  );
}
