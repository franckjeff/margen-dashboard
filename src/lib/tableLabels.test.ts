import { describe, expect, it } from "vitest";
import { labelTableCells } from "./tableLabels";

describe("labelTableCells", () => {
  it("gives each cell its column's name, without sort arrows, and none to wide or unnamed cells", () => {
    document.body.innerHTML = `
      <table>
        <thead><tr><th></th><th>Name <span class="sort-arrow">↕</span></th><th colspan="2">Dates</th></tr></thead>
        <tbody>
          <tr><td><input type="checkbox"></td><td>Ryland</td><td>1</td><td>2</td></tr>
          <tr><td colspan="4">Nothing yet</td></tr>
        </tbody>
      </table>`;
    labelTableCells(document);
    const rows = document.querySelectorAll("tbody tr");
    expect([...rows[0].children].map((c) => (c as HTMLElement).dataset.label)).toEqual([undefined, "Name", "Dates", "Dates"]);
    expect((rows[1].children[0] as HTMLElement).dataset.label).toBeUndefined();
  });
});
