import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { NoticeBar, NoticeProvider } from "../../components/Notice";
import type { Task } from "../../data/queries";
import { DesignFiles } from "./DesignFiles";
import { FolderPick, folderProblem } from "./FolderPick";

const signedIn = vi.hoisted(() => ({ userId: "dan", role: "designer" }));
const server = vi.hoisted(() => ({ call: vi.fn(), rpc: vi.fn(), rows: {} as Record<string, unknown[]>, send: vi.fn() }));

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));
vi.mock("../orders/orderFileUpload", async (original) => ({ ...(await original<object>()), sendFile: server.send }));
const upload = vi.hoisted(() => vi.fn());
vi.mock("../../lib/pictures", async (original) => ({ ...(await original<object>()), uploadPicture: upload, pictureLink: async (id: string) => `https://pictures/${id}` }));
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<object>()),
  supabase: {
    functions: { invoke: async (_: string, { body }: { body: Record<string, unknown> }) => {
      try {
        return { data: await server.call(body), error: null };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message, context: { json: async () => ({ error: (e as Error).message }) } } };
      }
    } },
    rpc: async (name: string, args: object) => {
      if (name === "project_people") return { data: server.rows.people ?? [], error: null };
      server.rpc(name, args);
      return { data: null, error: null };
    },
    from: (table: string) => {
      const rows = () => ({ data: server.rows[table] ?? [], error: null });
      const one = async () => ({ data: server.rows[table]?.[0] ?? null, error: null });
      const query = { select: () => query, eq: () => query, is: () => query, in: () => query, single: one, maybeSingle: one, range: async () => rows(), order: () => Object.assign(Promise.resolve(rows()), { order: () => query }) };
      return query;
    },
  },
}));

const access = { designer_id: "dan", designer_name: "Dan", state: null, location_id: "l1", folder_id: "f", root_id: "root", path: "DESIGN/Dan/Kit", can_add: true, can_choose: false, can_delete: false, can_send: true, reviewer_id: "sam", reviewer_name: "Sam" };
const version = (n: number, status: string | null = null) => ({ id: `v${n}`, name: `V${n}`, items: 1, status });
const overview = (extra: object = {}) => ({ access, needs_folder: false, web_url: null, trail: [{ id: "root", name: "Dan" }, { id: "f", name: "Kit" }], versions: [version(2), version(1)], review: null, latest_files: ["logo.ai"], ...extra });
const folder = (id: string) => ({ id, name: id, web_url: null, can_add: true, folders: id === "f" ? [{ id: "v1", name: "V1", items: 1, can_delete: true }, { id: "v2", name: "V2", items: 1, can_delete: false }] : [], files: [] });
const review = (extra: object = {}) => ({ id: "r1", task_id: "t", version_folder_id: "v2", version_name: "V2", files: [{ id: "x", name: "logo.ai", size: 5 }], message: "Have a look", status: "in_review", sent_by_name: "Dan", sent_at: "2026-12-29T10:00:00Z", reviewer_id: "sam", reviewer_name: "Sam", decided_by_name: null, decided_at: null, note: null, ...extra });
const task = (state: string | null = null, reviewer: string | null = null) => ({ id: "t", title: "Kit", number: 1, status: "todo", design: { designer_id: "dan", designer_name: "Dan", location_id: "l1", folder_id: "f", path: "DESIGN/Dan/Kit", state, reviewer_id: reviewer, reviewer_name: "Sam" } }) as unknown as Task;

