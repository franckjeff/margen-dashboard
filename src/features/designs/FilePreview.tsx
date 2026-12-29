import { useState } from "react";

// A file's small picture, or its type ("AI") when it has none: OneDrive can offer one it then can't draw.
export function FilePreview({ name, src, className }: { name: string; src: string | null; className: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) return <span className={`${className} none`}>{name.split(".").pop()?.slice(0, 4).toUpperCase()}</span>;
  return <img className={className} src={src} alt="" loading="lazy" onError={() => setBroken(src)} />;
}
