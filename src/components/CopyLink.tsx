import { useNotice } from "./Notice";

// Copies a page's short link (…/#/tasks/42), to paste in a message. Only people who can see the page open it.
export function CopyLink({ path, what }: { path: string; what: string }) {
  const { notify } = useNotice();
  const link = `${window.location.origin}${window.location.pathname}#${path}`;
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(link).then(
          () => notify("success", `Copied the link to ${what}.`),
          () => notify("error", `Couldn't copy the link. It's ${link}`),
        )
      }
    >
      Copy link
    </button>
  );
}
