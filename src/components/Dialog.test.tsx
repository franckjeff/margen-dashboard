import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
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

  describe("closing", () => {
    const open = () => {
      const onClose = vi.fn();
      render(
        <Dialog title="Add call" onClose={onClose}>
          <input aria-label="Title" />
          <input type="file" aria-label="Picture" />
        </Dialog>,
      );
      const dialog = screen.getByRole("dialog");
      dialog.getBoundingClientRect = () => new DOMRect(100, 100, 400, 300);
      return { onClose, dialog };
    };

    it("closes on a click outside, but not on its scroll bar", () => {
      const { onClose, dialog } = open();
      fireEvent.mouseDown(dialog, { clientX: 495, clientY: 200 });
      expect(onClose).not.toHaveBeenCalled();
      fireEvent.mouseDown(dialog, { clientX: 50, clientY: 200 });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("stays open on a click outside once something is typed; × still closes it", async () => {
      const { onClose, dialog } = open();
      await userEvent.type(screen.getByLabelText("Title"), "Call with JR");
      fireEvent.mouseDown(dialog, { clientX: 50, clientY: 200 });
      expect(onClose).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Close" }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("stays open when a file chooser is cancelled, and closes on Esc", () => {
      const { onClose, dialog } = open();
      fireEvent(screen.getByLabelText("Picture"), new Event("cancel", { bubbles: true }));
      expect(onClose).not.toHaveBeenCalled();
      fireEvent(dialog, new Event("cancel", { cancelable: true }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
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
