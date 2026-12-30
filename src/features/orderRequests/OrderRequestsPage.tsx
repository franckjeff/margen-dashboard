import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { StepLine, daysAway, formatLongDay } from "../../components/StepLine";
import { BackLink, Count, DateTime, FormButtons, Missing, Optional, QueryGate, loadingState, Needed } from "../../components/ui";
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
  const waiting = all.filter((r) => r.status === "new").length;
  return (
    <ListPage
      title="Order requests"
      count={all.length}
      intro={waiting > 0 ? `${waiting} to turn into ${waiting === 1 ? "an order" : "orders"}.` : undefined}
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

  const none = <span className="muted">Not given</span>;
  const row = (term: string, value: ReactNode) => (
    <div>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
  const converted = request.status === "converted";

  return (
    <div className="record-page">
      <BackLink to="/order-requests">Order requests</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{request.organization_name}</h1>
          <p className="muted">
            Order request from {request.contact_name}, <DateTime value={request.created_at} />
          </p>
        </div>
        <div className="page-actions">
          {request.status === "new" && (
            <>
              <button type="button" className="primary step-button" onClick={() => setConverting(true)}>
                Turn into an order
              </button>
              <button type="button" onClick={() => setStatus.mutate("rejected")} disabled={setStatus.isPending}>
                Reject
              </button>
            </>
          )}
          {request.status === "rejected" && (
            <button type="button" className="primary step-button" onClick={() => setStatus.mutate("new")} disabled={setStatus.isPending}>
              Reopen
            </button>
          )}
          {/* A request turned into an order stays that way: its order is where things happen now. */}
          {converted && request.order_id && (
            <Link to={`/customs/${request.order_id}`} className="button primary step-button">
              Open the order
            </Link>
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
      </div>
      <section className="card" aria-label="Progress and details">
        {request.status === "rejected" ? (
          <p className="order-cancelled">Rejected</p>
        ) : (
          <StepLine
            steps={[
              { key: "received", label: "Received", state: "done", note: formatDate(request.created_at) },
              { key: "converted", label: "Turned into an order", state: converted ? "done" : "current", note: converted ? undefined : "Waiting for MARGEN", waits: !converted },
            ]}
          />
        )}
        <div className="record-facts">
          <div>
            <h3>Needed by</h3>
            <p className="big-day">{request.needed_by ? formatLongDay(request.needed_by) : "No date given"}</p>
            {request.needed_by && request.status === "new" && <p className="muted">{daysAway(request.needed_by)}</p>}
            <dl className="facts">{row("Race", [request.race_name, request.race_date && formatDay(request.race_date)].filter(Boolean).join(", ") || none)}</dl>
          </div>
          <div>
            <h3>Contact</h3>
            <dl className="facts">
              {row("Name", request.contact_name)}
              {row("Email", <a href={`mailto:${request.email}`}>{request.email}</a>)}
              {row("Phone", request.phone ? <a href={`tel:${request.phone.replace(/[^\d+]/g, "")}`}>{request.phone}</a> : none)}
            </dl>
          </div>
          <div>
            <h3>Details</h3>
            <dl className="facts">
              {row("Add-ons", addonsText(request.addon_ids, addonNames.data ?? []))}
              {row("Template", request.file_name || none)}
            </dl>
          </div>
        </div>
      </section>
      {request.notes && (
        <section className="card section">
          <h2>Notes from the club</h2>
          <p className="pre-line">{request.notes}</p>
        </section>
      )}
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
      {converting && <ConvertForm request={request} onClose={() => setConverting(false)} />}
    </div>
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
