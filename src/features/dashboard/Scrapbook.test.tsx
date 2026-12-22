import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Scrapbook } from "./Scrapbook";

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ userId: "me", role: "admin" }) }));

// The stored Scrapbook, as the database would give it back.
let stored: { body: string; updated_at: string } | null = null;
const saves: string[] = [];
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    from: () => ({ select: () => ({ maybeSingle: async () => ({ data: stored, error: null }) }) }),
    rpc: (_name: string, { body }: { body: string }) => ({
      single: async () => {
        saves.push(body);
        stored = { body, updated_at: `2026-12-22T0${saves.length}:00:00Z` };
        return { data: stored, error: null };
      },
    }),
  },
}));
vi.mock("../../data/queries", async (original) => {
  const actual = await original<typeof import("../../data/queries")>();
  const { useQuery } = await import("@tanstack/react-query");
  return { ...actual, useScrapbook: () => useQuery({ queryKey: actual.keys.scrapbook, queryFn: async () => stored }) };
});
// A plain box in place of the formatted one.
vi.mock("../../components/RichTextEditor", () => ({
  default: ({ initial, onChange }: { initial?: string; onChange: (v: string) => void }) => (
    <textarea aria-label="Scrapbook" defaultValue={initial} onChange={(e) => onChange(e.target.value)} />
  ),
}));

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Scrapbook />
    </QueryClientProvider>,
  );

beforeEach(() => {
  localStorage.clear();
  saves.length = 0;
  stored = { body: "<p>Roadmap</p><p>Line 2</p>", updated_at: "2026-12-14T10:01:00Z" };
});

describe("Scrapbook", () => {
  it("opens folded and read-only, with when it was saved", async () => {
    show();
    expect(await screen.findByText("Roadmap")).toBeInTheDocument();
    expect(screen.getByText(/^Saved Dec 14, 2026/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("remembers Expand for next time", async () => {
    const user = userEvent.setup();
    const first = show();
    await user.click(await screen.findByRole("button", { name: "Expand" }));
    expect(screen.getByRole("button", { name: "Collapse" })).toBeInTheDocument();
    first.unmount();
    show();
    expect(await screen.findByRole("button", { name: "Collapse" })).toBeInTheDocument();
  });

  it("saves the edit with Done and shows the new time", async () => {
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const box = await screen.findByRole("textbox", { name: "Scrapbook" });
    await user.clear(box);
    await user.type(box, "<p>New idea</p>");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("textbox")).not.toBeInTheDocument());
    expect(saves.at(-1)).toBe("<p>New idea</p>");
    expect(screen.getByText("New idea")).toBeInTheDocument();
    expect(screen.queryByText(/^Saved Dec 14, 2026/)).not.toBeInTheDocument();
  });

  it("leaves the text as it was with Cancel, even after it saved itself", async () => {
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const box = await screen.findByRole("textbox", { name: "Scrapbook" });
    await user.type(box, " typo");
    // Waits for the save a moment after typing stops.
    await waitFor(() => expect(saves).toHaveLength(1), { timeout: 3000 });
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("textbox")).not.toBeInTheDocument());
    expect(stored?.body).toBe("<p>Roadmap</p><p>Line 2</p>");
    expect(screen.getByText("Roadmap")).toBeInTheDocument();
  });

  it("doesn't undo over someone else's change made while editing", async () => {
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    await user.type(await screen.findByRole("textbox", { name: "Scrapbook" }), " mine");
    await waitFor(() => expect(saves).toHaveLength(1), { timeout: 3000 });
    // The linked account writes meanwhile.
    stored = { body: "<p>From the bot</p>", updated_at: "2026-12-22T09:00:00Z" };
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText(/Not undone/)).toBeInTheDocument();
    expect(stored?.body).toBe("<p>From the bot</p>");
  });
});
