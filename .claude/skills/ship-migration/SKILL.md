---
name: ship-migration
description: Take a MARGEN database migration from MARGEN TEST to live - check the file, apply it on TEST with its exact version, regenerate the types, run the checks and access tests, then (only after the user says yes) apply it on PROD, commit, push and check the live site. Use when the user types /ship-migration, optionally with a migration file name, or asks to ship a database change.
---

# Ship a migration

Takes one migration in `supabase/migrations/` from MARGEN TEST to MARGEN PROD, with the app change that goes with
it, following the README's "Database changes" steps. Stop at the first step that fails and say what failed.

## Rules

- **TEST first, always.** MARGEN TEST is `qutuktsinfzkvvvatgwj`. MARGEN PROD (live, client data) is
  `bndicnojuvuknmmpgjgw`. PROD is the one with the `OnLeadCreated` trigger: check for it before writing to either.
- **Nothing reaches PROD, git or GitHub without the user's yes** in this conversation, given after they've seen the
  TEST results (step 7). A yes to an earlier ship doesn't count.
- **The same version everywhere.** The version is the file name's timestamp. Run the SQL with `execute_sql`, never
  `apply_migration`, which records its own run time:
  `begin; <the file's SQL> insert into supabase_migrations.schema_migrations (version, name) values ('<version>', '<name>'); commit;`
- **Types are generated, never edited.** Write `generate_typescript_types`' output to `src/lib/database.types.ts` as it
  is: extract it from the tool result with a script rather than retyping it.
- **Never commit** `docs/`, `load-test-reports/`, `.env` files, or anything holding a secret. Never add the PROD-only
  webhook migration to the repo: it holds a plaintext token.
- Don't run Prettier on existing files. Don't recreate SPEC.md.

## Steps

1. **Which migration.** Use the file named after the command. With none, take the migrations in
   `supabase/migrations/` that TEST hasn't recorded (compare with `supabase_migrations.schema_migrations` on TEST).
   If there are several, ship them in file order, each through steps 3 to 5, and say so.

2. **Check the file.**
   - Its name is `<YYYYMMDDHHMMSS>_<name>.sql`, with a real timestamp later than every recorded version on both projects.
   - It doesn't start or end its own transaction (the wrapper adds one).
   - A change people are trying out has a rollback script in `supabase/rollbacks/<version>_<name>_rollback.sql`, and a
     line in the README's rollback paragraph saying whether the app commit is reverted before or after it.
   - New tables have row level security, new functions `set search_path = ''`, and `anon` gets nothing it doesn't need.
   - If anything is missing, fix it with the user's agreement, or say why it isn't needed.

3. **Apply on TEST** with the wrapper above. Then check what it was meant to do, e.g. count the backfilled rows or try
   the new trigger inside `begin; … rollback;`.

4. **Types and checks.**
   - Regenerate `src/lib/database.types.ts` from **TEST** (it now matches what PROD will be).
   - Run, with Node on the PATH:
     `export PATH="/c/Program Files/nodejs:$PATH"; npx tsc -b && npx eslint src --quiet && npx vitest run --testTimeout=30000`
   - Fix anything the new types break in the app.

5. **Access tests**, every time. When the change touches who can see or change something (tables, policies, grants,
   functions, views), first add checks to `supabase/tests/access_rules.sql` for the new access. Then run the whole
   file on TEST: `export PATH="/c/Program Files/nodejs:$PATH"; npm run -s test:access`. It prints
   "ACCESS TESTS PASSED" or "ACCESS TESTS FAILED" with each failure, and exits 1 on any failure. Nothing it does is
   kept. Don't ship with a failure. If it says there's no access token, ask the user to add
   `SUPABASE_ACCESS_TOKEN=...` to `.env.local` (never read that file or ask for the token in chat); until then,
   say the full run was skipped.

6. **Try it in the app** when the change shows there: start the dev server (`preview_start` "margen-dashboard"),
   which uses TEST, and use the page that changed, signed in as each kind of user it's for. The test accounts
   (README "Test accounts", `npm run seed:test-accounts`) share `TEST_ACCOUNTS_PASSWORD` from `.env.local`; sign
   them in at `http://[::1]:5173` so the user's own sign-in at localhost stays put. Edge functions are deployed only
   with `npm run deploy:function -- <name> test|prod`, never by pasting their code.

7. **Report and ask.** Tell the user, in plain words:
   - what the migration does, and that it's on TEST;
   - the results of steps 3 to 6, and anything skipped;
   - whether the app and the database must go out together, and in which order (e.g. the migration drops something the
     live app still reads, so push straight after it);
   - what is about to happen on PROD.
   Then ask whether to ship it. Stop here until they answer.

8. **Apply on PROD**, after the yes: check the `OnLeadCreated` trigger exists, then run the same wrapper with the
   same version. Check the result as in step 3, read-only. If it fails, nothing was kept (one transaction): report it
   and stop.

9. **Commit and push.**
   - `"/c/Program Files/Git/cmd/git.exe" add -A -- . ':!docs'`, then check `git status` lists only this change.
   - Commit with a message that says what changed for the people using the app, and why, ending with the
     attribution line from the conversation's system reminder.
   - `GIT_TERMINAL_PROMPT=0 git push`. If it asks for a sign-in, ask the user to push from the Terminal panel.

10. **Check the live site** with the `check-live` skill: the new build is served, it has the change, and no new app
    errors appear.

11. **Report**: the version now on TEST and PROD, the commit, the live build, and how to undo it (the rollback
    script, and whether to revert the commit before or after it).
