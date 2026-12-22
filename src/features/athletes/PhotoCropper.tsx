import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Dialog } from "../../components/Dialog";
import { MAX_ZOOM, PHOTO_SIDE, cropSide, drawCrop, moveCrop, startCrop, turnCrop, zoomCrop, type Crop, type Photo } from "../../lib/photoCrop";

// How much of the photo shows around the frame, on each side, as a part of the whole. The frame's CSS uses the same.
const MARGIN = 1 / 12;

function CropCanvas({ photo, crop, side, margin = 0, className }: { photo: Photo; crop: Crop; side: number; margin?: number; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawCrop(ref.current, photo, crop, margin);
  }, [photo, crop, margin]);
  return <canvas ref={ref} width={side} height={side} className={className} aria-hidden="true" />;
}

// The window to fit a photo to the square: drag, zoom and turn it behind a fixed frame.
export function PhotoCropper({ photo, busy, onSave, onCancel }: { photo: Photo; busy: boolean; onSave: (crop: Crop) => void; onCancel: () => void }) {
  const [crop, setCrop] = useState(() => startCrop(photo));
  const stage = useRef<HTMLDivElement>(null);
  // The fingers (or the mouse) on the photo, by pointer.
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  // The wheel zooms instead of scrolling the window, which React's own wheel handler can't prevent.
  useEffect(() => {
    const element = stage.current;
    if (!element || busy) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setCrop((c) => zoomCrop(photo, c, c.zoom * Math.exp(-Math.min(Math.max(e.deltaY, -60), 60) / 600)));
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [photo, busy]);

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const before = pointers.current.get(e.pointerId);
    if (!before || busy) return;
    const now = { x: e.clientX, y: e.clientY };
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    pointers.current.set(e.pointerId, now);
    const frame = e.currentTarget.getBoundingClientRect().width * (1 - 2 * MARGIN) || 1;
    // With two fingers each moves the photo by half, and spreading them zooms.
    const share = other ? 0.5 : 1;
    const distance = (p: { x: number; y: number }) => Math.hypot(p.x - other!.x, p.y - other!.y);
    const spread = other && distance(before) > 0 ? distance(now) / distance(before) : 1;
    setCrop((c) => {
      const perPixel = cropSide(photo, c) / frame;
      return zoomCrop(photo, moveCrop(photo, c, (before.x - now.x) * perPixel * share, (before.y - now.y) * perPixel * share), c.zoom * spread);
    });
  };
  const lift = (e: PointerEvent) => pointers.current.delete(e.pointerId);

  const keys = (e: KeyboardEvent) => {
    if (busy || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step) {
      // The arrow moves the photo that way, so the frame goes the other.
      setCrop((c) => moveCrop(photo, c, -step[0] * cropSide(photo, c) * 0.03, -step[1] * cropSide(photo, c) * 0.03));
    } else if (e.key === "+" || e.key === "=") setCrop((c) => zoomCrop(photo, c, c.zoom * 1.1));
    else if (e.key === "-" || e.key === "_") setCrop((c) => zoomCrop(photo, c, c.zoom / 1.1));
    else return;
    e.preventDefault();
  };

  const percent = Math.round(crop.zoom * 100);
  return (
    <Dialog title="Fit your photo" onClose={() => !busy && onCancel()}>
      <p className="muted" id="photo-crop-help">
        Drag the photo and zoom until the square shows what you want.<span className="photo-keys"> On the keyboard, use the arrow keys, + and -.</span>
      </p>
      <div className="photo-crop">
        <div
          ref={stage}
          className="photo-stage"
          role="application"
          tabIndex={0}
          data-autofocus
          aria-label="Photo position"
          aria-describedby="photo-crop-help"
          onKeyDown={keys}
          onPointerDown={(e) => {
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={move}
          onPointerUp={lift}
          onPointerCancel={lift}
        >
          <CropCanvas photo={photo} crop={crop} side={720} margin={MARGIN} className="photo-stage-canvas" />
          <span className="photo-frame" />
        </div>
        <div className="photo-previews" aria-hidden="true">
          <span className="muted small">On the page</span>
          <CropCanvas photo={photo} crop={crop} side={320} className="photo-preview-page" />
          <span className="muted small">In lists</span>
          <CropCanvas photo={photo} crop={crop} side={80} className="photo-preview-small" />
        </div>
      </div>
      <div className="photo-tools">
        <label className="photo-zoom">
          Zoom
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={crop.zoom}
            disabled={busy}
            aria-valuetext={`${percent}%`}
            onChange={(e) => {
              const zoom = Number(e.target.value);
              setCrop((c) => zoomCrop(photo, c, zoom));
            }}
          />
        </label>
        <button type="button" className="small" disabled={busy} onClick={() => setCrop((c) => turnCrop(photo, c))}>
          Rotate
        </button>
        <button type="button" className="small" disabled={busy} onClick={() => setCrop(startCrop(photo))}>
          Start again
        </button>
      </div>
      {/* Always as tall as the warning, so the buttons don't move when it comes and goes. */}
      <div role="status" className="photo-note">
        {cropSide(photo, crop) < PHOTO_SIDE && (
          <p className="photo-warning">This part of the photo is small, so it may look blurry. {crop.zoom > 1 ? "Zoom out, or choose a larger photo." : "A larger photo would be sharper."}</p>
        )}
      </div>
      <div className="form-actions">
        <button type="button" className="primary" disabled={busy} onClick={() => onSave(crop)}>
          {busy ? "Saving…" : "Save photo"}
        </button>
        <button type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
