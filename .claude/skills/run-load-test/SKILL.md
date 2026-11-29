---
name: run-load-test
description: Load-test the MARGEN database on MARGEN TEST - add many sample orders, time what the app asks the database for, remove every sample order, and make a PDF report of the run. Use when the user types /run-load-test, optionally with a number of orders (e.g. /run-load-test 50000).
---

# Run the load test

Fills MARGEN TEST with sample orders, times the database requests behind the order lists, the Dashboard, Reports and the record pages, puts TEST back exactly as it was, and makes a PDF report of the run.

The SQL lives in `supabase/tests/load_test/`:
- `seed.sql`: adds one batch of sample orders, from `{{FROM}}` to `{{TO}}`, with their lines and notes.
- `timings.sql`: times each request as a signed-in admin (and as a factory user, if TEST has one). It changes nothing.
- `cleanup.sql`: removes everything the seed added, including the order history it made.
- `report.mjs`: turns the run's results into a PDF in `load-test-reports/`, which git ignores. It uses Edge or Chrome to print it.

## Rules

- **TEST only.** Run every file on MARGEN TEST, project `qutuktsinfzkvvvatgwj`, with the Supabase `execute_sql` tool. Never run any of them on PROD (`bndicnojuvuknmmpgjgw`). Each file also refuses to run where the PROD-only `OnLeadCreated` webhook exists.
- **Every run ends with a PDF report.** The reports stay in `load-test-reports/` so runs can be compared over time. Never commit them.
- **Always clean up**, even when a seed batch or the timings fail. Finish with `cleanup.sql` and check that its counts of leftover sample rows are all 0.
- Read each file from the repo before running it, and run it as it is, with only the placeholders filled in. Don't edit the files during a run. If one needs fixing, say so in the report.
- Nothing here sends email. The seed removes the emails its triggers queue in the same transaction, so the email sender never sees them.

## Steps

1. **Size.** Use the number after the command as the number of orders, e.g. `/run-load-test 50000`. With none, use 20,000. Above 200,000, ask the user first.

2. **Starting point.** Note the time the run starts. On TEST, record the counts of `orders`, `order_items`, `order_events`, `notes`, `email_outbox`, `organizations` and `factories`. If any `LOADTEST-` orders are already there from an earlier run that stopped, run `cleanup.sql` first.

3. **Seed in batches** of up to 10,000 orders: 1 to 10000, then 10001 to 20000, and so on. For each batch:
   - Replace `{{FROM}}` and `{{TO}}` in `seed.sql`, for example with `sed`, into a file in the scratchpad.
   - Run it with `execute_sql`.
   - Check the counts it returns: `sample_orders` should grow by the batch size, and `queued_emails_left` should be 0.
   - Say briefly how far it has got.

4. **Time.** Run `timings.sql` once. The result has one row per request:
   - `fastest_ms` and `slowest_ms` over 3 runs
   - `rows` returned
   - for the report download, `requests`: how many pages of 1,000 it took

5. **Clean up.** Run `cleanup.sql`. Every `*_left` count must be 0, and the counts must match the starting point from step 2. If they don't, say exactly what differs.

6. **Make the PDF report**, even when the run failed partway. Report what did run, and say in `notes` what didn't.
   - Write the results to `load-test-results.json` in the scratchpad, in the shape described at the top of `report.mjs`:
     - `orders`
     - `started` and `finished` (ISO times)
     - `before` and `after`: the counts from steps 2 and 5, with the table names as keys
     - `timings`: the rows from step 4, as they are
     - `findings`: one `{ what, cause, fix }` per slow request, in plain words
     - `notes`: anything else, e.g. skipped checks or a batch that failed
   - Run: `export PATH="/c/Program Files/nodejs:$PATH"; node supabase/tests/load_test/report.mjs <that file>`. It prints the PDF's path.
   - Read the PDF to check it, then send it to the user with `SendUserFile`.

7. **Report** to the user in plain words, with a link to the PDF:
   - How many sample orders were tested, and that TEST is back as it was.
   - A table of the requests and their times.
   - Each request over 200 ms, or over 1 second in all for the report download, highlighted.
   - For each slow one, the likely cause and a suggested fix, e.g. an index on an expression, paging, or a count kept in the database. Use `explain analyze` on TEST if the cause isn't clear.
   - A reminder that the times are the database's only. The network and the browser add to them, typically 50 to 200 ms per request.
   - Anything skipped, e.g. the factory user checks when TEST has no factory account.

   Don't change the app or the database as part of the load test. Offer the fixes as a next step.

## Reading the results

- Order lists, counts, the Dashboard and the report count are what people wait on most. Aim for under 100 ms each.
- Record pages (an organization's orders, an item's lines) load every row for that one record. They grow with that record, not with all orders.
- The report download is the one that grows with every order. Judge its total time, and how many requests it took.
