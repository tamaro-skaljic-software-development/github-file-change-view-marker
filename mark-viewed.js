/*
 * Marks files as viewed on a GitHub pull request's "Files changed" page
 * (https://github.com/<owner>/<repo>/pull/<number>/changes).
 *
 * A popup asks which files to mark. GitHub only renders/loads the diffs near the viewport, so this
 * then scrolls through the file list, waits for the diffs to load and clicks "Viewed" on every file
 * whose path matches one of the popup's entries. When GitHub refuses a click, it tries again after
 * each of BACKOFF_DELAYS_MS and then stops. Files that are already viewed are left alone, so running
 * it again is safe. Press Esc to stop.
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
  const MAX_JITTER_MS = 100; // random time on top of each pause, at least 1 ms
  const BACKOFF_DELAYS_MS = [4000, 8000, 16000, 32000]; // pauses before each further try to get a file accepted
  const REQUEST_TIMEOUT_MS = 1000; // max wait for the page to send the request for a click
  const RESPONSE_TIMEOUT_MS = 15000; // max wait for GitHub's response
  const LOAD_TIMEOUT_MS = 20000; // max wait for a diff to load

  const HEADER = '[data-diff-header-wrapper]';
  const VIEWED_BUTTON = 'button[class*="MarkAsViewedButton"], button[aria-pressed][aria-label$="Viewed"]';

  const POPUP_ID = 'mark-viewed-popup';
  const POPUP_TITLE = 'Mark files as viewed';
  const PANEL_ID = 'mark-viewed-panel';

  // GitHub's colors for the current theme, with the browser's own as a fallback
  const POPUP_STYLE = `
    #${POPUP_ID} {
      box-sizing: border-box;
      width: min(480px, calc(100vw - 32px));
      max-height: 80vh;
      margin: 15vh auto auto;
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

  // [viewed, total] from the "12 of 339 files viewed" that the toolbar holds for screen readers
  const viewedCounter = () => {
    const counter = [...document.querySelectorAll('.sr-only')]
      .map((element) => element.textContent)
      .find((text) => /^\d+ of \d+ files? viewed$/.test(text));

    return (counter?.match(/\d+/g) ?? []).map(Number);
  };

  if (document.querySelector(`#${POPUP_ID}`) || window.__markViewed?.running) {
    alert('Already open or running. Press Esc to close or stop it.');
    return;
  }
  const unconfirmed = window.__markViewed?.unconfirmed;

  if (unconfirmed) {
    alert(`Reload the page first. It shows ${unconfirmed} as viewed, but GitHub hasn't confirmed it.`);
    return;
  }
  if (!document.querySelector(HEADER)) {
    alert('No diffs found. Run this on the "Files changed" tab of a pull request.');
    return;
  }
  // The view of an earlier commit has neither, and neither does the page of a user who isn't signed in.
  if (viewedCounter().length === 0 && !document.querySelector(VIEWED_BUTTON)) {
    alert('This page has no "Viewed" buttons. Sign in to GitHub, and select "All commits" on the "Files changed" tab.');
    return;
  }

  const element = (tag, properties, ...children) => {
    const created = Object.assign(document.createElement(tag), properties);

    created.append(...children);

    return created;
  };

  // The entries of the last run. Saved entries that can't be read count as a first run.
  const lastEntries = () => {
    const isEntry = (entry) => Object.hasOwn(MODES, entry?.mode) && typeof entry.text === 'string';

    try {
      const saved = JSON.parse(localStorage.getItem(SAVED_ENTRIES));

      if (saved?.every(isEntry)) return saved;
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

            // The focus was on the removed button.
            (runButton.disabled ? addButton : runButton).focus();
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
        { id: POPUP_ID, ariaLabel: POPUP_TITLE },
        element('style', { textContent: POPUP_STYLE }),
        element(
          'form',
          { method: 'dialog' },
          element('header', {}, element('h2', { textContent: POPUP_TITLE }), closeButton),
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

  if (!entries) return;

  saveEntries(entries);

  const state = (window.__markViewed = {
    running: true,
    done: new Set(), // list positions of the files that need nothing more
    marked: [],
    alreadyViewed: [],
    failed: [],
    problem: null, // why GitHub hasn't accepted the last file, as a sentence
    unconfirmed: null, // the path of a file that the page may show as viewed, although GitHub hasn't confirmed it
  });

  // Ends the run early. Its reason is a sentence for the panel.
  const stop = new AbortController();

  const stopped = new Promise((resolve) => stop.signal.addEventListener('abort', resolve));

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // A pause with jitter. It ends early when the run is stopped.
  const pause = (ms) => Promise.race([delay(ms + 1 + Math.floor(Math.random() * MAX_JITTER_MS)), stopped]);

  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const waitFor = async (condition, timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    while (!condition()) {
      if (stop.signal.aborted || Date.now() > deadline) return false;
      await delay(100);
    }
    return true;
  };
  const scrollByPx = (dy) => window.scrollBy({ top: dy, behavior: 'instant' });
  const inView = (rect) => rect.bottom > 0 && rect.top < innerHeight;

  // GitHub surrounds a path with invisible direction marks.
  const withoutMarks = (text) => text.replace(/\p{Cf}/gu, '').trim();

  // The path in a header. The heading of a renamed file holds "<old path> renamed to <new path>" for screen readers.
  // Each part is a text node of its own. Splitting the text would cut a path that contains " renamed to " itself.
  const pathIn = (header) => {
    const heading = header.querySelector('h3');

    const renameParts = [...(heading?.querySelector('.sr-only')?.childNodes ?? [])].filter(
      ({ nodeType }) => nodeType === Node.TEXT_NODE,
    );

    const newPath = renameParts[2];

    return withoutMarks((newPath ?? heading)?.textContent ?? '');
  };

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
  const viewedButton = (file) => file?.header.querySelector(VIEWED_BUTTON);

  const showsViewed = (button) => button?.getAttribute('aria-pressed') === 'true';

  const totalFiles = viewedCounter()[1];

  document.querySelector(`#${PANEL_ID}`)?.remove(); // the one of an earlier run

  const panel = element('div', {
    id: PANEL_ID,
    style:
      'position:fixed;right:16px;bottom:16px;z-index:2147483647;box-sizing:border-box;max-width:calc(100vw - 32px);' +
      'padding:8px 12px;border-radius:6px;background:rgb(31,35,40);color:white;font:12px/1.5 system-ui,sans-serif;' +
      'white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 4px 12px rgba(0,0,0,.3)',
  });

  document.body.append(panel);

  const showProgress = (notice = '') => {
    panel.textContent =
      `${DRY_RUN ? '[dry run] ' : ''}Marking files as viewed (Esc stops): ` +
      `${entries.map(({ mode, text }) => `${mode} ${text}`).join(', ')}\n` +
      `${state.marked.length} marked, ${state.alreadyViewed.length} already viewed, ` +
      `${state.done.size}${totalFiles ? ` of ${totalFiles}` : ''} files checked\n${notice}`;
  };

  const onKeyDown = (event) => {
    if (event.key !== 'Escape') return;

    stop.abort('Stopped.');

    showProgress('Stopping …');
  };

  addEventListener('keydown', onKeyDown, true);

  // GitHub's page shows a file as viewed right after the click and keeps showing it when GitHub refuses the request.
  // A second click would un-view the file, so a refused request has to be sent again instead. That's why the request
  // for a click of this script is taken over from the page, which gets the response to the last try.
  const originalFetch = window.fetch;

  let awaited = null; // the click of this script that waits for its request, as `{ path, takeOver }`

  // The path that a "Viewed" request names, or undefined when it can't be read.
  const pathInRequest = (init) => {
    try {
      return withoutMarks(JSON.parse(init.body).path);
    } catch {
      return undefined;
    }
  };

  window.fetch = function (input, init) {
    const send = () => originalFetch.apply(this, arguments);

    // The user can click "Viewed" on another file in the meantime.
    const isAwaited =
      awaited &&
      String(input?.url ?? input).includes('/file_review') &&
      pathInRequest(init) === awaited.path;

    if (!isAwaited) return send();

    return new Promise((answerPage) => awaited.takeOver({ send, answerPage }));
  };

  // Resolves to what went wrong with a sent request, or to null when GitHub has accepted it.
  const problemWith = async (sending, path) => {
    const response = await Promise.race([sending, delay(RESPONSE_TIMEOUT_MS)]).catch(() => null);

    if (response?.ok) return null;

    return response ? `GitHub answered ${response.status} for ${path}.` : `GitHub didn't answer for ${path}.`;
  };

  // Clicks "Viewed" on a file, and tries again after each backoff delay until GitHub accepts the request.
  // Resolves to the problem of the last try, or to null when GitHub has accepted the request.
  const tryToView = async (file) => {
    const button = () => viewedButton(findFile(file.index));

    let request;

    const requested = new Promise((resolve) => {
      awaited = {
        path: file.path,
        takeOver: (takenOver) => {
          awaited = null;

          request = takenOver;

          resolve();
        },
      };
    });

    let sending;

    let problem;

    for (const delayMs of [0, ...BACKOFF_DELAYS_MS]) {
      if (delayMs > 0) {
        showProgress(`${problem} Trying again in ${delayMs / 1000} s.`);

        await pause(delayMs);

        // After a stop, only a request that the page sent during this pause still goes out.
        if (stop.signal.aborted && (sending || !request)) break;
      }

      if (!request) {
        if (!showsViewed(button())) button()?.click();

        await Promise.race([requested, delay(REQUEST_TIMEOUT_MS)]);
      }

      sending = request?.send();

      if (sending) problem = await problemWith(sending, file.path);
      else if (showsViewed(button())) problem = `GitHub's page sent no request for ${file.path}.`;
      else problem = `The "Viewed" button of ${file.path} doesn't react.`;

      if (!problem) break;
    }

    awaited = null;

    request?.answerPage(sending);

    if (problem && (request || showsViewed(button()))) state.unconfirmed = file.path;

    return problem;
  };

  const markViewed = async (file) => {
    if (!DRY_RUN) {
      state.problem = await tryToView(file);

      if (state.problem) {
        stop.abort(`Stopped after ${BACKOFF_DELAYS_MS.length + 1} tries.`);

        return;
      }

      await pause(CLICK_DELAY_MS);
    }

    state.marked.push(file.path);

    state.done.add(file.index);
  };

  try {
    showProgress();
    scrollTo({ top: 0, behavior: 'instant' });
    await nextFrame();
    let next = 0; // list position of the first file that isn't done
    let idleRounds = 0;
    while (!stop.signal.aborted) {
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
        if (showsViewed(button)) {
          state.alreadyViewed.push(file.path);
          state.done.add(file.index);
          continue;
        }
        await markViewed(file);
        clicked = true;
        break;
      }
      showProgress();
      idleRounds = state.done.size > doneBefore ? 0 : idleRounds + 1;
      if (idleRounds > 200) {
        stop.abort('Got stuck, so it stopped early. Run again.');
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
        if (!loaded && !stop.signal.aborted) {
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
  } finally {
    window.fetch = originalFetch;
    removeEventListener('keydown', onKeyDown, true);
    state.running = false;
  }
  scrollTo({ top: 0, behavior: 'instant' });

  const [viewed, total] = viewedCounter();
  const lines = [
    `${DRY_RUN ? 'Would mark' : 'Marked'} ${state.marked.length} file(s) as viewed, ` +
      `${state.alreadyViewed.length} were already viewed.`,
  ];
  if (state.problem) {
    lines.unshift(
      state.problem,
      state.unconfirmed
        ? 'The page may still show it as viewed. Reload the page before you run again.'
        : 'Open "Files changed" with all commits of the pull request, and run again.',
    );
  }
  if (stop.signal.aborted) lines.unshift(stop.signal.reason);
  if (state.failed.length) lines.push(`${state.failed.length} file(s) could not be marked (listed in the console).`);
  if (totalFiles && state.done.size < totalFiles) {
    lines.push(`Only ${state.done.size} of ${totalFiles} files were checked.`);
  }
  // The page also counts a file that GitHub has refused.
  if (total && !state.problem) lines.push(`GitHub: ${viewed} / ${total} files viewed.`);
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
