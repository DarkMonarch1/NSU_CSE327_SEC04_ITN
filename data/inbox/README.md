# RDS4 Course Data Inbox

Drop the **real** NSU RDS4 offered-courses export here. This is the only sanctioned way
`services/catalog-sync` receives production course data.

## Why here (and not a crawler)

`https://rds4.northsouth.ac.bd/offered_courses` is protected by a Cloudflare managed
challenge — verified responses are `HTTP/1.1 403 Forbidden` with `Cf-Mitigated: challenge`.
Automated fetching is out of scope, so a human saves the page from their own logged-in
browser and commits it here.

## What to add

Pick **one**:

| File name | How to produce it |
| :--- | :--- |
| `rds4-offered-courses-<YYYY-MM-DD>.html` | Log in to RDS4 → open the offered-courses page → `Ctrl+S` → **Webpage, Complete** (or HTML only). Keep the original `<table>` markup intact. |
| `rds4-offered-courses-<YYYY-MM-DD>.csv` | Select the course table on the page, paste into a spreadsheet, export as CSV **with a header row**. |

Guidelines:

- Include **every visible column**, even ones that look irrelevant. Unused columns are
  cheap; a missing column forces a re-export.
- Note the **term / semester** in the commit message (e.g. `Spring 2025`) if the page
  does not state it inside the file.
- Do **not** hand-edit cell contents — the parser normalizes formatting, whitespace,
  and day patterns (`ST`, `MW`, `RA`).

## What happens next

Once a file is here, the build order is:

1. Inspect the real markup and write `Rds4HtmlParser` / `Rds4CsvParser` against it.
2. Snapshot-test the parse against a trimmed copy stored in `../fixtures/`.
3. Run the idempotent upsert keyed on `(term_code, course_code, section_no)`.
4. Record a `catalog_sync_runs` audit row plus a `sync_snapshots` hash for diffing.

Re-running sync on the same file must produce **zero** net changes.

See [`docs/BUILD_ROADMAP.md`](../../docs/BUILD_ROADMAP.md) §5 for the full pipeline design.
