# MARGEN Dashboard

Internal web app for MARGEN: orders from first request to shipping, the factories that make them, clients, athletes and
their events, projects and tasks, and the social media calendar, backed by the Supabase project **MARGEN PROD**.

Built with React, TypeScript and Vite. TanStack Query caches the data, and React Router handles pages.

## Run it locally

You need [Node.js](https://nodejs.org) (LTS). Install the packages once:

```bash
npm install
```

Then start the development server:

```bash
npm run dev
```

Open http://localhost:5173 and sign in with a Supabase account. Saved code changes show up straight away.

## Other commands

| Command | What it does |
|---|---|
| `npm run build` | Type-checks, then builds the site into `dist/`. Any static host can serve that folder |
| `npm run preview` | Serves the built `dist/` folder to check it before deploying |
| `npm test` | Runs the unit tests (Vitest) |
| `npm run typecheck` | Checks the TypeScript types only |
| `npm run lint` | Runs ESLint |
| `npm run db:types` | Regenerates `src/lib/database.types.ts` from the live database (sign in once first with `npx supabase login`) |

## Files

| Path | What it is |
|---|---|
| `index.html` | Page shell |
| `src/main.tsx`, `src/App.tsx` | Start-up and the page routes (hash URLs such as `#/customs/<id>`) |
| `src/auth/` | Sign-in, the signed-in user and their role |
| `src/data/` | Every Supabase read (one file per area, gathered by `queries.ts`) and write (`mutations.ts`), with what each write refreshes |
| `src/features/<area>/` | One folder per area: dashboard, orders, order entry (Submit an order), order requests, items, prices, factories, organizations, contacts, leads, quote (public), athletes, events, social (Social calendar), calls, projects, tasks, labels, availability, notes, search, reports, users, account, emails, bugs, status colors, the user guide, What's new |
| `src/components/` | Shared pieces: layout and menu, list pages, notices, badges, icons |
| `src/lib/` | Supabase client and database types, constants, formatting, theme, spreadsheets |
| `src/styles.css`, `src/styles/` | One style file per part, loaded in order by `styles.css`. Styles following the MARGEN branding guidelines (navy, storm blue, green; Exo 2 and Open Sans), including dark mode |
| `src/assets/`, `public/` | MARGEN logo and favicon, taken from the brand's logo files |
| `src/config.ts` | Supabase project URL and publishable key (safe in the browser) |
| `supabase/migrations/` | Every database change, in the order it was applied |
| `supabase/rollbacks/` | Scripts that undo a migration completely, for a feature that's being tried out |
| `supabase/functions/` | Server-side functions that need the project's secret key (accounts, emails, pictures, OneDrive files, View as) |

## Adding a page

1. Add it to `PAGES` in `src/lib/constants.ts` with the roles that may see it.
2. Create `src/features/<area>/<Name>Page.tsx`.
3. Add a lazy import and a route in `src/App.tsx`.
4. Put its database reads in the file for its area in `src/data/` (`orders.ts`, `work.ts`…); pages import them from `src/data/queries.ts`, which gathers them. Read a list that can pass 1,000 rows with `allRows`. For each table it writes, list what to refresh in `INVALIDATES` in `src/data/mutations.ts`.

## Access levels

Each account has a role in `public.profiles`. New accounts start as club. The database's row level security enforces
what each role can do, not just the app's menus. `src/lib/roles.ts` lists the roles, and `PAGES` in
`src/lib/constants.ts` says which pages each one has.

- **Admin:** sees and changes everything.
- **Marketing:** athletes, events, calls and the Social calendar, with projects and tasks, except Private projects
  (`projects.admins_only`), which only admins see.
- **Factory:** sees only the orders sent to its factory, with their items. It adds its job sheet or PI and its artwork,
  gives its order ID and estimated shipping date, starts production and marks orders shipped. It never sees the clubs.
- **Club:** sees only its organization's orders, as Received, In production or Shipped, and sends new ones. It never sees
  factories, their files or the order history.
- **Athlete:** its own athlete page, events (with who else is going) and its tasks.
- **Dealer** and **Designer:** their own tasks and the projects those are in, and Availability; dealers also have Events.

**Admin Automation** and **Marketing Automation** are the admin and Marketing roles with `profiles.automation` set, for
accounts that automations sign in with. They get no emails, can't approve social posts, and can share the Scrapbook of
the person they work for (`profiles.works_for`).

Admins change access levels on the Users page, and link each factory, club and athlete account to its factory,
organization or athlete there. **View as** (the `view-as` function) shows them the app as someone else, read-only.

### Order statuses

An order has one status (`orders.order_status`), and moves one step at a time, for admins too:

| Status | Who moves it there | What it needs first |
|---|---|---|
| **New** | A club or an admin | Nothing |
| **Sent to factory** | MARGEN | A factory, an organization whose default contact has an email, items and delivery details |
| **Accepted** | MARGEN, by approving the factory's job sheet or PI (`factories.order_document`) | That file |
| **Artwork approved** | MARGEN, by approving the factory's artwork files | Those files |
| **In production** | The factory | Nothing more |
| **Shipped** | The factory | The shipping method and tracker |

- `private.check_status_flow()` enforces this, and `src/lib/statusFlow.ts` mirrors it, so the menus offer only allowed
  steps. MARGEN can also do the factory's steps, for factories that don't use the app.
- Only `approve_order_files()` records an approval (`order_approvals`): nobody can skip one. Going back a step, or moving
  the order to another factory, clears the approvals from there on.
- An order can be **Cancelled** until it ships. Only Shipped orders can be archived (`archived_at`, a flag, not a
  status), and an archived order's status and factory don't change until it's unarchived.
- Changes from outside the app (SQL editor, service key) aren't checked, so data can be repaired.
- `ORDER_LISTS` in `src/lib/constants.ts` says which statuses New orders, In production and Shipped list. Archived lists
  cancelled and archived orders.

Admins add accounts with **Add** on the Users page: email, access level, first name, and the factory
or organization to link. That calls the `create-user` function (`supabase/functions/create-user`), which
runs on Supabase's servers because creating accounts needs the secret key, and refuses anyone who isn't
an admin. The account gets a temporary password (typed by the admin, or made up), which the function emails
to the person in a welcome email (`create-user/welcome.ts`) straight away through Resend, following the email
settings (redirected on MARGEN TEST; not sent while emails are off or paused). The password isn't stored, and
the welcome email isn't in the email outbox. The profile is marked `must_change_password`, so the app asks
for a new password at the first sign-in; `password_changed()` clears the mark once it's saved (also after
"Forgot your password?" or Change password). When the email can't be sent, the function's reply says why and
includes a made-up password for the admin to pass on.

