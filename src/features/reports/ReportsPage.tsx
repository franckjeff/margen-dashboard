import { useState } from "react";
import { useNotice } from "../../components/Notice";
import { loadingState } from "../../components/ui";
import { loadReportOrders, useFactories, useOrderIdSuggestions, useOrganizations, useReportCount, type OrderMatch } from "../../data/queries";
import { downloadSheet } from "../../lib/spreadsheet";
import { messageOf } from "../../lib/supabase";
import { useUiState } from "../../lib/uiState";
import { useSettled } from "../../lib/useSettled";
import { REPORTS, reportCells, type FilterValues, type Report, type ReportOptions } from "./reports";

export function ReportsPage() {
  const organizations = useOrganizations();
  const factories = useFactories();
  const waiting = loadingState([organizations, factories]);

  return (
    <>
      <div className="page-head">
        <div className="title-block">
          <h1>Reports</h1>
          <p className="muted">Choose filters, click Search, then download the matching data as an Excel spreadsheet.</p>
        </div>
      </div>
      <div className="stack titles-outside">
        {REPORTS.map((report) => (
          <section key={report.id} className="card section">
            <h2>{report.title}</h2>
            <p className="muted report-description">{report.description}</p>
            {waiting ?? <ReportCard report={report} options={{ organizations: organizations.data!, factories: factories.data! }} />}
          </section>
        ))}
      </div>
    </>
  );
}

const NO_FILTERS: FilterValues = {};

// A report's filters, its Search, and its download. Nothing about orders is asked until Search is clicked (or Enter
// pressed): it counts the orders the filters match, and Download Excel then loads exactly those. Changing a filter
// afterwards asks for a new search before downloading.
function ReportCard({ report, options }: { report: Report; options: ReportOptions }) {
  const { notify } = useNotice();
  // Report id -> { filter name: value }; kept while moving between pages.
  const [allFilters, setAllFilters] = useUiState<Record<string, FilterValues>>("reportFilters", {});
  const [busy, setBusy] = useState(false);
  const values = allFilters[report.id] ?? NO_FILTERS;
  const setValue = (name: string, value: string) => setAllFilters((all) => ({ ...all, [report.id]: { ...all[report.id], [name]: value } }));
  const match = report.match(values);
  // The filters of the last search, while they're still the ones shown.
  const [searched, setSearched] = useState<OrderMatch | null>(null);
  const current = searched !== null && JSON.stringify(searched) === JSON.stringify(match);
  const count = useReportCount(searched);
  const n = count.data ?? 0;

  function search() {
    if (current) void count.refetch();
    else setSearched(match);
  }

  async function download() {
    setBusy(true);
    try {
      const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD
      await downloadSheet(
        `${report.fileName}-${today}.xlsx`,
        report.title,
        report.columns.map(([heading, , width]) => [heading, width]),
        reportCells(report, await loadReportOrders(searched!, report.withLines)),
      );
    } catch (error) {
      notify("error", `Couldn't create the ${report.title.toLowerCase()}: ${messageOf(error)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form
        className="report-filters"
        id={`${report.id}-filters`}
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        {report.filters(options).map((f) => (
          <label key={f.name}>
            {f.label}
            {f.type === "date" ? (
              <input type="date" name={f.name} value={values[f.name] ?? ""} onChange={(e) => setValue(f.name, e.target.value)} />
            ) : f.type === "order_id" ? (
              <OrderIdInput
                name={f.name}
                list={`${report.id}-${f.name}-options`}
                placeholder={f.placeholder}
                value={values[f.name] ?? ""}
                onChange={(value) => setValue(f.name, value)}
              />
            ) : (
              <select name={f.name} value={values[f.name] ?? ""} onChange={(e) => setValue(f.name, e.target.value)}>
                {f.options.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            )}
          </label>
        ))}
      </form>
      <div className="report-actions">
        <button type="submit" form={`${report.id}-filters`} disabled={busy || count.isFetching}>
          Search
        </button>
        <button type="button" className="primary" disabled={!current || !n || busy || count.isFetching} onClick={download}>
          {busy ? "Preparing…" : "Download Excel"}
        </button>
        <span className="muted small">
          {searched === null
            ? "Choose filters, then click Search."
            : !current
              ? "Filters changed: click Search again."
              : count.isError
                ? `Couldn't count the ${report.noun[1]}: ${messageOf(count.error)}`
                : count.isFetching
                  ? "Searching…"
                  : n === 1
                    ? `1 ${report.noun[0]} matches`
                    : `${n} ${report.noun[1]} match`}
        </span>
      </div>
    </>
  );
}

// An order ID box that suggests the Margen order IDs containing what's typed, looked up once typing pauses.
function OrderIdInput({ name, list, placeholder, value, onChange }: { name: string; list: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  const suggestions = useOrderIdSuggestions(useSettled(value.trim()));
  return (
    <>
      <input type="search" name={name} value={value} placeholder={placeholder} autoComplete="off" list={list} onChange={(e) => onChange(e.target.value)} />
      <datalist id={list}>
        {(suggestions.data ?? []).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </>
  );
}
