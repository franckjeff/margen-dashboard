import { useEffect, useState, type ChangeEvent, type DragEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useConfirm } from "../../components/Confirm";
import { useNotice } from "../../components/Notice";
import { keys } from "../../data/queries";
import { ITEM_IMAGE_TYPES, pictureLink, uploadItemImage } from "../../lib/pictures";
import { messageOf, supabase } from "../../lib/supabase";

// A front image (see the item_images and item_images_per_gender migrations): one per gender of an item, kept privately in R2 under items/<item>/,
// seen by everyone signed in, and added, replaced or removed by admins in the item's Edit window.

function useImageLink(id: string | null | undefined) {
  const [link, setLink] = useState<{ id: string; link: string | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    void pictureLink(id).then((l) => live && setLink({ id, link: l }));
    return () => {
      live = false;
    };
  }, [id]);
  if (!id) return null;
  return link?.id === id ? link.link : undefined;
}

// A small square of the item's front image, or an empty square when it has none, so rows stay lined up.
export function ItemThumb({ imageId, name }: { imageId?: string | null; name: string }) {
  const link = useImageLink(imageId);
  if (!imageId || link === null) return <span className="item-thumb empty" aria-hidden="true" />;
  if (link === undefined) return <span className="item-thumb loading" aria-label={`Loading the image of ${name}`} />;
  return <img className="item-thumb" src={link} alt="" loading="lazy" />;
}

const imagesIn = (files: FileList | null) => [...(files ?? [])].filter((f) => ITEM_IMAGE_TYPES.includes(f.type));

// The Front image section in an item's Edit window. Admins choose a file, or drop one on the section.
// item: one gender of an item: its id, name ("Short Sleeve · Women") and front image. title: the section's heading.
export function ItemImageSection({ item, title = "Front image" }: { item: { id: string; name: string; image_id: string | null }; title?: string }) {
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const ask = useConfirm();
  const [busy, setBusy] = useState<"adding" | "removing" | null>(null);
  const [over, setOver] = useState(false);
  const link = useImageLink(item.image_id);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.items }),
      queryClient.invalidateQueries({ queryKey: keys.orderEntryItems }),
      queryClient.invalidateQueries({ queryKey: keys.catalog }),
    ]);

  const add = async (files: FileList | null) => {
    const [file] = imagesIn(files);
    if (!file) {
      if (files?.length) notify("error", "Only JPEG, PNG and WebP images can be added.");
      return;
    }
    setBusy("adding");
    try {
      await uploadItemImage(file, item.id);
      notify("success", item.image_id ? "Image replaced." : "Image added.");
    } catch (error) {
      notify("error", `Couldn't add the image: ${messageOf(error)}`);
    } finally {
      await refresh();
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!item.image_id) return;
    if (!(await ask(`Remove the front image of ${item.name}?\n\nThe image is deleted. You can add another one at any time.`))) return;
    setBusy("removing");
    try {
      const { error } = await supabase.from("files").delete().eq("id", item.image_id);
      if (error) throw error;
      notify("success", "Image removed.");
    } catch (error) {
      notify("error", `Couldn't remove the image: ${messageOf(error)}`);
    } finally {
      await refresh();
      setBusy(null);
    }
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!busy) void add(e.dataTransfer.files);
  };

  return (
    <section
      className={`card section item-image${over ? " drop-over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <div className="section-head">
        <h2>{title}</h2>
        <div className="row-actions">
          <label className={`button small${busy ? " disabled" : ""}`}>
            {busy === "adding" ? "Adding…" : item.image_id ? "Replace" : "Add image"}
            <input
              type="file"
              className="sr-only"
              accept={ITEM_IMAGE_TYPES.join(",")}
              disabled={Boolean(busy)}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                void add(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          {item.image_id && (
            <button type="button" className="small" onClick={remove} disabled={Boolean(busy)}>
              {busy === "removing" ? "Removing…" : "Remove"}
            </button>
          )}
        </div>
      </div>
      {item.image_id ? (
        link === undefined ? (
          <span className="item-image-large loading" aria-label="Loading the image" />
        ) : link ? (
          <a href={link} target="_blank" rel="noreferrer" title="Open full size">
            <img className="item-image-large" src={link} alt={`Front of ${item.name}`} />
          </a>
        ) : (
          <p className="muted">The image can&apos;t be shown right now. Try again in a moment.</p>
        )
      ) : (
        <p className="empty">No image yet. Choose Add image, or drop a JPEG, PNG or WebP here. It&apos;s made at most 1600 pixels wide.</p>
      )}
    </section>
  );
}
