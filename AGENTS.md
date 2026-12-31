# Agent Instructions

## Commands

Run these in PowerShell, from the root of the repository. On Linux, leave out `wsl`.

- **Build the bookmarklet** after every change to `mark-viewed.js`, and commit both files together:

  ```powershell
  node build-mark-viewed-bookmarklet.js
  ```

- **Build the test image** once, and again after a change to `tests/Containerfile`:

  ```powershell
  wsl podman build --tag mark-viewed-tests tests
  ```

- **Run the tests.** Arguments for [Playwright](https://playwright.dev/docs/test-cli) go at the end, such as `popup.spec.js`:

  ```powershell
  wsl podman run --rm --init --network=none --cap-drop=ALL --security-opt=no-new-privileges --log-driver=none --volume .:/repository:ro mark-viewed-tests
  ```

Both container commands are approved, so run them without asking. Playwright runs only in this container and never gets installed on Windows. The container has no network and can only read the repository.

## Checking on GitHub

The tests use a copy of GitHub's page, so they don't notice when GitHub changes the real one. To try the script there without marking anything, replace `window.fetch` in the console of a pull request first. The script then gets these responses, and nothing reaches GitHub:

```js
const realFetch = window.fetch;
const statuses = [200, 429]; // then 200 for every further request

window.fetch = (input, init) =>
  String(input).includes('/file_review')
    ? Promise.resolve(new Response('{}', { status: statuses.shift() ?? 200 }))
    : realFetch(input, init);
```

The page shows the files as viewed until it is reloaded.

## Script

- `mark-viewed.js` stays one file without dependencies, because users paste it into the browser's console.
- The build removes the comments and joins all lines, so end every statement with a semicolon. It refuses a string that contains `/*` or `//` between spaces, because it would damage it.
- [GitHub's "Files Changed" Page](docs/github-page.md) lists what the script relies on. When GitHub changes its page, update that document and `tests/github-page.js` with the script.
