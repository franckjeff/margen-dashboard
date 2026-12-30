import { useQuery } from "@tanstack/react-query";
import type { Tables } from "../lib/database.types";
import { supabase, unwrap } from "../lib/supabase";
import { keys } from "./keys";

// Design files: the OneDrive folders approved for each Designer, and the versions of a design sent for review.
// What's in the folders comes from the design-files edge function (features/designs/designApi.ts).

export type DesignLocation = Tables<"design_locations">;

// Admins get every one, with those removed since; Marketing those in use; a Designer their own.
export function useDesignLocations(enabled = true) {
  return useQuery({
    queryKey: keys.designLocations,
    enabled,
    queryFn: async (): Promise<DesignLocation[]> => unwrap(await supabase.from("design_locations").select("*").order("path")),
  });
}

export type DesignReview = Omit<Tables<"design_reviews">, "files"> & { files: { id: string; name: string; size: number }[]; pictures?: { id: string; name: string }[] };

export type DesignSend = Omit<Tables<"design_sends">, "files"> & { files: { id: string; name: string }[] };

// Which orders a task's approved versions went to, or that they aren't for one. Only admins can read it.
export function useDesignSends(taskId: string, enabled = true) {
  return useQuery({
    queryKey: keys.designSends(taskId),
    enabled,
    queryFn: async () => unwrap(await supabase.from("design_sends").select("*").eq("task_id", taskId).order("sent_at", { ascending: false })) as unknown as DesignSend[],
  });
}

// A design task's reviews, newest first.
export function useDesignReviews(taskId: string) {
  return useQuery({
    queryKey: keys.designReviews(taskId),
    queryFn: async () => unwrap(await supabase.from("design_reviews").select("*, pictures:files(id, name)").eq("task_id", taskId).order("sent_at", { ascending: false })) as unknown as DesignReview[],
  });
}

// The version waiting for a review on each design task that has one, by task.
export function useVersionsInReview(enabled: boolean) {
  return useQuery({
    queryKey: keys.versionsInReview,
    enabled,
    queryFn: async () => new Map(unwrap(await supabase.from("design_reviews").select("task_id, version_name").eq("status", "in_review")).map((r) => [r.task_id, r.version_name])),
  });
}
