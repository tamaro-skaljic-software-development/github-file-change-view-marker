const { test } = require('@playwright/test');

const { Contains, EndsWith, StartsWith, givenAPullRequest } = require('./scenario');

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

test('Enter runs the remaining entries after one was removed', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr', 'tests/b.snap')
    .whenTheScriptStarts()
    .whenTheEntryIsRemoved(EndsWith('.stderr'))
    .whenTheUserPresses('Enter')
    .whenTheRunFinishes()
    .thenGitHubHasSavedAsViewed('tests/b.snap'));

test('Run needs an entry, and Enter adds one after the last was removed', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs')
    .whenTheScriptStarts()
    .whenTheEntryIsRemoved(EndsWith('.stderr'))
    .whenTheEntryIsRemoved(EndsWith('.snap'))
    .thenRunIsDisabled()
    .whenTheUserPresses('Enter')
    .thenThePopupShows(Contains(''))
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

test('Esc closes the popup without running', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr')
    .whenTheScriptStarts()
    .thenThePopupShows(EndsWith('.stderr'), EndsWith('.snap'))
    .whenThePopupIsClosedWith('Esc')
    .whenSecondsPass(5)
    .thenGitHubHasSavedAsViewed());

test('a second start keeps the open popup', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs')
    .whenTheScriptStarts()
    .whenTheEntryIsRemoved(EndsWith('.stderr'))
    .whenTheScriptStarts()
    .thenAMessageSays('Already')
    .thenThePopupShows(EndsWith('.snap')));

test('the script starts again after the page has dropped the open popup', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs')
    .whenTheScriptStarts()
    .whenThePageDropsThePopup()
    .whenTheScriptStarts()
    .thenThePopupShows(EndsWith('.stderr'), EndsWith('.snap')));

test('closing the popup with x keeps the entries of the last run', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs')
    .whenTheScriptRunsWith(StartsWith('src/'), Contains('lib'))
    .whenThePageIsReloaded()
    .whenTheScriptStarts()
    .whenTheEntryIsRemoved(StartsWith('src/'))
    .whenThePopupIsClosedWith('x')
    .whenTheScriptStarts()
    .thenThePopupShows(StartsWith('src/'), Contains('lib')));

for (const { damage, saved } of [
  { damage: 'cut off', saved: '[{"mode":"Contains"' },
  { damage: 'of an unknown mode', saved: '[{"mode":"toString","text":"lib"}]' },
]) {
  test(`saved entries that are ${damage} count as a first run`, ({ page }) =>
    givenAPullRequest(page)
      .withFiles('src/lib.rs')
      .whenTheScriptRunsWith(Contains('lib'))
      .whenTheSavedEntriesBecome(saved)
      .whenThePageIsReloaded()
      .whenTheScriptStarts()
      .thenThePopupShows(EndsWith('.stderr'), EndsWith('.snap')));
}

test('the script runs even when the browser refuses to save the entries', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs')
    .whoseBrowserRefusesToSave()
    .whenTheScriptRunsWith(Contains('lib'))
    .thenGitHubHasSavedAsViewed('src/lib.rs')
    .thenTheConsoleSays('Could not save'));
