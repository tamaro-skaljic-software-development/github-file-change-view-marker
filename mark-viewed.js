/*
 * Marks files as viewed on a GitHub pull request's "Files changed" page
 * (https://github.com/<owner>/<repo>/pull/<number>/changes).
 *
 * GitHub only renders/loads the diffs near the viewport, so this scrolls through the file list,
 * waits for the diffs to load and clicks "Viewed" on every file whose path ends with one of
 * SUFFIXES. Files that are already viewed are left alone, so running it again is safe.
 * Press Esc to stop.
 */
(async () => {
  const SUFFIXES = ['.stderr', '.snap'];
  const DRY_RUN = false; // true: click nothing, only report what would be marked
  const CLICK_DELAY_MS = 100; // pause after each click, to go easy on GitHub
  const LOAD_TIMEOUT_MS = 20000; // max wait for a diff to load

  const HEADER = '[data-diff-header-wrapper]';
  const VIEWED_BUTTON = 'button[class*="MarkAsViewedButton"], button[aria-pressed][aria-label$="Viewed"]';

  if (window.__markViewed && window.__markViewed.running) {
    alert('Already running. Press Esc to stop it.');
    return;
  }
  if (!document.querySelector(HEADER)) {
    alert('No diffs found. Run this on the "Files changed" tab of a pull request.');
    return;
  }
  const state = (window.__markViewed = {
    running: true,
    stopped: false,
    stuck: false,
    done: new Set(), // list positions of the files that need nothing more
    marked: [],
    alreadyViewed: [],
    failed: [],
    requests: { pending: 0, failed: 0 },
  });

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const waitFor = async (condition, timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    while (!condition()) {
      if (state.stopped || Date.now() > deadline) return false;
      await sleep(100);
    }
    return true;
  };
  const scrollByPx = (dy) => window.scrollBy({ top: dy, behavior: 'instant' });
  const inView = (rect) => rect.bottom > 0 && rect.top < innerHeight;

  // The rendered files, in list order. Each file has one header; the header's parent also holds the
  // diff or its "Loading" placeholder. Large PRs use a virtualized list that only renders the files
  // near the viewport; its rows carry the file's position in the list as data-index.
  const files = () =>
    [...document.querySelectorAll(HEADER)]
      .map((header, i) => {
        const row = header.closest('[data-index]');
        return {
          index: row && row.querySelectorAll(HEADER).length === 1 ? Number(row.dataset.index) : i,
          path: (header.querySelector('h3')?.textContent ?? '').replace(/\p{Cf}/gu, '').trim(), // drop the invisible direction marks around the path
          header,
          rect: header.parentElement.getBoundingClientRect(),
        };
      })
      .sort((a, b) => a.index - b.index);
  const findFile = (index) => files().find((file) => file.index === index);
  const isTarget = (path) => SUFFIXES.some((suffix) => path.endsWith(suffix));
  const viewedButton = (file) => file.header.querySelector(VIEWED_BUTTON);
  // [viewed, total] from the "12 of 339 files viewed" that the toolbar holds for screen readers
  const viewedCounter = () => {
    const counter = [...document.querySelectorAll('.sr-only')]
      .map((element) => element.textContent)
      .find((text) => /^\d+ of \d+ files? viewed$/.test(text));

    return (counter?.match(/\d+/g) ?? []).map(Number);
  };
  const totalFiles = viewedCounter()[1];

  const panel = document.createElement('div');
  panel.style.cssText =
    'position:fixed;right:16px;bottom:16px;z-index:2147483647;padding:8px 12px;border-radius:6px;' +
    'background:rgb(31,35,40);color:white;font:12px/1.5 system-ui,sans-serif;white-space:pre;box-shadow:0 4px 12px rgba(0,0,0,.3)';
  document.body.append(panel);
  const showProgress = () => {
    panel.textContent =
      `${DRY_RUN ? '[dry run] ' : ''}Marking ${SUFFIXES.join(' / ')} files as viewed (Esc stops)\n` +
      `${state.marked.length} marked, ${state.alreadyViewed.length} already viewed, ` +
      `${state.done.size}${totalFiles ? ` of ${totalFiles}` : ''} files checked`;
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') state.stopped = true;
  };
  addEventListener('keydown', onKeyDown, true);

  // Watch the requests GitHub sends for "Viewed" clicks, to report failures (e.g. rate limiting).
  const originalFetch = window.fetch;
  window.fetch = function (input) {
    const promise = originalFetch.apply(this, arguments);
    if (String(input?.url ?? input).includes('/file_review')) {
      state.requests.pending++;
      promise
        .then((response) => {
          if (!response.ok) state.requests.failed++;
        }, () => state.requests.failed++)
        .finally(() => state.requests.pending--);
    }
    return promise;
  };

  const clickAttempts = new Map();
  const markViewed = async (file, button) => {
    if (!DRY_RUN) {
      button.click();
      await sleep(CLICK_DELAY_MS);
      const after = findFile(file.index);
      // A file that left the DOM right away can't be checked; GitHub flips the button immediately, so assume it worked.
      if (after && viewedButton(after)?.getAttribute('aria-pressed') !== 'true') {
        const attempts = (clickAttempts.get(file.index) ?? 0) + 1;
        clickAttempts.set(file.index, attempts);
        if (attempts < 3) return; // try again in the next round
        state.failed.push(file.path);
        state.done.add(file.index);
        return;
      }
    }
    state.marked.push(file.path);
    state.done.add(file.index);
  };

  try {
    scrollTo({ top: 0, behavior: 'instant' });
    await nextFrame();
    let next = 0; // list position of the first file that isn't done
    let idleRounds = 0;
    while (!state.stopped) {
      const doneBefore = state.done.size;
      const rendered = files();
      // Settle what can be settled right away. At most one click per round, as the page re-renders after it.
      let clicked = false;
      for (const file of rendered) {
        if (state.done.has(file.index)) continue;
        if (!isTarget(file.path)) {
          state.done.add(file.index);
          continue;
        }
        const button = viewedButton(file);
        if (!button) continue; // diff not loaded yet
        if (button.getAttribute('aria-pressed') === 'true') {
          state.alreadyViewed.push(file.path);
          state.done.add(file.index);
          continue;
        }
        await markViewed(file, button);
        clicked = true;
        break;
      }
      showProgress();
      idleRounds = state.done.size > doneBefore ? 0 : idleRounds + 1;
      if (idleRounds > 200) {
        state.stuck = true;
        break;
      }
      if (clicked) continue;

      while (state.done.has(next)) next++;
      if (next >= totalFiles) break; // every file is done
      const file = rendered.find((f) => f.index === next);
      if (file) {
        // A file to mark whose diff hasn't loaded yet: bring it into view and wait for its Viewed button.
        if (!inView(file.rect)) scrollByPx(file.rect.top);
        const loaded = await waitFor(() => {
          const f = findFile(next);
          return !f || !!viewedButton(f);
        }, LOAD_TIMEOUT_MS);
        if (!loaded && !state.stopped) {
          state.failed.push(file.path);
          state.done.add(next);
        }
        continue;
      }
      // The next file isn't rendered. Scroll towards it: it is above when the page moved things around
      // while diffs loaded, otherwise it is further down.
      const above = rendered.length > 0 && rendered[0].index > next;
      const before = scrollY;
      if (above) scrollByPx(rendered[0].rect.top - innerHeight);
      else scrollByPx(Math.max(rendered.length ? rendered[rendered.length - 1].rect.bottom : 0, innerHeight / 2));
      await nextFrame();
      await waitFor(() => files().some((f) => inView(f.rect)), 1000);
      if (scrollY === before) {
        if (!above) break; // end of the list
        state.failed.push(`file #${next + 1}`);
        state.done.add(next);
      }
    }
    await waitFor(() => state.requests.pending === 0, 15000);
  } finally {
    window.fetch = originalFetch;
    removeEventListener('keydown', onKeyDown, true);
    state.running = false;
  }
  scrollTo({ top: 0, behavior: 'instant' });

  const [viewed, total] = viewedCounter();
  const lines = [
    `${state.stopped ? 'Stopped. ' : ''}${DRY_RUN ? 'Would mark' : 'Marked'} ${state.marked.length} file(s) as viewed, ` +
      `${state.alreadyViewed.length} were already viewed.`,
  ];
  if (state.failed.length) lines.push(`${state.failed.length} file(s) could not be marked (listed in the console).`);
  if (state.requests.failed) lines.push(`${state.requests.failed} request(s) to GitHub failed. Reload and run again.`);
  if (state.stuck) lines.push('Got stuck, so it stopped early. Run again.');
  if (totalFiles && state.done.size < totalFiles) lines.push(`Only ${state.done.size} of ${totalFiles} files were checked.`);
  if (total) lines.push(`GitHub: ${viewed} / ${total} files viewed.`);
  panel.textContent = `${lines.join('\n')}\n(click to close)`;
  panel.style.cursor = 'pointer';
  panel.onclick = () => panel.remove();

  console.log(`[mark-viewed] ${lines.join(' ')}`);
  if (state.marked.length) {
    console.groupCollapsed(`[mark-viewed] ${DRY_RUN ? 'Would mark' : 'Marked'} ${state.marked.length} file(s)`);
    console.log(state.marked.join('\n'));
    console.groupEnd();
  }
  if (state.failed.length) console.warn(`[mark-viewed] Could not mark:\n${state.failed.join('\n')}`);
})();
