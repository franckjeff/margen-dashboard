import { describe, expect, it } from "vitest";
import { isPrivate } from "../../../supabase/functions/_shared/orderFolders";
import { cleanFolderPath, fileSize } from "./OrderFiles";

describe("cleanFolderPath", () => {
  it("takes a path as Explorer shows it", () => {
    expect(cleanFolderPath("\\USA\\LANAKILA\\")).toBe("USA/LANAKILA");
  });
  it("drops empty names and spaces around names", () => {
    expect(cleanFolderPath(" USA // Ka Nalu  /")).toBe("USA/Ka Nalu");
  });
  it("leaves nothing for nothing", () => {
    expect(cleanFolderPath(" / ")).toBe("");
  });
});

describe("isPrivate", () => {
  it("keeps only the MARGEN only folder, however it's typed, from factories and clubs", () => {
    for (const path of ["MARGEN only", "margen ONLY/Quotes"]) expect(isPrivate(path)).toBe(true);
    for (const path of ["", "Artwork", "Fonts/MARGEN only", "MARGEN only old"]) expect(isPrivate(path)).toBe(false);
  });
});

describe("fileSize", () => {
  it("reads in bytes, KB and MB", () => {
    expect(fileSize(500)).toBe("500 B");
    expect(fileSize(2048)).toBe("2 KB");
    expect(fileSize(12 * 1024 * 1024)).toBe("12.0 MB");
  });
});

describe("the job sheet email", () => {
  it("names the order, the factory and each file, and opens the order", async () => {
    const { write } = await import("../../../supabase/functions/send-emails/templates");
    const email = write(
      {
        kind: "job_sheet_added",
        order_id: "o1",
        order_request_id: null,
        lead_id: null,
        sample: false,
        details: { order_id: "o1", margen_order_id: "2026_4_LANAKILA", factory_name: "Red Knot", files: "Job sheet.pdf\nJob sheet 2.pdf", added: "job_sheet", added_by: "Ana" },
      },
      "https://app.example",
    );
    expect(email.subject).toBe("Red Knot added a job sheet to order 2026_4_LANAKILA");
    expect(email.html).toContain("Job sheet.pdf<br>Job sheet 2.pdf");
    expect(email.text).toContain("https://app.example/#/customs/o1");
  });
});
