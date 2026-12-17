// A personal Dashboard: the order of its sections, which are hidden, and which take half the width. Each user's
// layout is saved on their profile (profiles.dashboard_layout); none saved means the usual one.

// half: the section's usual width is half the Dashboard.
export type Section = { id: string; label: string; half?: boolean };
// tiles: for a section made of small tiles (Counts), their order; a removed tile is saved as "!<id>".
export type Block = { id: string; hidden: boolean; half: boolean; tiles?: string[] };

const flag = (b: Record<string, unknown>, key: string) => (typeof b[key] === "boolean" ? (b[key] as boolean) : undefined);
const isSaved = (b: unknown): b is Record<string, unknown> & { id: string } =>
  typeof b === "object" && b !== null && typeof (b as { id?: unknown }).id === "string";

const usualBlock = (s: Section): Block => ({ id: s.id, hidden: false, half: Boolean(s.half) });

// The layout to draw: the saved one, keeping only the sections this user has (a section that's gone, such as the
// old Counts, is dropped). Sections it doesn't mention yet
// (new ones, or a layout saved under another role) go where they usually are: after the section that usually
// comes before them.
export function arrange(saved: unknown, sections: Section[]): Block[] {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const blocks: Block[] = [];
  for (const b of Array.isArray(saved) ? saved : []) {
    if (!isSaved(b) || !byId.has(b.id) || blocks.some((x) => x.id === b.id)) continue;
    const s = byId.get(b.id)!;
    const tiles = Array.isArray(b.tiles) && b.tiles.every((t) => typeof t === "string") ? (b.tiles as string[]) : undefined;
    blocks.push({ id: b.id, hidden: flag(b, "hidden") ?? false, half: flag(b, "half") ?? Boolean(s.half), ...(tiles ? { tiles } : {}) });
  }
  sections.forEach((s, i) => {
    if (blocks.some((b) => b.id === s.id)) return;
    const before = sections.slice(0, i).map((p) => p.id);
    const at = blocks.reduce((last, b, j) => (before.includes(b.id) ? j + 1 : last), 0);
    blocks.splice(at, 0, usualBlock(s));
  });
  return blocks;
}

// Moves a section to where another one is (dragging), or one place either way (the arrows).
export function moveTo(blocks: Block[], id: string, overId: string): Block[] {
  const from = blocks.findIndex((b) => b.id === id);
  const to = blocks.findIndex((b) => b.id === overId);
  if (from < 0 || to < 0 || from === to) return blocks;
  const next = blocks.filter((_, i) => i !== from);
  next.splice(to, 0, blocks[from]);
  return next;
}
export function moveBy(blocks: Block[], id: string, by: -1 | 1): Block[] {
  const at = blocks.findIndex((b) => b.id === id);
  const other = blocks[at + by];
  return at < 0 || other === undefined ? blocks : moveTo(blocks, id, other.id);
}

export const change = (blocks: Block[], id: string, setting: "hidden" | "half", on: boolean): Block[] =>
  blocks.map((b) => (b.id === id ? { ...b, [setting]: on } : b));

// A section's tiles in this user's order, each shown or removed. Tiles the saved order doesn't mention (new ones)
// go after the tile that usually comes before them; tiles the user no longer has are dropped.
export type Tile = { id: string; removed: boolean };
export function arrangeTiles(saved: string[] | undefined, all: string[]): Tile[] {
  const tiles: Tile[] = [];
  for (const t of saved ?? []) {
    const id = t.startsWith("!") ? t.slice(1) : t;
    if (all.includes(id) && !tiles.some((x) => x.id === id)) tiles.push({ id, removed: t.startsWith("!") });
  }
  all.forEach((id, i) => {
    if (tiles.some((t) => t.id === id)) return;
    const before = all.slice(0, i);
    const at = tiles.reduce((last, t, j) => (before.includes(t.id) ? j + 1 : last), 0);
    tiles.splice(at, 0, { id, removed: false });
  });
  return tiles;
}
export const savedTiles = (tiles: Tile[]) => tiles.map((t) => (t.removed ? `!${t.id}` : t.id));

// Sets a section's tiles; the usual ones (all shown, in the usual order) are saved as none.
export function setTiles(blocks: Block[], id: string, tiles: Tile[], all: string[]): Block[] {
  const usual = tiles.length === all.length && tiles.every((t, i) => t.id === all[i] && !t.removed);
  return blocks.map((b) => {
    if (b.id !== id) return b;
    const { tiles: _old, ...rest } = b;
    void _old;
    return usual ? rest : { ...rest, tiles: savedTiles(tiles) };
  });
}

// Moves a tile to where another one is, or one place either way.
export function moveTile(tiles: Tile[], id: string, overId: string): Tile[] {
  const from = tiles.findIndex((t) => t.id === id);
  const to = tiles.findIndex((t) => t.id === overId);
  if (from < 0 || to < 0 || from === to) return tiles;
  const next = tiles.filter((_, i) => i !== from);
  next.splice(to, 0, tiles[from]);
  return next;
}

// True when it's the usual layout, so nothing needs saving.
export const isUsual = (blocks: Block[], sections: Section[]) =>
  blocks.length === sections.length &&
  blocks.every((b, i) => b.id === sections[i].id && !b.hidden && b.half === Boolean(sections[i].half) && !b.tiles);
