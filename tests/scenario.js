// The steps that the tests are written in. A scenario collects its steps and runs them once it is awaited or returned:
//
//   givenAPullRequest(page)
//     .withFiles('src/lib.rs', 'tests/ui/a.stderr')
//     .whenTheScriptRunsWith(EndsWith('.stderr'))
//     .thenGitHubHasSavedAsViewed('tests/ui/a.stderr');

const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const { expect } = require('@playwright/test');

const { PULL_REQUEST_URL, pullRequestPage } = require('./github-page');

const SCRIPT = readFileSync(join(__dirname, '..', 'mark-viewed.js'), 'utf8');

const BOOKMARKLET = readFileSync(join(__dirname, '..', 'mark-viewed.bookmarklet.js'), 'utf8');

const LONGEST_RUN_IN_SECONDS = 300;

const Contains = (text) => ({ mode: 'Contains', text });

const StartsWith = (text) => ({ mode: 'StartsWith', text });

const EndsWith = (text) => ({ mode: 'EndsWith', text });

const viewed = (path) => ({ path, viewed: true });

const renamed = (oldPath, path) => ({ path, oldPath });

const slowly = (answer, afterMs) => ({ answer, afterMs });

const filesNamed = (pattern, count) => Array.from({ length: count }, (_, i) => pattern.replace('#', i + 1));

const timesBetween = (requests) => requests.slice(1).map((request, i) => request.at - requests[i].at);

class Scenario {
  #page;

  #pullRequest = { files: [], diffLoading: 'at once', list: 'complete', viewedButtons: 'shown', answers: {} };

  #messages = [];

  #consoleTexts = [];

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

  whoseViewHasNoViewedButtons() {
    this.#pullRequest.viewedButtons = 'missing';

    return this;
  }

