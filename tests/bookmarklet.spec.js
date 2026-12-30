const { execFileSync } = require('node:child_process');
const { copyFileSync, mkdtempSync, readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const { expect, test } = require('@playwright/test');

const { givenAPullRequest } = require('./scenario');

const REPOSITORY = join(__dirname, '..');

const BUILD_SCRIPT = 'build-mark-viewed-bookmarklet.js';

// The build writes beside itself, and the container can only read the repository.
const buildInACopy = () => {
  const folder = mkdtempSync(join(tmpdir(), 'bookmarklet-'));

  for (const name of [BUILD_SCRIPT, 'mark-viewed.js']) copyFileSync(join(REPOSITORY, name), join(folder, name));

  const output = execFileSync('node', [join(folder, BUILD_SCRIPT)], { encoding: 'utf8' });

  const [writtenFile] = output.split(' ');

  return readFileSync(join(folder, writtenFile), 'utf8');
};

test('the checked-in bookmarklet is the current build of the script', () => {
  expect(readFileSync(join(REPOSITORY, 'mark-viewed.bookmarklet.js'), 'utf8')).toBe(buildInACopy());
});

test('the bookmarklet marks files', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs', 'tests/ui/a.stderr')
    .whenTheBookmarkletRuns()
    .thenGitHubHasSavedAsViewed('tests/ui/a.stderr'));
