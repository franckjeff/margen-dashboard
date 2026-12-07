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
vi.mock("../lib/supabase", () => ({ supabase: { auth: { signOut: vi.fn() } } }));
vi.mock("../data/queries", () => ({
  hasMenuCount: (page: string) => ["customs", "production-orders", "shipped-orders", "archived-orders", "my-contacts"].includes(page),
  useMenuCount: (page: string) => ({ data: { customs: 7, "production-orders": 4, "shipped-orders": 5, "archived-orders": 3, "my-contacts": 2 }[page] }),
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
    const admin = screen.getByRole("button", { name: "Admin" });
    expect(admin).toHaveAttribute("title", "Admin");

    await user.click(admin);
    expect(sidebar()).not.toHaveClass("collapsed");
    expect(screen.getByRole("button", { name: "Admin" })).toHaveAttribute("aria-expanded", "true");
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
  it("show beside the menu items that have one", () => {
    renderLayout();
    expect(screen.getByRole("link", { name: /^New/ })).toHaveTextContent("New(7)");
    expect(screen.getByRole("link", { name: /In Production/ })).toHaveTextContent("In Production(4)");
    expect(screen.getByRole("link", { name: /Shipped/ })).toHaveTextContent("Shipped(5)");
    expect(screen.getByRole("link", { name: /Cancelled & Archived/ })).toHaveTextContent("Cancelled & Archived(3)");
    expect(screen.getByRole("link", { name: /Contacts/ })).toHaveTextContent("Contacts(2)");
  });
});

describe("the Dealer, Athlete, Marketing and Designer menus", () => {
  it.each([
    ["dealer", ["Events"], []],
    ["athlete", ["My athlete page", "Events"], ["What's new"]],
    ["designer", ["My tasks"], []],
  ])("gives %s users the Dashboard, %j, the User guide, %j and Bug reports", (r, pages, about) => {
    role = r;
    markVersionSeen(); // so What's new reads plainly, without its New mark, whatever the newest release says
    renderLayout("/dashboard");
    const links = within(screen.getByRole("navigation", { name: "Main menu" }))
      .getAllByRole("link")
      .map((a) => a.textContent);
    expect(links).toEqual(["Dashboard", ...pages, "User guide", ...about, "Bug reports"]);
    expect(document.querySelector(".new-marker")).toBeNull();
  });

  it("gives marketing users My tasks, Events, Calls, Athletes and What's new", () => {
    role = "marketing";
    markVersionSeen();
    renderLayout("/dashboard");
    const links = within(screen.getByRole("navigation", { name: "Main menu" }))
      .getAllByRole("link")
      .map((a) => a.textContent);
    expect(links).toEqual(["Dashboard", "My tasks", "Events", "Calls", "Athletes", "User guide", "What's new", "Bug reports"]);
  });
});

describe("the admin menu", () => {
  it("lists Email settings and Email logs in Admin, and Items in Entities", () => {
    role = "admin";
    renderLayout("/email-settings");
    const pagesOf = (group: string) =>
      document.getElementById(screen.getByRole("button", { name: group }).getAttribute("aria-controls")!)!;
    const settings = within(pagesOf("Admin")).getByRole("link", { name: "Email settings" });
    expect(settings).toHaveAttribute("href", "/email-settings");
    expect(settings).toHaveClass("active");
    expect(within(pagesOf("Admin")).getByRole("link", { name: "Email logs" })).toHaveAttribute("href", "/emails");
    expect(within(pagesOf("Entities")).getByRole("link", { name: "Items" })).toHaveAttribute("href", "/items");
    expect(within(pagesOf("Custom Orders")).queryByRole("link", { name: "Items" })).not.toBeInTheDocument();
    // Submit an order isn't in the menu: it opens from the Dashboard and Order requests.
    expect(within(pagesOf("Custom Orders")).queryByRole("link", { name: "Submit an order" })).not.toBeInTheDocument();
  });
});

describe("an order's page", () => {
  // Stands in for the order page: it claims the list the order is on.
  function OrderInProduction() {
    useMenuPage("production-orders");
    return <Link to="/customs">Back to New</Link>;
  }

  it("highlights the list the order is on, not New, and lets go when it closes", async () => {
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
    expect(item(/^In Production/)).toHaveClass("active");
    expect(item(/^New/)).not.toHaveClass("active");
    expect(item(/^New/)).toHaveAttribute("aria-current", "false");

    await user.click(screen.getByRole("link", { name: "Back to New" }));
    expect(item(/^New/)).toHaveClass("active");
    expect(item(/^In Production/)).not.toHaveClass("active");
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

  it("puts the User guide, What's new and Bug reports under About this app, marked New while it's closed", async () => {
    role = "admin"; // the newest version may have no notes for factory users
    const user = userEvent.setup();
    renderLayout();
    const group = screen.getByRole("button", { name: /About this app/ });
    const pages = document.getElementById(group.getAttribute("aria-controls")!)!;
    for (const name of ["User guide", "What's new", "Bug reports"]) {
      expect(within(pages).getByRole("link", { name: new RegExp(name) })).toBeInTheDocument();
    }
    expect(group.querySelector(".new-marker")).toBeInTheDocument();
    await user.click(group);
    expect(group.querySelector(".new-marker")).not.toBeInTheDocument();
  });
});