The function checks who is calling itself, so it's deployed with "Verify JWT" turned off. Deploy it from the repo
with `npm run deploy:function -- create-user test`, try it, then `npm run deploy:function -- create-user prod`
(see Edge functions below).

The Users page also disables, enables and deletes every account but admins' through the `manage-user`
function (`supabase/functions/manage-user`), deployed the same way. Disabling bans the account in Supabase Auth,
so it can't sign in, and sets `profiles.disabled_at`, which `private.my_factory()` and `private.my_organizations()`
check, so an open session loses its access straight away. Only the function sets `disabled_at`. Deleting removes
the sign-in account and its profile; notes and order history stay, with the name saved when they were written
(`notes.author_name`, `order_events.changed_by_name`). Admin accounts, and your own,
can't be disabled or deleted, and a disabled account can't be made an admin.

Pictures in formatted text (call transcripts, task descriptions) are kept in Cloudflare R2, in the private buckets
`margen-files-test` and `margen-files-prod`, through the `files` function (`supabase/functions/files`), deployed the
same way. The text keeps only each picture's id (`<img data-file="…">`); the `files` table says which call or task it
belongs to, and its access rules decide who may add one and who sees it. The function hands out links that expire
after an hour, only for pictures the user may see, and deletes from R2 the files whose rows were removed. A picture
taken out of its text goes when the text is saved, and a daily job removes pictures that never made it into one. Its R2 keys
are project secrets, set with `node scripts/set-r2-secrets.mjs test` (or `prod`), which asks for them hidden.

The same function keeps documents on tasks (listed under the description), item images, bug report files, social post pictures and athletes' photos: a 1080 x 1080 JPEG and
a small copy, always saved and removed together. Other athletes get only the small one, for athletes going to an event.

### Design files in OneDrive

