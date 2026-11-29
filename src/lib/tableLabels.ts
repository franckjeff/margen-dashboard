import { useEffect } from "react";

/* On phones, tables show each row as a stacked card (see styles.css, "Tables on phones"): each cell is preceded by
   its column's name, read from data-label. This copies the column names from each table's header onto its cells,
   for every table on the page, and keeps them up to date as tables render and change. */
export function labelTableCells(root: ParentNode) {
  for (const table of root.querySelectorAll("table")) {
    const head = table.tHead?.rows[0];
    if (!head) continue;
    // Column names by position, counting header cells that span several columns.
    const names: string[] = [];
    for (const th of head.cells) {
      // The name alone, without a sorting arrow or other decoration.
      const copy = th.cloneNode(true) as HTMLElement;
      copy.querySelectorAll(".sort-arrow, [aria-hidden='true']").forEach((el) => el.remove());
      const name = (copy.textContent ?? "").trim();
      for (let i = 0; i < th.colSpan; i++) names.push(name);
    }
    for (const body of table.tBodies) {
      for (const row of body.rows) {
        let col = 0;
        for (const cell of row.cells) {
          const name = cell.colSpan > 1 ? "" : (names[col] ?? "");
          if (cell.dataset.label !== name) {
            if (name) cell.dataset.label = name;
            else delete cell.dataset.label;
          }
          col += cell.colSpan;
        }
      }
    }
  }
}

export function useTableLabels() {
  useEffect(() => {
    let queued = false;
    const run = () => {
      queued = false;
      labelTableCells(document);
    };
    run();
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(run);
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);
}
