import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { BackLink, Count, Dash, DateTime, FormButtons, Missing, OrDash, Optional, QueryGate, StatusSelect, loadingState, Needed } from "../../components/ui";
import { SearchSelect, organizationOptions } from "../../components/SearchSelect";
import { invalidate, useDbAction, useDeleteRecord } from "../../data/mutations";
import { useAddonNames, useOrderRequests, useOrganizations, usePrices, type OrderRequest } from "../../data/queries";
import { SIZES } from "../../lib/constants";
import { formatDate, formatDay, plural } from "../../lib/format";
import { deleteMessage, formValues } from "../../lib/forms";
import { DbError, isDuplicate, messageOf, supabase } from "../../lib/supabase";
import { useConfirm } from "../../components/Confirm";
import { byCustomName } from "../orders/lines";
import { QuoteSummary, QuoteTable } from "../prices/QuoteSummary";
import { addonsText, savedQuote } from "../prices/pricing";

const STATUS_LABELS: Record<string, string> = { new: "New", converted: "Turned into an order", rejected: "Rejected" };
const STATUS_TONES: Record<string, string> = { new: "tone-accent", converted: "tone-success", rejected: "tone-muted" };
const RequestBadge = ({ status }: { status: string }) => <span className={`status ${STATUS_TONES[status] ?? ""}`}>{STATUS_LABELS[status] ?? status}</span>;

const pieces = (r: OrderRequest) => r.lines.reduce((sum, l) => sum + l.quantity, 0);
const sameName = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");

export function OrderRequestsPage({ id }: { id?: string }) {
  const requests = useOrderRequests();

  if (id) {
    return (
      <QueryGate queries={[requests]}>
        {() => {
          const request = requests.data!.find((r) => r.id === id);
          return request ? <OrderRequestPage request={request} /> : <Missing back="/order-requests" backLabel="Order requests" what="order request" />;
        }}
      </QueryGate>
    );
  }

  const all = requests.data ?? [];
  return (
    <ListPage
      title="Order requests"
      count={all.length}
      placeholder="Search requests"
      loading={loadingState([requests])}
      empty="No order requests yet. Signed-in clubs send them from the Submit an order page."
      actions={
        // The page signed-in clubs use; admins can send an order for a club here too.
        <Link to="/order" className="button">
          Submit an order
        </Link>
      }
      head={
        <>
          <SortHeader column="received" firstDescending>
            Received
          </SortHeader>
          <SortHeader column="organization">Organization</SortHeader>
          <SortHeader column="contact" className="hide-sm">
            Contact
          </SortHeader>
          <SortHeader column="pieces" className="num hide-sm" firstDescending>
            Pieces
          </SortHeader>
          <SortHeader column="status">Status</SortHeader>
        </>
      }
      rows={all.map((r) => ({
        key: r.id,
        to: `/order-requests/${r.id}`,
        sort: { received: r.created_at, organization: r.organization_name, contact: r.contact_name, pieces: pieces(r), status: STATUS_LABELS[r.status] },
        search: `${r.organization_name} ${r.contact_name} ${r.email} ${STATUS_LABELS[r.status] ?? ""}`.toLowerCase(),
        cells: (
          <>
            <td className="muted">{formatDate(r.created_at)}</td>
            <td>
              <Link to={`/order-requests/${r.id}`} className="strong">
                {r.organization_name}
              </Link>
            </td>
            <td className="hide-sm">{r.contact_name}</td>
            <td className="num hide-sm">{pieces(r)}</td>
            <td>
              <RequestBadge status={r.status} />
            </td>
          </>
        ),
      }))}
    />
  );
}

