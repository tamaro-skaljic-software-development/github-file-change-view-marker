const { test } = require('@playwright/test');

const { Contains, EndsWith, givenAPullRequest } = require('./scenario');

test('Enter runs the popup right after it opens, with .stderr and .snap', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs', 'tests/ui/a.stderr', 'tests/b.snap')
    .whenTheScriptStarts()
    .thenThePopupShows(EndsWith('.stderr'), EndsWith('.snap'))
    .whenTheUserPresses('Enter')
    .whenTheRunFinishes()
    .thenGitHubHasSavedAsViewed('tests/ui/a.stderr', 'tests/b.snap'));

test('+ adds an entry and puts the cursor into its text input', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs')
    .whenTheScriptStarts()
    .whenAnEntryIsAdded()
    .whenTheUserTypes('lib')
    .thenThePopupShows(EndsWith('.stderr'), EndsWith('.snap'), Contains('lib')));

test('- removes its own entry', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs')
    .whenTheScriptStarts()
    .whenTheEntryIsRemoved(EndsWith('.stderr'))
    .thenThePopupShows(EndsWith('.snap')));

test('Run needs an entry', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs')
    .whenTheScriptStarts()
    .whenTheEntryIsRemoved(EndsWith('.stderr'))
    .whenTheEntryIsRemoved(EndsWith('.snap'))
    .thenRunIsDisabled()
    .whenAnEntryIsAdded()
    .thenRunIsEnabled());

test('Run refuses an entry with an empty text', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs')
    .whenTheScriptStarts()
    .whenAnEntryIsAdded()
    .whenRunIsClicked()
    .thenThePopupShows(EndsWith('.stderr'), EndsWith('.snap'), Contains('')));

test('Enter in a text input starts the run', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs', 'src/main.rs')
    .whenTheScriptStarts()
    .whenAnEntryIsAdded()
    .whenTheUserTypes('lib')
    .whenTheUserPresses('Enter')
    .whenTheRunFinishes()
    .thenGitHubHasSavedAsViewed('src/lib.rs'));

for (const control of ['x', 'Esc']) {
  test(`${control} closes the popup without running`, ({ page }) =>
    givenAPullRequest(page)
      .withFiles('tests/ui/a.stderr')
      .whenTheScriptStarts()
      .thenThePopupShows(EndsWith('.stderr'), EndsWith('.snap'))
      .whenThePopupIsClosedWith(control)
      .thenNoPopupIsOpen()
      .whenSecondsPass(5)
      .thenGitHubHasSavedAsViewed());
}

test('a second start keeps the open popup', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs')
    .whenTheScriptStarts()
    .whenTheEntryIsRemoved(EndsWith('.stderr'))
    .whenTheScriptStarts()
    .thenAMessageSays('Already')
    .thenThePopupShows(EndsWith('.snap')));

test('the script starts again after the popup was closed', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs')
    .whenTheScriptStarts()
    .whenThePopupIsClosedWith('x')
    .thenNoPopupIsOpen()
    .whenTheScriptStarts()
    .thenThePopupShows(EndsWith('.stderr'), EndsWith('.snap')));
