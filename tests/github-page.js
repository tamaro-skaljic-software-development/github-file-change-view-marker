// A small copy of the "Files changed" page of a GitHub pull request, and of the server behind it.
// docs/github-page.md describes the behavior that it copies.

const PULL_REQUEST_URL = 'https://github.com/octo-org/octo-repo/pull/1/changes';

// Runs inside the browser.
const startPage = ({ files, diffLoading, list, viewedButtons, answers }) => {
  const HEADER_HEIGHT = 44;

  const DIFF_HEIGHT = 300;

  const LOADING_HEIGHT = 120;

  const NEAR_THE_VIEWPORT = 400;

  const DIRECTION_MARK = '\u200E';

  const gitHub = {
    requests: [],
    savedAsViewed: files.filter((file) => file.viewed).map((file) => file.path),
    rememberedAsViewed: files.filter((file) => file.viewed).map((file) => file.path),
  };

  window.gitHub = gitHub;

  const withPath = (paths, path, isIncluded) => {
    const others = paths.filter((other) => other !== path);

    return isIncluded ? [...others, path] : others;
  };

  // The server. Its answers to a path are used in order, and the last one repeats.
  window.fetch = async (url, { method, body }) => {
    const { path } = JSON.parse(body);

    const remaining = answers[path] ?? ['accepted'];

    const next = remaining.length > 1 ? remaining.shift() : remaining[0];

    const { answer, afterMs } = next.answer ? next : { answer: next, afterMs: 0 };

    gitHub.requests.push({ url, method, path, at: Date.now() });

    if (afterMs) await new Promise((resolve) => setTimeout(resolve, afterMs));

    if (answer === 'no response') return new Promise(() => {});

    if (answer === 'failed connection') throw new TypeError('Failed to fetch');

    if (answer !== 'accepted') return new Response('{}', { status: answer });

    gitHub.savedAsViewed = withPath(gitHub.savedAsViewed, path, method === 'POST');

    return new Response('{}', { status: 200 });
  };

  const showCounter = () => {
    if (viewedButtons === 'missing') return;

    const viewed = files.filter((file) => file.viewed).length;

    document.querySelector('#counter').textContent = `${viewed} of ${files.length} files viewed`;
  };

  // GitHub's page shows the new state at once and never looks at a refusal.
  const toggleViewed = async (file) => {
    file.viewed = !file.viewed;

    const { path, viewed } = file;

    render(file);

    showCounter();

    // The page's request library doesn't send at once, and it waits while the browser is offline.
    if (file.requestDelayMs) await new Promise((resolve) => setTimeout(resolve, file.requestDelayMs));
    else await null;

    const response = await fetch(`${location.pathname.replace(/\/changes$/, '')}/file_review`, {
      method: viewed ? 'POST' : 'DELETE',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(viewed ? { path, viewed: 'viewed' } : { path, _method: 'delete' }),
    });

    if (response.ok) gitHub.rememberedAsViewed = withPath(gitHub.rememberedAsViewed, path, viewed);
  };

  const shortened = (path) => (path.length > 41 ? `…${path.slice(-40)}` : path);

  const heading = ({ path, oldPath }) => {
    const marked = (text) => `${DIRECTION_MARK}${text}${DIRECTION_MARK}`;

    if (!oldPath) return `<code>${marked(path)}</code>`;

    // The empty comments keep the texts apart, like in the HTML from GitHub's server.
    return `<code>
      <span aria-hidden="true">
        ${marked(shortened(oldPath))} <svg width="16" height="16"></svg> ${marked(shortened(path))}</span
      ><span class="sr-only">${oldPath}<!-- --> renamed to <!-- -->${path}<!-- --> </span>
    </code>`;
  };

  const viewedButton = ({ viewed }) => `
    <button
      type="button"
      data-telemetry-action="pull_requests.diff.toggle_viewed"
      aria-pressed="${viewed}"
      aria-label="${viewed ? 'Viewed' : 'Not Viewed'}"
    ><span>Viewed</span></button>`;

  const heightOf = (file) => HEADER_HEIGHT + (file.viewed ? 0 : file.isLoaded ? DIFF_HEIGHT : LOADING_HEIGHT);

  const contentOf = (file) => {
    if (file.viewed) return '';

    if (!file.isLoaded) return `<div aria-label="Loading ${file.path}" style="height: ${LOADING_HEIGHT}px"></div>`;

    return `<div aria-label="Diff for: ${file.path}" style="height: ${DIFF_HEIGHT}px"></div>`;
  };

  const render = (file) => {
    file.row.innerHTML = `
      <div role="region" id="diff-${file.position}">
        <div data-diff-header-wrapper="true" style="height: ${HEADER_HEIGHT}px">
          <h3><a href="#diff-${file.position}">${heading(file)}</a></h3>
          ${file.isLoaded && viewedButtons === 'shown' ? viewedButton(file) : ''}
        </div>
        ${contentOf(file)}
      </div>`;
  };

  const isNearTheViewport = (top, bottom) =>
    bottom > scrollY - NEAR_THE_VIEWPORT && top < scrollY + innerHeight + NEAR_THE_VIEWPORT;

  const loadDiffsNearTheViewport = () => {
    for (const file of files) {
      if (file.isLoaded || file.isLoading || file.neverLoads || !file.row.isConnected) continue;

      const { top, bottom } = file.row.getBoundingClientRect();

      if (!isNearTheViewport(top + scrollY, bottom + scrollY)) continue;

      file.isLoading = true;

      setTimeout(() => {
        file.isLoaded = true;

        render(file);
      }, 200);
    }
  };

  // Keeps only the rows near the viewport in the page, at the place where the whole list would have them.
  const renderRowsNearTheViewport = () => {
    const listElement = document.querySelector('#files');

    let top = 0;

    for (const file of files) {
      const bottom = top + heightOf(file);

      if (isNearTheViewport(top + listElement.offsetTop, bottom + listElement.offsetTop)) {
        file.row.style.cssText = `position: absolute; width: 100%; transform: translateY(${top}px)`;

        if (!file.row.isConnected) listElement.append(file.row);
      } else {
        file.row.remove();
      }

      top = bottom;
    }

    listElement.style.cssText = `position: relative; height: ${top}px`;
  };

  for (const [position, file] of files.entries()) {
    file.position = position;

    file.viewed = Boolean(file.viewed);

    file.isLoaded = file.viewed || (diffLoading === 'at once' && !file.neverLoads);

    file.row = document.createElement('div');

    if (list === 'virtual') file.row.dataset.index = position;

    file.row.addEventListener('click', ({ target }) => {
      if (!target.closest('button[aria-pressed]')) return;

      if (file.ignoredClicks > 0) file.ignoredClicks--;
      else toggleViewed(file).catch(() => {});
    });

    render(file);

    if (list === 'complete') document.querySelector('#files').append(file.row);
  }

  showCounter();

  if (list === 'virtual') {
    renderRowsNearTheViewport();

    setInterval(renderRowsNearTheViewport, 50);
  }

  if (diffLoading === 'near the viewport') setInterval(loadDiffsNearTheViewport, 50);
};

