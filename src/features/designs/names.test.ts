import { folderKept, foldersInPath, nameProblem, nextVersion, pathProblem, sameFiles, versionClosed, versionNumber } from "../../../supabase/functions/design-files/names";
import { write } from "../../../supabase/functions/send-emails/templates";
import { folderNameFrom } from "./designApi";

describe("design folders' names", () => {
  it.each([
    ["V1", 1],
    ["v2", 2],
    ["V 3", 3],
    ["V3 final", 3],
    ["V4_logo", 4],
    ["V10", 10],
    ["V3D", null],
    ["Vector", null],
    ["Old V2", null],
    ["2", null],
  ])("reads %s as version %s", (name, number) => expect(versionNumber(name)).toBe(number));

  it.each([
    [[], "V1"],
    [["Fonts"], "V1"],
    [["V1", "V3 final"], "V4"],
    [["v2"], "V3"],
    [["V9", "V8"], "V10"],
    [["V10", "V9"], "V11"],
  ])("after %j comes %s", (names, next) => expect(nextVersion(names)).toBe(next));

  it("closes a version in review, approved, or that needed changes and was followed by another", () => {
    expect([versionClosed([], true), versionClosed(["changes_requested"], true)]).toEqual([false, false]);
    expect([versionClosed(["changes_requested"], false), versionClosed(["in_review", "changes_requested"], true), versionClosed(["approved"], true)]).toEqual([true, true, true]);
  });
  it("knows whether a version is still what was sent", () => {
    const f = (id: string, tag = "1", name = id) => ({ id, name, tag });
    expect(sameFiles([f("a"), f("b")], [f("b"), f("a")])).toBe(true);
    for (const now of [[f("a")], [f("a"), f("b", "2")], [f("a"), f("b", "1", "c")], [f("a"), f("c")], [f("a"), f("b"), f("c")]]) expect(sameFiles([f("a"), f("b")], now)).toBe(false);
  });

  it.each([
    ["an approved version", { statuses: ["changes_requested", "approved"] }, /approved design/],
    ["a version in review", { statuses: ["in_review"] }, /in review/],
    ["another task's folder", { anotherTasks: true }, /another task/],
    ["an approved folder", { approvedFolder: true }, /approved for a Designer/],
  ])("keeps a folder holding %s", (_, holds, why) =>
    expect(folderKept("V2", { statuses: [], anotherTasks: false, approvedFolder: false, ...holds })).toMatch(why));
  it("lets other folders be deleted, also a version that needed changes", () =>
    expect(folderKept("V2", { statuses: ["changes_requested"], anotherTasks: false, approvedFolder: false })).toBeNull());

  it.each([
    ["OUTRIGGER/2027_1_OUTRIGGER", ["OUTRIGGER", "2027_1_OUTRIGGER"]],
    [" /OUTRIGGER // 2027_1/ ", ["OUTRIGGER", "2027_1"]],
    ["A\\B", ["A", "B"]],
    ["Kit", ["Kit"]],
    [" / ", []],
  ])("reads the folders in %j", (typed, parts) => expect(foldersInPath(typed)).toEqual(parts));
  it("refuses a path with a folder that can't be made", () => {
    for (const bad of ["", "/", "A/../B", "OUTRIGGER/What?", "OUTRIGGER/V1", "V1/Kit", "a/b/c/d/e/f"]) expect(pathProblem(bad), bad).toBeTruthy();
    for (const good of ["Kit", "OUTRIGGER/2027_1_OUTRIGGER", "a/b/c/d/e"]) expect(pathProblem(good), good).toBeNull();
  });

  it("refuses what OneDrive refuses", () => {
    for (const bad of ["", "  ", "..", ".hidden", "a/b", "a\\b", "what?", "CON", "lpt1", "a_vti_b", "x".repeat(121)]) expect(nameProblem(bad)).toBeTruthy();
    for (const good of ["V2", "Fonts & logos", "Lanakila 2027", "Contact sheet"]) expect(nameProblem(good)).toBeNull();
  });

  it("makes a folder name OneDrive takes from a task's title", () => {
    expect(folderNameFrom('  Jersey: front/back "2027"? ')).toBe("Jersey- front-back -2027--");
    expect(nameProblem(folderNameFrom("..Kit v2.."))).toBeNull();
  });
});

describe("design review emails", () => {
  const email = (kind: "design_review" | "design_approved" | "design_changes_requested") =>
    write(
      { kind, order_id: null, order_request_id: null, lead_id: null, sample: false, details: { task_id: "t", task_number: 42, task_title: "Kit", design_version: "V2", design_files: "a.pdf\nb.pdf", sent_by: "Dan", decided_by: "Sam", design_note: "Wider stripes" } },
      "https://app.example",
    );
  it("says what to review, what was decided, and what to change", () => {
    expect(email("design_review").subject).toBe("Review V2: Kit");
    expect(email("design_review").text).toContain("b.pdf");
    expect(email("design_review").text).toContain("https://app.example/#/tasks/42");
    expect(email("design_approved").subject).toBe("Approved: V2 of Kit");
    expect(email("design_changes_requested").text).toContain("Wider stripes");
  });
});
