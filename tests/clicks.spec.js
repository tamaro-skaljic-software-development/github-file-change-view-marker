const { test } = require('@playwright/test');

const { EndsWith, filesNamed, givenAPullRequest, slowly } = require('./scenario');

for (const { jitter, randomNumber, msApart } of [
  { jitter: 'smallest', randomNumber: 0, msApart: 101 },
  { jitter: 'largest', randomNumber: 0.9999, msApart: 200 },
]) {
  test(`clicks are ${msApart} ms apart with the ${jitter} jitter`, ({ page }) =>
    givenAPullRequest(page)
      .withFiles(...filesNamed('tests/ui/#.stderr', 3))
      .whoseRandomNumbersAre(randomNumber)
      .whenTheScriptRunsWith(EndsWith('.stderr'))
      .thenAllRequestsAreApart(msApart, msApart));
}

test('a refused file is sent again after 4, 8, 16, and 32 s, and then the run stops', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr', 'tests/ui/b.stderr')
    .whoseRandomNumbersAre(0)
    .whereGitHubAnswers('tests/ui/a.stderr', 429)
    .whenTheScriptRunsWith(EndsWith('.stderr'))
    .thenTheRequestsForAFileAreApart('tests/ui/a.stderr', 4001, 8001, 16001, 32001)
    .thenGitHubGotNoRequestFor('tests/ui/b.stderr')
    .thenThePanelSays('Marked 0 file(s)', '429', 'tests/ui/a.stderr', 'Reload the page')
    .thenThePanelDoesNotSay('files viewed'));

test('the run goes on when GitHub accepts the last try', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr', 'tests/ui/b.stderr')
    .whereGitHubAnswers('tests/ui/a.stderr', 429, 429, 503, 429, 'accepted')
    .whenTheScriptRunsWith(EndsWith('.stderr'))
    .thenGitHubHasSavedAsViewed('tests/ui/a.stderr', 'tests/ui/b.stderr')
    .thenGitHubsPageRemembersAsViewed('tests/ui/a.stderr', 'tests/ui/b.stderr')
    .thenGitHubGotNoRequestToUndoAView()
    .thenThePanelSays('Marked 2 file(s)'));

test('every refused file starts with the shortest wait', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr', 'tests/ui/b.stderr')
    .whoseRandomNumbersAre(0)
    .whereGitHubAnswers('tests/ui/a.stderr', 429, 429, 'accepted')
    .whereGitHubAnswers('tests/ui/b.stderr', 429, 'accepted')
    .whenTheScriptRunsWith(EndsWith('.stderr'))
    .thenTheRequestsForAFileAreApart('tests/ui/b.stderr', 4001));

for (const { problem, answer, msApart } of [
  { problem: 'a failed connection', answer: 'failed connection', msApart: 4001 },
  { problem: '15 s without a response', answer: 'no response', msApart: 15_000 + 4001 },
]) {
  test(`a file is sent again after ${problem}`, ({ page }) =>
    givenAPullRequest(page)
      .withFiles('tests/ui/a.stderr')
      .whoseRandomNumbersAre(0)
      .whereGitHubAnswers('tests/ui/a.stderr', answer, 'accepted')
      .whenTheScriptRunsWith(EndsWith('.stderr'))
      .thenTheRequestsForAFileAreApart('tests/ui/a.stderr', msApart)
      .thenGitHubHasSavedAsViewed('tests/ui/a.stderr'));
}

test('a click that the page ignores is repeated', ({ page }) =>
  givenAPullRequest(page)
    .withFiles({ path: 'tests/ui/a.stderr', ignoredClicks: 4 })
    .whenTheScriptRunsWith(EndsWith('.stderr'))
    .thenGitHubHasSavedAsViewed('tests/ui/a.stderr'));

test('the run stops at a button that ignores every click', ({ page }) =>
  givenAPullRequest(page)
    .withFiles({ path: 'tests/ui/a.stderr', ignoredClicks: 1000 }, 'tests/ui/b.stderr')
    .whenTheScriptRunsWith(EndsWith('.stderr'))
    .thenGitHubGotNoRequestFor('tests/ui/b.stderr')
    .thenThePanelSays('Marked 0 file(s)', 'tests/ui/a.stderr', 'all commits')
    .thenThePanelDoesNotSay('Reload'));

test('a request that the page sends late is awaited instead of clicking again', ({ page }) =>
  givenAPullRequest(page)
    .withFiles({ path: 'tests/ui/a.stderr', requestDelayMs: 8000 })
    .whenTheScriptRunsWith(EndsWith('.stderr'))
    .thenGitHubHasSavedAsViewed('tests/ui/a.stderr')
    .thenGitHubGotNoRequestToUndoAView()
    .thenThePanelSays('Marked 1 file(s)'));

