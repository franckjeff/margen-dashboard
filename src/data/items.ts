import { useQuery } from "@tanstack/react-query";
import { type AddonName, type PriceList, groupLabel } from "../features/prices/pricing";
import type { Tables } from "../lib/database.types";
import { supabase, unwrap } from "../lib/supabase";
import { keys } from "./keys";

// Items, their styles and prices.

// One item in one gender, with its own code: what order lines are made of (see the styles_items_genders migration).
// Its name ("Short Sleeve · Women") and price group come from its item (catalog). image_id: this gender's front
// image (see the item_images_per_gender migration), or null when it has none.
export type Item = Tables<"items"> & {
  order_count: number;
  pieces: number;
  catalog: { id: string; name: string; style_id: string } | null;
  image_id?: string | null;
};

// An item as admins see it on the Items page: its style, its price group, and its genders with their codes and
// front images.
export type CatalogItem = Tables<"catalog_items"> & {
  genders: { id: string; gender: string; item_code: string; image_id: string | null }[];
  order_count: number;
  pieces: number;
};

export type PriceEvent = Pick<Tables<"price_events">, "id" | "kind" | "subject" | "action" | "changed_at" | "changed_by_name"> & {
  changes: Record<string, { from?: unknown; to?: unknown }>;
  author: { email: string | null } | null;
};

// An item has one front image; while one is being replaced, the newest.
const newestImage = (images: { id: string; created_at: string }[] | null | undefined) =>
  [...(images ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.id ?? null;

// Every item in every gender (code), with its item's image: for order lines and uploads.
export function useItems() {
  return useQuery({
    queryKey: keys.items,
    queryFn: async (): Promise<Item[]> => {
      const rows = unwrap(
        await supabase
          .from("items")
          .select(
            "id, item_code, name, gender, catalog_item_id, created_at, price_group_id, order_count:item_order_count, pieces:item_pieces, catalog:catalog_items(id, name, style_id), images:files(id, created_at)",
          )
          .order("name")
          .overrideTypes<(Omit<Item, "image_id"> & { images: { id: string; created_at: string }[] | null })[], { merge: false }>(),
      );
      return rows.map(({ images, ...i }) => ({ ...i, image_id: newestImage(images) }));
    },
  });
}

// The items on the Items page: each with its genders and codes, orders and image, in their styles' order.
export function useCatalog() {
  return useQuery({
    queryKey: keys.catalog,
    queryFn: async (): Promise<CatalogItem[]> => {
      const rows = unwrap(
        await supabase
          .from("catalog_items")
          .select(
            "id, name, style_id, price_group_id, position, created_at, genders:items(id, gender, item_code, images:files(id, created_at)), order_count:catalog_item_order_count, pieces:catalog_item_pieces",
          )
          .order("position")
          .order("name")
          .overrideTypes<
            (Omit<CatalogItem, "genders"> & { genders: { id: string; gender: string; item_code: string; images: { id: string; created_at: string }[] | null }[] })[],
            { merge: false }
          >(),
      );
      return rows.map((c) => ({ ...c, genders: c.genders.map(({ images, ...g }) => ({ ...g, image_id: newestImage(images) })) }));
    },
  });
}

// The price table: every style with its tiers, and the extras (see the prices migration). Admins and clubs can read
// it; for anyone else it's empty.
export function usePrices() {
  return useQuery({
    queryKey: keys.prices,
    queryFn: async (): Promise<PriceList> => {
      const [styles, styleTiers, groups, tiers, extras, addons, items] = await Promise.all([
        supabase.from("styles").select("id, name, position, min_quantity, sizes").order("position").order("name").then(unwrap),
        supabase.from("style_tiers").select("id, style_id, min_quantity").order("min_quantity").then(unwrap),
        supabase.from("price_groups").select("id, name, min_quantity, position, style_id, number").order("position").then(unwrap),
        supabase.from("price_tiers").select("id, price_group_id, min_quantity, unit_price, unit_price_hkd, style_tier_id").order("min_quantity").then(unwrap),
        supabase.from("price_extras").select("code, label, unit_price, unit_price_hkd, per_order").order("unit_price").then(unwrap),
        supabase.from("style_addons").select("id, style_id, label, unit_price, unit_price_hkd, charge, position").order("position").order("created_at").then(unwrap),
        supabase.from("catalog_items").select("id, name, style_id, price_group_id, position").order("position").then(unwrap),
      ]);
      return {
        styles,
        styleTiers,
        groups: groups.map((g) => ({ ...g, label: groupLabel(g, styles, items) })),
        tiers,
        extras: extras as PriceList["extras"],
        addons: addons as PriceList["addons"],
        items,
      };
    },
  });
}

// Every style's add-ons by name, without prices, in the Prices page's order: everyone signed in reads them, so
// factories see which add-ons an order has (see the style_addons migration).
export function useAddonNames() {
  return useQuery({
    queryKey: keys.addonNames,
    queryFn: async (): Promise<AddonName[]> => unwrap(await supabase.rpc("addon_names")) as AddonName[],
  });
}

// The latest changes to the prices, styles, extras and items' styles, newest first, with who made them. Admins only.
export const PRICE_HISTORY_LIMIT = 500;

export function usePriceHistory() {
  return useQuery({
    queryKey: keys.priceHistory,
    queryFn: async (): Promise<PriceEvent[]> =>
      unwrap(
        await supabase
          .from("price_events")
          .select("id, kind, subject, action, changes, changed_at, changed_by_name, author:profiles(email)")
          .order("changed_at", { ascending: false })
          .limit(PRICE_HISTORY_LIMIT),
      ) as unknown as PriceEvent[],
  });
}
