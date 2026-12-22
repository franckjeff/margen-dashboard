// What the Social calendar knows about Instagram and posts, apart from the screens. Limits and ratios are Meta's own
// (developers.facebook.com, Instagram publishing), and the database checks the ones that matter again
// (see the social_calendar migration).

export const POST_TYPES: Record<string, string> = { post: "Post", carousel: "Carousel", reel: "Reel", story: "Story" };
export const CATEGORIES: Record<string, string> = {
  product: "Product",
  athlete: "Athlete",
  story: "Story",
  team: "Team",
  event: "Event",
  community: "Community",
  eco: "Eco",
};
export const POST_STATUSES: Record<string, string> = {
  draft: "Draft",
  pending: "Pending approval",
  changes_requested: "Changes requested",
  approved: "Approved",
  scheduled: "Scheduled",
  posted: "Posted",
  not_selected: "Not selected",
};

export type Ratio = { label: string; width: number; height: number };
// "original" has no size of its own: it's the picture's (see frameOf).
export const RATIOS: Record<string, Ratio> = {
  "4:5": { label: "4:5", width: 1080, height: 1350 },
  "1:1": { label: "1:1", width: 1080, height: 1080 },
  "1.91:1": { label: "1.91:1", width: 1080, height: 566 },
  "9:16": { label: "9:16", width: 1080, height: 1920 },
  original: { label: "Original", width: 0, height: 0 },
};
// Reels and Stories are always the full phone screen; Instagram's feed doesn't take one that tall.
export const ratiosFor = (type: string) => (type === "reel" || type === "story" ? ["9:16"] : ["4:5", "1:1", "1.91:1", "original"]);

export const MAX_PICTURES = 20;
export const MAX_OPTIONS = 5;
export const TEXT_LIMIT = 2200;
export const TEXT_WARNING = 2000;
export const HASHTAG_LIMIT = 30;
export const TAG_LIMIT = 20;

type Size = { width: number; height: number };

// The feed shows nothing taller than 4:5 or wider than 1.91:1.
const TALLEST = 4 / 5;
const WIDEST = 1080 / 566;

// The frame a post is shown in, and the size it's posted at. first: the first picture's own size, which "Original"
// follows as far as Instagram does (outside says it doesn't), and every slide of a carousel with it.
export function frameOf(ratio: string, first?: Size | null): Size & { outside: boolean } {
  if (ratio !== "original") return { width: RATIOS[ratio].width, height: RATIOS[ratio].height, outside: false };
  if (!first) return { width: 1080, height: 1350, outside: false };
  const own = first.width / first.height;
  const kept = Math.min(WIDEST, Math.max(TALLEST, own));
  // A hair over is rounding, not another shape.
  return { width: 1080, height: Math.round(1080 / kept), outside: Math.abs(kept - own) > 0.005 };
}

// How a picture sits in a frame it fills from the centre: how much is cut, off which sides, and whether what's left has
// fewer pixels than the size it's posted at.
export function fit(picture: Size, frame: Size) {
  const own = picture.width / picture.height;
  const wanted = frame.width / frame.height;
  const cut = own > wanted ? 1 - wanted / own : 1 - own / wanted;
  const left = own > wanted ? picture.height * wanted : picture.width;
  return {
    trim: Math.round(cut * 100),
    from: own > wanted ? ("sides" as const) : ("top and bottom" as const),
    small: Math.round(left) < frame.width,
  };
}
export const fitText = (f: ReturnType<typeof fit>) => (f.trim >= 1 ? `Trims ${f.trim}% from the ${f.from}` : "No crop needed");

// ---------- text ----------

type Text = { caption?: string | null; hashtags?: string | null; mentions?: string | null };
// The caption, hashtags and tags as they're pasted into Instagram, which counts them together.
export const pastedText = (p: Text) =>
  [p.caption, p.hashtags, p.mentions]
    .map((t) => t?.trim())
    .filter(Boolean)
    .join("\n\n");
export function textCounts(p: Text) {
  const text = pastedText(p);
  return {
    // As the database counts: an emoji is one character.
    characters: [...text].length,
    hashtags: text.match(/#[^\s#@]/g)?.length ?? 0,
    tags: text.match(/@[A-Za-z0-9_.]/g)?.length ?? 0,
  };
}
export function textProblem(p: Text): string | null {
  const n = textCounts(p);
  if (n.characters > TEXT_LIMIT) return `${n.characters - TEXT_LIMIT} characters too many: Instagram allows 2,200 with the hashtags and tags.`;
  if (n.hashtags > HASHTAG_LIMIT) return `${n.hashtags} hashtags: Instagram allows ${HASHTAG_LIMIT}.`;
  if (n.tags > TAG_LIMIT) return `${n.tags} accounts tagged: Instagram allows ${TAG_LIMIT}.`;
  return null;
}

// Outlines to start a caption from.
export const STARTERS: Record<string, string> = {
  Product: "[The benefit, in one line]\n\n[Feature 1]\n[Feature 2]\n[Feature 3]\n\n[Proof: who wears it, a result or a quote]\n\nShop: [link]",
  Athlete: "[Their story, in one line]\n\nNext race: [event and date]\n\nWearing: [jersey or item]",
  "Team or event": "[The result]\n\n[Conditions on the day]\n\n[What this jersey means to the team]",
  Community: "[The moment, in one line]\n\n[Who was there, and where]\n\nCome and join us: [when and where]",
};

// ---------- days, in Hong Kong ----------

// Today in Hong Kong, wherever the user is. Posts' own dates are Hong Kong days already.
export const hongKongToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hong_Kong", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
export function inDays(day: string, today: string) {
  const n = daysBetween(today, day);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}
export const weekdayDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" });
export const timeOf = (time: string | null) => time?.slice(0, 5) ?? "";
export const monthLater = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  const at = y * 12 + m - 1 + n;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
};

// ---------- what a post can do next ----------

type Ready = { type: string; files: unknown[] };
// As private.social_not_ready in the database.
export function notReady(p: Ready): string | null {
  if (p.type === "reel") return "A Reel needs a video, and videos can't be added yet.";
  if (!p.files.length) return "Add a picture first.";
  if ((p.type === "post" || p.type === "story") && p.files.length > 1) return "This type of post has one picture: remove the others, or make it a Carousel.";
  if (p.type === "carousel" && p.files.length < 2) return "A Carousel needs at least 2 pictures.";
  return null;
}

// Options that still wait for a decision: with one of these beside it, a post is chosen rather than just approved.
export const undecided = (status: string) => ["draft", "pending", "changes_requested"].includes(status);

// The option that stands for its slot: the furthest along, or else A.
const RANK = ["posted", "scheduled", "approved", "pending", "changes_requested", "draft", "not_selected"];
export const leading = <P extends { status: string }>(posts: P[]): P => [...posts].sort((a, b) => RANK.indexOf(a.status) - RANK.indexOf(b.status))[0];