// The HTML of a pull request.
//
// - files: `{ path, oldPath?, viewed?, neverLoads?, ignoredClicks?, requestDelayMs? }`
// - diffLoading: 'at once' or 'near the viewport'
// - list: 'complete' or 'virtual', which only keeps the rows near the viewport in the page
// - viewedButtons: 'shown', or 'missing' like in the view of an earlier commit, which has no counter either
// - answers: for a path, what the server answers to its requests in order: 'accepted', an HTTP status,
//   'failed connection', or 'no response', or one of these with a delay as `{ answer, afterMs }`
const pullRequestPage = ({ files, diffLoading, list, viewedButtons, answers }) => {
  const options = JSON.stringify({ files, diffLoading, list, viewedButtons, answers }).replaceAll('<', '\\u003c');

  return `<!DOCTYPE html>
    <html lang="en" data-color-mode="dark">
      <head>
        <title>Pull Request #1</title>
        <style>
          body { margin: 0; }
          .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
        </style>
      </head>
      <body>
        ${files.length > 0 ? '<span class="sr-only" id="counter"></span>' : ''}
        <div id="files"></div>
        ${files.length > 0 ? `<script>(${startPage})(${options})</script>` : ''}
      </body>
    </html>`;
};

module.exports = { PULL_REQUEST_URL, pullRequestPage };
