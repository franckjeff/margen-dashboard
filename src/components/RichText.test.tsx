import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { RichText, cleanHtml, isHtml, plainToHtml } from "./RichText";
import { NoticeProvider } from "./Notice";
import RichTextEditor from "./RichTextEditor";

// The editor says when a picture can't be added, so it needs somewhere to say it.
const renderInNotices = (ui: React.ReactElement) => render(<NoticeProvider>{ui}</NoticeProvider>);

describe("cleanHtml", () => {
  it("keeps the formatting and drops anything else", () => {
    const html = cleanHtml(
      '<p onclick="x()"><strong>Bold</strong> <em>i</em> <u>u</u> <s>s</s></p><script>alert(1)</script><img src=x onerror=alert(1)><ul><li><p>one</p></li></ul>',
    );
    expect(html).toBe("<p><strong>Bold</strong> <em>i</em> <u>u</u> <s>s</s></p><ul><li><p>one</p></li></ul>");
  });

  it("keeps web and email links, opening in a new tab, and drops script links", () => {
    expect(cleanHtml('<p><a href="https://margen.com">site</a></p>')).toBe(
      '<p><a href="https://margen.com" target="_blank" rel="noopener noreferrer">site</a></p>',
    );
    expect(cleanHtml('<p><a href="mailto:a@b.co">mail</a></p>')).toContain('href="mailto:a@b.co"');
    expect(cleanHtml('<p><a href="javascript:alert(1)">bad</a></p>')).not.toContain("javascript");
  });
});

describe("plain text from before formatting", () => {
  it("is told apart from formatted text", () => {
    expect(isHtml("<p>Hi</p>")).toBe(true);
    expect(isHtml("<ul><li>Hi</li></ul>")).toBe(true);
    expect(isHtml("Call <b> the factory")).toBe(false);
  });

  it("opens in the editor line by line, with < and & kept as text", () => {
    expect(plainToHtml("One <b>\nTwo & three")).toBe("<p>One &lt;b&gt;</p><p>Two &amp; three</p>");
  });

  it("is shown as typed", () => {
    render(<RichText value={"Line one\n<b>not bold</b>"} />);
    expect(screen.getByText(/<b>not bold<\/b>/)).toHaveClass("notes");
  });
});

describe("RichText", () => {
  it("shows the formatting, without scripts", () => {
    const { container } = render(<RichText value={'<p><strong>Ship</strong> <u>today</u></p><script>alert(1)</script>'} />);
    expect(screen.getByText("Ship").tagName).toBe("STRONG");
    expect(screen.getByText("today").tagName).toBe("U");
    expect(container.querySelector("script")).toBeNull();
  });
});

describe("RichTextEditor", () => {
  const hidden = (container: HTMLElement) => container.querySelector<HTMLInputElement>('input[name="description"]')!;

  it("starts with the saved text, plain text included, and has the formatting buttons", () => {
    const { container } = renderInNotices(<RichTextEditor name="description" label="Description" initial={"First\nSecond"} />);
    expect(hidden(container).value).toBe("<p>First</p><p>Second</p>");
    for (const name of ["Bold", "Italic", "Underline", "Strikethrough", "Bulleted list", "Numbered list", "Link"])
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Description" })).toHaveTextContent("FirstSecond");
  });

  it("is empty in the form when nothing is typed", () => {
    const { container } = renderInNotices(<RichTextEditor name="description" label="Description" />);
    expect(hidden(container).value).toBe("");
  });

  it("puts bold text in the form once Bold is on", async () => {
    const user = userEvent.setup();
    const { container } = renderInNotices(<RichTextEditor name="description" label="Description" />);
    await user.click(screen.getByRole("textbox", { name: "Description" }));
    await user.click(screen.getByRole("button", { name: "Bold" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true"));
    await user.keyboard("Urgent");
    await waitFor(() => expect(hidden(container).value).toBe("<p><strong>Urgent</strong></p>"));
  });

  it("leaves out empty lines at the end", async () => {
    const user = userEvent.setup();
    const { container } = renderInNotices(<RichTextEditor name="description" label="Description" />);
    await user.click(screen.getByRole("textbox", { name: "Description" }));
    await user.keyboard("Call them{Enter}{Enter}");
    await waitFor(() => expect(hidden(container).value).toBe("<p>Call them</p>"));
  });
});
