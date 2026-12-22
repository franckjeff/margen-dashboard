import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ListPage, SortHeader, useRemoteList, type ListRow } from "./ListPage";

const row = (key: string, name: string, filteredOut = false): ListRow => ({
  key,
  to: `/things/${key}`,
  search: name.toLowerCase(),
  filteredOut,
  cells: <td>{name}</td>,
});

function renderList(rows: ListRow[], selectable = false) {
  render(
    <MemoryRouter>
      <ListPage
        title="Things"
        count={rows.length}
        newTo="/things/new"
        newLabel="New thing"
        placeholder="Search things"
        head={<th>Name</th>}
        rows={rows}
        loading={null}
        selection={selectable ? { noun: "thing", summary: (keys) => `keys ${keys.join(",")}` } : undefined}
      />
    </MemoryRouter>,
  );
}

describe("ListPage", () => {
  it("has no search box when the list asks for none, and still shows every row", () => {
    render(
      <MemoryRouter>
        <ListPage title="Projects" placeholder="Search projects" noSearch head={<th>Name</th>} rows={[row("1", "Kit launch"), row("2", "Store")]} loading={null} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getByText("Kit launch").closest("tr")).toBeVisible();
    expect(screen.getByText("Store").closest("tr")).toBeVisible();
  });

  it("filters rows as you type without losing focus", async () => {
    renderList([row("1", "Outrigger"), row("2", "Puff")]);
    const search = screen.getByRole("searchbox", { name: "Search things" });
    await userEvent.type(search, "puf");
    expect(search).toHaveFocus();
    expect(screen.getByText("Outrigger").closest("tr")).not.toBeVisible();
    expect(screen.getByText("Puff").closest("tr")).toBeVisible();
    expect(screen.getByText("No matches.")).not.toBeVisible();
  });

  it("says when nothing matches, and keeps filtered-out rows hidden", async () => {
    renderList([row("1", "Outrigger", true)]);
    expect(screen.getByText("Outrigger").closest("tr")).not.toBeVisible();
    await userEvent.type(screen.getByRole("searchbox"), "zzz");
    expect(screen.getByText("No matches.")).toBeVisible();
  });

  it("selects rows like a spreadsheet and totals them at the bottom", async () => {
    // One user, so keys held down carry over from one step to the next.
    const user = userEvent.setup();
    renderList([row("1", "A"), row("2", "B"), row("3", "C"), row("4", "D")], true);
    const status = () => screen.getByRole("status");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    // A click selects just that row, replacing the selection.
    await user.click(screen.getByText("B"));
    await user.click(screen.getByText("A"));
    expect(status()).toHaveTextContent("1 thing selected · keys 1");
    // Shift selects the range from the row clicked first.
    await user.keyboard("{Shift>}");
    await user.click(screen.getByText("C"));
    await user.keyboard("{/Shift}");
    expect(status()).toHaveTextContent("3 things selected · keys 1,2,3");
    // Ctrl adds a row, and Ctrl on a selected row removes it.
    await user.keyboard("{Control>}");
    await user.click(screen.getByText("D"));
    await user.click(screen.getByText("B"));
    await user.keyboard("{/Control}");
    expect(status()).toHaveTextContent("3 things selected · keys 1,3,4");
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(status()).not.toHaveTextContent("selected");
  });

  it("selects a range by dragging, and clears with Escape", async () => {
    const user = userEvent.setup();
    renderList([row("1", "A"), row("2", "B"), row("3", "C"), row("4", "D")], true);
    await user.pointer([
      { keys: "[MouseLeft>]", target: screen.getByText("B") },
      { target: screen.getByText("C") },
      { target: screen.getByText("D") },
      { keys: "[/MouseLeft]" },
    ]);
    expect(screen.getByRole("status")).toHaveTextContent("3 things selected · keys 2,3,4");
    // Moving over rows after letting go selects nothing more.
    await user.hover(screen.getByText("A"));
    expect(screen.getByRole("status")).toHaveTextContent("3 things selected");
    await user.keyboard("{Escape}");
    expect(screen.getByRole("status")).not.toHaveTextContent("selected");
  });

  it("counts only the selected rows still shown", async () => {
    const user = userEvent.setup();
    renderList([row("1", "Outrigger"), row("2", "Puff")], true);
    await user.click(screen.getByText("Outrigger"));
    await user.keyboard("{Control>}");
    await user.click(screen.getByText("Puff"));
    await user.keyboard("{/Control}");
    await user.type(screen.getByRole("searchbox"), "puf");
    expect(screen.getByRole("status")).toHaveTextContent("1 thing selected · keys 2");
  });
});

describe("a list the database searches and sorts", () => {
  // The page's part: it sends the search once typing pauses, and gives back the rows the database found.
  function RemoteThings({ found }: { found: (search: string) => string[] }) {
    const remote = useRemoteList("Remote things");
    return (
      <ListPage
        title="Remote things"
        count={2}
        placeholder="Search things"
        head={<SortHeader column="name">Name</SortHeader>}
        rows={found(remote.search).map((name) => ({ key: name, to: `/things/${name}`, cells: <td>{name}</td> }))}
        loading={null}
        remote={{ ...remote.list, more: <button type="button">Show more</button> }}
      />
    );
  }

  it("shows the rows it's given in their order, and passes on the search and sort", async () => {
    const searches: string[] = [];
    const found = (search: string) => {
      searches.push(search);
      return search ? [] : ["Puff", "Outrigger"];
    };
    render(
      <MemoryRouter>
        <RemoteThings found={found} />
      </MemoryRouter>,
    );
    // Not sorted A to Z here: the database sorts.
    expect(screen.getAllByRole("row").slice(1).map((r) => r.textContent)).toEqual(["Puff", "Outrigger"]);
    expect(screen.getByRole("button", { name: "Show more" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /Name/ }));
    expect(screen.getByRole("columnheader", { name: /Name/ })).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getAllByRole("row").slice(1).map((r) => r.textContent)).toEqual(["Puff", "Outrigger"]);
    await userEvent.type(screen.getByRole("searchbox"), " zzz ");
    // Sent once typing pauses, without the spaces around it.
    await waitFor(() => expect(screen.queryAllByRole("row")).toHaveLength(0));
    expect(screen.getByText("No matches.")).toBeVisible();
    expect(searches.at(-1)).toBe("zzz");
  });
});

describe("ListPage sections", () => {
  const grouped = (key: string, name: string, group: string): ListRow => ({ ...row(key, name), group });

  it("shows each section under its heading, in the order given, and hides a section the search empties", async () => {
    render(
      <MemoryRouter>
        <ListPage
          title="Athletes"
          count={3}
          placeholder="Search athletes"
          head={<th>Name</th>}
          rows={[grouped("1", "Kai", "usa"), grouped("2", "Iloha", "tahiti"), grouped("3", "Kalae", "hawaii")]}
          loading={null}
          groups={[
            { key: "hawaii", label: "Hawaiians" },
            { key: "tahiti", label: "Tahitians" },
            { key: "usa", label: "Americans" },
            { key: "other", label: "Others" },
          ]}
        />
      </MemoryRouter>,
    );
    const cells = screen.getAllByRole("cell").map((c) => c.textContent);
    expect(cells).toEqual(["Kalae", "Iloha", "Kai"]);
    const headings = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headings).toEqual(["Name", "Hawaiians 1", "Tahitians 1", "Americans 1"]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Search athletes" }), "iloha");
    expect(screen.getByText(/Hawaiians/).closest("tr")).not.toBeVisible();
    expect(screen.getByText(/Tahitians/).closest("tr")).toBeVisible();
  });
});
