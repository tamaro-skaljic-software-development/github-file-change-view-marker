# Considered Alternatives

Decisions behind the script, with the options that were not taken.

## Path of a Renamed File

- **Taken:** The script reads the new path from [its own text node](github-page.md#files) in the heading.
- **Not taken:** Splitting the heading's text at `renamed to`. A path can contain these words itself, and the script would then use only the part after them.

## Retrying a Refused Click

- **Taken:** The script takes over the page's request for its click, sends it again after each backoff delay, and gives the page the last response.
- **Why:** [GitHub's page](github-page.md#viewed-button) shows a file as viewed right after the click, even when GitHub refuses the request. The button and the counter therefore don't tell whether GitHub has saved anything.
- **Only for its own click:** The script takes over a request only when it names the clicked file. The user can click "Viewed" on another file in the meantime, and that request goes straight to GitHub.
- **Not taken:**
  - **Clicking again:** The button already shows "Viewed", so the second click un-views the file.
  - **Clicking twice:** It doubles the requests while GitHub is already refusing them.
  - **Sending the request again without holding back the page's own:** The page would treat the click as failed, and show the file as not viewed when it opens the view again without a reload.

## Waiting for Each Response

- **Taken:** The script waits for GitHub's response before the next click. A run takes one round trip longer per file.
- **Not taken:** Clicking on while requests are pending. Several requests can fail at once then, and each would need its own backoff.

## A Click Without Effect

- **Taken:** When the page sends no request for a click, the script waits and tries again as after a refusal. Without a connection, or before the page has fully loaded, a later try works. The script only clicks again while the button isn't pressed.
- **Not taken:** Going on with the next file at once. When the buttons don't react, they don't react for any file.

## After the Last Try

- **Taken:** The run stops, and the script refuses to run again before a reload. The page shows the refused file as viewed, so another run would skip it.
- **Not taken:**
  - **Going on with the next file:** GitHub refuses it as well, and the page shows more and more files as viewed that aren't.
  - **Un-viewing the refused file on the page:** It takes another click and a faked response, while a reload shows the true state of every file.

## Esc During a Request

- **Taken:** The panel says that the run is stopping, and the script waits for the response, for at most 15 s. The final message then counts the file correctly.
- **Late request:** The page may send its request only during a backoff delay. After Esc, the script still sends it on and waits for the response, because the page already shows the file as viewed.
- **Not taken:** Stopping at once. GitHub may still accept the request, and the message couldn't tell whether the file is marked.

## Popup

- **Taken:** A modal `<dialog>` inside GitHub's page, styled with GitHub's color variables. GitHub ignores its own keyboard shortcuts while one is open.
- **Not taken:**
  - **A separate browser window:** The browser can block it, and the work still has to happen in GitHub's page.
  - **A browser extension:** It could add a button to GitHub's toolbar, but it needs an installation per browser and replaces the bookmarklet.

## Entries at the Start

- **Taken:** The popup starts with the entries of the last run, the same for all repositories. The first time, it starts with `EndsWith .stderr` and `EndsWith .snap`.
- **Not taken:** The same entries on every start, or one empty entry. Both mean typing your own entries again for every run.

## One-Line Build

- **Taken:** The build finds comments with patterns, and it refuses a string that these patterns would damage.
- **Not taken:** A JavaScript parser or minifier. It would be the only dependency of a script that otherwise needs none.

## Tests

- **Taken:** [Playwright](https://playwright.dev) runs the script in Chromium, in a [Podman](https://podman.io) container without network access. The tests use a copy of GitHub's page and a simulated clock.
- **Not taken:**
  - **Playwright on Windows:** It would need Node packages in the repository folder.
  - **Tests on GitHub itself:** They would need an account and change its viewed files, and nothing could make GitHub refuse a click.

## GitHub's Single-File Mode

- **Taken:** The script doesn't support it. It would only handle the first file.
- **Why:** GitHub's code contains a mode that shows one file at a time. It was off even on a pull request with 1,121 files.
