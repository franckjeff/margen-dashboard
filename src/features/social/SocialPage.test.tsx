import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useParams } from "react-router";
import { ConfirmProvider } from "../../components/Confirm";
import { NoticeBar, NoticeProvider } from "../../components/Notice";
import { keys } from "../../data/queries";
import { resetUiState } from "../../lib/uiState";
import { PostPage } from "./PostPage";
import { SocialPage } from "./SocialPage";

let signedIn = { userId: "me", role: "admin" };
let automation = false;
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));
const done = (data: unknown) => ({ data, isPending: false, isError: false, isSuccess: true, status: "success" });
const events = [
  { id: "race", name: "KIRA Race #1", event_date: "2027-01-10", end_date: "2027-01-11" },
];
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useEvents: () => done(events),
  useProfile: () => done({ automation }),
}));
vi.mock("../notes/NotesSection", () => ({ NotesSection: () => <p>Notes box</p> }));
vi.mock("../../components/RecordHistory", () => ({ RecordHistory: () => <p>History box</p> }));

let failing: string[] = [];
const uploads: string[] = [];
vi.mock("../../lib/pictures", async (original) => ({
  ...(await original<typeof import("../../lib/pictures")>()),
  pictureLink: async (id: string) => `https://r2.test/${id}`,
  uploadSocialPicture: async (file: File) => {
    if (failing.includes(file.name)) throw new Error("Too big");
    uploads.push(file.name);
    return `new-${file.name}`;
  },
}));

type Row = Record<string, unknown>;
const post = (id: string, option: string, extra: Row = {}): Row => ({
  id, option, slot_id: "s1", type: "post", category: "product", title: `Post ${option}`, caption: "Hello", hashtags: null, mentions: null, product_name: null,
  product_link: null, internal_notes: null, ratio: "4:5", status: "draft", posted_link: null, posted_at: null, version: 3, created_by: "mk", created_by_name: "Mia",
  files: [{ id: `f-${id}`, name: "a.jpg", sort_order: 1 }], reactions: [], ...extra,
});
const slot = (id: string, post_date: string, posts: Row[], extra: Row = {}): Row => ({ id, post_date, post_time: "18:00:00", event_id: null, posts, ...extra });
let slots: Row[] = [];
const calls: { fn: string; args: Row }[] = [];
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    from: () => ({ select: () => ({ order: () => ({ order: () => ({ range: () => Promise.resolve({ data: structuredClone(slots), error: null }) }) }) }) }),
    rpc: (fn: string, args: Row) => (calls.push({ fn, args }), fn === "delete_social_post" && (slots = []), Promise.resolve({ data: fn === "save_social_post" ? (args.post_id ?? "made") : null, error: null })),
  },
}));

const Where = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
};
const Post = ({ editing }: { editing?: boolean }) => <PostPage id={useParams().id!} editing={editing} />;
function show(at: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <NoticeProvider>
        <ConfirmProvider>
          <MemoryRouter initialEntries={[at]}>
            <NoticeBar />
            <Where />
            <Routes>
              <Route path="/social" element={<SocialPage view="calendar" />} />
              <Route path="/social/upcoming" element={<SocialPage view="upcoming" />} />
              <Route path="/social/review" element={<SocialPage view="review" />} />
              <Route path="/social/:id" element={<Post />} />
              <Route path="/social/:id/edit" element={<Post editing />} />
            </Routes>
          </MemoryRouter>
        </ConfirmProvider>
      </NoticeProvider>
    </QueryClientProvider>,
  );
  return client;
}
const where = () => document.querySelector("output")!.textContent;
const day = (name: RegExp) => screen.getByRole("group", { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T04:00:00Z") });
  signedIn = { userId: "me", role: "admin" };
  automation = false;
  failing = [];
  uploads.length = 0;
  calls.length = 0;
  resetUiState();
  URL.createObjectURL = (f) => `blob:${(f as File).name}`;
  URL.revokeObjectURL = () => {};
  slots = [slot("s1", "2027-01-08", [post("a", "A", { status: "pending" }), post("b", "B", { status: "pending" })])];
});
afterEach(() => vi.useRealTimers());

