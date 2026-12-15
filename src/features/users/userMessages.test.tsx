import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MessageBar, isShowing } from "./userMessages";

let message: Record<string, unknown> | null = null;
const rpc = vi.fn(async () => {
  if (message) message = { ...message, read_at: "2026-12-15T10:00:00Z" };
  return { data: null, error: null };
});
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ userId: "u1" }) }));
vi.mock("../../lib/viewAs", () => ({ readViewAs: () => null }));
vi.mock("../../lib/supabase", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpc(...(args as [])),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: message, error: null }) }) }) }),
  },
  unwrap: ({ data }: { data: unknown }) => data,
}));

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MessageBar />
    </QueryClientProvider>,
  );

describe("MessageBar", () => {
  beforeEach(() => {
    rpc.mockClear();
    message = { user_id: "u1", body: "Please upload the job sheet", created_by_name: "Franck Tetard", created_at: "2026-12-15T09:00:00Z", read_at: null, show_until: null };
  });

  it("shows the message and who wrote it, and Got it closes it for good", async () => {
    show();
    expect(await screen.findByText("Please upload the job sheet")).toBeTruthy();
    expect(screen.getByText(/From Franck Tetard/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    await waitFor(() => expect(screen.queryByText("Please upload the job sheet")).toBeNull());
    expect(rpc).toHaveBeenCalledWith("read_my_message");
  });

  it("shows nothing once read, or with no message", async () => {
    message = null;
    const { container } = show();
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).toBe("");
  });
});

describe("isShowing", () => {
  it("hides read messages and ones past their date", () => {
    expect(isShowing({ read_at: null, show_until: null })).toBe(true);
    expect(isShowing({ read_at: "2026-12-15T10:00:00Z", show_until: null })).toBe(false);
    expect(isShowing({ read_at: null, show_until: "2020-01-01" })).toBe(false);
    expect(isShowing({ read_at: null, show_until: "2999-01-01" })).toBe(true);
  });
});