function OrderRequestPage({ request }: { request: OrderRequest }) {
  const addonNames = useAddonNames();
  const ask = useConfirm();
  const remove = useDeleteRecord("order_requests");
  const [converting, setConverting] = useState(false);
  const label = `the order request from ${request.organization_name}`;
  const setStatus = useDbAction({
    tables: ["order_requests"],
    run: async (status: "new" | "rejected") => {
      const { error } = await supabase.from("order_requests").update({ status }).eq("id", request.id);
      if (error) throw new DbError(error);
    },
    success: (status) => (status === "rejected" ? `Rejected ${label}.` : `Reopened ${label}.`),
    failure: () => `Couldn't change ${label}`,
  });
  const lines = [...request.lines].sort(
    (a, b) => (a.item?.name ?? "").localeCompare(b.item?.name ?? "") || SIZES.indexOf(a.size) - SIZES.indexOf(b.size) || byCustomName(a, b),
  );

  return (
    <>
      <BackLink to="/order-requests">Order requests</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>
            {request.organization_name} <RequestBadge status={request.status} />
          </h1>
          <p className="muted">
            Received <DateTime value={request.created_at} />
          </p>
        </div>
        {request.status === "new" && (
          <button type="button" className="primary step-button" onClick={() => setConverting(true)}>
            Turn into an order
          </button>
        )}
        {request.status === "rejected" && (
          <button type="button" className="primary step-button" onClick={() => setStatus.mutate("new")} disabled={setStatus.isPending}>
            Reopen
          </button>
        )}
        {/* A request turned into an order stays that way: its order is where things happen now. */}
        {request.status !== "converted" && (
          <StatusSelect
            name="Request status"
            value={request.status}
            labels={{ new: STATUS_LABELS.new, rejected: STATUS_LABELS.rejected }}
            disabled={setStatus.isPending}
            onChange={(v) => setStatus.mutate(v as "new" | "rejected")}
          />
        )}
        <button
          type="button"
          className="danger"
          disabled={remove.isPending}
          onClick={async () => {
            if (await ask(deleteMessage(label))) remove.mutate({ id: request.id, label });
          }}
        >
          Delete
        </button>
      </div>
      <div className="detail-grid stacked titles-outside">
        <section className="card section">
          <h2>Request details</h2>
          <dl className="details across">
            <div>
              <dt>Contact</dt>
              <dd>{request.contact_name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>
                <a href={`mailto:${request.email}`}>{request.email}</a>
              </dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>
                <OrDash>{request.phone}</OrDash>
              </dd>
            </div>
            <div>
              <dt>Add-ons</dt>
              <dd>{addonsText(request.addon_ids, addonNames.data ?? [])}</dd>
            </div>
            <div>
              <dt>Needed by</dt>
              <dd>{request.needed_by ? formatDay(request.needed_by) : <Dash />}</dd>
            </div>
            <div>
              <dt>Race</dt>
              <dd>{[request.race_name, request.race_date && formatDay(request.race_date)].filter(Boolean).join(" · ") || <Dash />}</dd>
            </div>
            <div>
              <dt>Uploaded template</dt>
              <dd>
                <OrDash>{request.file_name}</OrDash>
              </dd>
            </div>
            <div>
              <dt>Order</dt>
              <dd>{request.order_id ? <Link to={`/customs/${request.order_id}`}>Open the order</Link> : <Dash />}</dd>
            </div>
          </dl>
          {request.notes && (
            <>
              <h3>Notes from the club</h3>
              <p className="notes">{request.notes}</p>
            </>
          )}
        </section>
        <section className="card section">
          <h2>
            Items <Count n={pieces(request)} />
          </h2>
          <div className="table-wrap">
            <table className="static">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Size</th>
                  <th className="num">Qty</th>
                  <th>Custom name</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td>{l.item?.name ?? "Unknown item"}</td>
                    <td>{l.size}</td>
                    <td className="num">{l.quantity}</td>
                    <td>{l.custom_name ?? ""}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Total</td>
                  <td className="num">{pieces(request)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
        <section className="card section">
          <h2>Price</h2>
          <RequestQuote request={request} />
        </section>
      </div>
      {converting && <ConvertForm request={request} onClose={() => setConverting(false)} />}
    </>
  );
}

// Creates a real order with the request's lines, then opens it.
function ConvertForm({ request, onClose }: { request: OrderRequest; onClose: () => void }) {
  const organizations = useOrganizations();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { notify } = useNotice();
  const convert = useMutation({
    mutationFn: async ({ margen_order_id, organization_id }: { margen_order_id: string; organization_id?: string }) => {
      const { data, error } = await supabase.rpc("convert_order_request", { request_id: request.id, margen_order_id, organization_id });
      if (error) throw new DbError(error);
      return data;
    },
    onSuccess: async (orderId, { margen_order_id }) => {
      await Promise.all([invalidate(queryClient, "orders"), invalidate(queryClient, "order_items")]);
      notify("success", `Created order ${margen_order_id} from the request, with ${plural(request.lines.length, "line")}.`, { keep: true });
      navigate(`/customs/${orderId}`);
    },
    onError: (error) =>
      notify("error", isDuplicate(error) ? "That Margen order ID is already used by another order." : `Couldn't create the order: ${messageOf(error)}`),
  });
  const match = organizations.data?.find((o) => sameName(o.name, request.organization_name));

  return (
    <Dialog title="Turn into an order" onClose={onClose}>
      <form
        className="stack convert-form"
        onSubmit={(event) => {
          const v = formValues(event);
          convert.mutate({ margen_order_id: v.margen_order_id, organization_id: v.organization_id || undefined });
        }}
      >
        <p className="muted small">
          Creates an order with these items, and the dates and race the club gave, and marks this request as done. The club wrote "{request.organization_name}"
          {match ? ", which matches an existing organization." : ". No organization has that name: choose one, or add it first on the Organizations page."}
        </p>
        <label>
          <Needed>Margen order ID</Needed>
          <input name="margen_order_id" required autoFocus autoComplete="off" placeholder="e.g. 2026_1_OUTRIGGER" />
        </label>
        {/* Remounts once organizations load, so the matching one is chosen. */}
        <SearchSelect
          name="organization_id"
          label={<Optional>Organization</Optional>}
          options={organizationOptions(organizations.data)}
          defaultValue={match?.id ?? ""}
          emptyLabel="No organization"
          disabled={organizations.isPending}
          key={`${organizations.data ? "ready" : "loading"}-${match?.id ?? "none"}`}
        />
        <FormButtons label="Add order" cancel={onClose} busy={convert.isPending} />
      </form>
    </Dialog>
  );
}

// What the request comes to before shipping: the price the database saved when it arrived (see the order_prices
// migration).
function RequestQuote({ request }: { request: OrderRequest }) {
  const saved = savedQuote(request.quote);
  return saved ? (
    <>
      <QuoteTable q={saved} />
      <p className="muted small">
        As the club saw it when sending the request, at that day's prices. Turning it into an order keeps this price.
      </p>
    </>
  ) : (
    <TodaysQuote request={request} />
  );
}

// Requests sent before prices were saved: their price at today's prices.
function TodaysQuote({ request }: { request: OrderRequest }) {
  const prices = usePrices();
  if (prices.isPending) return <p className="empty">Loading prices…</p>;
  if (prices.isError) return <p className="muted">The prices couldn't load.</p>;
  const byId = new Map(request.lines.map((l) => [l.item_id, l.item]));
  return (
    <QuoteSummary
      lines={request.lines}
      styleOf={(id) => byId.get(id)?.price_group_id ?? null}
      prices={prices.data}
      options={{ addon_ids: request.addon_ids }}
      nameOf={(id) => byId.get(id)?.name ?? "Unknown item"}
    />
  );
}
