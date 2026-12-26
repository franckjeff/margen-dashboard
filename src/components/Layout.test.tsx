import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router";
import { APP_VERSION } from "../features/whatsNew/releases";
import { markVersionSeen } from "../features/whatsNew/seenVersion";
import { resetUiState } from "../lib/uiState";
import { Layout } from "./Layout";
import { useMenuPage } from "./menuPage";
import { NoticeProvider } from "./Notice";

let role = "factory";
vi.mock("../auth/AuthProvider", () => ({
  useSignedIn: () => ({ email: `${role}@example.com`, role }),
}));
vi.mock("../lib/supabase", async (original) => ({ ...(await original<typeof import("../lib/supabase")>()), supabase: { auth: { signOut: vi.fn() }, rpc: vi.fn(async () => ({ data: null, error: null })) } }));
// The message bar has its own tests; here it shows nothing.
vi.mock("../features/users/userMessages", () => ({ MessageBar: () => null }));
vi.mock("../data/queries", async (original) => ({
  ...(await original<typeof import("../data/queries")>()),
  hasMenuCount: (page: string) => ["customs", "production-orders", "shipped-orders", "archived-orders", "my-organization", "my-factory"].includes(page),
  useMenuCount: (page: string) => ({ data: { customs: 7, "production-orders": 4, "shipped-orders": 5, "archived-orders": 3, "my-organization": 2, "my-factory": 2 }[page] }),
  useProfile: () => ({ data: { automation: false } }),
}));

