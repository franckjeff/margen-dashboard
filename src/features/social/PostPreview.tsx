import { useEffect, useRef, useState, type CSSProperties } from "react";
import { pictureLink } from "../../lib/pictures";
import { useUiState } from "../../lib/uiState";
import { fit, fitText, frameOf } from "./social";
import { RATIOS } from "../../lib/constants";

// A post exactly as Instagram crops it: the frame has the posted size's shape, and each picture fills it from the
// centre. The height always follows from the width (aspect-ratio), so nothing is ever squashed; when the frame doesn't
// fit, all of it gets smaller.

export type Slide = { key: string; name: string; id?: string; url?: string }; // url: a picture not stored yet

// The picture's link: its own when it isn't stored yet, else one the files function hands out. Null: it can't be shown.
export function useSlideLink(slide: Slide | undefined) {
  const [found, setFound] = useState<{ id: string; link: string | null }>();
  const id = slide?.id;
  useEffect(() => {
    if (!id) return;
    let on = true;
    void pictureLink(id).then((link) => on && setFound({ id, link }));
    return () => {
      on = false;
    };
  }, [id]);
  if (slide?.url) return slide.url;
  return found && found.id === id ? found.link : undefined;
}

export function SlideImage({ slide, alt, onSize }: { slide: Slide; alt: string; onSize?: (size: { width: number; height: number }) => void }) {
  const link = useSlideLink(slide);
  if (link === undefined) return <span className="slide-wait" aria-label="Loading the picture" role="img" />;
  if (link === null) return <span className="slide-wait slide-missing">Picture not found</span>;
  return (
    <img
      src={link}
      alt={alt}
      draggable={false}
      onLoad={(e) => onSize?.({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
    />
  );
}

export function PostPreview({ slides, ratio, title }: { slides: Slide[]; ratio: string; title: string }) {
  const [guides, setGuides] = useUiState("socialGuides", false);
  const [asked, setAsked] = useState(0);
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number }>>({});
  const touch = useRef<number | null>(null);
  const at = Math.max(0, Math.min(asked, slides.length - 1));
  const slide = slides[at];
  const first = slides[0] && sizes[slides[0].key];
  const frame = frameOf(ratio, first);
  const size = slide && sizes[slide.key];
  const sits = size && fit(size, frame);
  const tall = ratio === "9:16";
  const many = slides.length > 1;
  const go = (to: number) => setAsked(Math.max(0, Math.min(to, slides.length - 1)));
  const known = (key: string) => (s: { width: number; height: number }) =>
    setSizes((before) => (before[key]?.width === s.width && before[key].height === s.height ? before : { ...before, [key]: s }));

  return (
    <div className="post-preview" style={{ "--frame-w": tall ? "294px" : "320px", "--frame-ratio": frame.width / frame.height } as CSSProperties}>
      <div
        className="post-frame"
        data-testid="post-frame"
        tabIndex={many ? 0 : undefined}
        role={many ? "group" : undefined}
        aria-label={many ? `${title}: picture ${at + 1} of ${slides.length}. Use the left and right arrow keys.` : undefined}
        onKeyDown={(e) => {
          if (!many || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
          e.preventDefault();
          go(at + (e.key === "ArrowRight" ? 1 : -1));
        }}
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          const moved = touch.current === null ? 0 : e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (Math.abs(moved) > 40) go(at + (moved < 0 ? 1 : -1));
        }}
      >
        {slide ? (
          <SlideImage key={slide.key} slide={slide} alt={many ? `${title}, picture ${at + 1}` : title} onSize={known(slide.key)} />
        ) : (
          <span className="slide-wait slide-missing">No picture yet</span>
        )}
        {/* "Original" takes its shape from the first picture, whichever one shows. */}
        {slide && at > 0 && !first && (
          <span hidden>
            <SlideImage slide={slides[0]} alt="" onSize={known(slides[0].key)} />
          </span>
        )}
        {guides && (
          <span className={`post-guides${tall ? " tall" : ""}`} aria-hidden="true">
            <i /> <i /> <i /> <i /> <b />
          </span>
        )}
        {many && (
          <>
            <span className="slide-count" aria-hidden="true">
              {at + 1}/{slides.length}
            </span>
            {at > 0 && (
              <button type="button" className="slide-go before" aria-label="Previous picture" onClick={() => go(at - 1)}>
                ‹
              </button>
            )}
            {at < slides.length - 1 && (
              <button type="button" className="slide-go after" aria-label="Next picture" onClick={() => go(at + 1)}>
                ›
              </button>
            )}
          </>
        )}
      </div>
      {many && (
        <ol className="slide-strip">
          {slides.map((s, i) => (
            <li key={s.key}>
              <button type="button" aria-label={`Show picture ${i + 1}`} aria-current={i === at ? "true" : undefined} onClick={() => go(i)}>
                <SlideImage slide={s} alt="" />
                <span aria-hidden="true">{i + 1}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      <p className="post-size">
        <strong>
          {RATIOS[ratio].label} · {frame.width} x {frame.height}
        </strong>
        <label className="check">
          <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} /> Guides
        </label>
      </p>
      <div className="muted small" aria-live="polite">
        {sits && fitText(sits)}
        {sits?.small && size && (
          <p className="post-warning">
            This picture is {size.width} x {size.height}, smaller than {frame.width} x {frame.height}: it may look soft on Instagram.
          </p>
        )}
        {ratio === "original" && frame.outside && (
          <p className="post-warning">Instagram doesn&apos;t show this shape in the feed. It keeps between 4:5 and 1.91:1, so it&apos;s cropped as shown.</p>
        )}
        {ratio === "original" && many && !frame.outside && <p>Every picture is cropped to the shape of the first one.</p>}
      </div>
    </div>
  );
}
