import { describe, expect, it } from "vitest";
import { closeName, eventsRoot, folderLabel, folderParts, folderProblem, isEventPath } from "../../../supabase/functions/_shared/orderFolders";

describe("where an order's folder can go", () => {
  it("needs a client's or an event's folder, not just a country", () => {
    expect(folderProblem("USA/LANAKILA")).toBeNull();
    expect(folderProblem("ORDERS_EVENT/HANO HANO")).toBeNull();
    expect(folderProblem("USA/")).toMatch(/^Add the client's folder/);
    expect(folderProblem("orders_event")).toMatch(/^Add the event's folder/);
    expect(folderProblem(" / ")).toMatch(/^Say which folder/);
  });
  it("reads a path pasted from Explorer", () => {
    expect(folderParts("\\CLIENTS\\USA\\LANAKILA\\")).toEqual(["USA", "LANAKILA"]);
    expect(folderParts("orders_event/HANO HANO")).toEqual(["ORDERS_EVENT", "HANO HANO"]);
    expect(isEventPath("USA/ORDERS_EVENT")).toBe(false);
  });
  it("shows it as in OneDrive", () => {
    expect(folderLabel("USA/LANAKILA")).toBe("CLIENTS / USA / LANAKILA");
    expect(folderLabel("ORDERS_EVENT/HANO HANO")).toBe("ORDERS_EVENT / HANO HANO");
  });
  it("finds the events' folder beside the clients', or inside a folder at the top", () => {
    expect(eventsRoot("MARGEN/SALES & MARKETING/CLIENTS")).toEqual(["MARGEN", "SALES & MARKETING", "ORDERS_EVENT"]);
    expect(eventsRoot("MARGEN Dashboard TEST")).toEqual(["MARGEN Dashboard TEST", "ORDERS_EVENT"]);
  });
});

describe("closeName", () => {
  it("matches plurals, punctuation and shorter names", () => {
    expect(closeName("PASCO FIGHTING DRAGON", "PASCO FIGHTING DRAGONS")).toBe(true);
    expect(closeName("UNYTED OUTRIGGER", "UNYTED")).toBe(true);
    expect(closeName("He'e Nalu OCC", "HE’E NALU OCC")).toBe(true);
  });
  it("doesn't match other clients", () => {
    expect(closeName("UNYTED OUTRIGGER", "SEATTLE OUTRIGGER")).toBe(false);
    expect(closeName("KAI ONI", "KAI ELUA")).toBe(false);
    expect(closeName("KAI", "KAIWAI")).toBe(false);
  });
});
