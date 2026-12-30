import { useQuery, useQueryClient } from "@tanstack/react-query";
import { keys, type Order } from "../../data/queries";
import { type PartKey, call, filesKey } from "./orderFileUpload";

export type OrderFile = {
  id: string;
  name: string;
  folder: string;
  size: number;
  modified_at: string | null;
  modified_by: string | null;
  web_url: string | null;
};
export type Part = { key: PartKey; title: string; can_add: boolean; can_delete: boolean; files: OrderFile[] };
// For an order with no folder: suggested_path is a client folder named after its organization, close_paths those with a close name.
export type Listing = { set_up: boolean; path: string | null; suggested_path?: string | null; close_paths?: string[]; web_url?: string | null; parts: Part[]; recorded?: boolean };

// The order's files in OneDrive. Reading them records those put there by hand (recorded), which can then be approved.
export function useOrderFiles(order: Order) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: filesKey(order.id),
    queryFn: async () => {
      const listing = await call<Listing>({ action: "list", order_id: order.id });
      if (listing.recorded) await queryClient.invalidateQueries({ queryKey: keys.orderHistory(order.id) });
      return listing;
    },
  });
}
