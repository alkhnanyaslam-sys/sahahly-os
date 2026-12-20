# The ministry-practice figure walk (20 Dec, 17:39)

**What was being tested:** commit `193bff8` made `/student/ministry-practice` sign its figure paths and render them. Before it, the GET selected rows that carry a figure and dropped `figures` from the payload, and the client had no image element, so the one student surface built for figure questions served them without the drawing.

**Where it was tested:** a local production build of `193bff8` (`pnpm start`, port 3100). Not the live site: deploys were capped until 2026-12-21T15:23:36Z, so the live site was still `04d0c69` and could not show the fix.

**The fixture, and why it was the real shape:** one `question_bank` row with `source_book = وزارة التربية والتعليم`, `correct_index` null, `answer_status = published_third_party`, `needs_figure` false, `figure_quarantined` false, and a `figures` array pointing at a real bucket object (`2025-physics-figures/m3-pdf02-printed02-q02.png`). Plus one temporary student user created through the admin API with the email confirmed and one `student_profiles` row, so the page's own auth path ran.

**How it was driven:** headless Chrome over CDP. Signed in through the real `/student/login` form with the temp account, so the session cookie came from the app and not from a hand-made one. Then `/student/ministry-practice`, subject list showed "فيزياء (1 سؤال)", clicked "ابدأ التدريب".

**What the page did:** one `<img>` appeared, `src` on the Supabase sign endpoint, `naturalWidth` 3333, `naturalHeight` 938, `complete` true. The screenshot shows the stem, then the three conductors l/2l/3l against 3V/V/2V, then the options, then the answer box.

**Cleanup, verified after the fact:** fixture row deleted, `student_profiles` row deleted, auth user deleted, local server stopped, Chrome killed. The page's own query re-run after deletion returned 0 rows and 0 with figures, so the empty state is back and nothing was left behind.

## What this walk proves, and what it does not

- **Proves:** the signing path, the payload shape and the client render work together on the built commit, with a session the app itself issued.
- **Does not prove option rendering.** The fixture's options were placeholders (أ، ب، ج، د), so the screenshot must not be cited for how real options look. The option list path was exercised, its content was not.
- **Does not prove the live site.** It is a local build of the pushed commit. The live walk is a separate report after the deploy.
- **Does not prove the subject list at scale.** The list was built from one fixture row, so the multi-subject path and its counts are untested here.
- **Does not prove the POST/reveal path.** Answer submission and the probable-answer reveal were not exercised.
