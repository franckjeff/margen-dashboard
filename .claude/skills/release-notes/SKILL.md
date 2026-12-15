---
name: release-notes
description: Make a new MARGEN Dashboard version - draft plain-words release notes for admins, factory users and club users from the commits since the last version, add them to the What's new page, bump the version, and (after the user approves) commit, tag and push. Use when the user types /release-notes, optionally with a version or "patch", "minor" or "major", or asks for release notes or a new version.
---

# Release notes and a new version

The app shows its version as the menu's last line, below About this app, which holds What's new (`#/whats-new`), a page which lists
each version's notes for the signed-in user's kind of account. Admins can read all three. The notes live in
`src/features/whatsNew/releases.ts` (`RELEASES`, newest first). The version is in two places that must match:
`RELEASES[0].version` and `"version"` in `package.json` (a test checks). Each version also gets a git tag, `v<version>`.

## Rules

- **Notes are for the people using the app, not developers.** Say what they can now do or will notice, in their
  words: page names and buttons as the app shows them, e.g. "Sorting the order lists now answers straight away".
  No table, function, file or library names, no "refactor", no "bug in X component".
- **Each audience gets only what changes for them.** Read who sees each page in `PAGES` (`src/lib/constants.ts`), and
  the User guide (`src/features/guide/`) for how each kind of user works. A factory user never reads about leads,
  emails settings or other admin pages. A club never reads about factories. Leave an audience's list empty when
  nothing changed for them: the release then doesn't show for them.
- Leave out changes nobody notices (tests, tooling, skills, the load test, docs), and fixes to something that never
  went live.
- Each note: a short title (2 to 5 words, no full stop) and one or two sentences ending with a full stop. Most
  important first. At most about 6 notes per audience: group small changes ("Smaller improvements: …").
- **Nothing is committed, tagged or pushed without the user's yes**, after they've read the draft.
- Never commit `docs/` or `load-test-reports/`.

## Steps

1. **What's new since the last version.** Find the last tag: `"/c/Program Files/Git/cmd/git.exe" describe --tags --abbrev=0`.
   With no tag yet, the last version is `RELEASES[0]` (1.0.0 covers everything up to its commit; find that commit with
   `git log -S'version: "<that version>"' --oneline -- src/features/whatsNew/releases.ts`). List the commits since:
   `git log <tag>..HEAD --reverse --format='%h %s%n%b'`. Read the diffs where a message doesn't make clear what a
   user sees. Only count commits already pushed and live: if `main` is ahead of `origin/main`, ask whether to include them.

2. **The version number.** Use the one given after the command, or "patch", "minor" or "major". With none, choose:
   - **patch** (1.0.0 to 1.0.1): only fixes and small improvements to what's there;
   - **minor** (1.0.1 to 1.1.0): something new people can use: a page, a button, an email, a report;
   - **major** (1.x to 2.0.0): only when the user asks, e.g. a redesign or a change in how people work.
   Say which you chose and why.

3. **Draft the notes** for admin, factory and club users, and for Marketing, Athlete and Designer users when something
   changed for them, and a one-line summary for everyone. Show them to the
   user as they'll read in the app: one heading per audience, then each note's title and sentence. Say which commits
   you left out and why. Ask for changes, and redraft until the user approves.

4. **Write them**, once approved:
   - Add the release at the top of `RELEASES`, with today's date (`YYYY-MM-DD`) as the day it goes live.
   - Set `"version"` in `package.json` and in `package-lock.json` (its top `"version"` and `packages[""].version`)
     to the same number. Don't run `npm install` for this.
   - Run the checks, with Node on the PATH:
     `export PATH="/c/Program Files/nodejs:$PATH"; npx tsc -b && npx eslint src --quiet && npx vitest run --testTimeout=30000`
   - Open `#/whats-new` in the dev server (`preview_start` "margen-dashboard") and check the new version reads well
     for each audience (admins switch with "Notes for"), and that the menu's last line shows the new version.

5. **Ask to release.** Say what will happen: one commit "Version <version>", the tag `v<version>`, and a push, which
   deploys the site. If the release includes a database change that isn't on PROD yet, ship that first with the
   `ship-migration` skill. Stop here until the user says yes.

6. **Release**, after the yes:
   - `git add -A -- . ':!docs'`, check `git status` lists only the release notes, `package.json` and
     `package-lock.json` (plus anything the user asked to include), and commit `Version <version>`, with the notes'
     summary in the body and the attribution line from the conversation's system reminder at the end.
   - `git tag -a v<version> -m "Version <version>"`.
   - `GIT_TERMINAL_PROMPT=0 git push` then `GIT_TERMINAL_PROMPT=0 git push origin v<version>`.

7. **Check it's live** with the `check-live` skill, looking for the new version number (`<version>`) in the build.

8. **Report**: the version, the tag, the live build, and where people read the notes: What's new under About this app in the menu (marked
   "New" until they open it), with the version on the menu's last line.
