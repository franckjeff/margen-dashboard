import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { keys } from "../../data/queries";
import { DbError, messageOf, supabase } from "../../lib/supabase";
import { OrderEntryForm } from "./OrderEntryForm";
import type { EntryItem } from "./orderTemplate";

// The order form (#/order), the one place orders start. Clubs send an order request with items, sizes and quantities
// ("Submit an order"), which admins turn into an order on the Order requests page. Admins create the order itself
// ("New order"): with its Margen order ID and organization, and its items now or later, in one step. From an
// organization's page (#/order?organization=<id>) that organization is already chosen. People without an account ask
// for a quote instead (#/quote), which becomes a lead.
export function OrderEntryPage() {
  const items = useQuery({
    queryKey: keys.orderEntryItems,
    queryFn: async (): Promise<EntryItem[]> => {
      const { data, error } = await supabase.rpc("order_entry_items");
      if (error) throw new DbError(error);
      return data;
    },
  });
  const [sentTo, setSentTo] = useState<{ organization: string; email: string } | null>(null);

  return (
    <div className="order-entry">
      <div>
        {sentTo ? (
          <section className="card section public-done">
            <h1>Thank you</h1>
            <p>
              We've received the order request from <strong>{sentTo.organization}</strong>. We'll be in touch at{" "}
              <strong>{sentTo.email}</strong> to confirm it.
            </p>
            <button type="button" className="primary" onClick={() => setSentTo(null)}>
              Send another order
            </button>
          </section>
        ) : items.isPending ? (
          <p className="empty">Loading…</p>
        ) : items.isError ? (
          <p className="notice error">The order form couldn't load: {messageOf(items.error)}. Please refresh the page.</p>
        ) : (
          <OrderEntryForm items={items.data} onSent={setSentTo} />
        )}
      </div>
    </div>
  );
}