function show(what: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NoticeProvider>
        <NoticeBar />
        <MemoryRouter>{what}</MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );
}
// The function's answers, by action; uploads give each file its own id.
function serve(answers: Record<string, unknown>) {
  server.call.mockImplementation(async (body: { action: string; folder_id?: string; name?: string }) => {
    if (body.action in answers) {
      const a = answers[body.action];
      if (a instanceof Error) throw a;
      return a;
    }
    if (body.action === "folder") return folder(body.folder_id!);
    if (body.action === "upload") return { upload_url: `https://up/${body.name}` };
    if (body.action === "uploaded") return { name: "logo.ai" };
    if (body.action === "new_version") return { id: "v9", name: "V9" };
    return {};
  });
}
const file = (name = "logo.ai") => new File(["12345"], name);
const drop = (el: Element, files: File[]) => fireEvent.drop(el, { dataTransfer: { files, types: ["Files"] } });
const uploads = () => server.call.mock.calls.map(([b]) => b).filter((b) => b.action === "upload");
const uploadsTo = () => uploads().map((b) => b.folder_id);
const section = () => screen.getByRole("heading", { name: "Design files" }).closest("section")!;

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(signedIn, { userId: "dan", role: "designer" });
  server.rows = {};
  server.send.mockResolvedValue("item");
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("adding design files", () => {
  it("sends files dropped on the section to the latest version, which it names first", async () => {
    serve({ overview: overview() });
    show(<DesignFiles task={task()} />);
    expect(await screen.findByText("Or drop your design here to add it to V2.")).toBeInTheDocument();
    drop(section(), [file(), file("b.ai")]);
    await waitFor(() => expect(uploadsTo()).toEqual(["v2", "v2"]));
    expect(await screen.findByText(/Added 2 files to V2/)).toBeInTheDocument();
  });

  it("starts V1 when there's no version yet", async () => {
    serve({ overview: overview({ versions: [], latest_files: [] }), new_version: { id: "v1", name: "V1" } });
    show(<DesignFiles task={task()} />);
    await screen.findByText(/to add it to V1/);
    drop(section(), [file()]);
    await waitFor(() => expect(uploadsTo()).toEqual(["v1"]));
  });

  it("asks before adding to an older version, and adds nothing on Cancel", async () => {
    serve({ overview: overview() });
    show(<DesignFiles task={task()} />);
    await userEvent.click(await screen.findByRole("button", { name: /^V1/ }));
    const input = await screen.findByLabelText("Add files to V1");
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    await userEvent.upload(input as HTMLInputElement, file());
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("V2 is the latest version"));
    expect(uploadsTo()).toEqual([]);
    await userEvent.upload(input as HTMLInputElement, file());
    await waitFor(() => expect(uploadsTo()).toEqual(["v1"]));
  });

  it("puts files in a new version when the latest is approved", async () => {
    serve({ overview: overview({ versions: [version(2, "approved"), version(1)], latest_files: [] }) });
    show(<DesignFiles task={task("approved")} />);
    await screen.findByText(/to add it to a new version/);
    drop(section(), [file()]);
    await waitFor(() => expect(uploadsTo()).toEqual(["v9"]));
  });

  it.each([
    ["Update V2", "v2", true],
    ["New version", "v9", undefined],
  ])("after changes were asked for, %s decides where files go", async (button, folder, replace) => {
    serve({ overview: overview({ versions: [version(2, "changes_requested"), version(1)] }), upload: { upload_url: "https://up", replaces: Boolean(replace) } });
    show(<DesignFiles task={task("changes_requested")} />);
    await screen.findByText(/to add it to V2 or a new version/);
    drop(section(), [file()]);
    const box = await screen.findByRole("dialog", { name: "Update V2, or start a new version?" });
    expect(uploadsTo()).toEqual([]);
    await userEvent.click(within(box).getByRole("button", { name: button }));
    await waitFor(() => expect(uploadsTo()).toEqual([folder]));
    expect(uploads()[0].replace).toBe(replace);
    expect(await screen.findByText(replace ? /Replaced 1 file in V2/ : /Added 1 file to V9/)).toBeInTheDocument();
  });

  it.each([
    ["Replace", true],
    ["Keep both", undefined],
  ])("asks when the name is already there: %s", async (button, replace) => {
    const there = { id: "x", name: "LOGO.ai", size: 5, modified_at: null, added_by: "Dan", preview: null, can_delete: false };
    serve({ overview: overview({ versions: [version(2)] }), folder: { ...folder("v2"), files: [there] } });
    show(<DesignFiles task={task()} />);
    await screen.findByText(/to add it to V2/);
    drop(section(), [file(), file("new.ai")]);
    const box = await screen.findByRole("dialog", { name: "Already in V2" });
    expect(within(box).queryByText("new.ai")).toBeNull();
    await userEvent.click(within(box).getByRole("button", { name: button }));
    await waitFor(() => expect(uploads().map((u) => u.replace)).toEqual([replace, replace]));
  });

  it("keeps a failed file, with Try again", async () => {
    serve({ overview: overview() });
    server.send.mockRejectedValueOnce(new Error("The connection dropped during the upload."));
    show(<DesignFiles task={task()} />);
    await screen.findByText(/to add it to V2/);
    drop(section(), [file()]);
    expect(await screen.findByText("The connection dropped during the upload.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Added 1 file to V2/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("says when a file was kept under another name", async () => {
    serve({ overview: overview(), uploaded: { name: "logo 1.ai" } });
    show(<DesignFiles task={task()} />);
    await screen.findByText(/to add it to V2/);
    drop(section(), [file()]);
    expect(await screen.findByText(/logo\.ai was already there, so yours is logo 1\.ai/)).toBeInTheDocument();
  });
});

describe("deleting a file", () => {
  it("offers it only where the service allows it, and asks first", async () => {
    const f = (id: string, can_delete: boolean) => ({ id, name: `${id}.ai`, size: 5, modified_at: null, added_by: "Dan", preview: null, can_delete });
    serve({ overview: overview({ versions: [], latest_files: [] }), folder: { ...folder("f"), folders: [], files: [f("wrong", true), f("sent", false)] } });
    show(<DesignFiles task={task()} />);
    await screen.findByText("sent.ai");
    const buttons = screen.getAllByRole("button", { name: /^Delete/ });
    expect(buttons).toHaveLength(1);
    await userEvent.click(buttons[0]);
    expect(window.confirm).toHaveBeenLastCalledWith(expect.stringContaining("Delete wrong.ai?"));
    expect(await screen.findByText(/Deleted wrong\.ai/)).toBeInTheDocument();
    expect(server.call).toHaveBeenCalledWith({ action: "delete", task_id: "t", item_id: "wrong" });
  });
});

describe("deleting a folder", () => {
  const deleted = () => server.call.mock.calls.map(([b]) => b).filter((b) => b.action === "delete_folder");
  it("asks first, saying what goes with it, and only where the service allows it", async () => {
    serve({ overview: overview() });
    show(<DesignFiles task={task()} />);
    const button = await screen.findByRole("button", { name: "Delete folder V1" });
    expect(screen.queryByRole("button", { name: "Delete folder V2" })).toBeNull();
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    await userEvent.click(button);
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("Everything in it (1 item) is deleted too."));
    expect(deleted()).toEqual([]);
    await userEvent.click(button);
    expect(await screen.findByText(/Deleted V1\. It can be restored/)).toBeInTheDocument();
    expect(deleted()).toEqual([{ action: "delete_folder", task_id: "t", folder_id: "v1" }]);
  });

  it("closes an open folder while it's deleted, and never asks for it again", async () => {
    let gone = false;
    serve({ overview: overview() });
    const answer = server.call.getMockImplementation()!;
    server.call.mockImplementation(async (body: { action: string; folder_id?: string }) => {
      if (body.action === "delete_folder") {
        // OneDrive takes a moment, so the page has time to redraw.
        await new Promise((r) => setTimeout(r, 30));
        gone = true;
      }
      if (body.action === "folder" && body.folder_id === "f" && gone) return { ...folder("f"), folders: folder("f").folders.filter((f) => f.id !== "v1") };
      return answer(body);
    });
    show(<DesignFiles task={task()} />);
    await userEvent.click(await screen.findByRole("button", { name: /^V1/ }));
    const asked = () => server.call.mock.calls.filter(([b]) => b.action === "folder" && b.folder_id === "v1").length;
    await waitFor(() => expect(asked()).toBe(1));
    await userEvent.click(screen.getByRole("button", { name: "Delete folder V1" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Delete folder V1" })).toBeNull());
    expect(asked()).toBe(1);
  });

  it("says why when it's refused", async () => {
    serve({ overview: overview(), delete_folder: new Error("V1 holds another task's design, so it can't be deleted here.") });
    show(<DesignFiles task={task()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete folder V1" }));
    expect(await screen.findByText(/holds another task's design/)).toBeInTheDocument();
  });
});

describe("the task's folder", () => {
  it("says when a task needs one, and when it was deleted", async () => {
    serve({ overview: { access: { ...access, can_choose: true }, needs_folder: true, problem: "The task's folder was deleted, or moved out of the approved one." } });
    show(<DesignFiles task={task()} />);
    expect(await screen.findByText("Needs a folder.")).toBeInTheDocument();
    expect(screen.getByText(/was deleted/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose a folder" })).toBeInTheDocument();
  });

  it("says at once when a new folder's name wouldn't be taken", async () => {
    server.rows.design_locations = [{ id: "l1", designer_id: "dan", path: "DESIGN/Dan", removed_at: null }];
    serve({ pick: { id: "root", trail: [{ id: "root", name: "Dan" }], folders: [{ id: "o", name: "Outrigger" }] } });
    const chosen = vi.fn();
    show(<FolderPick designer={{ id: "dan", name: "Dan" }} title="Kit" onChange={chosen} />);
    const name = await screen.findByLabelText("New folder's name");
    await userEvent.clear(name);
    await userEvent.type(name, "What?");
    expect(screen.getByRole("alert")).toHaveTextContent("can't have any of these");
    await userEvent.clear(name);
    await userEvent.type(name, "OUTRIGGER/2027_1");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("DESIGN / Dan / OUTRIGGER / 2027_1")).toBeInTheDocument();
    expect(screen.getByText(/OUTRIGGER is already there/)).toBeInTheDocument();
    expect(chosen).toHaveBeenLastCalledWith({ location_id: "l1", folder_id: null, new_folder: "OUTRIGGER/2027_1" });
    await userEvent.clear(name);
    await userEvent.type(name, "LANAKILA/2027_1");
    expect(screen.getByText(/LANAKILA is new/)).toBeInTheDocument();
  });

  it("knows which folder choices would be refused", () => {
    const choice = (new_folder: string | null) => folderProblem({ location_id: "l1", folder_id: null, new_folder });
    expect(choice("V1")).toMatch(/versions/);
    expect(choice("What?")).toMatch(/can't have/);
    expect(choice("")).toMatch(/name/);
    expect([choice("Kit"), choice(null), folderProblem(null)]).toEqual([null, null, null]);
  });

  it("offers Try again when OneDrive doesn't answer", async () => {
    serve({ overview: new Error("OneDrive said no (503). Try again in a moment.") });
    show(<DesignFiles task={task()} />);
    expect(await screen.findByText(/OneDrive said no/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("offers only the folders approved for that Designer, and a new one named after the task", async () => {
    server.rows.design_locations = [
      { id: "l1", designer_id: "dan", path: "DESIGN/Dan", removed_at: null },
      { id: "l2", designer_id: "eve", path: "DESIGN/Eve", removed_at: null },
      { id: "l3", designer_id: "dan", path: "DESIGN/Old", removed_at: "2026-12-01" },
    ];
    serve({ pick: { id: "root", trail: [{ id: "root", name: "Dan" }], folders: [{ id: "k", name: "Kits" }] } });
    const chosen = vi.fn();
    show(<FolderPick designer={{ id: "dan", name: "Dan" }} title="Kit: 2027" onChange={chosen} />);
    const select = await screen.findByLabelText("Approved folder");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose a folder", "DESIGN / Dan"]);
    await waitFor(() => expect(chosen).toHaveBeenLastCalledWith({ location_id: "l1", folder_id: null, new_folder: "Kit- 2027" }));
    await userEvent.click(await screen.findByRole("button", { name: "Kits" }));
    await waitFor(() => expect(chosen).toHaveBeenLastCalledWith({ location_id: "l1", folder_id: "k", new_folder: "Kit- 2027" }));
  });
});

describe("the review", () => {
  it.each([
    ["no version", { versions: [], latest_files: [] }, "Start a version and add your design to it first."],
    ["an empty version", { latest_files: [] }, "Add your design to V2 first."],
    ["an approved version", { versions: [version(2, "approved")], latest_files: [] }, "V2 is approved: start a new version for your changes."],
    ["one that hasn't changed since changes were asked for", { versions: [version(2, "changes_requested")], latest_unchanged: true }, "Update V2, or start a new version, first."],
  ])("can't be asked for with %s", async (_, extra, why) => {
    serve({ overview: overview(extra) });
    show(<DesignFiles task={task()} />);
    expect(await screen.findByText(why)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send for review" })).toBeDisabled();
  });

  it("sends the latest version, with its files and a message", async () => {
    serve({ overview: overview(), send: { sent: "V2" } });
    show(<DesignFiles task={task()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Send for review" }));
    const box = screen.getByRole("dialog");
    expect(within(box).getByText("logo.ai")).toBeInTheDocument();
    expect(within(box).getByText("Sam")).toBeInTheDocument();
    await userEvent.type(within(box).getByRole("textbox"), "Bigger logo");
    await userEvent.click(within(box).getByRole("button", { name: "Send for review" }));
    await waitFor(() => expect(server.call).toHaveBeenCalledWith({ action: "send", task_id: "t", message: "Bigger logo" }));
  });

  it("asks which admin when the creator can't review, leaving out automation accounts", async () => {
    server.rows.people = [
      { id: "sam", first_name: "Sam", last_name: "T", role: "admin", automation: false },
      { id: "bot", first_name: "Bot", last_name: "B", role: "admin", automation: true },
      { id: "mia", first_name: "Mia", last_name: "M", role: "marketing", automation: false },
    ];
    serve({ overview: overview({ access: { ...access, reviewer_id: null, reviewer_name: null } }), send: {} });
    show(<DesignFiles task={task()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Send for review" }));
    const select = await screen.findByLabelText("Who should review it?");
    await waitFor(() => expect(within(select).getAllByRole("option")).toHaveLength(2));
    await userEvent.selectOptions(select, "sam");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Send for review" }));
    await waitFor(() => expect(server.call).toHaveBeenCalledWith(expect.objectContaining({ action: "send", reviewer_id: "sam" })));
  });

  const inReview = (changed: string[] = []) => overview({ access: { ...access, can_send: false }, versions: [version(2, "in_review")], review: { id: "r1", files: [{ id: "x", name: "logo.ai", size: 5, preview: null, large: null, sent: true }], changed } });

  it("lets its Designer withdraw, not decide", async () => {
    server.rows.design_reviews = [review()];
    serve({ overview: inReview() });
    show(<DesignFiles task={task("in_review", "sam")} />);
    await userEvent.click(await screen.findByRole("button", { name: "Withdraw" }));
    expect(server.rpc).toHaveBeenCalledWith("decide_design_review", { p_review: "r1", p_decision: "withdrawn", p_note: "" });
    expect(screen.queryByRole("button", { name: "Approve V2" })).toBeNull();
  });

  it("needs a note to ask for changes", async () => {
    Object.assign(signedIn, { userId: "sam", role: "admin" });
    server.rows.design_reviews = [review()];
    serve({ overview: inReview() });
    show(<DesignFiles task={task("in_review", "sam")} />);
    await userEvent.click(await screen.findByRole("button", { name: "Ask for changes" }));
    const box = screen.getByRole("dialog");
    expect(within(box).getByRole("button", { name: "Ask for changes" })).toBeDisabled();
    await userEvent.type(within(box).getByLabelText("What should change?"), "Wider stripes");
    await userEvent.click(within(box).getByRole("button", { name: "Ask for changes" }));
    expect(server.rpc).toHaveBeenCalledWith("decide_design_review", { p_review: "r1", p_decision: "changes_requested", p_note: "Wider stripes" });
  });

  it("sends the client's screenshots, dropped or pasted, with the changes, and stores none twice after a failure", async () => {
    URL.createObjectURL = () => "blob:preview";
    URL.revokeObjectURL = () => {};
    Object.assign(signedIn, { userId: "sam", role: "admin" });
    server.rows.design_reviews = [review()];
    serve({ overview: inReview() });
    show(<DesignFiles task={task("in_review", "sam")} />);
    await userEvent.click(await screen.findByRole("button", { name: "Ask for changes" }));
    const box = within(screen.getByRole("dialog"));
    const words = box.getByLabelText("What should change?");
    await userEvent.type(words, "Wider stripes");
    const shot = (name: string, type = "image/png") => new File(["x"], name, { type });
    drop(words, [shot("client.png"), shot("list.pdf", "application/pdf")]);
    expect(box.getByRole("alert")).toHaveTextContent("list.pdf isn't added");
    fireEvent.paste(words, { clipboardData: { files: [shot("pasted.png")], getData: () => "" } });
    expect(box.getAllByRole("img")).toHaveLength(2);
    upload.mockReset();
    upload.mockResolvedValueOnce("p1").mockRejectedValueOnce(new Error("Try again")).mockResolvedValueOnce("p2");
    await userEvent.click(box.getByRole("button", { name: "Ask for changes" }));
    await waitFor(() => expect(box.getByRole("button", { name: "Ask for changes" })).toBeEnabled());
    expect(server.rpc).not.toHaveBeenCalledWith("ask_design_changes", expect.anything());
    await userEvent.click(box.getByRole("button", { name: "Ask for changes" }));
    await waitFor(() => expect(server.rpc).toHaveBeenCalledWith("ask_design_changes", { p_review: "r1", p_note: "Wider stripes", p_pictures: ["p1", "p2"] }));
    expect(upload).toHaveBeenCalledTimes(3);
    expect(upload).toHaveBeenCalledWith(expect.any(File), { task_id: "t" });
  });

  it("shows the Designer the pictures of what to change, and keeps them once the next version is in", async () => {
    Object.assign(signedIn, { userId: "dan", role: "designer" });
    const asked = review({ id: "r0", version_name: "V1", status: "changes_requested", note: "Wider stripes", decided_by_name: "Sam", pictures: [{ id: "p1", name: "client.png" }] });
    server.rows.design_reviews = [asked];
    serve({ overview: overview() });
    const { unmount } = show(<DesignFiles task={task("changes_requested")} />);
    expect(await screen.findByRole("img", { name: "client.png" })).toHaveAttribute("src", "https://pictures/p1");
    unmount();
    server.rows.design_reviews = [review(), asked];
    serve({ overview: inReview() });
    show(<DesignFiles task={task("in_review", "sam")} />);
    expect(await screen.findByRole("heading", { name: "Earlier reviews" })).toBeInTheDocument();
    expect(await screen.findByRole("img", { name: "client.png", hidden: true })).toBeInTheDocument();
  });

  it("lets whoever wrote a comment edit it, and nobody else", async () => {
    const asked = review({ status: "changes_requested", note: "Wider stripes\n(With 2 pictures.)", decided_by: "sam", decided_by_name: "Sam" });
    server.rows.design_reviews = [asked];
    serve({ overview: overview() });
    for (const who of [{ userId: "dan", role: "designer" }, { userId: "amy", role: "admin" }]) {
      Object.assign(signedIn, who);
      const { unmount } = show(<DesignFiles task={task("changes_requested")} />);
      expect(await screen.findByText(/Wider stripes/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Edit your comment on V2" })).toBeNull();
      unmount();
    }
    Object.assign(signedIn, { userId: "sam", role: "admin" });
    show(<DesignFiles task={task("changes_requested")} />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit your comment on V2" }));
    const words = screen.getByRole("textbox", { name: "Your comment on V2" });
    expect(words).toHaveValue("Wider stripes");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.type(words, ", in yellow");
    server.rows.design_reviews = [{ ...asked, note: "Wider stripes, in yellow\n(With 2 pictures.)", note_edited_at: "2026-12-29T12:00:00Z" }];
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(server.rpc).toHaveBeenCalledWith("edit_design_review_note", { p_review: "r1", p_note: "Wider stripes, in yellow", p_remove: [] });
    expect(await screen.findByText(/Wider stripes, in yellow/)).toBeInTheDocument();
    expect(screen.getByText(/^Edited /)).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Your comment on V2" })).toBeNull();
  });

  it("takes pictures off a comment only once it's saved", async () => {
    Object.assign(signedIn, { userId: "sam", role: "admin" });
    const pictures = [{ id: "p1", name: "old.png" }, { id: "p2", name: "logo.png" }];
    server.rows.design_reviews = [review({ status: "changes_requested", note: "Wider stripes\n(With 2 pictures.)", decided_by: "sam", pictures })];
    serve({ overview: overview() });
    show(<DesignFiles task={task("changes_requested")} />);
    const edit = () => userEvent.click(screen.getByRole("button", { name: "Edit your comment on V2" }));
    await screen.findByRole("img", { name: "old.png" });
    await edit();
    await userEvent.click(screen.getByRole("button", { name: "Remove old.png" }));
    expect(screen.queryByRole("img", { name: "old.png" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("img", { name: "old.png" })).toBeInTheDocument();
    expect(server.rpc).not.toHaveBeenCalledWith("edit_design_review_note", expect.anything());
    await edit();
    await userEvent.click(screen.getByRole("button", { name: "Remove old.png" }));
    expect(screen.getByText(/1 picture will be deleted when you save/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(server.rpc).toHaveBeenCalledWith("edit_design_review_note", { p_review: "r1", p_note: "Wider stripes", p_remove: ["p1"] });
  });

  it("warns before approving files changed since they were sent", async () => {
    Object.assign(signedIn, { userId: "mia", role: "marketing" });
    server.rows.design_reviews = [review()];
    serve({ overview: inReview(["logo.ai was changed"]) });
    show(<DesignFiles task={task("in_review", "mia")} />);
    await userEvent.click(await screen.findByRole("button", { name: "Approve V2" }));
    expect(await within(screen.getByRole("dialog")).findByText(/logo\.ai was changed/)).toBeInTheDocument();
  });

  it("closes the decision's window once it's saved, though the task changes before its reviews do", async () => {
    Object.assign(signedIn, { userId: "sam", role: "admin" });
    server.rows.design_reviews = [review()];
    serve({ overview: inReview() });
    let decided = () => {};
    function Page() {
      const [state, setState] = useState("in_review");
      decided = () => setState("changes_requested");
      return <DesignFiles task={task(state, "sam")} />;
    }
    server.rpc.mockImplementationOnce(() => {
      decided();
      server.rows.design_reviews = [review({ status: "changes_requested", note: "Wider stripes", decided_by_name: "Sam" })];
    });
    show(<Page />);
    await userEvent.click(await screen.findByRole("button", { name: "Ask for changes" }));
    await userEvent.type(screen.getByLabelText("What should change?"), "Wider stripes");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Ask for changes" }));
    expect(await screen.findByText("V2 needs changes")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("isn't for Marketing users who aren't its reviewer", async () => {
    Object.assign(signedIn, { userId: "mia", role: "marketing" });
    server.rows.design_reviews = [review()];
    serve({ overview: inReview() });
    show(<DesignFiles task={task("in_review", "sam")} />);
    expect(await screen.findByText("V2 is in review")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve V2" })).toBeNull();
  });
});

describe("sending an approved design to an order", () => {
  const files = [{ id: "x", name: "logo.ai", size: 5 }, { id: "y", name: "Fonts/a.otf", size: 5 }];
  const orders = [
    { id: "o1", margen_order_id: "2027_1_OUTRIGGER", onedrive_folder_id: "h1", factory: { name: "Red Knot" }, organization: { name: "Outrigger Club" } },
    { id: "o2", margen_order_id: "2027_2_LANAKILA", onedrive_folder_id: null, factory: null, organization: { name: "Lanakila" } },
  ];
  const approved = () => overview({ versions: [version(2, "approved")], review: { id: "r1", files: files.map((f) => ({ ...f, preview: null, large: null, sent: true })), changed: [] } });
  const send = (extra: object = {}) => ({ id: "s1", task_id: "t", review_id: "r1", order_id: "o1", order_name: "2027_1_OUTRIGGER", files: [{ id: "c", name: "logo.ai" }], sent_by_name: "Sam", sent_at: "2026-12-30T10:00:00Z", ...extra });
  const sentWith = () => server.call.mock.calls.map(([b]) => b).filter((b) => b.action === "to_order");
  const choose = async (name: string) => {
    await userEvent.click(await screen.findByRole("combobox", { name: "Order" }));
    await userEvent.type(screen.getByRole("combobox", { name: "Order" }), name);
    await userEvent.keyboard("{Enter}");
  };
  const openWindow = async () => userEvent.click(await screen.findByRole("button", { name: "Send to an order" }));

  beforeEach(() => {
    Object.assign(signedIn, { userId: "sam", role: "admin" });
    server.rows = { design_reviews: [review({ status: "approved", files, decided_by_name: "Sam" })], orders, profiles: [{ automation: false }] };
  });

  // Approving changes the task first, then its reviews, as the page loads them one after the other.
  function approving(order: string | null = null) {
    server.rows.design_reviews = [review({ files })];
    function Page() {
      const [state, setState] = useState("in_review");
      server.rpc.mockImplementation((name: string) => {
        if (name !== "decide_design_review") return;
        setState("approved");
        server.rows.design_reviews = [review({ status: "approved", files })];
      });
      return <DesignFiles task={{ ...task(state, "sam"), order_id: order } as Task} />;
    }
    show(<Page />);
  }
  afterEach(() => server.rpc.mockReset());
  const openApprove = async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Approve V2" }));
    return screen.findByRole("dialog", { name: "Approve V2" });
  };

  it("approves and sends in one window, which stays until both are done", async () => {
    let finish = () => {};
    serve({ overview: approved(), to_order: new Promise((done) => (finish = () => done({ order: "2027_1_OUTRIGGER", copied: files, failed: [] }))) });
    approving("o1");
    const box = await openApprove();
    await userEvent.type(within(box).getByLabelText(/Note to Dan/), "Great");
    await waitFor(() => expect(within(box).getByRole("button", { name: "Approve and send" })).toBeEnabled());
    await userEvent.click(within(box).getByRole("button", { name: "Approve and send" }));
    expect(await within(box).findByRole("button", { name: "Sending the files…" })).toBeDisabled();
    // The same window and panel, never taken away and drawn again.
    expect(box).toBeInTheDocument();
    finish();
    expect(await screen.findByText("V2 is approved, and the task is done. 2 files sent to 2027_1_OUTRIGGER, in its MARGEN Files.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(server.rpc.mock.calls).toEqual([["decide_design_review", { p_review: "r1", p_decision: "approved", p_note: "Great" }]]);
    expect(sentWith()).toEqual([{ action: "to_order", task_id: "t", order_id: "o1", file_ids: ["x", "y"] }]);
  });

  it.each(["Approve and send", "Send to order"])("looks the same from clicking %s until it closes, though the page loads what was saved", async (button) => {
    let reload = () => {};
    serve({ overview: approved() });
    const answer = server.call.getMockImplementation()!;
    server.call.mockImplementation(async (body: { action: string }) => {
      if (body.action === "to_order") {
        server.rows.design_sends = [send()];
        return { order: "2027_1_OUTRIGGER", copied: files, failed: [] };
      }
      // Loading the page again after it's sent takes OneDrive a few seconds.
      if (body.action === "overview" && server.rows.design_sends) return new Promise((done) => (reload = () => done(approved())));
      return answer(body);
    });
    if (button === "Send to order") {
      show(<DesignFiles task={{ ...task("approved", "sam"), order_id: "o1" } as Task} />);
      await openWindow();
    } else {
      approving("o1");
      await openApprove();
    }
    const box = screen.getByRole("dialog");
    await waitFor(() => expect(within(box).getByRole("button", { name: button })).toBeEnabled());
    const parts = () => [...box.querySelectorAll("label, legend, .price-warning, p")].map((e) => e.textContent);
    const before = parts();
    await userEvent.click(within(box).getByRole("button", { name: button }));
    // The page behind already says where it went.
    expect(await screen.findByRole("link", { name: "2027_1_OUTRIGGER", hidden: true })).toBeInTheDocument();
    expect(box).toBeInTheDocument();
    expect(parts()).toEqual(before);
    reload();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("approves without sending: not for an order, or later", async () => {
    serve({ overview: approved() });
    approving();
    const box = await openApprove();
    expect(within(box).getByRole("button", { name: "Approve and send" })).toBeDisabled();
    await userEvent.click(within(box).getByRole("radio", { name: /Decide later/ }));
    await userEvent.click(within(box).getByRole("button", { name: "Approve" }));
    expect(await screen.findByText("V2 is approved, and the task is done.")).toBeInTheDocument();
    expect(server.rpc).toHaveBeenCalledTimes(1);
    expect(sentWith()).toEqual([]);
    expect(await screen.findByRole("button", { name: "Send to an order" })).toBeInTheDocument();
  });

  it("keeps the approval when the files can't be sent, and tries only those again", async () => {
    serve({ overview: approved(), to_order: new Error("OneDrive didn't answer.") });
    approving("o1");
    const box = await openApprove();
    await waitFor(() => expect(within(box).getByRole("button", { name: "Approve and send" })).toBeEnabled());
    await userEvent.click(within(box).getByRole("button", { name: "Approve and send" }));
    expect(await within(box).findByRole("alert")).toHaveTextContent("V2 is approved. OneDrive didn't answer.");
    await userEvent.click(within(box).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(sentWith()).toHaveLength(2));
    expect(server.rpc).toHaveBeenCalledTimes(1);
  });

  it("asks a Marketing reviewer only for a note", async () => {
    Object.assign(signedIn, { userId: "sam", role: "marketing" });
    serve({ overview: approved() });
    approving();
    const box = await openApprove();
    expect(within(box).queryByRole("radio")).toBeNull();
    await userEvent.click(within(box).getByRole("button", { name: "Approve" }));
    expect(await screen.findByText("V2 is approved, and the task is done.")).toBeInTheDocument();
  });

  it("sends the ticked files to the order found by its client", async () => {
    serve({ overview: approved(), to_order: { order: "2027_1_OUTRIGGER", copied: [{ id: "x", name: "logo.ai" }], failed: [] } });
    show(<DesignFiles task={task("approved", "sam")} />);
    await openWindow();
    await choose("outrigger club");
    await userEvent.click(screen.getByRole("checkbox", { name: "Fonts/a.otf" }));
    await userEvent.click(screen.getByRole("button", { name: "Send to order" }));
    expect(await screen.findByText(/1 file sent to 2027_1_OUTRIGGER/)).toBeInTheDocument();
    expect(sentWith()).toEqual([{ action: "to_order", task_id: "t", order_id: "o1", file_ids: ["x"] }]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends nothing to an order without a OneDrive folder", async () => {
    serve({ overview: approved() });
    show(<DesignFiles task={task("approved", "sam")} />);
    await openWindow();
    await choose("lanakila");
    expect(screen.getByText(/2027_2_LANAKILA has no OneDrive folder yet/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send to order" })).toBeDisabled();
  });

  it("starts on the task's own order", async () => {
    serve({ overview: approved() });
    show(<DesignFiles task={{ ...task("approved", "sam"), order_id: "o1" } as Task} />);
    await openWindow();
    expect(await screen.findByRole("combobox", { name: "Order" })).toHaveValue("2027_1_OUTRIGGER");
    expect(screen.getByRole("button", { name: "Send to order" })).toBeEnabled();
  });

  it("keeps the files that failed, to try again", async () => {
    serve({ overview: approved(), to_order: { order: "2027_1_OUTRIGGER", copied: [{ id: "x", name: "logo.ai" }], failed: [{ id: "y", name: "Fonts/a.otf", why: "OneDrive couldn't copy it." }] } });
    show(<DesignFiles task={task("approved", "sam")} />);
    await openWindow();
    await choose("outrigger");
    await userEvent.click(screen.getByRole("button", { name: "Send to order" }));
    expect(await screen.findByText(/OneDrive couldn't copy it/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(sentWith().map((b) => b.file_ids)).toEqual([["x", "y"], ["y"]]));
  });

  it("doesn't offer a file changed since the approval", async () => {
    const changed = approved();
    changed.review = { id: "r1", files: files.map((f) => ({ ...f, preview: null, large: null, sent: f.id !== "x" })), changed: ["logo.ai was changed"] } as never;
    serve({ overview: changed });
    show(<DesignFiles task={task("approved", "sam")} />);
    await screen.findByText(/logo\.ai was changed/);
    await openWindow();
    expect(screen.getByRole("checkbox", { name: /logo\.ai/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /a\.otf/ })).toBeChecked();
  });

  it("records that a design isn't for an order", async () => {
    serve({ overview: approved() });
    show(<DesignFiles task={task("approved", "sam")} />);
    await openWindow();
    await userEvent.click(await screen.findByRole("radio", { name: /It isn't for an order/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(server.rpc).toHaveBeenCalledWith("record_design_send", { p_review: "r1" }));
    expect(sentWith()).toEqual([]);
  });

  it("says where it went, and warns before sending it there twice", async () => {
    server.rows.design_sends = [send()];
    serve({ overview: approved() });
    show(<DesignFiles task={{ ...task("approved", "sam"), order_id: "o1" } as Task} />);
    expect(await screen.findByRole("link", { name: "2027_1_OUTRIGGER" })).toHaveAttribute("href", "/customs/o1");
    await userEvent.click(screen.getByRole("button", { name: "Send to an order again" }));
    expect(await screen.findByText(/already been sent to 2027_1_OUTRIGGER/)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("isn't for Marketing, the Designer or automation accounts", async () => {
    serve({ overview: approved() });
    for (const who of [{ userId: "mia", role: "marketing" }, { userId: "dan", role: "designer" }, { userId: "bot", role: "admin" }]) {
      Object.assign(signedIn, who);
      server.rows.profiles = [{ automation: who.userId === "bot" }];
      const page = show(<DesignFiles task={task("approved", "sam")} />);
      await screen.findByText("V2 is approved");
      await waitFor(() => expect(screen.queryByRole("button", { name: "Send to an order" })).toBeNull());
      page.unmount();
    }
  });
});
