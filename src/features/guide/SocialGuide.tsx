import { Link } from "react-router";
import { Ui } from "./GuideUi";

// The Social calendar, for admins (who approve) and Marketing (who prepare).
export function SocialGuide({ approves }: { approves: boolean }) {
  return (
    <>
      <p>
        <Link to="/social">Social calendar</Link> plans MARGEN&apos;s Instagram posts, from draft to posted. It doesn&apos;t post
        for you: when the day comes, open the post, use <Ui>Copy caption</Ui> and <Ui>Download</Ui>, post it on Instagram, then{" "}
        <Ui>Mark posted</Ui>. All dates and times are Hong Kong time. Only admins and Marketing see it.
      </p>
      <p>
        <Ui>Calendar</Ui> shows a month, with the events as thin lines above the posts. Click an empty part of a day to add a post
        there. <Ui>Upcoming</Ui> lists what&apos;s next, day by day, with a search. <Ui>Review</Ui> has the posts waiting for
        approval. Each view, month and filter is in the link, so you can share it.
      </p>
      <p>
        A post&apos;s page starts with its steps, from draft to posted, and who it waits for. Its preview is cropped exactly as Instagram does it, from the centre, and says how much is cut. Change the{" "}
        <em>Ratio</em> to see other sizes, and tick <Ui>Guides</Ui> for thirds and, on a Story, the parts Instagram covers. A
        carousel takes up to 20 pictures, all in one ratio: drag them, or use their arrows, to change the order. Pictures are
        JPEG, PNG or WebP, up to 10 MB each. Videos can&apos;t be added yet, so a Reel stays a draft.
      </p>
      <p>
        <Ui>Add an option</Ui> makes another version for the same date, up to five (A to E), to choose between. Then{" "}
        <Ui>Submit for approval</Ui>: the admins get an email. Marketing prepares posts; only an admin approves them.
        {approves ? (
          <>
            {" "}
            In <Ui>Review</Ui>, <Ui>Approve</Ui> a post, <Ui>Ask for changes</Ui> with a note, or tick the winner among the
            options: the others become <em>Not selected</em>, and can go back to draft. The number beside Social calendar in the
            menu is how many wait for you.
          </>
        ) : (
          <>
            {" "}
            You get an email when they decide. The number beside Social calendar in the menu is how many posts they asked you to
            change; their note is on the post.
          </>
        )}
      </p>
      <p>
        If the pictures, text, tags, type, ratio or date of an approved post change, it goes back for approval, whoever changed
        it. React with a thumb up or down, and use <em>Notes</em> on a post to discuss it: type <Ui>@</Ui> to tag someone.
      </p>
    </>
  );
}
