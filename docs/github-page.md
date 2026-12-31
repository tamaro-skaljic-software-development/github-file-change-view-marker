# GitHub's "Files Changed" Page

What `mark-viewed.js` relies on, and what [the tests' copy of the page](../tests/github-page.js) imitates. GitHub documents none of it, so it can change at any time.

Checked on 2026-12-30 and 2026-12-31, on public pull requests with 7 to 1,121 files and in the page's public JavaScript.

## Files

- Each file has one `<div data-diff-header-wrapper="true">` with an `<h3>` for the path. Its parent element also holds the diff.
- The path stands between two invisible direction marks (U+200E).
- A renamed file's heading holds three texts in this order:
  - the old path and the new path, each cut to its last 40 characters
  - `<old path> renamed to <new path>` with both full paths, for screen readers only
- The text for screen readers is in an element with the class `sr-only`, which the headings of other files don't have. In it, the old path, `renamed to`, and the new path are separate text nodes.
- The page renders all headings at once, but it loads a diff only when it comes near the viewport. The "Viewed" button appears together with the diff.
- The page's code also contains a list that only renders the rows near the viewport. Each of its rows carries the file's position as `data-index`.

## "Viewed" Button

- The button has `aria-pressed="false"` and the label "Not Viewed", or `aria-pressed="true"` and the label "Viewed".
- A click switches the button and the counter immediately and collapses the diff. The page sends the request afterward.
- When GitHub refuses the request, the page changes nothing back and shows no error.
- The view of an earlier commit has neither "Viewed" buttons nor the counter. The view of the latest commit has both.
- The page's code also contains an inactive button, which ignores clicks, for files that can only be marked in the view of all files.

## Request

- **Mark as viewed:** `POST /<owner>/<repo>/pull/<number>/file_review` with `{"path": "<path>", "viewed": "viewed"}`
- **Undo:** `DELETE` on the same address with `{"path": "<path>", "_method": "delete"}`
- The page calls `window.fetch` at the time of the click, so a script can wrap it. The body is a string, so the same call can be sent again.
- The path in the request is the path in the heading, also for removed files. For renamed files, it is the new path.
- The page only looks at whether the response is successful. It then updates its cached data, which it shows when it opens the view again without a reload.

## Counter

The toolbar contains `12 of 339 files viewed` for screen readers, in an element with the class `sr-only`. The class names of the visible counter changed between October and December 2026.

## Popups

- GitHub ignores its keyboard shortcuts while a modal `<dialog>` is open.
- The [content security policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) allows inline styles and doesn't require [Trusted Types](https://developer.mozilla.org/en-US/docs/Web/API/Trusted_Types_API).
- The colors of the current theme are CSS variables, such as `--fgColor-default`.
