import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Dialog } from "./Dialog";
import { NoticeProvider, useNotice } from "./Notice";

function Form() {
  const { notify } = useNotice();
  return (
    <button type="button" onClick={() => notify("error", "An address needs its phone: add it.")}>
      Save
    </button>
  );
}

function PageWithMessage() {
  const { notify } = useNotice();
  return (
    <button type="button" onClick={() => notify("success", "Added Blah.")}>
      Earlier
    </button>
  );
}

describe("Dialog", () => {
  it("shows a message given while it's open inside the window", async () => {
    render(
      <NoticeProvider>
        <Dialog title="Add organization" onClose={() => {}}>
          <Form />
        </Dialog>
      </NoticeProvider>,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("An address needs its phone: add it.");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("leaves a message from before it opened on the page", async () => {
    function Both() {
      return (
        <>
          <PageWithMessage />
          <Dialog title="Add organization" onClose={() => {}}>
            <p>Form</p>
          </Dialog>
        </>
      );
    }
    const { rerender } = render(
      <NoticeProvider>
        <PageWithMessage />
      </NoticeProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Earlier" }));
    rerender(
      <NoticeProvider>
        <Both />
      </NoticeProvider>,
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("works outside NoticeProvider, on the public pages", () => {
    render(
      <Dialog title="Request a quote" onClose={() => {}}>
        <p>Form</p>
      </Dialog>,
    );
    expect(screen.getByRole("heading", { name: "Request a quote" })).toBeInTheDocument();
  });
});
