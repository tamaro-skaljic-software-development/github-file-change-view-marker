# Popup, Match Modes, and Backoff

Design for the change to `mark-viewed.js`, approved on 2026-12-31.

## Goal

- A popup with `+`, `-`, a mode and a text per entry, `Run`, and a close button at the top right
- The entries of the last run whenever the popup opens again
- The modes `Contains` and `StartsWith` in addition to `EndsWith`
- A random 1–100 ms on top of the click delay
- Retries after 4, 8, 16, and 32 s when a click fails, and a stop if the click after those 60 s fails too

The assumed purpose is large pull requests, where GitHub starts refusing clicks partway through a run.

## What GitHub's Page Does Today

These facts come from real pull requests, checked on 2026-12-30. The refused click was simulated inside the browser.

- **A refused click looks like a success.** The button switches to "Viewed" and the counter goes up immediately. Both stay that way when GitHub refuses the request, so the current script counts the file as marked.
- **A second click un-views the file.** The button already shows "Viewed", so clicking again sends the opposite request. A retry has to work differently.
- **A renamed file's heading contains both paths.** `StartsWith` would test the old path, and `Contains` with the text "renamed" would match every renamed file.
- **The "12 / 339 viewed" counter has new class names.** The current script no longer finds it, so its messages lost the total number of files.

## Design

### Popup

```text
┌ Mark files as viewed ─────────────────── [ x ] ┐
│                                                │
│ [ EndsWith   ▾ ]  [ .stderr           ]  [ - ] │
│ [ EndsWith   ▾ ]  [ .snap             ]  [ - ] │
│                                                │
│ [ + ]                                  [ Run ] │
└────────────────────────────────────────────────┘
```

- The popup opens inside the GitHub page whenever the script starts and follows GitHub's light or dark theme.
- It starts with the entries of the last run. The first time, these are `EndsWith .stderr` and `EndsWith .snap`.
- `+` adds an entry and moves the cursor into its text input. `-` removes the entry next to it.
- `Run` or Enter saves the entries, closes the popup, and starts the run.
- `x` or Esc closes the popup without running and saves nothing.
- An empty text is rejected, because it would match every file. `Run` is disabled while there is no entry.

The entries are saved in the browser's storage for github.com. Every pull request therefore starts with the same entries, in every repository.

### Matching

- A file is marked when at least one entry matches its full path, such as `tests/ui/union/access.stderr`.
- Matching is case-sensitive, as it is today.
- A renamed file is matched by its new path.

### Clicks, Jitter, and Backoff

After each click, the script waits for GitHub's response before it counts the file as marked. A run therefore takes one round trip longer per file.

- **Accepted:** The script waits 100 ms plus a random 1–100 ms, then clicks the next file.
- **Refused, or no response:** The script waits 4 s and tries again, then 8 s, 16 s, and 32 s. Each wait also gets a random 1–100 ms, and the progress panel shows it.
- **Refused again after the fourth wait:** The whole run stops, and the panel names the file and GitHub's response.

A retry sends the refused request again and leaves the button alone. The next refused file starts at 4 s again. Esc stops the run at any time, including during a wait.

### Also Part of This Change

- The script reads the counter in its new form.
- The build script's comment and message name a `.txt` file that it doesn't write. Both get the real file name.
- A README explains what the script does and how to install the bookmarklet. Until now, only the descriptions of the deleted gists covered that.

### Not Covered

GitHub's code contains a mode that shows one file at a time. The script would handle only the first file there. The mode was off even on a pull request with 1,121 files.

## Alternatives Considered

- **The same entries on every start, or one empty entry:** Both mean retyping your own entries for every run.
- **A separate browser window for the popup:** The browser can block it, and the work still has to happen in the GitHub page.
- **A browser extension:** It could add a button to GitHub's toolbar, but it needs an installation per browser and replaces the bookmarklet.
- **Two clicks per retry:** The first un-views the file and the second views it again. That doubles the requests while GitHub is already refusing them.
- **Playwright on Windows:** It would put Node packages into the repository folder on Windows. The container keeps them out.

## Tests

[Playwright](https://playwright.dev) and its browser run in a [Podman](https://podman.io) container in WSL, so nothing is installed on Windows. The container has no network and can only read the repository.

| What runs                                                                             | What it catches                                                   | What it misses                      |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------- |
| The script in Chromium, on a small copy of GitHub's page with responses the test sets | Errors in the popup, saved entries, matching, waits, and the stop | GitHub changing its page again      |
| The build script, compared with the checked-in bookmarklet                            | A forgotten rebuild, or a build that breaks the code              | A browser that rejects the bookmark |
| Once by hand: the bookmarklet on a real pull request, with responses simulated        | Differences between the copy and the real page                    | Later changes to the page           |
