import { type DragEvent, useState } from "react";

// Dragging files over an element: whether they're over it, and what it does with them.
export function useDrop(enabled: boolean, onFiles: (files: File[]) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    handlers: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        // Always caught, so a file dropped where it can't go doesn't open in place of the app.
        e.preventDefault();
        e.stopPropagation();
        if (enabled) setOver(true);
        else e.dataTransfer.dropEffect = "none";
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        const files = [...e.dataTransfer.files];
        if (enabled && files.length) onFiles(files);
      },
    },
  };
}
