import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useConfirm } from "../../components/Confirm";
import { useNotice } from "../../components/Notice";
import { FormButtons, Needed, Optional, Options } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import type { RaceEvent, SocialPost } from "../../data/queries";
import { formatDays, plural } from "../../lib/format";
import { SOCIAL_PICTURE_TYPES, uploadSocialPicture } from "../../lib/pictures";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { PostPreview, SlideImage, type Slide } from "./PostPreview";
import { HASHTAG_LIMIT, MAX_PICTURES, ratiosFor, STARTERS, textCounts, textProblem, TEXT_LIMIT, TEXT_WARNING } from "./social";
import { detailsOf, saveSocialPost, type PostDetails } from "./socialActions";
import { useUnsavedWarning } from "./useUnsavedWarning";
import { CATEGORIES, POST_TYPES, RATIOS } from "../../lib/constants";

type FormSlide = Slide & { file?: File };
const EMPTY: Omit<PostDetails, "post_date"> = {
  post_time: "",
  event_id: "",
  type: "post",
  category: "",
  title: "",
  caption: "",
  hashtags: "",
  mentions: "",
  product_name: "",
  product_link: "",
  internal_notes: "",
  ratio: "4:5",
};

// Adds a post on a day, or changes one. Pictures are only stored on Save, so Cancel leaves nothing behind.
export function PostForm({ post, day = "", events, back }: { post?: SocialPost; day?: string; events: RaceEvent[]; back: string }) {
  const navigate = useNavigate();
  const ask = useConfirm();
  const { notify } = useNotice();
  // What it was when the form opened: someone else's change since then must not be overwritten, so the version saved
  // against stays this one even when the post is refetched meanwhile.
  const [opened] = useState(post);
  const [initial] = useState<PostDetails>(() => (opened ? detailsOf(opened) : { ...EMPTY, post_date: day }));
  const [initialSlides] = useState<FormSlide[]>(() => (opened?.files ?? []).map((f) => ({ key: f.id, id: f.id, name: f.name })));
  const [details, setDetails] = useState(initial);
  const [slides, setSlides] = useState(initialSlides);
  const [progress, setProgress] = useState("");
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const caption = useRef<HTMLTextAreaElement>(null);

  const set = (key: keyof PostDetails) => (e: { target: { value: string } }) => setDetails((d) => ({ ...d, [key]: e.target.value }));
  const order = (list: FormSlide[]) => list.map((s) => s.key).join();
  const slidesChanged = order(slides) !== order(initialSlides);
  const dirty = slidesChanged || (Object.keys(details) as (keyof PostDetails)[]).some((k) => details[k] !== initial[k]);
  const leave = useUnsavedWarning(dirty);

  // Pictures not stored yet are shown from the file itself.
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const add = (files: Iterable<File>) => {
    const chosen = [...files];
    const good = chosen.filter((f) => SOCIAL_PICTURE_TYPES.includes(f.type));
    const room = MAX_PICTURES - slides.length;
    if (good.length < chosen.length) notify("error", "Only JPEG, PNG and WebP pictures can be added. Videos come in a later version.");
    else if (good.length > room) notify("error", `A post has at most ${MAX_PICTURES} pictures: ${plural(good.length - room, "picture")} left out.`);
    const added = good.slice(0, room).map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { key: url, url, name: file.name, file };
    });
    if (!added.length) return;
    setSlides((s) => [...s, ...added]);
    // Several pictures make a carousel.
    if (details.type === "post" && slides.length + added.length > 1) setDetails((d) => ({ ...d, type: "carousel" }));
  };
  const shift = (key: string, to: number) =>
    setSlides((s) => {
      const from = s.findIndex((x) => x.key === key);
      if (from < 0 || to < 0 || to >= s.length) return s;
      const next = [...s];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });

  const save = useDbAction({
    tables: ["social_posts"],
    run: async () => {
      const id = await saveSocialPost(details, { post: opened });
      // The post itself is saved from here on: a picture that fails is said, and the rest is kept.
      try {
        const kept = new Set(slides.map((s) => s.id));
        const gone = initialSlides.filter((s) => !kept.has(s.id)).map((s) => s.id!);
        if (gone.length) unwrap(await supabase.from("files").delete().in("id", gone).select("id"));
        const fresh = slides.filter((s) => s.file);
        const ids = new Map(slides.filter((s) => s.id).map((s) => [s.key, s.id!]));
        const failed: string[] = [];
        for (let i = 0; i < fresh.length; i += 3) {
          setProgress(`Adding picture ${i + 1} of ${fresh.length}…`);
          await Promise.all(
            fresh.slice(i, i + 3).map((s) =>
              uploadSocialPicture(s.file!, id).then(
                (stored) => ids.set(s.key, stored),
                (error: unknown) => failed.push(`${s.name}: ${messageOf(error)}`),
              ),
            ),
          );
        }
        if (slidesChanged && ids.size > 0)
          unwrap(await supabase.rpc("order_social_files", { post_id: id, file_ids: slides.flatMap((s) => ids.get(s.key) ?? []) }));
        return { id, problem: failed.length ? `Saved, but ${plural(failed.length, "picture")} couldn't be added. ${failed[0]}` : null };
      } catch (error) {
        return { id, problem: `Saved, but not all its pictures: ${messageOf(error)}` };
      }
    },
    failure: () => "Couldn't save the post",
  });
  const submit = async () => {
    const approved = opened && ["approved", "scheduled"].includes(opened.status);
    const resets =
      slidesChanged || (["post_date", "type", "ratio", "caption", "hashtags", "mentions"] as const).some((k) => details[k].trim() !== initial[k].trim());
    if (approved && resets && !(await ask("This post is already approved\n\nYour changes send it back for approval, so what was approved is always what gets posted."))) return;
    save.mutate(undefined, {
      onSuccess: (result) => {
        const { id, problem } = result as { id: string; problem: string | null };
        leave();
        notify(problem ? "error" : "success", problem ?? `Saved "${details.title.trim()}".`, { keep: true });
        navigate(`/social/${id}`, { replace: true });
      },
      onSettled: () => setProgress(""),
    });
  };

  const counts = textCounts(details);
  const problem = textProblem(details);
  const ratios = ratiosFor(details.type);

  return (
    <form
      className="post-layout"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="post-side">
        <PostPreview slides={slides} ratio={details.ratio} title={details.title || "New post"} />
      </div>
      <div className="card post-fields stack">
        <section
          className={`stack${over ? " drop-over" : ""}`}
          aria-label="Pictures"
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            if (!e.dataTransfer.files.length) return;
            e.preventDefault();
            setOver(false);
            add(e.dataTransfer.files);
          }}
        >
          <div className="section-head">
            <h2>
              Pictures <span className="count">{slides.length}</span>
            </h2>
            {slides.length < MAX_PICTURES && (
              <label className="button small">
                Add pictures
                <input
                  type="file"
                  className="sr-only"
                  multiple
                  accept={SOCIAL_PICTURE_TYPES.join(",")}
                  onChange={(e) => {
                    add(e.target.files ?? []);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </div>
          {slides.length ? (
            <ol className="post-pictures">
              {slides.map((s, i) => (
                <li
                  key={s.key}
                  draggable
                  className={dragged === s.key ? "dragged" : undefined}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", s.key);
                    setDragged(s.key);
                  }}
                  onDragEnd={() => setDragged(null)}
                  onDragOver={(e) => {
                    if (!dragged) return;
                    e.preventDefault();
                    if (dragged !== s.key) shift(dragged, i);
                  }}
                  onDrop={(e) => dragged && e.preventDefault()}
                >
                  <span className="post-picture">
                    <SlideImage slide={s} alt={`Picture ${i + 1}: ${s.name}`} />
                    <b aria-hidden="true">{i + 1}</b>
                  </span>
                  <span className="post-picture-buttons">
                    <button type="button" className="icon-btn" aria-label={`Move picture ${i + 1} earlier`} disabled={i === 0} onClick={() => shift(s.key, i - 1)}>
                      ‹
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Move picture ${i + 1} later`} disabled={i === slides.length - 1} onClick={() => shift(s.key, i + 1)}>
                      ›
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Remove picture ${i + 1}`} onClick={() => setSlides((all) => all.filter((x) => x.key !== s.key))}>
                      ×
                    </button>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted small">Add JPEG, PNG or WebP pictures, or drop them here. Up to {MAX_PICTURES}.</p>
          )}
        </section>
        <div className="field-row">
          <label>
            <Needed>Date</Needed>
            <input type="date" required value={details.post_date} onChange={set("post_date")} />
          </label>
          <label>
            <span>
              Time <span className="muted">(Hong Kong time, optional)</span>
            </span>
            <input type="time" value={details.post_time} onChange={set("post_time")} />
          </label>
        </div>
        {opened && opened.slot.posts.length > 1 && (
          <p className="muted small">The date, time and event are shared by all {opened.slot.posts.length} options of this slot.</p>
        )}
        <div className="field-row">
          <label>
            <Needed>Type</Needed>
            <select
              value={details.type}
              onChange={(e) => {
                const type = e.target.value;
                setDetails((d) => ({ ...d, type, ratio: ratiosFor(type).includes(d.ratio) ? d.ratio : ratiosFor(type)[0] }));
              }}
            >
              <Options labels={POST_TYPES} />
            </select>
          </label>
          <label>
            <Needed>Category</Needed>
            <select required value={details.category} onChange={set("category")}>
              <Options labels={CATEGORIES} emptyLabel="Choose…" />
            </select>
          </label>
        </div>
        {details.type === "reel" && (
          <p className="post-warning small">A Reel needs a video, and videos can&apos;t be added yet. You can plan it as a draft.</p>
        )}
        <label>
          <Needed>Title</Needed>
          <input required maxLength={200} value={details.title} onChange={set("title")} placeholder="Only MARGEN sees it" />
        </label>
        <label>
          <span>Ratio</span>
          <select value={details.ratio} onChange={set("ratio")} disabled={ratios.length === 1}>
            {ratios.map((r) => (
              <option key={r} value={r}>
                {RATIOS[r].width ? `${r} (${RATIOS[r].width} x ${RATIOS[r].height})` : "Original (the first picture's shape)"}
              </option>
            ))}
          </select>
        </label>
        <div className="stack post-text">
          <label>
            <Optional>Caption</Optional>
            <textarea ref={caption} rows={8} value={details.caption} onChange={set("caption")} aria-describedby="post-count" />
          </label>
          <select
            aria-label="Start the caption from an outline"
            value=""
            onChange={(e) => {
              const text = STARTERS[e.target.value];
              setDetails((d) => ({ ...d, caption: d.caption.trim() ? `${d.caption.trimEnd()}\n\n${text}` : text }));
              caption.current?.focus();
            }}
          >
            <option value="">Start from an outline…</option>
            {Object.keys(STARTERS).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <label>
            <Optional>Hashtags</Optional>
            <textarea rows={2} value={details.hashtags} onChange={set("hashtags")} placeholder="#margen #vaa" />
          </label>
          <label>
            <Optional>Accounts to tag</Optional>
            <input value={details.mentions} onChange={set("mentions")} placeholder="@marinegeneration" />
          </label>
          <p id="post-count" className={`small ${problem || counts.characters >= TEXT_WARNING ? "post-warning" : "muted"}`} role={problem ? "alert" : undefined}>
            {problem ??
              `${counts.characters.toLocaleString()} of ${TEXT_LIMIT.toLocaleString()} characters, with the hashtags and tags · ${counts.hashtags} of ${HASHTAG_LIMIT} hashtags`}
          </p>
        </div>
        <label>
          <Optional>Linked event</Optional>
          <select value={details.event_id} onChange={set("event_id")}>
            <option value="">None</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({formatDays(e.event_date, e.end_date)})
              </option>
            ))}
          </select>
        </label>
        <div className="field-row">
          <label>
            <Optional>Product</Optional>
            <input maxLength={200} value={details.product_name} onChange={set("product_name")} />
          </label>
          <label>
            <Optional>Product link</Optional>
            <input type="url" pattern="https://\S+" title="A web address starting with https://" maxLength={1000} value={details.product_link} onChange={set("product_link")} placeholder="https://" />
          </label>
        </div>
        <label>
          <Optional>Internal notes</Optional>
          <textarea rows={3} maxLength={5000} value={details.internal_notes} onChange={set("internal_notes")} placeholder="Not part of the caption" />
        </label>
        {progress && <p role="status">{progress}</p>}
        <FormButtons label={opened ? "Save changes" : "Add post"} cancel={back} busy={save.isPending} disabled={Boolean(problem)} />
      </div>
    </form>
  );
}
