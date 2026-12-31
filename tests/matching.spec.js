const { test } = require('@playwright/test');

const { Contains, EndsWith, StartsWith, givenAPullRequest, renamed } = require('./scenario');

// GitHub's page cuts a renamed file's visible paths to their last 40 characters, so these are longer.
const OLD_FOLDER = 'tests/ui/a-folder-with-a-long-name/before-the-move';

const NEW_FOLDER = 'tests/ui/a-folder-with-a-long-name/after-the-move';

const RULES = [
  {
    rule: 'EndsWith compares the end of the path',
    entries: [EndsWith('.stderr')],
    marked: ['tests/ui/a.stderr'],
    left: ['tests/ui/a.stderr.md'],
  },
  {
    rule: 'StartsWith compares the start of the full path',
    entries: [StartsWith('tests/')],
    marked: ['tests/ui/a.rs'],
    left: ['src/tests/a.rs'],
  },
  {
    rule: 'Contains compares any part of the full path',
    entries: [Contains('ui/a')],
    marked: ['tests/ui/a.rs'],
    left: ['tests/a/ui.rs'],
  },
  {
    rule: 'upper and lower case differ',
    entries: [Contains('README')],
    marked: ['docs/README.md'],
    left: ['docs/readme.md'],
  },
  {
    rule: 'one matching entry is enough',
    entries: [StartsWith('docs/'), EndsWith('.snap')],
    marked: ['docs/a.md', 'src/b.snap'],
    left: ['src/c.rs'],
  },
  {
    rule: 'a renamed file has its new path',
    entries: [StartsWith(NEW_FOLDER)],
    marked: [renamed(`${OLD_FOLDER}/a.rs`, `${NEW_FOLDER}/a.rs`)],
    left: [renamed(`${NEW_FOLDER}/b.rs`, `${OLD_FOLDER}/b.rs`)],
  },
  {
    rule: 'a path can contain "renamed to" itself',
    entries: [StartsWith('tests/')],
    marked: ['tests/a renamed to b.rs', renamed('src/c renamed to d.rs', 'tests/c renamed to d.rs')],
    left: ['src/a renamed to tests/b.rs'],
  },
];

for (const { rule, entries, marked, left } of RULES) {
  test(rule, ({ page }) =>
    givenAPullRequest(page)
      .withFiles(...left, ...marked)
      .whenTheScriptRunsWith(...entries)
      .thenGitHubHasSavedAsViewed(...marked.map((file) => file.path ?? file)));
}
