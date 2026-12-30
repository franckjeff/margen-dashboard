import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { PicturePicker } from "../../components/PicturePicker";
import { FormButtons, Needed, Optional } from "../../components/ui";
import { invalidate } from "../../data/mutations";
import { formValues, orNull } from "../../lib/forms";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { APP_VERSION } from "../whatsNew/releases";
import { storeBugPictures } from "./BugPictures";
import { rememberedPage } from "./lastPage";

type Kind = "bug" | "feature";

const FORM = {
  bug: {
    title: "Report a bug",
    titleHint: "In a few words, e.g. The Save button does nothing",
    what: "What happened?",
    whatHint: "What you did, step by step, and what went wrong.",
    why: "What did you expect instead?",
    whyHint: "",
    send: "Send the report",
    missing: "Give the bug a title, and say what happened.",
    sent: "Thank you. Your bug report is sent, and MARGEN will let you know here and by email.",
    noun: "bug report",
  },
  feature: {
    title: "Suggest a feature",
    titleHint: "In a few words, e.g. Export the orders to Excel",
    what: "What would you like?",
    whatHint: "What it would do, and where in the app.",
    why: "How would it help?",
    whyHint: "What it would save you, or what you could do with it.",
    send: "Send the suggestion",
    missing: "Give the suggestion a title, and say what you would like.",
    sent: "Thank you. Your suggestion is sent, and MARGEN will let you know here and by email.",
    noun: "suggestion",
  },
};

// The report form, in a window: a bug or a feature suggestion. It opens over the list (#/bugs/new, #/bugs/suggest), or from
// the menu over whatever page they're on, which stays as it is, typing included. The app adds where they were, the
// version, their browser and screen size, which they'd rarely know.
export function ReportBug({
  kind,
  onKind,
  onClose,
  onSent,
}: {
  kind: Kind;
  // Given when the window opens from the menu: it then also switches between a bug and a suggestion, and links to the list.
  onKind?: (kind: Kind) => void;
  onClose: () => void;
  onSent: (report: { number: number }) => void;
}) {
  const words = FORM[kind];
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [pictures, setPictures] = useState<File[]>([]);
  const report = useMutation({
    mutationFn: async (row: { title: string; description: string; expected: string | null; page: string | null }) => {
      const saved = unwrap(
        await supabase
          .from("bug_reports")
          .insert({
            ...row,
            kind,
            app_version: APP_VERSION,
            user_agent: navigator.userAgent.slice(0, 1000),
            screen: `${window.innerWidth}×${window.innerHeight}`,
          })
          .select("id, number")
          .single<{ id: string; number: number }>(),
      );
      // Then its screenshots, which need the report to belong to.
      const failed = pictures.length ? await storeBugPictures(saved!.id, pictures) : 0;
      return { number: saved!.number, failed };
    },
    onSuccess: async ({ number, failed }) => {
      await invalidate(queryClient, "bug_reports");
      if (failed)
        notify("error", `Your ${words.noun} is sent, but ${failed === pictures.length ? "its screenshots and files" : `${failed} of its screenshots and files`} couldn't be added. Add them again on the report.`, { keep: true });
      else notify("success", words.sent, { keep: true });
      onSent({ number });
    },
    onError: (error) => notify("error", `Couldn't send the ${words.noun}: ${messageOf(error)}`),
  });

  return (
    <Dialog title={words.title} onClose={onClose}>
      {onKind && (
        <div className="report-top">
          <div className="view-switch" role="group" aria-label="What to send">
            {(["bug", "feature"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => onKind(k)}>
                {FORM[k].title}
              </button>
            ))}
          </div>
          <Link to="/bugs" className="small" onClick={onClose}>
            See all reports (leaves this page)
          </Link>
        </div>
      )}
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          if (!v.title || !v.description) return notify("error", words.missing);
          report.mutate({ title: v.title, description: v.description, expected: orNull(v.expected), page: orNull(v.page) });
        }}
      >
        <label>
          <Needed>Title</Needed>
          <input name="title" required autoFocus data-autofocus autoComplete="off" maxLength={200} placeholder={words.titleHint} />
        </label>
        <label>
          <Needed>{words.what}</Needed>
          <textarea name="description" required rows={4} maxLength={10000} placeholder={words.whatHint} />
        </label>
        <label>
          <Optional>{words.why}</Optional>
          <textarea name="expected" rows={2} maxLength={10000} placeholder={words.whyHint} />
        </label>
        <label>
          <Optional>Where in the app</Optional>
          <input name="page" maxLength={500} autoComplete="off" defaultValue={rememberedPage() ?? ""} placeholder="The page you were on" />
        </label>
        <PicturePicker files={pictures} onChange={setPictures} />
        <p className="muted small">
          The version of the app, your browser and your screen size are added for you. MARGEN gets an email, and you'll get one
          when they have a question or it's {kind === "feature" ? "done" : "fixed"}.
        </p>
        <FormButtons label={words.send} cancel={onClose} busy={report.isPending} />
      </form>
    </Dialog>
  );
}
