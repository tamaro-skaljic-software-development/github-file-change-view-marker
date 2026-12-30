# Task Record: Popup, Match Modes, and Backoff

Spec: [Popup, Match Modes, and Backoff](../specs/2026-12-30-popup-and-backoff-design.md)

## Global Constraints

- **Step check:** the spec files a step affects, run in the test container
- **Full gate:** all tests in the test container, plus `markdownlint-cli2` on every changed Markdown file
- **Bookmarklet:** Every change to `mark-viewed.js` is followed by `node build-mark-viewed-bookmarklet.js`, and both files go into the same commit.
- **One-line build:** The build joins all lines of the script. Every statement ends with a semicolon, and no string contains `//` between spaces or a block comment.
- **Style:** two-space indentation, single quotes, trailing commas, lines of at most 120 characters, and a blank line between statements in new code

## The User's Decisions

- The popup starts with the entries of the last run. The first time, it starts with `EndsWith .stderr` and `EndsWith .snap`.
- The popup has a close button at the top right.
- The run is autonomous, on the branch `popup-and-backoff` in this checkout.
- Playwright runs in a Podman container in WSL instead of on Windows.

## Rulings

- **New entry:** It starts with the mode `Contains`, the first one in the user's list.
- **Focus:** The popup opens with the focus on `Run`, so that Enter repeats the last run.
- **Unreadable saved entries:** They count as a first run. If the browser refuses to save entries, the run starts anyway, and the console names the reason.
- **No response:** A request without a response after 15 s counts as refused.
- **Click without effect:** GitHub shows an inactive button in some views. Such a click follows the same waits and the same stop as a refused one.
- **Esc during a request:** The script waits for that response, so that its final count is right, and then stops.
- **After a stop:** The page still shows the refused file as viewed, so the final message asks for a reload before the next run.

## File Structure

| File                                      | Responsibility                                                |
| ----------------------------------------- | ------------------------------------------------------------- |
| `mark-viewed.js`                          | The script: popup, matching, clicks, progress                 |
| `build-mark-viewed-bookmarklet.js`        | Builds the bookmarklet from the script                        |
| `mark-viewed.bookmarklet.js`              | The built bookmarklet                                         |
| `tests/Containerfile`                     | The test image with Playwright and its browser                |
| `tests/playwright.config.js`              | Settings of the test run                                      |
| `tests/github-page.js`                    | The copy of GitHub's page and of the server behind it         |
| `tests/scenario.js`                       | The steps that tests are written in                           |
| `tests/finding-files.spec.js`             | Loading, scrolling, viewed files, the counter                 |
| `tests/popup.spec.js`                     | The popup and the saved entries                               |
| `tests/matching.spec.js`                  | Modes, case, several entries, renamed files                   |
| `tests/clicks.spec.js`                    | Pace, backoff, and stop                                       |
| `tests/bookmarklet.spec.js`               | The built bookmarklet                                         |
| `README.md`                               | Use, installation, development                                |
| `AGENTS.md`                               | Commands and constraints for agents                           |
| `docs/github-page.md`                     | What the script relies on in GitHub's page                    |
| `docs/considered-alternatives.md`         | Decisions and the options not taken                           |

## Tasks

### Task 1: Test Container, Copy of GitHub's Page, and Counter

The current script runs on the copy of the page, and its messages name the total number of files again.

- **Tests:**
  - Files whose diffs load only when they scroll into view get marked.
  - Files in a list that only renders the rows near the viewport get marked.
  - A file that is already viewed is left alone.
  - The final message names the total number of files.
  - A page without diffs shows a message.
  - The checked-in bookmarklet equals a fresh build.
  - The bookmarklet marks files when it runs as a link.
- **Hands over:**
  - The image `mark-viewed-tests`, and the command that runs it in `AGENTS.md`
  - `givenAPullRequest(page)`, which returns a chainable scenario with steps for files, start, and saved views
  - The server's records in the copy of the page: each request's method, path, and time, and the paths saved as viewed

### Task 2: Popup, Modes, and Renamed Files

- **Uses:** the scenario from Task 1
- **Tests:**
  - The popup opens with `EndsWith .stderr` and `EndsWith .snap`.
  - `+` adds an entry and focuses its text input. `-` removes its own entry.
  - An empty text keeps the popup open, and `Run` is disabled without entries.
  - Enter in a text input starts the run.
  - `x` and Esc close the popup without marking anything.
  - A second start while the popup is open doesn't open another popup.
  - Each mode, case sensitivity, several entries, and renamed files by their new path
- **Hands over:**
  - `askForEntries()`, which resolves to a list of `{ mode, text }`, or to `null` when the popup was closed
  - Scenario steps for the popup, and `Contains(text)`, `StartsWith(text)`, and `EndsWith(text)` for entries

### Task 3: Entries of the Last Run

- **Uses:** `askForEntries()` from Task 2
- **Tests:**
  - After a reload, the popup starts with the entries of the last run.
  - Closing the popup doesn't change the saved entries.
  - Unreadable saved entries count as a first run.
- **Hands over:** nothing that a later task uses

### Task 4: Jitter, Backoff, and Stop

- **Uses:** the request records from Task 1, with the simulated clock and a fixed random number
- **Tests:**
  - Clicks are 101 to 200 ms apart.
  - A refused request is sent again after 4, 8, 16, and 32 s. Then the run stops, names the file and the response, and leaves the other files alone.
  - After an accepted retry, the run goes on, the page itself gets the accepted response, and no request un-views a file.
  - The next refused file starts at 4 s again.
  - A failed connection and a missing response count as refusals.
  - A click without effect is repeated after the same waits.
  - Esc stops the run during a wait.
  - A click of the user's own during a wait goes straight to GitHub.
- **Hands over:** the final script for Task 5

### Task 5: README, Decisions, and Real Page

- **Builds:** `README.md`, `docs/considered-alternatives.md`, and the final bookmarklet
- **Check by hand:** the bookmarklet on a real pull request, with GitHub's responses simulated in the browser: popup in both themes, modes, a refusal, and the stop

## Review Focus

1. A second run on the same page after a stop: the page shows the refused file as viewed, so the script would skip it. The final message must ask for a reload.
2. The user clicks "Viewed" on another file during a run: the request must reach GitHub unchanged and must not count as the script's own.
3. A pull request with more than 1,000 files: the run must neither slow down noticeably nor stop as stuck.
4. A list that only renders the rows near the viewport: a row that disappears during a wait must not break the retry.
5. The one-line build: a string or style in the script that the comment removal damages must fail a test.