Tasks with the Design label (`labels.purpose = 'design'`) keep their files in OneDrive too, through a function of their own,
`design-files`, so order files can't be affected. It uses the `onedrive` function's secrets and needs none of its own: admins
approve folders for Designers under the first folder of `ONEDRIVE_ROOT` (`MARGEN` on PROD, the test folder on TEST), or
under `ONEDRIVE_DESIGN_ROOT` when that secret is set. The database says what each person may do (`design_access`); the
function checks by OneDrive's own ids that a folder or file is inside the approved one. The task's Designer, admins and
Marketing can delete files and folders inside the task's own, to OneDrive's recycle bin, but not what's in review or approved. A version that needs changes can be updated and sent again while it's the latest;
replacing a file keeps its OneDrive id, so OneDrive's version history has what was there before.
Admins can send an approved version to an order: the function copies its files to the order's `MARGEN Files`, and
`design_sends` keeps which order each version went to, or that it isn't for one.

### Order files in OneDrive

Artwork and factory job sheets live in the business OneDrive, under
`MARGEN\SALES & MARKETING\CLIENTS\<country>\<organization>\<order id>\` (`MARGEN Files`, and
`Factory Files`, with no folders inside). Files put straight in `Factory Files` are recorded when the order opens, so they
can be approved like those added in the app. An order for an event can be in
`ORDERS_EVENT\<event>\<order id>\` instead, beside `CLIENTS` (on MARGEN TEST, inside its own folder):
`supabase/functions/_shared/orderFolders.ts` says where, for the app and both functions. The factory and club see `MARGEN Files`, except its `MARGEN only` folder, which
is for admins and keeps the spreadsheets from **Upload items**.
MARGEN TEST uses its own folder, `MARGEN Dashboard TEST`, at the top of the same OneDrive. The app reaches it through a
Microsoft Entra app that may open only that one OneDrive (the `Sites.Selected` permission). Setting it up, once, as a
Microsoft 365 admin:

1. In the Entra admin center (entra.microsoft.com), **App registrations**, **New registration**: name it
   `MARGEN Dashboard files`, accounts in this organizational directory only, no redirect URI.
2. In the app, **API permissions**, **Add a permission**, **Microsoft Graph**, **Application permissions**: tick
   `Sites.Selected`, add it, then **Grant admin consent**.
3. **Certificates & secrets**, **New client secret**, 24 months. Copy its **Value** straight away: it's shown once.
4. Give the app write access to the OneDrive, in Graph Explorer (developer.microsoft.com/graph/graph-explorer), signed
   in as the admin, with the `Sites.FullControl.All` permission consented for Graph Explorer (Modify permissions):
   - `GET https://graph.microsoft.com/v1.0/sites/<company>-my.sharepoint.com:/personal/<you>` and copy the `id`;
   - `POST https://graph.microsoft.com/v1.0/sites/<that id>/permissions` with the body
     `{"roles":["write"],"grantedToIdentities":[{"application":{"id":"<Application (client) ID>","displayName":"MARGEN Dashboard files"}}]}`.
5. Run `node scripts/set-onedrive-secrets.mjs test` (then `prod`). It asks for the IDs, the secret (hidden) and the
   OneDrive's web address, checks the app can open the folder, and saves them as project secrets.

Lists share `src/components/ListPage.tsx`: the Add button, sortable columns (`SortHeader`, with each row's `sort`
values), and tick boxes with Delete (`deletion`; a row's `blocker` says why it can't be deleted). Confirmations use
the app's own window (`useConfirm`, `src/components/Confirm.tsx`), not the browser's.

Organizations are deleted from the Organizations page (tick them, then Delete). The `organizations_check_delete`
trigger refuses while an organization has orders that are neither cancelled nor archived, or club accounts
linked to it. Its cancelled and archived orders stay, unlinked, with its name saved in `orders.organization_name`,
which the order pages show (marked deleted), search and report. Its contact links and notes go with it.

Signed-in clubs send orders from **Submit an order** (`#/order`): they pick items and sizes, or upload the order template
the page offers. Requests land on the admins' Requests page, where each one is turned into an order or rejected
(`submit_order_request()`). Admins use the same form to create an order directly (`create_order()`).

The **Social calendar** (`social_calendar` migration) plans Instagram posts for admins and Marketing. A slot (`social_slots`)
is a day and time holding up to five options (`social_posts`). Admins approve them, never automation accounts, and an
approved post that changes goes back for approval. Posting itself is still done by hand.

