/*
 * Marks files as viewed on a GitHub pull request's "Files changed" page
 * (https://github.com/<owner>/<repo>/pull/<number>/changes).
 *
 * A popup asks which files to mark. GitHub only renders/loads the diffs near the viewport, so this
 * then scrolls through the file list, waits for the diffs to load and clicks "Viewed" on every file
 * whose path matches one of the popup's entries. Files that are already viewed are left alone, so
 * running it again is safe. Press Esc to stop.
 */
(async () => {
  // How the text of an entry is compared with a file's path, by the mode that the popup offers
  const MODES = {
    Contains: (path, text) => path.includes(text),
    StartsWith: (path, text) => path.startsWith(text),
    EndsWith: (path, text) => path.endsWith(text),
  };
  const FIRST_RUN_ENTRIES = [
    { mode: 'EndsWith', text: '.stderr' },
    { mode: 'EndsWith', text: '.snap' },
  ];
  const SAVED_ENTRIES = 'mark-viewed.entries'; // the key in the browser's storage for github.com
  const DRY_RUN = false; // true: click nothing, only report what would be marked
  const CLICK_DELAY_MS = 100; // pause after each click, to go easy on GitHub
  const LOAD_TIMEOUT_MS = 20000; // max wait for a diff to load

  const HEADER = '[data-diff-header-wrapper]';
  const VIEWED_BUTTON = 'button[class*="MarkAsViewedButton"], button[aria-pressed][aria-label$="Viewed"]';

  // GitHub's colors for the current theme, with the browser's own as a fallback
  const POPUP_STYLE = `
    #mark-viewed-popup {
      box-sizing: border-box;
      width: min(480px, calc(100vw - 32px));
      margin: auto;
      padding: 16px;
      border: 1px solid var(--borderColor-default, ButtonBorder);
      border-radius: 12px;
      background: var(--overlay-bgColor, Canvas);
      color: var(--fgColor-default, CanvasText);
      font: 14px/20px var(--fontStack-system, system-ui, sans-serif);

      &::backdrop {
        background: var(--overlay-backdrop-bgColor, rgb(0 0 0 / 40%));
      }

      & :is(header, footer, .entry) {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      & :is(header, footer) {
        justify-content: space-between;
      }

      & h2 {
        margin: 0;
        font-size: 16px;
        font-weight: 600;
      }

      & .entries {
        display: grid;
        gap: 8px;
        margin: 16px 0;
      }

      & :is(button, input, select) {
        box-sizing: border-box;
        min-width: 32px;
        height: 32px;
        margin: 0;
        padding: 0 8px;
        border: 1px solid var(--control-borderColor-rest, ButtonBorder);
        border-radius: 6px;
        background: var(--control-bgColor-rest, Field);
        color: inherit;
        font: inherit;
      }

      & input {
        flex: 1;
        min-width: 0;
      }

      & button {
        cursor: pointer;
        font-size: 18px;
        line-height: 1;
      }

      & button:hover {
        background: var(--control-bgColor-hover, ButtonFace);
      }

      & .run {
        padding: 0 16px;
        border-color: var(--button-primary-borderColor-rest, transparent);
        background: var(--button-primary-bgColor-rest, #1f883d);
        color: var(--button-primary-fgColor-rest, white);
        font-size: inherit;
        font-weight: 600;
      }

      & .run:hover {
        background: var(--button-primary-bgColor-hover, #1c8139);
      }

      & .run:disabled {
        background: var(--button-primary-bgColor-disabled, GrayText);
        color: var(--button-primary-fgColor-disabled, white);
        cursor: not-allowed;
      }
    }
  `;

  if (window.__markViewed && window.__markViewed.running) {
    alert('Already open or running. Press Esc to close or stop it.');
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

  const element = (tag, properties, ...children) => {
    const created = Object.assign(document.createElement(tag), properties);

    created.append(...children);

    return created;
  };

  // The entries of the last run. Saved entries that can't be read count as a first run.
  const lastEntries = () => {
    const isEntry = (entry) => Object.hasOwn(MODES, entry?.mode) && typeof entry.text === 'string' && entry.text !== '';

    try {
      const saved = JSON.parse(localStorage.getItem(SAVED_ENTRIES));

      if (Array.isArray(saved) && saved.length > 0 && saved.every(isEntry)) return saved;
    } catch (error) {
      console.warn('[mark-viewed] Could not read the entries of the last run:', error);
    }

    return FIRST_RUN_ENTRIES;
  };

  const saveEntries = (entries) => {
    try {
      localStorage.setItem(SAVED_ENTRIES, JSON.stringify(entries));
    } catch (error) {
      console.warn('[mark-viewed] Could not save the entries for the next run:', error);
    }
  };

  // Opens the popup. Resolves to the entries to run with, or to null when the popup is closed without running.
  const askForEntries = () =>
    new Promise((resolve) => {
      const rows = element('div', { className: 'entries' });

      const runButton = element('button', { className: 'run', textContent: 'Run', value: 'run', autofocus: true });

      const addRow = ({ mode, text }) => {
        const modeSelect = element(
          'select',
          { ariaLabel: 'Mode' },
          ...Object.keys(MODES).map((name) => element('option', { textContent: name, selected: name === mode })),
        );

        // An empty text would match every file.
        const textInput = element('input', { ariaLabel: 'Text', value: text, required: true, autocomplete: 'off' });

        const removeButton = element('button', {
          type: 'button',
          ariaLabel: 'Remove entry',
          textContent: '−',
          onclick: () => {
            row.remove();

            runButton.disabled = rows.children.length === 0;
          },
        });

        const row = element('div', { className: 'entry' }, modeSelect, textInput, removeButton);

        rows.append(row);

        runButton.disabled = false;

        return textInput;
      };

      const closeButton = element('button', {
        type: 'button',
        ariaLabel: 'Close',
        textContent: '×',
        onclick: () => popup.close(),
      });

      const addButton = element('button', {
        type: 'button',
        ariaLabel: 'Add entry',
        textContent: '+',
        onclick: () => addRow({ mode: 'Contains', text: '' }).focus(),
      });

      const popup = element(
        'dialog',
        { id: 'mark-viewed-popup', ariaLabel: 'Mark files as viewed' },
        element('style', { textContent: POPUP_STYLE }),
        element(
          'form',
          { method: 'dialog' },
          element('header', {}, element('h2', { textContent: 'Mark files as viewed' }), closeButton),
          rows,
          element('footer', {}, addButton, runButton),
        ),
      );

      const entryIn = ({ children: [modeSelect, textInput] }) => ({ mode: modeSelect.value, text: textInput.value });

      popup.addEventListener('close', () => {
        popup.remove();

        resolve(popup.returnValue === runButton.value ? [...rows.children].map(entryIn) : null);
      });

      lastEntries().forEach(addRow);

      document.body.append(popup);

      popup.showModal();
    });

  const entries = await askForEntries();

  if (!entries) {
    state.running = false;

    return;
  }

  saveEntries(entries);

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

  // The path in a header, without the invisible direction marks around it. The heading of a renamed file ends with
  // "<old path> renamed to <new path>".
  const pathIn = (header) =>
    (header.querySelector('h3')?.textContent ?? '').replace(/\p{Cf}/gu, '').split(' renamed to ').at(-1).trim();

  // The rendered files, in list order. Each file has one header; the header's parent also holds the
  // diff or its "Loading" placeholder. Large PRs use a virtualized list that only renders the files
  // near the viewport; its rows carry the file's position in the list as data-index.
  const files = () =>
    [...document.querySelectorAll(HEADER)]
      .map((header, i) => {
        const row = header.closest('[data-index]');
        return {
          index: row && row.querySelectorAll(HEADER).length === 1 ? Number(row.dataset.index) : i,
          path: pathIn(header),
          header,
          rect: header.parentElement.getBoundingClientRect(),
        };
      })
      .sort((a, b) => a.index - b.index);
  const findFile = (index) => files().find((file) => file.index === index);
  const isTarget = (path) => entries.some(({ mode, text }) => MODES[mode](path, text));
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
      `${DRY_RUN ? '[dry run] ' : ''}Marking files as viewed (Esc stops): ` +
      `${entries.map(({ mode, text }) => `${mode} ${text}`).join(', ')}\n` +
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
