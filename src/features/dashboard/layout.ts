// A personal Dashboard: the order of its sections, which are hidden, and which take half the width. Each user's
// layout is saved on their profile (profiles.dashboard_layout); none saved means the usual one. A section made of
// blocks (Counts) also keeps which blocks it shows, in order.

// half: the section's usual width is half the Dashboard. tiles: the blocks it usually shows, out of tileChoices.
export type Section = { id: string; label: string; half?: boolean; tiles?: string[]; tileChoices?: string[] };
export type Block = { id: string; hidden: boolean; half: boolean; tiles?: string[] };

const flag = (b: Record<string, unknown>, key: string) => (typeof b[key] === "boolean" ? (b[key] as boolean) : undefined);
const isSaved = (b: unknown): b is Record<string, unknown> & { id: string } =>
  typeof b === "object" && b !== null && typeof (b as { id?: unknown }).id === "string";

// The section's blocks: the saved ones it still offers, without repeats; the usual ones if none were saved.
function tilesOf(saved: unknown, section: Section) {
  if (!section.tiles) return {};
  if (!Array.isArray(saved)) return { tiles: section.tiles };
  const choices = section.tileChoices ?? section.tiles;
  return { tiles: saved.filter((t, i): t is string => typeof t === "string" && choices.includes(t) && saved.indexOf(t) === i) };
}

const usualBlock = (s: Section): Block => ({ id: s.id, hidden: false, half: Boolean(s.half), ...tilesOf(undefined, s) });

// The layout to draw: the saved one, keeping only the sections this user has. Sections it doesn't mention yet
// (new ones, or a layout saved under another role) go where they usually are: after the section that usually
// comes before them.
export function arrange(saved: unknown, sections: Section[]): Block[] {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const blocks: Block[] = [];
  for (const b of Array.isArray(saved) ? saved : []) {
    if (!isSaved(b) || !byId.has(b.id) || blocks.some((x) => x.id === b.id)) continue;
    const s = byId.get(b.id)!;
    blocks.push({ id: b.id, hidden: flag(b, "hidden") ?? false, half: flag(b, "half") ?? Boolean(s.half), ...tilesOf(b.tiles, s) });
  }
  sections.forEach((s, i) => {
    if (blocks.some((b) => b.id === s.id)) return;
    const before = sections.slice(0, i).map((p) => p.id);
    const at = blocks.reduce((last, b, j) => (before.includes(b.id) ? j + 1 : last), 0);
    blocks.splice(at, 0, usualBlock(s));
  });
  return blocks;
}

// Moves an item of a list to where another one is (dragging), or one place either way (the arrows).
export function reorder<T>(list: T[], key: (item: T) => string, id: string, overId: string): T[] {
  const from = list.findIndex((x) => key(x) === id);
  const to = list.findIndex((x) => key(x) === overId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = list.filter((_, i) => i !== from);
  next.splice(to, 0, list[from]);
  return next;
}
export function step<T>(list: T[], key: (item: T) => string, id: string, by: -1 | 1): T[] {
  const other = list[list.findIndex((x) => key(x) === id) + by];
  return other === undefined || list.findIndex((x) => key(x) === id) < 0 ? list : reorder(list, key, id, key(other));
}

const blockId = (b: Block) => b.id;
export const moveTo = (blocks: Block[], id: string, overId: string) => reorder(blocks, blockId, id, overId);
export const moveBy = (blocks: Block[], id: string, by: -1 | 1) => step(blocks, blockId, id, by);

export const change = (blocks: Block[], id: string, setting: "hidden" | "half", on: boolean): Block[] =>
  blocks.map((b) => (b.id === id ? { ...b, [setting]: on } : b));

// The blocks of a section made of blocks: moved, added at the end, or removed.
export const setTiles = (blocks: Block[], id: string, edit: (tiles: string[]) => string[]): Block[] =>
  blocks.map((b) => (b.id === id && b.tiles ? { ...b, tiles: edit(b.tiles) } : b));

const same = (a: string[] | undefined, b: string[] | undefined) => (a ?? []).join(" ") === (b ?? []).join(" ");

// True when it's the usual layout, so nothing needs saving.
export const isUsual = (blocks: Block[], sections: Section[]) =>
  blocks.length === sections.length &&
  blocks.every((b, i) => b.id === sections[i].id && !b.hidden && b.half === Boolean(sections[i].half) && same(b.tiles, sections[i].tiles));