describe("the calendar", () => {
  it("shows a slot's options as one entry, and an event on each of its days", async () => {
    show("/social?month=2027-01");
    const friday = await screen.findByRole("group", { name: /January 8/ });
    expect(within(friday).getAllByRole("link", { name: /Hong Kong time/ })).toHaveLength(1);
    expect(within(friday).getByText("2 options")).toBeInTheDocument();
    expect(within(day(/January 10/)).getByText("KIRA Race #1")).toBeInTheDocument();
    expect(within(day(/January 11/)).getByText("KIRA Race #1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Events" }));
    expect(screen.queryByText("KIRA Race #1")).not.toBeInTheDocument();
    expect(where()).toContain("events=off");
  });
  it("never hides a post without saying so", async () => {
    slots = [1, 2, 3, 4].map((n) => slot(`s${n}`, "2027-01-10", [post(`p${n}`, "A", { title: `Plan ${n}` })]));
    show("/social?month=2027-01");
    await screen.findByText("Plan 1");
    // Three of the four posts, and the event: two more.
    await userEvent.click(screen.getByRole("button", { name: /2 more on/ }));
    expect(within(screen.getByRole("dialog")).getByText("Plan 4")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByText("KIRA Race #1")).toBeInTheDocument();
  });
  it("starts a post on the day whose empty part is clicked", async () => {
    show("/social?month=2027-01");
    fireEvent.click(await screen.findByRole("group", { name: /January 20/ }));
    expect(where()).toBe("/social/new?date=2027-01-20");
    expect(screen.getByLabelText(/^Date/)).toHaveValue("2027-01-20");
  });
  it("filters, and says how many wait for approval", async () => {
    show("/social?month=2027-01&status=draft");
    expect(await screen.findByRole("link", { name: "2 awaiting approval" })).toBeInTheDocument();
    expect(screen.queryByText("2 options")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("2 options")).toBeInTheDocument();
  });
});

it("refetches options that hold each other without freezing", async () => {
  const client = show("/social/a");
  await screen.findByText("Hello");
  slots = [slot("s1", "2027-01-08", [post("a", "A", { caption: "Changed" }), post("b", "B")])];
  await act(() => client.invalidateQueries({ queryKey: keys.social }));
  expect(await screen.findByText("Changed")).toBeInTheDocument();
});

it("Upcoming groups by day, leaves out the past until asked, and searches captions", async () => {
  slots = [slot("old", "2026-12-20", [post("o", "A", { title: "Old one" })]), slot("s1", "2027-01-01", [post("a", "A", { title: "New year", caption: "Fresh start" })])];
  show("/social/upcoming");
  expect(await screen.findByRole("heading", { name: /in 9 days/ })).toBeInTheDocument();
  expect(screen.queryByText("Old one")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("checkbox", { name: "Show past" }));
  expect(screen.getByText("Old one")).toBeInTheDocument();
  await userEvent.type(screen.getByRole("searchbox"), "fresh");
  expect(screen.queryByText("Old one")).not.toBeInTheDocument();
  expect(screen.getByText("New year")).toBeInTheDocument();
});

it("goes back to the calendar once a post is deleted", async () => {
  slots = [slot("s1", "2027-01-08", [post("a", "A")])];
  show("/social/a");
  await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(where()).toMatch(/^\/social(\?|$)/));
});

