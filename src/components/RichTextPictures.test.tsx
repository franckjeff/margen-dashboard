import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RichText, cleanHtml } from "./RichText";

const ID = "0000ace5-0000-4000-8000-000000000001";
const OTHER = "0000ace5-0000-4000-8000-000000000002";
vi.mock("../lib/pictures", async (original) => ({
  ...(await original<typeof import("../lib/pictures")>()),
  pictureLink: (id: string) => Promise.resolve(id === ID ? "https://r2.example/signed" : null),
}));

describe("pictures in formatted text", () => {
  it("keep only their id: no address, nothing that runs", () => {
    expect(cleanHtml(`<p>Look</p><img data-file="${ID}" src="https://evil.example/x.png" onerror="alert(1)" alt="x">`)).toBe(
      `<p>Look</p><img data-file="${ID}">`,
    );
  });

  it("are dropped without a proper id", () => {
    expect(cleanHtml('<p>a</p><img data-file="../../secrets"><img src="https://evil.example/x.png">')).toBe("<p>a</p>");
  });

  it("show from the link they're given, or say they can't be shown", async () => {
    const { container } = render(<RichText value={`<p>Two pictures</p><img data-file="${ID}"><img data-file="${OTHER}">`} />);
    const [shown, missing] = [...container.querySelectorAll("img")];
    await waitFor(() => expect(shown).toHaveAttribute("src", "https://r2.example/signed"));
    expect(missing).not.toHaveAttribute("src");
    expect(screen.getByAltText("Picture not available")).toBe(missing);
  });
});