Every role has a **Scrapbook** on its Dashboard: free text that saves itself as you type.
Each person sees only their own; not even admins can read anyone else's. An automation account shares the one of the
person it works for.

## Versions and release notes

The app's version (major.minor.patch) shows as the menu's last line, below **About this app**, whose **What's new** page (`#/whats-new`)
lists each version's changes for admins, factory users and club users, in plain words. The menu marks What's
new (or About this app, while it's closed) as "New" until the newest notes have been opened in that browser. The notes are in
`src/features/whatsNew/releases.ts`, newest first; its first version must match `"version"` in `package.json`.
Each released version is tagged `v<version>` in git. With Claude Code, `/release-notes` drafts the next version's
notes from the commits since the last tag, and releases it once approved.

Claude Code also has `/ship-migration` (a database change from MARGEN TEST to live, then the app) and `/check-live`
(whether the live site has the latest commit, and any new app errors).

## App errors

When a page crashes, the user sees "Something went wrong on this page" with a Reload button, and
the menu keeps working. Crashes, failed database calls and other errors are logged to the
`app_errors` table (by `src/lib/errorLog.ts`), and admins see them on the App errors page.
Errors the user can fix themselves, like a duplicate Margen order ID, aren't logged. Repeats are
counted rather than stored again, floods are capped, and entries are removed after 90 days.

## Emails

The app emails people when something happens:

- **Order sent to a factory:** that factory's default contact.
- **Job sheet, PI or artwork added** by a factory: the admins.
- **Order shipped:** the default contact of the order's organization.
- **New order request** from a club: the admins (their user accounts).
- **New quote request** from the public Request a quote page: the admins.
- **Athlete note added:** the admins, except the one who added it.
- **Note on an order:** from the order's factory, the admins; from an admin, the factory's default contact. Order notes
  are internal: only admins and the order's factory see them, never the club.
- **Bug reports** (the Bug reports page, `bug_reports`): a new report, and a note from the person who reported it,
  go to the admins (except whoever did it); an admin's note, and the report being fixed or closed (with the admin's
  closing note, `resolution`), go to the person who reported it. Notes an admin marks "Admins only"
  (`notes.admins_only`) email nobody and are hidden from the person who reported it.
- **Tasks, projects, meetings, events, @ mentions and social posts** send their own; `src/features/emails/kinds.ts` lists
  every kind and who gets it. Automation accounts get none.

