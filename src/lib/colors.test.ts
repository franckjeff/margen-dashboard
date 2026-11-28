import { textOn } from "./colors";

describe("textOn", () => {
  it("puts dark text on light colours and off-white text on dark ones", () => {
    expect(textOn("#ffe066")).toBe("#282828"); // yellow
    expect(textOn("#fafafa")).toBe("#282828"); // MARGEN off-white
    expect(textOn("#e5484d")).toBe("#fdfdfd"); // red
    expect(textOn("#454a40")).toBe("#fdfdfd"); // MARGEN olive
  });
});