describe("approval", () => {
  it("an admin chooses a winner after seeing what happens to the others", async () => {
    show("/social/review");
    const b = await screen.findByRole("article", { name: "Option B: Post B" });
    await userEvent.click(within(b).getByRole("checkbox", { name: "Winner" }));
    await userEvent.click(screen.getByRole("button", { name: "Choose B" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Will be marked Not selected, but kept:A: Post A".replace(":A", ": A"));
    await userEvent.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() => expect(calls.some((c) => c.fn === "choose_social_posts")).toBe(true));
    expect(calls.find((c) => c.fn === "choose_social_posts")!.args).toMatchObject({ slot_id: "s1", winners: ["b"] });
  });
  it("asking for changes needs a comment", async () => {
    slots = [slot("s1", "2027-01-08", [post("a", "A", { status: "pending" })])];
    show("/social/a");
    await userEvent.click(await screen.findByRole("button", { name: "Ask for changes" }));
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/What should change/), "Brighter photo");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(calls).toContainEqual({ fn: "set_social_status", args: expect.objectContaining({ new_status: "changes_requested", note: "Brighter photo", expected_version: 3 }) }));
  });
  it.each([
    ["Marketing", "marketing", false],
    ["an automation account with admin access", "admin", true],
  ])("%s can't approve", async (_, role, auto) => {
    signedIn = { userId: "me", role };
    automation = auto;
    slots = [slot("s1", "2027-01-08", [post("a", "A", { status: "pending" })])];
    show("/social/review");
    const card = await screen.findByRole("article");
    expect(within(card).queryByRole("button", { name: /Approve|Ask for changes/ })).not.toBeInTheDocument();
    expect(within(card).getByText(/Waiting for an admin/)).toBeInTheDocument();
  });
  it("a Reel without a video can't be submitted", async () => {
    slots = [slot("s1", "2027-01-08", [post("a", "A", { type: "reel", ratio: "9:16", files: [] })])];
    show("/social/a");
    expect(await screen.findByText(/A Reel needs a video/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit for approval" })).not.toBeInTheDocument();
  });
});

describe("the post form", () => {
  const jpeg = (name: string) => new File(["x"], name, { type: "image/jpeg" });
  it("adds several pictures as a carousel, in the order chosen", async () => {
    show("/social/new?date=2027-02-01");
    await userEvent.upload(await screen.findByLabelText("Add pictures"), [jpeg("one.jpg"), jpeg("two.jpg")]);
    expect(screen.getByLabelText(/^Type/)).toHaveValue("carousel");
    await userEvent.click(screen.getByRole("button", { name: "Move picture 2 earlier" }));
    await userEvent.type(screen.getByLabelText(/^Title/), "Launch");
    await userEvent.selectOptions(screen.getByLabelText(/^Category/), "product");
    await userEvent.click(screen.getByRole("button", { name: "Add post" }));
    await waitFor(() => expect(where()).toBe("/social/made"));
    expect(calls.find((c) => c.fn === "order_social_files")!.args).toEqual({ post_id: "made", file_ids: ["new-two.jpg", "new-one.jpg"] });
  });
  it("keeps the post and says so when a picture fails", async () => {
    failing = ["two.jpg"];
    show("/social/new?date=2027-02-01");
    await userEvent.upload(await screen.findByLabelText("Add pictures"), [jpeg("one.jpg"), jpeg("two.jpg")]);
    await userEvent.type(screen.getByLabelText(/^Title/), "Launch");
    await userEvent.selectOptions(screen.getByLabelText(/^Category/), "product");
    await userEvent.click(screen.getByRole("button", { name: "Add post" }));
    expect(await screen.findByText(/1 picture couldn't be added. two.jpg: Too big/)).toBeInTheDocument();
    expect(uploads).toEqual(["one.jpg"]);
  });
  it("takes at most 20 pictures", async () => {
    show("/social/new?date=2027-02-01");
    await userEvent.upload(await screen.findByLabelText("Add pictures"), Array.from({ length: 21 }, (_, i) => jpeg(`${i}.jpg`)));
    expect(screen.getAllByRole("button", { name: /^Remove picture/ })).toHaveLength(20);
    expect(screen.getByText(/1 picture left out/)).toBeInTheDocument();
  });
  it("stops at 2,200 characters", async () => {
    show("/social/new?date=2027-02-01");
    fireEvent.change(await screen.findByLabelText(/^Caption/), { target: { value: "x".repeat(2201) } });
    expect(screen.getByRole("button", { name: "Add post" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Caption/), { target: { value: "x".repeat(2200) } });
    expect(screen.getByRole("button", { name: "Add post" })).toBeEnabled();
  });
  it("warns before changing an approved post, but not for its internal notes", async () => {
    slots = [slot("s1", "2027-01-08", [post("a", "A", { status: "approved" })])];
    show("/social/a/edit");
    await userEvent.type(await screen.findByLabelText(/^Internal notes/), "Ask Kai");
    await userEvent.type(screen.getByLabelText(/^Caption/), " again");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("already approved");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(calls).toHaveLength(0);
    fireEvent.change(screen.getByLabelText(/^Caption/), { target: { value: "Hello" } });
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(where()).toBe("/social/a"));
    // Saved against the version that was opened, so someone else's change isn't overwritten.
    expect(calls[0]).toMatchObject({ fn: "save_social_post", args: { post_id: "a", expected_version: 3 } });
  });
});