Factories and organizations each link to contacts, one of them the default, and the default contact's email
address gets their emails, so people at a factory or club don't need an account. Admins link contacts on the
Factory, Organization and Contacts pages. Factory and club users manage their own on their Contacts page:
they add contacts (`add_my_contact()`), edit them, choose the default and remove them, and see no one else's.
Each contact has an optional phone number (marked when it's on WhatsApp, with a link to open a chat) and an
address.
With no default contact, or one without an email address, the event is still logged, as "Nobody to email".

The browser never sends email. Database triggers write each email into the `email_outbox` table, one row
per person, with recipients always taken from the database (contacts, or admin `profiles`). Order emails wait a few minutes first
(`delay_minutes`), and undoing the change in that time cancels them. Every minute a `pg_cron` job checks for
emails that are due and calls the `send-emails` function (`supabase/functions/send-emails`). The function
writes each email from fixed templates, sends it through [Resend](https://resend.com) and records the result.
Failures are tried again, up to 5 times. Admins see every email on the **Email logs** page, where they can
cancel one or send it again. The **Email settings** page lets admins:

- **Pause all sending** (`paused`): emails keep queuing and go out on resume.
- **Turn each kind of email on or off** (`disabled_kinds`): one that's off is still logged, as cancelled, and
  turning a kind off cancels those still waiting.
- **Send themselves a sample** of any kind (`send_sample_email()`), with made-up details, to their own address.
- **Choose who gets admin emails** (`set_admin_email()`): each admin, for each kind of admin email, is on or off
  (`profiles.muted_email_kinds`). Turning one off cancels those still waiting for them.
- **Change the sender and the wait** before order emails (`set_email_sender()`, 0 to 60 minutes).
- **Preview** each email with made-up details. The page writes it with the same templates as the function
  (`supabase/functions/send-emails/templates.ts`), so the preview is what gets sent.
- See **warnings** at the top: failures in the last day, emails being retried, and why emails reached nobody.

Admins change these through database functions that check they're an admin; they can't edit
`email_settings` directly. The rest of the settings are changed in the SQL editor:

- `mode`: `off` (nothing is sent; emails wait), `redirect` (every email goes to `redirect_to`, with
  its real recipient in the subject; use this on MARGEN TEST) or `live`.
- `from_address` (also on the page): the sender, on a domain verified in Resend. Resend's test sender
  `MARGEN <onboarding@resend.dev>` works without a domain, but only delivers to the Resend account's own address.
- `app_url`: where the email buttons link to.

Setting up sending on a project:

1. Deploy the function with `npm run deploy:function -- send-emails test` (or `prod`), which turns "Verify JWT"
   off: it checks a shared secret instead. It uploads `index.ts` and `templates.ts` together.
2. In the dashboard, under Edge Functions → Secrets, add `RESEND_API_KEY`. Until it's set, nothing is sent.
3. In the SQL editor, store the function's address and a new random secret in the vault:
   ```sql
   select vault.create_secret('https://<project ref>.supabase.co/functions/v1/send-emails', 'email_sender_url');
   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'email_sender_secret');
   ```
4. Set `email_settings` (`mode`, `from_address`, `app_url`).

## Database changes

Every schema change follows the same steps:

1. Write it as a new file in `supabase/migrations/` named `<timestamp>_<description>.sql`.
2. Apply it to the **MARGEN TEST** project first, run the access tests there, then apply it to
   **MARGEN PROD** (live). Both get the files in the same order.
3. Make sure the file's timestamp is the version Supabase recorded for it on the live project (Database → Migrations in the
   dashboard, or `npx supabase migration list`). Some tools record the time the migration ran rather
   than the file's name, so rename the file if they differ. The Supabase CLI matches migrations by this
   number, and a mismatch would make it try to run old migrations again.
4. Regenerate the types with `npm run db:types`, then run `npm run build`.
5. If the change affects who can see or change something, update `supabase/tests/access_rules.sql`
   and run it (see Access tests below).

A feature being tried out can come with a rollback script in `supabase/rollbacks/`, named after its migration. It
removes everything the migration added (and its data) in one transaction, and forgets the migration so it can be applied
again later. Tasks (`20261126120000_tasks.sql`) has one: run its rollback on MARGEN TEST, redeploy `send-emails` from
`main`, and leave the `tasks` branch unmerged. Availability (`20261128100000_availability.sql`) has one too: run its
rollback, then revert the Availability commit. Its meetings (`20261128140000_meeting_proposals.sql`) have their own:
run that rollback first, redeploy `send-emails` from the commit before meetings, then revert the meetings commit.
Personal Dashboard layouts (`20261128160000_dashboard_layout.sql`) have one too: run its rollback, then revert that commit. Removing the Dashboard's counters (`20261211140000_drop_dashboard_counts.sql`) has one: run its rollback, then revert that commit. Availability for Marketing users (`20261214100000_availability_for_marketing.sql`) has one: revert that commit, then run its rollback. Call and in-person free times and group meetings (`20261214120000_meeting_kinds_and_groups.sql`) have one: revert that commit, then run its rollback (a group meeting keeps only its first guest). Screenshots on bug reports (`20261214130000_bug_report_pictures.sql`) have one: revert that commit, then run its rollback (it removes the screenshots). People linked to their sign-ins and factory addresses (`20261214150000_user_contacts_and_factory_address.sql`) have one: revert that commit, then run its rollback. Adding organizations with their person (`20261214160000_organization_people.sql`) has one: revert that commit, then run its rollback.
The production steps on Orders by status (`20261128180000_dashboard_production_steps.sql`) have one as well: run its
rollback, then revert that commit. So does letting factories set the factory order ID
(`20261128153516_factory_sets_factory_order_id.sql`): run its rollback, then revert that commit. The lists' summary
columns (`20261129153000_list_summaries.sql`), the order lists' sort and search columns
(`20261129190000_order_lists.sql`), the factory and club Dashboards' order counts
(`20261129210000_my_order_counts.sql`), the faster order lists (`20261130090000_order_list_view.sql`), which the
app reads, and factories needing the shipping details to ship (`20261130120000_factory_ships_with_details.sql`) go
the other way round: revert that commit first, then run the rollback. So do bug reports
(`20261130170000_bug_reports.sql`): revert that commit and redeploy `send-emails` from the commit before it, then run
the rollback. So do the Dealer, Athlete, Marketing and Designer access levels
(`20261130180000_new_account_roles.sql`): revert that commit and redeploy `create-user` and `manage-user` from the
commit before it, then run the rollback, which stops while any account still has one of those levels. Marketing's
access to athletes (`20261130190000_marketing_athletes.sql`) too: revert that commit, then run its rollback. So do Athlete
accounts' athlete pages (`20261130200000_athlete_accounts.sql`): revert that commit and redeploy `create-user` from
the commit before it, then run the rollback. The athletes' details and clubs
(`20261130210000_athlete_details.sql`) too: revert that commit, then run its rollback, which loses those details. Athlete
history (`20261130220000_athlete_history.sql`) too: revert that commit, then run its rollback, which loses the history. Events
(`20261130230000_events.sql`) too: revert that commit, then run its rollback, which loses the events and who goes (roll back task groups first: they use `private.my_role()`). Task
groups (`20261203120000_task_groups.sql`) too: revert that commit, then run its rollback, which loses everyone's groups
(roll back tasks for Marketing and Designer users first). Tasks for Marketing and Designer users
(`20261204120000_tasks_for_marketing_and_designers.sql`) too: revert that commit, then run its rollback; their tasks stay,
for admins to give to someone else. Club accounts (`20261204150000_club_accounts.sql`, which renamed the Client role
to Club) too: revert that commit and redeploy `create-user` from the commit before it, then run its rollback straight
away, since the app and the database must say the same role. Custom names on order lines
(`20261204170000_custom_names.sql`) too: revert that commit, then run its rollback; lines that differ only by name are
merged back into one line per item and size, with the quantities added up, and the names are lost. Organization counts in one request
(`20261205090000_organization_counts.sql`) too: revert that commit, then run its rollback. Prices
(`20261205100000_prices.sql`) too: revert that commit, then run its rollback, which loses the price table, the items'
styles and the Hi-Vis and Heavyweight choices on requests and orders. Before it, run the rollbacks of the order
lists' Hi-Vis and Heavyweight columns (`20261205120000_order_list_options.sql`) and of price history
(`20261205110000_price_history.sql`, which loses the history), after reverting the commit. Saved prices and shipping
(`20261205130000_order_prices.sql`) too, before the prices rollback: revert that commit, then run its rollback, which
loses every saved price and shipping cost. The design fee (`20261205140000_design_fee.sql`) is rolled back before that
one, the same way: revert that commit, then run its rollback. The styles' order (`20261205150000_style_order.sql`)
is rolled back before the design fee, the same way. The optional design (`20261205160000_design_optional.sql`) is rolled back before
the styles' order, the same way. Athletes as contacts (`20261205170000_athletes_as_contacts.sql`) too: revert that
commit, then run its rollback, which puts each athlete's name, email, phone and address back on the athlete (city and
postal code into the one-text address; WhatsApp is lost). Calls (`20261205180000_calls.sql`) too: revert that commit,
then run its rollback, which deletes every call; contacts added from calls stay. The task done and task note emails
(`20261206100000_task_done_and_note_emails.sql`) are the other way round: run their rollback first, then revert that
commit; the old app works with either. Delivery details on orders (`20261206120000_order_delivery_details.sql`) go
the usual way: revert that commit first, then run its rollback, which loses the delivery details typed in. Pictures in
formatted text (`20261208140000_files.sql`) too: revert that commit, then run its rollback; the pictures stay in R2
until the bucket is emptied. Removing unused pictures (`20261208150000_remove_unused_pictures.sql`) is
rolled back before it, the same way. So is removing your own pictures at once
(`20261208160000_remove_own_pictures_at_once.sql`), before that one. History for leads, tasks and bug reports
(`20261208170000_record_history.sql`): revert that commit first, then run its rollback, which loses the history kept so
far. Needed by and the race on orders (`20261209100000_needed_by_and_race.sql`) the same way: revert that commit, then
run its rollback, which loses the dates and races entered. Order files in OneDrive
(`20261209160000_onedrive_folders.sql`) the same way: revert that commit, then run its rollback; the files stay in
OneDrive, only the app forgets which folder is each order's. Who added which file, and the Job sheet added email
(`20261210090000_order_file_events.sql`), are rolled back before it: revert the commit, redeploy `send-emails` and
`onedrive` from the commit before it, then run its rollback, which loses who added which file. The order status reading
Ready for prod instead of Accepted (`20261210150000_ready_for_prod.sql`) is undone the same way: revert the commit,
redeploy `send-emails` from the commit before it, then run its rollback. No data changes either way: the status is
stored as `accepted` throughout. Refusing organizations with the same name
(`20261210170000_organization_names_unique.sql`) is undone by reverting the commit, then running its rollback.
Requiring a delivery address before Ready for prod, and the organizations' address
(`20261210190000_delivery_address_required.sql`) is undone by reverting the commit, then running its rollback (it
drops the organizations' address columns, so any addresses typed in are lost).
Requiring a recipient and phone with every address (`20261210210000_address_recipient_required.sql`) is undone by
reverting the commit, then running its rollback; undo it before the one above.
Requiring the shipping details before Shipped (`20261211100000_shipped_needs_details.sql`) is undone by reverting
the commit, then running its rollback; undo it before the one above.
Counting a factory's orders by status in the database (`20261211120000_factory_order_counts.sql`) is undone by
reverting the commit, then running its rollback.
Projects (`20261211130000_projects.sql`) are undone by reverting the commit, then running its rollback: each project
becomes a task group of its owner's again, and projects' notes, history and Delegate Admins are lost.
Projects' In progress status (`20261215120000_project_in_progress.sql`) is undone by reverting the commit, then
running its rollback (In progress projects go back to Active). Task notes emailing the person the task is for
(`20261215130000_task_notes_email_assignee.sql`) is undone by running its rollback, then redeploying `send-emails`
from the commit before. Who's online (`20261215140000_user_presence.sql`) is undone by reverting the commit, then
running its rollback.
Messages for people (`20261215150000_user_messages.sql`) are undone by reverting the commit, then running its
rollback (any messages written are lost).
@ mentions in notes (`20261216090000_note_mentions.sql`) are undone by reverting the commit, then running its rollback,
then redeploying send-emails from the commit before (notes keep their text; who they tagged is lost).
Athletes editing their clubs and sponsors (`20261216100000_athletes_edit_clubs.sql`) is undone by reverting the commit,
then running its rollback. The Contacts list loading a page at a time (`20261216110000_contact_list.sql`) is undone the same way:
revert the commit first, since the list reads the new view. Bug reports without In progress (`20261216120000_bug_status_no_in_progress.sql`) is undone by running its rollback, then
reverting the commit. Item images and file folders (`20261216130000_item_images.sql`): revert the commit and redeploy the
files function from before it first, then run the rollback, and only while no stored file has been moved into its
folder yet; once files are moved, the rollback would leave them unreachable. Styles, items and genders
(`20261216150000_styles_items_genders.sql`) is undone by reverting the commit, then running its rollback; old styles
that were merged stay merged. Item images per gender (`20261216160000_item_images_per_gender.sql`) is undone by reverting
the commit, then running its rollback, which keeps only each item's newest image.
Tiers per style (`20261217090000_style_tiers.sql`) is undone by reverting the commit, then running its rollback; every
price stays, from the same quantity.
Currencies (`20261217110000_currencies.sql`) is undone by reverting the commit, then running its rollback; HKD orders
then need pricing again in USD.
Order discounts (`20261217140000_order_discount.sql`) is undone by reverting the commit, then running its rollback; orders lose their discounts.
Availability for Designers and Dealers, and tasks for Athletes (`20261217150000_meetings_and_tasks_for_more_roles.sql`), is undone by reverting the commit, then running its rollback; reassign athletes' tasks first.
Create a task (`20261217160000_create_tasks.sql`) is undone by reverting the commit, then running its rollback; reassign Dealers' tasks first.
Files on bug reports (`20261217170000_bug_report_files.sql`) is undone by reverting the commit and redeploying the files function, then running its rollback; documents already on reports are removed.
Files on tasks (`20261230220000_task_files.sql`) is undone by reverting the commit and redeploying the files function, then running its rollback; documents already on tasks are removed.
Add-ons per style (`20261217180000_style_addons.sql`) is undone by reverting the commit, then running its rollback; Hi-Vis, Heavyweight and the name print become order-wide extras again, other styles' add-ons are removed, and orders keep Hi-Vis or Heavyweight only if Racer Jerseys' one was ticked.
Countries and states in full (`20261218090000_place_names.sql`) is undone by running its rollback, before or after reverting the commit; names already written in full stay so.
Feature suggestions (`20261218110000_feature_suggestions.sql`) is undone by reverting the commit, then running its rollback; suggestions already sent stay, as bug reports.
Removing the unused functions and billing columns (`20261229100000_remove_unused.sql`) is undone by running its rollback, before or after reverting the commit; the columns come back empty, as they were.
Design files and reviews (`20261229150000_design_files.sql`) is undone by reverting the commit and redeploying `send-emails` from the commit before it, then running its rollback; the files stay in OneDrive, but the approved folders and reviews are lost.

`src/lib/database.types.ts` is generated: never edit it by hand. It's how TypeScript checks every
database call, so a hand edit with a mistake would hide real errors until someone opens the page.
After regenerating, the build points at any code that no longer matches the database.

Postgres doesn't record whether a function argument may be left empty, so the generated types list every
argument as required. Give an optional argument a `default null` so it becomes optional in the types.

## Test database

**MARGEN TEST** (project `qutuktsinfzkvvvatgwj`, free) is a copy of the live database's structure,
built from the files in `supabase/migrations/` and recorded under the same versions. It holds no real
data. Use it to try database changes and to run the access tests, so mistakes never reach real data.
Keep it in step: every migration goes to MARGEN TEST before MARGEN PROD.

On the Free plan, Supabase pauses a project after a week with no activity. If MARGEN TEST is paused,
restore it from the Supabase dashboard; nothing is lost.

## Edge functions

The functions in `supabase/functions/` are always deployed from the repo, never pasted into the dashboard, so what
runs is what's in git:

    npm run deploy:function -- <name> test
    npm run deploy:function -- <name> prod

It uses the Supabase command-line tool (no Docker needed) with "Verify JWT" off, as every function checks who is
calling it itself. Deploy to MARGEN TEST, try it, then PROD. TEST deploys use the access tests' token
(`SUPABASE_ACCESS_TOKEN`, limited to MARGEN TEST). PROD deploys use a second token allowed to change MARGEN PROD,
`SUPABASE_PROD_ACCESS_TOKEN` in `.env.local`, so nothing else that runs from here can touch the live project.

## Test accounts

MARGEN TEST has one sign-in account per access level, all with the password `TEST_ACCOUNTS_PASSWORD` from
`.env.local`: `test-factory@margen-test.invalid` (linked to the first factory), `test-club@…` (the first
organization), `test-dealer@…`, `test-athlete@…`, `test-marketing@…` and `test-designer@…`. Use them to try
every change signed in as the person it's for. To sign in as one while staying signed in as yourself, open the dev
app at `http://[::1]:5173` instead of `http://localhost:5173`: the browser keeps their sign-ins apart.

`npm run seed:test-accounts` creates them, or puts them back as they should be (password, access level, link, not
disabled) if someone changed them. It writes them straight into the database, so no welcome emails go out, and runs on
MARGEN TEST only. If `.env.local` has no `TEST_ACCOUNTS_PASSWORD`, it makes one up and adds it.

## Access tests

`supabase/tests/access_rules.sql` checks the access rules above automatically: what admins, factories,
clubs, the Dealer, Athlete, Marketing and Designer accounts and visitors who aren't signed in can see and change,
table by table, plus the public and admin-only database functions and which emails are queued for whom. Run the
whole file before every database change goes live:

    npm run test:access

It runs the file on **MARGEN TEST** only (it refuses any project with the PROD-only `OnLeadCreated` webhook) and
prints the result. It needs a Supabase personal access token (supabase.com/dashboard/account/tokens) as a line
`SUPABASE_ACCESS_TOKEN=...` in `.env.local`, which git ignores. Without it, open the MARGEN TEST project, paste the
whole file into the SQL editor and click Run.

It always ends with an error, on purpose: that is how everything it did is undone, including the test
users and records it creates. The error message is the result: `ACCESS TESTS PASSED: <n> checks`, or
`ACCESS TESTS FAILED` followed by each check that failed. It's also safe to run on the live database,
which is worth doing once after each change goes live.