test('a refused file is sent again after its row has left the page', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr', ...filesNamed('src/module-#.rs', 40))
    .whoseListOnlyHasTheRowsNearTheViewport()
    .whereGitHubAnswers('tests/ui/a.stderr', 429, 'accepted')
    .whenTheScriptStarts()
    .whenTheRunStarts()
    .whenSecondsPass(2)
    .whenTheUserScrollsToTheEnd()
    .whenSecondsPass(3)
    .thenGitHubHasSavedAsViewed('tests/ui/a.stderr'));

test('after a refusal, the script asks for a reload before it runs again', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr')
    .whereGitHubAnswers('tests/ui/a.stderr', 429)
    .whenTheScriptRunsWith(EndsWith('.stderr'))
    .whenTheScriptStarts()
    .thenAMessageSays('Reload the page')
    .thenNoPopupIsOpen()
    .whenThePageIsReloaded()
    .whenTheScriptStarts()
    .thenThePopupShows(EndsWith('.stderr')));

test('Esc during a request waits for the response before the run stops', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr', 'tests/ui/b.stderr')
    .whereGitHubAnswers('tests/ui/a.stderr', slowly('accepted', 5000))
    .whenTheScriptStarts()
    .whenTheRunStarts()
    .whenSecondsPass(2)
    .whenTheUserPresses('Escape')
    .thenThePanelSays('Stopping')
    .whenTheRunFinishes()
    .thenThePanelSays('Stopped', 'Marked 1 file(s)')
    .thenGitHubGotNoRequestFor('tests/ui/b.stderr'));

test('Esc stops the run during a wait', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr', 'tests/ui/b.stderr')
    .whereGitHubAnswers('tests/ui/a.stderr', 429, 'accepted')
    .whenTheScriptStarts()
    .whenTheRunStarts()
    .whenSecondsPass(2)
    .thenThePanelSays('429', 'tests/ui/a.stderr', '4 s')
    .whenTheUserPresses('Escape')
    .whenSecondsPass(1)
    .thenThePanelSays('Stopped', '429', 'tests/ui/a.stderr', 'Reload the page')
    .whenSecondsPass(60)
    .thenGitHubHasSavedAsViewed()
    .thenGitHubGotNoRequestFor('tests/ui/b.stderr'));

test('Esc during a wait leaves a button alone that ignored a click', ({ page }) =>
  givenAPullRequest(page)
    .withFiles({ path: 'tests/ui/a.stderr', ignoredClicks: 1 })
    .whenTheScriptStarts()
    .whenTheRunStarts()
    .whenSecondsPass(2)
    .whenTheUserPresses('Escape')
    .whenTheRunFinishes()
    .thenGitHubHasSavedAsViewed());

test('Esc during a wait first gets the response to a request that the page sent late', ({ page }) =>
  givenAPullRequest(page)
    .withFiles({ path: 'tests/ui/a.stderr', requestDelayMs: 2000 })
    .whereGitHubAnswers('tests/ui/a.stderr', slowly('accepted', 5000))
    .whenTheScriptStarts()
    .whenTheRunStarts()
    .whenSecondsPass(3)
    .whenTheUserPresses('Escape')
    .whenTheRunFinishes()
    .thenThePanelSays('Stopped', 'Marked 1 file(s)'));

test('the panel shows the progress before GitHub has answered the first click', ({ page }) =>
  givenAPullRequest(page)
    .withFiles('tests/ui/a.stderr')
    .whereGitHubAnswers('tests/ui/a.stderr', 'no response')
    .whenTheScriptStarts()
    .whenTheRunStarts()
    .whenSecondsPass(2)
    .thenThePanelSays('0 marked'));

test("a click of the user's own doesn't count as the script's", ({ page }) =>
  givenAPullRequest(page)
    .withFiles({ path: 'tests/ui/a.stderr', ignoredClicks: 1 }, 'src/lib.rs')
    .whenTheScriptStarts()
    .whenTheRunStarts()
    .whenSecondsPass(2)
    .whenTheUserClicksViewedOf('src/lib.rs')
    .thenGitHubHasSavedAsViewed('src/lib.rs')
    .whenTheRunFinishes()
    .thenGitHubHasSavedAsViewed('src/lib.rs', 'tests/ui/a.stderr')
    .thenThePanelSays('Marked 1 file(s)'));
