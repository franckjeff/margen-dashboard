import { useQuery } from "@tanstack/react-query";
import type { Tables } from "../lib/database.types";
import { supabase } from "../lib/supabase";
import { keys } from "./keys";
import { allRows } from "./shared";

// The Social calendar's slots and posts.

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
      const rows = await allRows((from, to) =>
        supabase
          .from("social_slots")
          .select(
            "id, post_date, post_time, event_id, posts:social_posts(*, files(id, name, sort_order), reactions:social_reactions(user_id, user_name, reaction))",
          )
          .order("post_date", { ascending: false })
          .order("id")
          .range(from, to),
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