  whoseRandomNumbersAre(number) {
    this.#steps.unshift(() =>
      this.#page.addInitScript((fixedNumber) => {
        Math.random = () => fixedNumber;
      }, number),
    );

    return this;
  }

  // The answers are given in order, and the last one repeats: 'accepted', an HTTP status, 'failed connection', or
  // 'no response', or one of these given `slowly`.
  whereGitHubAnswers(path, ...answers) {
    this.#pullRequest.answers[path] = answers;

    return this;
  }

  whoseBrowserRefusesToSave() {
    this.#steps.unshift(() =>
      this.#page.addInitScript(() => {
        Storage.prototype.setItem = () => {
          throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        };
      }),
    );

    return this;
  }

  whenTheScriptStarts() {
    return this.#step(() => this.#startTheScript());
  }

  whenTheScriptRuns() {
    return this.#step(async () => {
      await this.#startTheScript();

      await this.#startTheRun();

      await this.#finishTheRun();
    });
  }

  whenTheScriptRunsWith(...entries) {
    return this.#step(async () => {
      await this.#startTheScript();

      await this.#replaceTheEntriesWith(entries);

      await this.#startTheRun();

      await this.#finishTheRun();
    });
  }

  whenTheBookmarkletRuns() {
    return this.#step(async () => {
      await this.#page.evaluate((href) => Object.assign(document.createElement('a'), { href }).click(), BOOKMARKLET);

      await this.#startTheRun();

      await this.#finishTheRun();
    });
  }

  whenAnEntryIsAdded() {
    return this.#step(() => this.#addButton().click());
  }

  whenTheEntryIsRemoved(entry) {
    return this.#step(async () => {
      const entries = await this.#shownEntries();

      expect(entries, 'the entries to remove one from').toContainEqual(entry);

      const position = entries.findIndex(({ mode, text }) => mode === entry.mode && text === entry.text);

      await this.#removeButtons().nth(position).click();
    });
  }

  whenRunIsClicked() {
    return this.#step(() => this.#runButton().click());
  }

  whenThePopupIsClosedWith(control) {
    return this.#step(async () => {
      if (control === 'Esc') await this.#page.keyboard.press('Escape');
      else await this.#closeButton().click();

      await this.#waitUntilThePopupHasLeftThePage();
    });
  }

  // Such as when GitHub opens another page without a full reload.
  whenThePageDropsThePopup() {
    return this.#step(() => this.#popup().evaluate((popup) => popup.remove()));
  }

  whenTheUserScrollsToTheEnd() {
    return this.#step(() => this.#page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)));
  }

  whenTheUserTypes(text) {
    return this.#step(() => this.#page.keyboard.type(text));
  }

  whenTheUserPresses(key) {
    return this.#step(() => this.#page.keyboard.press(key));
  }

  whenTheUserClicksViewedOf(path) {
    return this.#step(() =>
      this.#page
        .locator('[data-diff-header-wrapper]')
        .filter({ hasText: path })
        .getByRole('button', { name: 'Not Viewed' })
        .click(),
    );
  }

  whenTheRunStarts() {
    return this.#step(() => this.#startTheRun());
  }

  whenTheRunFinishes() {
    return this.#step(() => this.#finishTheRun());
  }

  whenThePageIsReloaded() {
    return this.#step(() => this.#page.reload());
  }

  whenTheSavedEntriesBecome(text) {
    return this.#step(async () => {
      const changedKeys = await this.#page.evaluate((newText) => {
        const keys = Object.keys(localStorage);

        for (const key of keys) localStorage.setItem(key, newText);

        return keys;
      }, text);

      expect(changedKeys, 'keys that the script has saved').toHaveLength(1);
    });
  }

  whenSecondsPass(seconds) {
    return this.#step(() => this.#page.clock.runFor(seconds * 1000));
  }

  thenThePopupShows(...entries) {
    return this.#step(async () => {
      await expect(this.#popup()).toBeVisible();

      await expect.poll(() => this.#shownEntries()).toEqual(entries);
    });
  }

  thenNoPopupIsOpen() {
    return this.#step(() => expect(this.#popup()).toHaveCount(0));
  }

  thenRunIsDisabled() {
    return this.#step(() => expect(this.#runButton()).toBeDisabled());
  }

  thenRunIsEnabled() {
    return this.#step(() => expect(this.#runButton()).toBeEnabled());
  }

  thenGitHubHasSavedAsViewed(...paths) {
    return this.#step(async () => {
      const savedAsViewed = await this.#page.evaluate(() => window.gitHub.savedAsViewed);

      expect(savedAsViewed.sort()).toEqual(paths.sort());
    });
  }

  // What the page shows when it opens the view again without a reload.
  thenGitHubsPageRemembersAsViewed(...paths) {
    return this.#step(async () => {
      const rememberedAsViewed = await this.#page.evaluate(() => window.gitHub.rememberedAsViewed);

      expect(rememberedAsViewed.sort()).toEqual(paths.sort());
    });
  }

  thenGitHubGotNoRequestFor(path) {
    return this.#step(async () => {
      const requests = await this.#requests();

      expect(requests.filter((request) => request.path === path)).toEqual([]);
    });
  }

  thenGitHubGotNoRequestToUndoAView() {
    return this.#step(async () => {
      const requests = await this.#requests();

      expect(requests.filter((request) => request.method === 'DELETE')).toEqual([]);
    });
  }

  thenAllRequestsAreApart(...milliseconds) {
    return this.#step(async () => expect(timesBetween(await this.#requests())).toEqual(milliseconds));
  }

  thenTheRequestsForAFileAreApart(path, ...milliseconds) {
    return this.#step(async () => {
      const requests = await this.#requests();

      expect(timesBetween(requests.filter((request) => request.path === path))).toEqual(milliseconds);
    });
  }

  thenThePanelSays(...texts) {
    return this.#step(async () => {
      for (const text of texts) await expect(this.#panel()).toContainText(text);
    });
  }

  thenThePanelDoesNotSay(text) {
    return this.#step(() => expect(this.#panel()).not.toContainText(text));
  }

  thenAMessageSays(text) {
    return this.#step(() => expect.poll(() => this.#messages.join('\n')).toContain(text));
  }

  thenTheConsoleSays(text) {
    return this.#step(() => expect.poll(() => this.#consoleTexts.join('\n')).toContain(text));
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

    page.on('console', (message) => this.#consoleTexts.push(message.text()));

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

  #requests() {
    return this.#page.evaluate(() => window.gitHub.requests);
  }

  #startTheScript() {
    return this.#page.addScriptTag({ content: SCRIPT });
  }

  async #replaceTheEntriesWith(entries) {
    while ((await this.#removeButtons().count()) > 0) await this.#removeButtons().first().click();

    for (const { mode, text } of entries) {
      await this.#addButton().click();

      await this.#modeSelects().last().selectOption(mode);

      await this.#textInputs().last().fill(text);
    }
  }

  async #shownEntries() {
    const valuesOf = (controls) => controls.evaluateAll((elements) => elements.map((element) => element.value));

    const [modes, texts] = await Promise.all([valuesOf(this.#modeSelects()), valuesOf(this.#textInputs())]);

    return modes.map((mode, i) => ({ mode, text: texts[i] }));
  }

  async #startTheRun() {
    await this.#runButton().click();

    await this.#waitUntilThePopupHasLeftThePage();
  }

  // The script goes on with the popup's `close` event, which Chromium only sends with the next frame.
  #waitUntilThePopupHasLeftThePage() {
    return expect(this.#popup({ includeHidden: true })).toHaveCount(0);
  }

  async #finishTheRun() {
    for (let second = 0; second < LONGEST_RUN_IN_SECONDS; second++) {
      await this.#page.clock.runFor(1000);

      if (await this.#page.getByText('(click to close)').isVisible()) return;
    }

    throw new Error(`The run didn't finish within ${LONGEST_RUN_IN_SECONDS} simulated seconds.`);
  }

  #popup(options) {
    return this.#page.getByRole('dialog', { name: 'Mark files as viewed', ...options });
  }

  #modeSelects() {
    return this.#popup().getByRole('combobox', { name: 'Mode' });
  }

  #textInputs() {
    return this.#popup().getByRole('textbox', { name: 'Text' });
  }

  #removeButtons() {
    return this.#popup().getByRole('button', { name: 'Remove entry' });
  }

  #addButton() {
    return this.#popup().getByRole('button', { name: 'Add entry' });
  }

  #closeButton() {
    return this.#popup().getByRole('button', { name: 'Close' });
  }

  #runButton() {
    return this.#popup().getByRole('button', { name: 'Run' });
  }

  #panel() {
    return this.#page.getByText('as viewed');
  }
}

const givenAPullRequest = (page) => new Scenario(page);

module.exports = { Contains, EndsWith, StartsWith, filesNamed, givenAPullRequest, renamed, slowly, viewed };
