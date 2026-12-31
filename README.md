# GitHub File Change View Marker

Marks many files at once as "Viewed" on the "Files changed" page of a GitHub pull request, such as all `.stderr` and `.snap` files.

## Installation

The script runs as a bookmarklet, which is a bookmark that contains a script:

1. Copy the whole content of [`mark-viewed.bookmarklet.js`](mark-viewed.bookmarklet.js).
2. Create a bookmark in your browser, and paste the content as its address.

Without a bookmark, paste the content of [`mark-viewed.js`](mark-viewed.js) into the browser's console instead.

## Use

1. Sign in to GitHub, and open the "Files changed" page of a pull request with "All commits" selected.
2. Click the bookmark. A popup asks which files to mark. Press Enter right away to run it with the entries of your last run.
3. Add an entry with `+`, or remove one with `-`. Each entry compares its text with a file's full path:

   | Mode         | Marks a file when its path         |
   | ------------ | ---------------------------------- |
   | `Contains`   | contains the text anywhere         |
   | `StartsWith` | starts with the text               |
   | `EndsWith`   | ends with the text                 |

4. Click `Run`. The script scrolls through the files and clicks "Viewed" on each file that matches at least one entry.

Upper and lower case matter, and a renamed file counts with its new path. Your browser stores the entries of your last run, the same for all repositories.

`×` or Esc closes the popup without running. During a run, Esc stops it. Keep the tab visible while the script runs, because browsers pause hidden tabs.

## When GitHub Refuses a Click

GitHub may refuse clicks for a while when there are many of them. The script waits for GitHub's response to each click, and tries a refused one again after 4, 8, 16, and 32 seconds.

If GitHub still refuses after that, the run stops and names the file. GitHub's page shows that file as viewed anyway, so the script only runs again after you have reloaded the page. It then skips all files that are already viewed.

## Development

- [`mark-viewed.js`](mark-viewed.js) is the script. `node build-mark-viewed-bookmarklet.js` builds the bookmarklet from it.
- [AGENTS.md](AGENTS.md) shows how to run the tests in a container.
- [GitHub's "Files Changed" Page](docs/github-page.md) describes what the script relies on.
- [Considered Alternatives](docs/considered-alternatives.md) explains the decisions behind it.
