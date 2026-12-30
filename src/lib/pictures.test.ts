import { copyTaskFiles, picturesIn, withoutPictures } from "./pictures";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("./supabase", () => ({ supabase: { functions: { invoke } } }));

const [A, B, NEW, DOC] = ["a", "b", "c", "d"].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000`);
const html = `<p>Look</p><img data-file="${A}"><p>and</p><img data-file="${B}">`;

describe("a cloned task's pictures and files", () => {
  beforeEach(() => invoke.mockReset());

  it("finds a text's pictures, and takes them out", () => {
    expect(picturesIn(html)).toEqual([A, B]);
    expect(picturesIn(null)).toEqual([]);
    expect(withoutPictures(html)).toBe("<p>Look</p><p>and</p>");
  });

  it("points the text at the clone's own copies, leaving out one that couldn't be copied", async () => {
    invoke.mockResolvedValue({ data: { copies: { [A]: NEW, [DOC]: "x" }, failed: ["b.png"] }, error: null });
    expect(await copyTaskFiles(html, [DOC], "t1")).toEqual({ html: `<p>Look</p><img data-file="${NEW}"><p>and</p>`, failed: ["b.png"] });
    expect(invoke).toHaveBeenCalledWith("files", { body: { action: "copy", to_task: "t1", ids: [A, B, DOC] } });
  });

  it("never leaves the original's pictures in the text when copying fails", async () => {
    invoke.mockResolvedValue({ data: null, error: new Error("offline") });
    expect(await copyTaskFiles(html, [], "t1")).toEqual({ html: "<p>Look</p><p>and</p>", failed: ["its pictures and files"] });
  });

  it("asks for nothing when there's nothing to copy", async () => {
    expect(await copyTaskFiles("<p>Plain</p>", [], "t1")).toEqual({ html: "<p>Plain</p>", failed: [] });
    expect(invoke).not.toHaveBeenCalled();
  });
});
