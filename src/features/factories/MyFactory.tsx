import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { FormButtons, Optional } from "../../components/ui";
import { invalidate } from "../../data/mutations";
import { keys } from "../../data/queries";
import { addressLines, addressMessage, addressMissing } from "../../lib/format";
import { formValues, orNull } from "../../lib/forms";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { asCurrency, currencyName } from "../prices/pricing";
import { AddressFields } from "../contacts/ContactDetails";

// The details at the top of My factory and My organization: the factory's or organization's name, description (factories
// only) and address, with Edit to change them. The name stays with admins (the database refuses it).

type Kind = "factory" | "organization";
const ADDRESS = ["recipient_name", "recipient_phone", "address_line1", "address_line2", "city", "state", "postal_code", "country"] as const;
type DetailsRow = { id: string; name: string; description?: string | null; currency?: string } & Record<(typeof ADDRESS)[number], string | null>;

const TABLE = { factory: "factories", organization: "organizations" } as const;
const WORD = { factory: "factory", organization: "organization" } as const;

export function MyDetails({ kind, id }: { kind: Kind; id?: string }) {
  const table = TABLE[kind];
  const details = useQuery({
    queryKey: [...(kind === "factory" ? keys.factories : keys.organizations), "mine", id ?? ""],
    enabled: kind === "factory" || Boolean(id),
    // Factory users see only their own factory; a club user's organization is the one they belong to.
    queryFn: async () => {
      const columns = `id, name, ${kind === "factory" ? "description, " : "currency, "}${ADDRESS.join(", ")}`;
      const query = supabase.from(table).select(columns);
      const rows = unwrap(await (id ? query.eq("id", id) : query).limit(1)) as unknown as DetailsRow[];
      return rows[0] ?? null;
    },
  });
  const [editing, setEditing] = useState(false);
  const d = details.data;
  const word = WORD[kind];

  return (
    <>
      <div className="section-head">
        <h2>{kind === "factory" ? "Factory details" : "Organization details"}</h2>
        {d && (
          <button type="button" className="small" onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
      </div>
      {details.isPending ? (
        <p className="muted">Loading…</p>
      ) : !d ? (
        <p className="error">Couldn&apos;t load your {word}.</p>
      ) : (
        <div className="ships-to">
          <strong>{d.name}</strong>
          {d.description && <span className="muted">{d.description}</span>}
          {/* Set by MARGEN: what the organization's orders are priced in. */}
          {kind === "organization" && <span className="muted">Prices in {currencyName(asCurrency(d.currency))}</span>}
          {addressLines(d).length ? (
            <>
              {d.recipient_name && <span>{d.recipient_name}</span>}
              {addressLines(d).map((line) => (
                <span key={line}>{line}</span>
              ))}
              {d.recipient_phone && <span>{d.recipient_phone}</span>}
            </>
          ) : (
            <span className="muted">
              No address yet. Add it with Edit
              {kind === "factory" ? ", so MARGEN knows where to send samples and paperwork." : "."}
            </span>
          )}
        </div>
      )}
      {editing && d && <DetailsDialog kind={kind} details={d} onClose={() => setEditing(false)} />}
    </>
  );
}

// Kept for My factory.
export const MyFactory = () => <MyDetails kind="factory" />;

function DetailsDialog({ kind, details, onClose }: { kind: Kind; details: DetailsRow; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={`Edit your ${WORD[kind]}`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (event) => {
          const v = formValues(event);
          const missing = addressMissing(v, { recipient: "recipient_name", phone: "recipient_phone" });
          if (missing.length) return notify("error", addressMessage(missing));
          const address = Object.fromEntries(ADDRESS.map((k) => [k, orNull(v[k] ?? "")])) as Record<(typeof ADDRESS)[number], string | null>;
          setBusy(true);
          const { data: saved, error } =
            kind === "factory"
              ? await supabase.from("factories").update({ ...address, description: orNull(v.description ?? "") }).eq("id", details.id).select("id")
              : await supabase.from("organizations").update(address).eq("id", details.id).select("id");
          setBusy(false);
          if (error) return notify("error", `Couldn't save: ${messageOf(error)}`);
          if (!saved?.length) return notify("error", "Nothing was saved. You may not have permission.");
          await invalidate(queryClient, TABLE[kind]);
          notify("success", `Saved ${details.name}.`);
          onClose();
        }}
      >
        <p className="muted">{details.name}&apos;s name is set by MARGEN. Ask them if it needs changing.</p>
        {kind === "factory" && (
          <label>
            <Optional>Description</Optional>
            <textarea name="description" rows={2} defaultValue={details.description ?? ""} placeholder="What you make, how you work…" />
          </label>
        )}
        <AddressFields values={details} recipient={{ name: "recipient_name", phone: "recipient_phone" }} />
        <FormButtons label="Save" cancel={onClose} busy={busy} />
      </form>
    </Dialog>
  );
}
