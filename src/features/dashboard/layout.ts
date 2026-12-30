// A personal Dashboard: the order of its sections, which are hidden, and which are in the right column. Each user's
// layout is saved on their profile (profiles.dashboard_layout); none saved means the usual one.

// half: the section's usual place is the narrow column on the right.
export type Section = { id: string; label: string; half?: boolean };
export type Block = { id: string; hidden: boolean; half: boolean };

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
  // One saved before the Dashboard's new design (it always had Welcome back): everyone starts from the new one.
  const old = Array.isArray(saved) && saved.some((b) => isSaved(b) && b.id === "welcome");
  for (const b of Array.isArray(saved) && !old ? saved : []) {
    if (!isSaved(b) || !byId.has(b.id) || blocks.some((x) => x.id === b.id)) continue;
    const s = byId.get(b.id)!;
    blocks.push({ id: b.id, hidden: flag(b, "hidden") ?? false, half: flag(b, "half") ?? Boolean(s.half) });
  }
  sections.forEach((s, i) => {
    if (blocks.some((b) => b.id === s.id)) return;
    const before = sections.slice(0, i).map((p) => p.id);
    const at = blocks.reduce((last, b, j) => (before.includes(b.id) ? j + 1 : last), 0);
    blocks.splice(at, 0, usualBlock(s));
  });
  return blocks;
}

// Moves a section to where another one is.
export function moveTo(blocks: Block[], id: string, overId: string): Block[] {
  const from = blocks.findIndex((b) => b.id === id);
  const to = blocks.findIndex((b) => b.id === overId);
  if (from < 0 || to < 0 || from === to) return blocks;
  const next = blocks.filter((_, i) => i !== from);
  next.splice(to, 0, blocks[from]);
  return next;
}

// The same while dragging: it also takes the column of the section it's dragged onto.
export const dragTo = (blocks: Block[], id: string, overId: string): Block[] =>
  change(moveTo(blocks, id, overId), id, "half", Boolean(blocks.find((b) => b.id === overId)?.half));

export const change = (blocks: Block[], id: string, setting: "hidden" | "half", on: boolean): Block[] =>
  blocks.map((b) => (b.id === id ? { ...b, [setting]: on } : b));

// True when it's the usual layout, so nothing needs saving.
export const isUsual = (blocks: Block[], sections: Section[]) =>
  blocks.length === sections.length &&
  blocks.every((b, i) => b.id === sections[i].id && !b.hidden && b.half === Boolean(sections[i].half));
