# Roozaneh Handover

## What was requested
- Earlier: tighten the tasks views, test them, fix reported problems, commit, and find a way to preview the UI.
- Earlier: review and improve the whole UI for mobile and desktop while keeping the existing Persian, RTL Daily UI style. No redesign.
- Now: a heavy test pass so that nothing is broken. "اپ رو ریز فشار تست کن."

Nothing was committed or pushed. All of this is in the working tree for review.

## The headline finding
**The server could not start at all, and CI had been red for two commits.**

`server/index.js` line 10 did `import authRoutes, { SESSION_COOKIE } from './routes/auth.js'`, but `routes/auth.js` never exported `SESSION_COOKIE`; an earlier refactor in `014fceb` removed the
`export { SESSION_COOKIE, SESSION_DAYS, cookieOptions }` line while `index.js` kept consuming it.
ES modules resolve imports before any code runs, so the process died on boot with:

```
SyntaxError: The requested module './routes/auth.js' does not provide an export named 'SESSION_COOKIE'
```

Every API request, every page, every sign-up was dead. The `test` job failed on both `014fceb` and `2506eb7`
(job logs 149883273686 and 150960885603). The reason no test caught it is worth keeping in mind:
`test/api.test.mjs` starts its own server child process and every one of its cases is skipped unless
`DATABASE_URL` is set, so the boot failure only surfaced as a confusing cascade.

Fixed by exporting `SESSION_COOKIE`, `SESSION_DAYS` and `cookieOptions` again.

## Other fixes in this pass
- `js/views/board.js`: the Kanban card opened `<article class="kcard">` and closed `</div>`. Browsers
  silently repair that, so it never threw, but it corrupted the column structure.
- `js/ui.js` `fieldHTML()`: labels were `<span class="field-label">` with no tie to their input. Single-control
  fields now render a real `<label for>`, and grouped controls (`chips`, `color`, `check`) get
  `role="group"` plus `aria-labelledby`.
- Keyboard access for click-only cards: note titles, recent dashboard notes, Kanban card titles and
  calendar cells are now real buttons, with `aria-pressed` on calendar selection. The notes card wrapper
  keeps `data-act` so the whole card still clicks.
- `js/views/calendar.js`: restoring the desktop `flex:1;min-width:240px` on `.cal-head` that an earlier
  edit dropped, plus the `display:flex` it needs.
- `server/routes/admin.js`: `GET /api/admin/handover` returned a 500 whenever `HANDOVER.md` was not in
  the deployed build (it is untracked, so it is never in a deploy). It now returns a clear 404.
- `assets/css/style.css`: resets so the newly button-based cards do not inherit browser button chrome.

## New tests
Three files, all picked up by the existing `npm test` glob, all runnable without a database:

- `test/boot.test.mjs`: starts the real server with every database variable stripped, then asserts
  `/api/health` answers with `db:false`, that `index.html` and every UI asset are served, that server
  sources stay unserved, and that protected routes answer 401/503 rather than leaking data.
- `test/imports.test.mjs`: parses every `import` in `server/`, `js/` and `sw.js` and checks each named
  binding actually exists on the target module. This is the test that would have caught the boot crash.
  It also verifies every file in the `sw.js` cache list and every asset referenced by `index.html` exists.
- `test/views.test.mjs`: renders all fourteen views with sample data, with empty data, and in preview
  mode, and checks HTML tag balance, that clickable things are buttons, that every `<label for>` and
  `aria-labelledby` points at an id that exists.

`test/dom-shim.mjs` provides a minimal browser shim so `js/store.js` and the views can load in Node.

## What is and is not verified
Verified by reading and tracing: every fix above, and every import path and static reference.

**Not run.** There is no shell on this device and `publish_preview` failed with `A file could not be
uploaded (HTTP 403)`. The three new test files were written carefully but have never been executed.
`npm run test:e2e` (Playwright) and `npm run loadtest` have still never run against this tree. Do not
describe any of it as passing until CI or a real run says so. Pushing the branch and reading
`github_checks` is the fastest way to confirm.

## Known open items, deliberately not touched
- Mobile navigation shows five destinations plus “More”, with 9.5px labels.
- Several touch targets are still under 44px: `.btn.sm` 34px tall, `.icon-btn.sm` 30×30, `.hdot` 30×34.
- `body { overflow-x: hidden; }` may be masking horizontal overflow rather than fixing it.
- Contrast for `--faint`, `--muted`, `--accent`, warn and danger has not been measured in either theme.
- `projectCard` in `js/parts.js` is a click-only `<article>`; it currently has no caller.

## Preview
FreeMilk preview publishing failed (HTTP 403 on upload, and earlier a lost connection). Cloudflare Pages
was suggested for the static `?demo=1` UI only: build command empty, output directory `.`. Not configured.
