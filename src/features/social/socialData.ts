import { useQuery } from "@tanstack/react-query";
import { useSignedIn } from "../../auth/AuthProvider";
import { useDbAction } from "../../data/mutations";
import { keys, useProfile } from "../../data/queries";
import type { Json, Tables } from "../../lib/database.types";
import { copySocialPictures } from "../../lib/pictures";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { readViewAs } from "../../lib/viewAs";

export type SocialFile = Pick<Tables<"files">, "id" | "name" | "sort_order">;
export type Reaction = Pick<Tables<"social_reactions">, "user_id" | "user_name" | "reaction">;
export type SocialPost = Tables<"social_posts"> & { files: SocialFile[]; reactions: Reaction[]; slot: SocialSlot };
export type SocialSlot = Pick<Tables<"social_slots">, "id" | "post_date" | "post_time" | "event_id"> & { posts: SocialPost[] };

// Every slot with its options, in date and time order; slots with no time come first in their day.
export function useSocialSlots() {
  return useQuery({
    queryKey: keys.social,
    // A post holds its slot, which holds its posts: comparing old and new data in depth would never end.
    structuralSharing: false,
    queryFn: async (): Promise<SocialSlot[]> => {
      const rows = unwrap(
        await supabase
          .from("social_slots")
          .select(
            "id, post_date, post_time, event_id, posts:social_posts(*, files(id, name, sort_order), reactions:social_reactions(user_id, user_name, reaction))",
          )
          // Newest first, so that the oldest are the ones left out if there are ever more than one request brings.
          .order("post_date", { ascending: false }),
      );
      return rows
        .map(({ posts, ...rest }) => {
          const slot: SocialSlot = { ...rest, posts: [] };
          slot.posts = posts
            .map((p) => ({ ...p, slot, files: [...p.files].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)) }))
            .sort((a, b) => a.option.localeCompare(b.option));
          return slot;
        })
        .filter((s) => s.posts.length)
        .sort((a, b) => a.post_date.localeCompare(b.post_date) || (a.post_time ?? "").localeCompare(b.post_time ?? "") || a.id.localeCompare(b.id));
    },
  });
}

// What this user may do. The database decides; this only hides buttons that would be refused.
export function useSocialAccess() {
  const { role, userId } = useSignedIn();
  const automation = useProfile(userId).data?.automation ?? true;
  const canEdit = !readViewAs();
  return { canEdit, canDecide: canEdit && role === "admin" && !automation, userId };
}

// The fields of a post's form, as save_social_post takes them.
export type PostDetails = {
  post_date: string;
  post_time: string;
  event_id: string;
  type: string;
  category: string;
  title: string;
  caption: string;
  hashtags: string;
  mentions: string;
  product_name: string;
  product_link: string;
  internal_notes: string;
  ratio: string;
};
export const detailsOf = (p: SocialPost): PostDetails => ({
  post_date: p.slot.post_date,
  post_time: p.slot.post_time?.slice(0, 5) ?? "",
  event_id: p.slot.event_id ?? "",
  type: p.type,
  category: p.category,
  title: p.title,
  caption: p.caption ?? "",
  hashtags: p.hashtags ?? "",
  mentions: p.mentions ?? "",
  product_name: p.product_name ?? "",
  product_link: p.product_link ?? "",
  internal_notes: p.internal_notes ?? "",
  ratio: p.ratio,
});

export async function saveSocialPost(details: PostDetails, to: { post?: SocialPost; slotId?: string } = {}) {
  return unwrap(
    await supabase.rpc("save_social_post", {
      details: details as unknown as Json,
      ...(to.post ? { post_id: to.post.id, expected_version: to.post.version } : {}),
      ...(to.slotId ? { slot_id: to.slotId } : {}),
    }),
  );
}

const TABLES = ["social_posts", "notes"] as const;

export type StatusMove = { post: SocialPost; status: string; note?: string; link?: string };
export function useSocialActions() {
  const move = useDbAction({
    tables: [...TABLES],
    run: async ({ post, status, note, link }: StatusMove) =>
      unwrap(
        await supabase.rpc("set_social_status", {
          post_id: post.id,
          new_status: status,
          expected_version: post.version,
          ...(note ? { note } : {}),
          ...(link ? { link } : {}),
        }),
      ),
    success: ({ post, status }) =>
      ({
        pending: `Submitted "${post.title}" for approval.`,
        approved: `Approved "${post.title}".`,
        changes_requested: `Asked for changes to "${post.title}".`,
        scheduled: `Marked "${post.title}" as scheduled.`,
        posted: `Marked "${post.title}" as posted.`,
        draft: `"${post.title}" is a draft again.`,
      })[status],
    failure: ({ post }) => `Couldn't change "${post.title}"`,
  });
  const choose = useDbAction({
    tables: [...TABLES],
    run: async (winners: SocialPost[]) =>
      unwrap(
        await supabase.rpc("choose_social_posts", {
          slot_id: winners[0].slot_id,
          winners: winners.map((w) => w.id),
          versions: winners.map((w) => w.version),
        }),
      ),
    success: (winners) => `Chose option ${winners.map((w) => w.option).join(" and ")}.`,
    failure: () => "Couldn't choose the winner",
  });
  const react = useDbAction({
    tables: ["social_reactions"],
    run: async ({ post, reaction }: { post: SocialPost; reaction: string | null }) =>
      unwrap(await supabase.rpc("react_to_social_post", { post_id: post.id, ...(reaction ? { reaction } : {}) })),
    failure: () => "Couldn't save your reaction",
  });
  const remove = useDbAction({
    tables: [...TABLES],
    run: async (post: SocialPost) => unwrap(await supabase.rpc("delete_social_post", { post_id: post.id })),
    success: (post) => `Deleted "${post.title}".`,
    failure: (post) => `Couldn't delete "${post.title}"`,
  });
  // A copy with its pictures: another option for the same slot, or a post of its own.
  const copy = useDbAction({
    tables: [...TABLES],
    run: async ({ post, asOption }: { post: SocialPost; asOption: boolean }) => {
      const id = await saveSocialPost({ ...detailsOf(post), title: asOption ? post.title : `${post.title.slice(0, 190)} (copy)` }, asOption ? { slotId: post.slot_id } : {});
      // The copy is there even if a picture didn't make it: it opens all the same, saying so.
      const problem = post.files.length
        ? await copySocialPictures(post.id, id).then(
            () => null,
            (error: unknown) => messageOf(error),
          )
        : null;
      return { id, problem };
    },
    failure: ({ post }) => `Couldn't copy "${post.title}"`,
  });
  return { move, choose, react, remove, copy, busy: [move, choose, remove, copy].some((m) => m.isPending) };
}
