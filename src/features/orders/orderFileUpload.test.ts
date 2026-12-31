import { sendFile } from "./orderFileUpload";

// What OneDrive does with each piece in turn: a status and its answer, or "drop" for a lost connection.
type Step = "drop" | [status: number, answer?: string];
let steps: Step[];
let sent: string[];

class FakeXhr {
  upload: { onprogress?: unknown } = {};
  status = 0;
  responseText = "";
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  open() {}
  abort() {
    this.onabort?.();
  }
  setRequestHeader(_: string, range: string) {
    sent.push(range);
  }
  send() {
    const step = steps.shift() ?? "drop";
    queueMicrotask(() => {
      if (step === "drop") return this.onerror?.();
      [this.status, this.responseText = ""] = step;
      this.onload?.();
    });
  }
}

const MB = 1024 * 1024;
const small = () => new File(["hello"], "order.xlsx");
const big = () => new File([new Uint8Array(15 * MB)], "artwork.pdf");
const DONE: Step = [201, '{"id":"abc"}'];
const status = vi.fn();
const next = (start: number) => new Response(JSON.stringify({ nextExpectedRanges: [`${start}-`] }));

// Runs to the end without the waits.
async function outcome(sending: Promise<string | null>) {
  const result = sending.then((id) => id, (e: Error) => e.message);
  await vi.runAllTimersAsync();
  return result;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  vi.stubGlobal("fetch", status);
  status.mockReset();
  sent = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("sends a file and gives back its id, without asking anything more", async () => {
  steps = [DONE];
  expect(await outcome(sendFile("u", small(), () => {}))).toBe("abc");
  expect(status).not.toHaveBeenCalled();
});

it("tries again after a dropped connection, or when OneDrive is busy", async () => {
  steps = ["drop", [503], DONE];
  status.mockImplementation(async () => next(0));
  expect(await outcome(sendFile("u", small(), () => {}))).toBe("abc");
  expect(sent).toEqual(["bytes 0-4/5", "bytes 0-4/5", "bytes 0-4/5"]);
});

it("carries on from where OneDrive says it stopped", async () => {
  steps = [[202], "drop", DONE];
  status.mockImplementation(async () => next(12 * MB));
  const progress = vi.fn();
  expect(await outcome(sendFile("u", big(), progress))).toBe("abc");
  expect(sent.at(-1)).toBe(`bytes ${12 * MB}-${15 * MB - 1}/${15 * MB}`);
  expect(progress).toHaveBeenLastCalledWith(15 * MB);
});

it("gives up after three more tries", async () => {
  steps = [];
  status.mockRejectedValue(new TypeError("Failed to fetch"));
  expect(await outcome(sendFile("u", small(), () => {}))).toBe("The connection dropped during the upload. Check your internet, then try again.");
  expect(status).toHaveBeenCalledTimes(3);
});

it("doesn't try again when OneDrive refuses the file", async () => {
  steps = [[403]];
  expect(await outcome(sendFile("u", small(), () => {}))).toBe("OneDrive stopped the upload (403).");
  expect(sent).toHaveLength(1);
});

it("says so when the file was changed after it was chosen", async () => {
  steps = ["drop"];
  const file = small();
  file.slice = () => ({ arrayBuffer: () => Promise.reject(new DOMException("changed", "NotReadableError")) }) as unknown as Blob;
  expect(await outcome(sendFile("u", file, () => {}))).toBe("order.xlsx was changed or moved after you chose it. Save and close it, then choose it again.");
  expect(status).not.toHaveBeenCalled();
});

it("warns that the file may have arrived when only the last answer was lost", async () => {
  steps = ["drop"];
  status.mockResolvedValue(new Response("", { status: 404 }));
  expect(await outcome(sendFile("u", small(), () => {}))).toMatch(/may have arrived/);
  expect(sent).toHaveLength(1);
});

it("stops when it's cancelled while waiting", async () => {
  steps = ["drop"];
  const stop = new AbortController();
  const sending = outcome(sendFile("u", small(), () => {}, stop.signal));
  stop.abort();
  expect(await sending).toBe("Cancelled.");
});