// jsdom has no media queries; pretend the window is wide, or narrow.
const setWide = (wide: boolean) => {
  window.matchMedia = ((query: string) => ({ matches: wide, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
};

const renderLayout = (path = "/orders") =>
  render(
    <NoticeProvider>
      <MemoryRouter initialEntries={[path]}>
        <Layout />
      </MemoryRouter>
    </NoticeProvider>,
  );
const sidebar = () => document.querySelector(".sidebar")!;

beforeEach(() => {
  role = "factory";
  resetUiState();
  localStorage.clear();
  setWide(true);
});

describe("folding the menu", () => {
  it("folds on a double-click of the menu's background and opens from the strip", async () => {
    const user = userEvent.setup();
    const { unmount } = renderLayout();
    expect(sidebar()).not.toHaveClass("collapsed");

    await user.dblClick(sidebar());
    expect(sidebar()).toHaveClass("collapsed");
    expect(localStorage.getItem("menu-collapsed")).toBe("1");

    // Remembered on the next visit.
    unmount();
    renderLayout();
    expect(sidebar()).toHaveClass("collapsed");

    await user.click(screen.getByRole("button", { name: "Show the menu" }));
    expect(sidebar()).not.toHaveClass("collapsed");
    expect(localStorage.getItem("menu-collapsed")).toBeNull();
  });

  it("keeps the logo's green strokes and each entry's icon, named on hover; a group's icon opens the menu", async () => {
    role = "admin";
    const user = userEvent.setup();
    renderLayout();
    await user.dblClick(sidebar());
    expect(sidebar()).toHaveClass("collapsed");
    expect(document.querySelector(".logo-mark")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("title", "Dashboard");
    expect(screen.getByRole("link", { name: "Dashboard" }).querySelector(".menu-icon")).toBeInTheDocument();
    const settings = screen.getByRole("button", { name: "Settings" });
    expect(settings).toHaveAttribute("title", "Settings");

    await user.click(settings);
    expect(sidebar()).not.toHaveClass("collapsed");
    expect(screen.getByRole("button", { name: "Settings" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Dashboard" })).not.toHaveAttribute("title");
  });

  it("ignores double-clicks on the menu's links and buttons", async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.dblClick(screen.getByRole("link", { name: "Dashboard" }));
    await user.dblClick(screen.getByRole("button", { name: "Sign out" }));
    expect(sidebar()).not.toHaveClass("collapsed");
  });

  it("never folds the top bar on small screens", async () => {
    setWide(false);
    const user = userEvent.setup();
    renderLayout();
    await user.dblClick(sidebar());
    expect(sidebar()).not.toHaveClass("collapsed");
  });
});

describe("the menu counts", () => {
  it("show beside the order pages only", () => {
    role = "club";
    renderLayout();
    expect(screen.getByRole("link", { name: /^New orders/ })).toHaveTextContent("New orders(7)");
    expect(screen.getByRole("link", { name: /In production/ })).toHaveTextContent("In production(4)");
    expect(screen.getByRole("link", { name: /Shipped/ })).toHaveTextContent("Shipped(5)");
    expect(screen.getByRole("link", { name: /^Archived/ })).toHaveTextContent("Archived(3)");
    // Other pages, such as My organization, show no count.
    expect(screen.getByRole("link", { name: /My organization/ })).toHaveTextContent(/^My organization$/);
  });

  it("leaves New orders out of a factory's menu: it gets an order once it's sent to it", () => {
    renderLayout();
    expect(screen.getByRole("link", { name: /In production/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^New orders/ })).not.toBeInTheDocument();
  });
});

// The text of each link in the menu, or in Help under it.
const linksIn = (nav: "Main menu" | "Help") =>
  within(screen.getByRole("navigation", { name: nav }))
    .getAllByRole("link")
    .map((a) => a.textContent);

describe("the Dealer, Athlete, Marketing and Designer menus", () => {
  it("gives dealer users Projects, Tasks and Availability under My work, Events, the User guide and Bug reports", () => {
    role = "dealer";
    markVersionSeen(); // so What's new reads plainly, without its New mark, whatever the newest release says
    renderLayout("/dashboard");
    expect(linksIn("Main menu")).toEqual(["Dashboard", "Projects", "Tasks", "Availability", "Events"]);
    expect(linksIn("Help")).toEqual(["User guide", "Bugs & suggestions"]);
    expect(document.querySelector(".new-marker")).toBeNull();
  });

  it("gives athlete users Tasks under My work (no Projects), their athlete page and Events, and What's new", () => {
    role = "athlete";
    markVersionSeen();
    renderLayout("/dashboard");
    expect(linksIn("Main menu")).toEqual(["Dashboard", "My athlete page", "Tasks", "Events"]);
    expect(linksIn("Help")).toEqual(["User guide", "What's new", "Bugs & suggestions"]);
  });

  it("gives designer users Tasks, Projects and Availability under My work, and What's new", () => {
    role = "designer";
    markVersionSeen();
    renderLayout("/dashboard");
    expect(linksIn("Main menu")).toEqual(["Dashboard", "Projects", "Tasks", "Availability"]);
    expect(linksIn("Help")).toEqual(["User guide", "What's new", "Bugs & suggestions"]);
  });

  it("gives marketing users Projects, Tasks and Availability, then Calls, Athletes, Events and Social calendar under Marketing, and What's new", () => {
    role = "marketing";
    markVersionSeen();
    renderLayout("/dashboard");
    expect(linksIn("Main menu")).toEqual(["Dashboard", "Projects", "Tasks", "Availability", "Calls", "Athletes", "Events", "Social calendar"]);
    expect(linksIn("Help")).toEqual(["User guide", "What's new", "Bugs & suggestions"]);
    // Tasks and Projects share My work; marketing users have no Clients pages.
    expect(screen.getByRole("button", { name: "My work" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Clients/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Marketing" })).toBeInTheDocument();
  });
});

describe("the admin menu", () => {
  const pagesOf = (group: string) =>
    document.getElementById(screen.getByRole("button", { name: new RegExp(`^${group}`) }).getAttribute("aria-controls")!)!;
  const namesIn = (group: string) =>
    within(pagesOf(group))
      .getAllByRole("link")
      .map((a) => a.textContent?.replace(/\(\d+\)$/, ""));

  it("groups the pages by job, with Reports on its own", () => {
    role = "admin";
    renderLayout("/email-settings");
    const groups = [...document.querySelectorAll(".tab-group-label")];
    expect(groups.map((b) => b.textContent?.replace(/\(\d+\)$/, "")).sort()).toEqual(
      ["Clients", "Marketing", "My work", "Orders", "Production", "Settings"],
    );
    expect(namesIn("My work")).toEqual(["Projects", "Tasks", "Availability"]);
    expect(namesIn("Orders")).toEqual(["Requests", "New orders", "In production", "Shipped", "Archived"]);
    expect(namesIn("Clients")).toEqual(["Leads", "Organizations", "Contacts"]);
    expect(namesIn("Marketing")).toEqual(["Calls", "Athletes", "Events", "Social calendar"]);
    expect(namesIn("Production")).toEqual(["Factories", "Items", "Prices"]);
    expect(namesIn("Settings")).toEqual(["Users", "Email settings", "Email logs", "App errors", "Status colors", "Labels"]);
    expect(within(screen.getByRole("navigation", { name: "Main menu" })).getByRole("link", { name: "Reports" })).toHaveAttribute("href", "/reports");
    expect(linksIn("Help")).toEqual(["User guide", expect.stringMatching(/^What's new/), "Bugs & suggestions"]);
  });

  it("opens the group of the page you're on, with Email settings active", () => {
    role = "admin";
    renderLayout("/email-settings");
    const settings = within(pagesOf("Settings")).getByRole("link", { name: "Email settings" });
    expect(settings).toHaveAttribute("href", "/email-settings");
    expect(settings).toHaveClass("active");
    expect(screen.getByRole("button", { name: "Settings" })).toHaveAttribute("aria-expanded", "true");
    expect(within(pagesOf("Settings")).getByRole("link", { name: "Email logs" })).toHaveAttribute("href", "/emails");
    // Submit an order isn't in the menu: it opens from the Dashboard and Requests.
    expect(within(pagesOf("Orders")).queryByRole("link", { name: "Submit an order" })).not.toBeInTheDocument();
  });

  it("shows the count that needs attention on a closed group, and not once it's open", async () => {
    role = "admin";
    const user = userEvent.setup();
    renderLayout("/dashboard");
    const orders = screen.getByRole("button", { name: /^Orders/ });
    expect(orders).toHaveAttribute("aria-expanded", "false");
    expect(orders).toHaveTextContent("Orders(7)"); // the New orders orders
    await user.click(orders);
    expect(orders).toHaveTextContent(/^Orders$/);
  });

  it("keeps one group open at a time", async () => {
    role = "admin";
    const user = userEvent.setup();
    renderLayout("/email-settings");
    const settings = screen.getByRole("button", { name: "Settings" });
    const orders = screen.getByRole("button", { name: /^Orders/ });
    expect(settings).toHaveAttribute("aria-expanded", "true");
    expect(orders).toHaveAttribute("aria-expanded", "false");
    await user.click(orders);
    expect(orders).toHaveAttribute("aria-expanded", "true");
    expect(settings).toHaveAttribute("aria-expanded", "false");
    await user.click(orders);
    expect(orders).toHaveAttribute("aria-expanded", "false");
    expect(settings).toHaveAttribute("aria-expanded", "false");
  });
});

describe("an order's page", () => {
  // Stands in for the order page: it claims the list the order is on.
  function OrderInProduction() {
    useMenuPage("production-orders");
    return <Link to="/customs">Back to New</Link>;
  }

  it("highlights the list the order is on, not New orders, and lets go when it closes", async () => {
    role = "club";
    const user = userEvent.setup();
    render(
      <NoticeProvider>
        <MemoryRouter initialEntries={["/customs/o1"]}>
          <Routes>
            <Route element={<Layout />}>
              <Route path="customs/:id" element={<OrderInProduction />} />
              <Route path="customs" element={<p>New list</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </NoticeProvider>,
    );
    const item = (name: RegExp) => screen.getByRole("link", { name });
    expect(item(/^In production/)).toHaveClass("active");
    expect(item(/^New orders/)).not.toHaveClass("active");
    expect(item(/^New orders/)).toHaveAttribute("aria-current", "false");

    await user.click(screen.getByRole("link", { name: "Back to New" }));
    expect(item(/^New orders/)).toHaveClass("active");
    expect(item(/^In production/)).not.toHaveClass("active");
  });
});

describe("the version", () => {
  it("shows as the menu's last line, under What's new, as plain text", () => {
    renderLayout();
    const menu = screen.getByRole("navigation", { name: "Main menu" });
    const version = within(menu).getByText(`Version ${APP_VERSION}`);
    expect(version.closest("a")).toBeNull();
    expect(menu.lastElementChild).toContainElement(version);
    expect(screen.queryByRole("link", { name: `Version ${APP_VERSION}` })).not.toBeInTheDocument();
  });

  it("marks What's new in the menu until its notes are opened", () => {
    role = "admin"; // the newest version may have no notes for factory users
    const { unmount } = renderLayout();
    expect(screen.getByRole("link", { name: /What's new/ }).querySelector(".new-marker")).toBeInTheDocument();
    unmount();
    markVersionSeen();
    renderLayout();
    expect(screen.getByRole("link", { name: /What's new/ }).querySelector(".new-marker")).not.toBeInTheDocument();
  });

  it("puts the User guide, What's new and Bug reports under Help, out of the main menu, What's new marked New", () => {
    role = "admin"; // the newest version may have no notes for factory users
    renderLayout();
    const help = screen.getByRole("navigation", { name: "Help" });
    for (const name of ["User guide", "What's new", "Bugs & suggestions"]) {
      expect(within(help).getByRole("link", { name: new RegExp(name) })).toBeInTheDocument();
      expect(within(screen.getByRole("navigation", { name: "Main menu" })).queryByRole("link", { name: new RegExp(name) })).not.toBeInTheDocument();
    }
    expect(within(help).getByRole("link", { name: /What's new/ }).querySelector(".new-marker")).toBeInTheDocument();
  });
});

describe("Bugs & suggestions in the menu", () => {
  const show = (path: string) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NoticeProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/order" element={<input aria-label="Quantity" />} />
                <Route path="/bugs" element={<p>All the reports</p>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </NoticeProvider>
      </QueryClientProvider>,
    );

  it("opens the report form over the page, keeping what was typed on both", async () => {
    const user = userEvent.setup();
    show("/order");
    await user.type(screen.getByLabelText("Quantity"), "25");
    await user.click(screen.getByRole("link", { name: "Bugs & suggestions" }));

    const dialog = screen.getByRole("dialog", { name: "Report a bug" });
    await user.type(within(dialog).getByPlaceholderText(/The Save button/), "Sizes missing");
    // Switching to a suggestion keeps the title.
    await user.click(within(dialog).getByRole("button", { name: "Suggest a feature" }));
    expect(screen.getByRole("dialog", { name: "Suggest a feature" })).toBeInTheDocument();
    expect(within(dialog).getByDisplayValue("Sizes missing")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Quantity")).toHaveValue("25");
  });

  it("goes to the list from the window", async () => {
    const user = userEvent.setup();
    show("/order");
    await user.click(screen.getByRole("link", { name: "Bugs & suggestions" }));
    await user.click(screen.getByRole("link", { name: /See all reports/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("All the reports")).toBeInTheDocument();
  });
});
