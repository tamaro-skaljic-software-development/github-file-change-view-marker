// The steps that the tests are written in. A scenario collects its steps and runs them once it is awaited or returned:
//
//   givenAPullRequest(page)
//     .withFiles('src/lib.rs', 'tests/ui/a.stderr')
//     .whenTheScriptRuns()
//     .thenGitHubHasSavedAsViewed('tests/ui/a.stderr');

const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const { expect } = require('@playwright/test');

const { PULL_REQUEST_URL, pullRequestPage } = require('./github-page');

const SCRIPT = readFileSync(join(__dirname, '..', 'mark-viewed.js'), 'utf8');

const BOOKMARKLET = readFileSync(join(__dirname, '..', 'mark-viewed.bookmarklet.js'), 'utf8');

const LONGEST_RUN_IN_SECONDS = 300;

const viewed = (path) => ({ path, viewed: true });

const filesNamed = (pattern, count) => Array.from({ length: count }, (_, i) => pattern.replace('#', i + 1));

class Scenario {
  #page;

  #pullRequest = { files: [], diffLoading: 'at once', list: 'complete', answers: {} };

  #messages = [];

  #errors = [];

  #steps = [() => this.#open()];

  constructor(page) {
    this.#page = page;
  }

  // Makes a scenario awaitable.
  then(resolve, reject) {
    return this.#run().then(resolve, reject);
  }

  withFiles(...files) {
    this.#pullRequest.files = files.map((file) => (typeof file === 'string' ? { path: file } : file));

    return this;
  }

  whoseDiffsLoadNearTheViewport() {
    this.#pullRequest.diffLoading = 'near the viewport';

    return this;
  }

  whoseListOnlyHasTheRowsNearTheViewport() {
    this.#pullRequest.list = 'virtual';

    return this;
  }

  whenTheScriptRuns() {
    return this.#step(async () => {
      await this.#page.addScriptTag({ content: SCRIPT });

      await this.#finishTheRun();
    });
  }

  whenTheBookmarkletRuns() {
    return this.#step(async () => {
      await this.#page.evaluate((href) => Object.assign(document.createElement('a'), { href }).click(), BOOKMARKLET);

      await this.#finishTheRun();
    });
  }

  whenTheScriptStarts() {
    return this.#step(() => this.#page.addScriptTag({ content: SCRIPT }));
  }

  thenGitHubHasSavedAsViewed(...paths) {
    return this.#step(async () => {
      const savedAsViewed = await this.#page.evaluate(() => window.gitHub.savedAsViewed);

      expect(savedAsViewed.sort()).toEqual(paths.sort());
    });
  }

  thenGitHubGotNoRequestFor(path) {
    return this.#step(async () => {
      const requests = await this.#page.evaluate(() => window.gitHub.requests);

      expect(requests.filter((request) => request.path === path)).toEqual([]);
    });
  }

  thenThePanelSays(...texts) {
    return this.#step(async () => {
      for (const text of texts) await expect(this.#panel()).toContainText(text);
    });
  }

  thenAMessageSays(text) {
    return this.#step(() => expect.poll(() => this.#messages.join('\n')).toContain(text));
  }

  #step(run) {
    this.#steps.push(run);

    return this;
  }

  async #run() {
    for (const step of this.#steps) await step();

    expect(this.#errors, 'errors in the page').toEqual([]);
  }

  async #open() {
    const page = this.#page;

    page.on('pageerror', (error) => this.#errors.push(String(error)));

    page.on('dialog', async (dialog) => {
      this.#messages.push(dialog.message());

      await dialog.dismiss();
    });

    await page.route('**/*', (route) =>
      route.request().url() === PULL_REQUEST_URL
        ? route.fulfill({ contentType: 'text/html', body: pullRequestPage(this.#pullRequest) })
        : route.abort(),
    );

    await page.clock.install({ time: new Date('2026-12-31T12:00:00Z') });

    await page.goto(PULL_REQUEST_URL);

    // From here on, time only passes when a step lets it pass.
    await page.clock.pauseAt(new Date('2026-12-31T12:01:00Z'));
  }

  async #finishTheRun() {
    for (let second = 0; second < LONGEST_RUN_IN_SECONDS; second++) {
      await this.#page.clock.runFor(1000);

      if (await this.#page.getByText('(click to close)').isVisible()) return;
    }

    throw new Error(`The run didn't finish within ${LONGEST_RUN_IN_SECONDS} simulated seconds.`);
  }

  #panel() {
    return this.#page.getByText('as viewed');
  }
}

const givenAPullRequest = (page) => new Scenario(page);

module.exports = { givenAPullRequest, viewed, filesNamed };
