const { spawnSync } = require('node:child_process');
const { existsSync, mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const { expect, test } = require('@playwright/test');

const { givenAPullRequest } = require('./scenario');

const BUILD_SCRIPT = 'build-mark-viewed-bookmarklet.js';

const BOOKMARKLET = 'mark-viewed.bookmarklet.js';

const inRepository = (name) => readFileSync(join(__dirname, '..', name), 'utf8');

// The build writes beside itself, and the container can only read the repository. So it runs on a copy.
const build = (source) => {
  const folder = mkdtempSync(join(tmpdir(), 'bookmarklet-'));

  writeFileSync(join(folder, BUILD_SCRIPT), inRepository(BUILD_SCRIPT));

  writeFileSync(join(folder, 'mark-viewed.js'), source);

  const { stderr, stdout } = spawnSync('node', [join(folder, BUILD_SCRIPT)], { encoding: 'utf8' });

  const bookmarklet = join(folder, BOOKMARKLET);

  return { bookmarklet: existsSync(bookmarklet) ? readFileSync(bookmarklet, 'utf8') : null, stderr, stdout };
};

test('the checked-in bookmarklet is the current build of the script', () => {
  const { bookmarklet, stdout } = build(inRepository('mark-viewed.js'));

  expect(inRepository(BOOKMARKLET)).toBe(bookmarklet);

  expect(stdout).toContain(BOOKMARKLET);
});

for (const { damaged, lines } of [
  { damaged: 'a string with //', lines: ["  const NOTE = 'one // two';"] },
  { damaged: 'a string with /*', lines: ["  const NOTE = 'one /* two */ three';"] },
  { damaged: 'a text over several lines with //', lines: ['  const NOTE = `', '    one // two', '  `;'] },
]) {
  test(`the build refuses ${damaged}, which it would cut off`, () => {
    const [firstLine, ...otherLines] = inRepository('mark-viewed.js').split('(async () => {');

    const { bookmarklet, stderr } = build(`${firstLine}(async () => {\n${lines.join('\n')}${otherLines.join('')}`);

    expect(bookmarklet).toBeNull();

    expect(stderr).toMatch(/mark-viewed\.js:\d+: .*one/);
  });
}

test('the bookmarklet marks files', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs', 'tests/ui/a.stderr')
    .whenTheBookmarkletRuns()
    .thenGitHubHasSavedAsViewed('tests/ui/a.stderr'));
