const { test } = require('@playwright/test');

const { filesNamed, givenAPullRequest, viewed } = require('./scenario');

test('marks files whose diffs load only when they come near the viewport', ({ page }) =>
  givenAPullRequest(page)
    .withFiles(...filesNamed('src/module-#.rs', 10), ...filesNamed('tests/ui/case-#.stderr', 10))
    .whoseDiffsLoadNearTheViewport()
    .whenTheScriptRuns()
    .thenGitHubHasSavedAsViewed(...filesNamed('tests/ui/case-#.stderr', 10)));

test('marks files in a list that only has the rows near the viewport', ({ page }) =>
  givenAPullRequest(page)
    .withFiles(...filesNamed('src/module-#.rs', 10), ...filesNamed('tests/ui/case-#.stderr', 10))
    .whoseDiffsLoadNearTheViewport()
    .whoseListOnlyHasTheRowsNearTheViewport()
    .whenTheScriptRuns()
    .thenGitHubHasSavedAsViewed(...filesNamed('tests/ui/case-#.stderr', 10)));

test('leaves a file alone that is already viewed', ({ page }) =>
  givenAPullRequest(page)
    .withFiles(viewed('tests/ui/a.stderr'), 'tests/ui/b.stderr')
    .whenTheScriptRuns()
    .thenGitHubGotNoRequestFor('tests/ui/a.stderr')
    .thenThePanelSays('1 were already viewed')
    .thenGitHubHasSavedAsViewed('tests/ui/a.stderr', 'tests/ui/b.stderr'));

test('names the number of viewed files and of all files', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('src/lib.rs', 'tests/ui/a.stderr', 'tests/ui/b.stderr')
    .whenTheScriptRuns()
    .thenThePanelSays('2 / 3 files viewed'));

test('a second run replaces the panel of the first', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr')
    .whenTheScriptRuns()
    .thenThePanelSays('Marked 1 file(s)')
    .whenTheScriptRuns()
    .thenThePanelSays('Marked 0 file(s)'));

test('goes on after a file whose diff never loads, and reports it', ({ page }) =>
  givenAPullRequest(page)
    .withFiles({ path: 'tests/ui/a.stderr', neverLoads: true }, 'tests/ui/b.stderr')
    .whenTheScriptRuns()
    .thenGitHubHasSavedAsViewed('tests/ui/b.stderr')
    .thenThePanelSays('1 file(s) could not be marked'));

test('shows a message in a view without "Viewed" buttons', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr')
    .whoseViewHasNoViewedButtons()
    .whenTheScriptStarts()
    .thenAMessageSays('All commits')
    .thenNoPopupIsOpen());

test('shows a message on a page without diffs', ({ page }) =>
  givenAPullRequest(page)
    .whenTheScriptStarts()
    .thenAMessageSays('Files changed'));
