// Builds mark-viewed.bookmarklet.js from mark-viewed.js. Usage: node build-mark-viewed-bookmarklet.js
const fs = require('fs');
const path = require('path');

const SCRIPT = 'mark-viewed.js';
const BOOKMARKLET = 'mark-viewed.bookmarklet.js';

const BLOCK_COMMENT_ON_OWN_LINE = /^[ \t]*\/\*[\s\S]*?\*\//gm;
const LINE_COMMENT = /(^|\s)\/\/\s.*$/;

// Bookmarks may lose line breaks, so drop the comments and put everything on one line.
const lines = fs
  .readFileSync(path.join(__dirname, SCRIPT), 'utf8')
  .replace(BLOCK_COMMENT_ON_OWN_LINE, (comment) => comment.replace(/[^\n]/g, '')) // keeps the line numbers
  .split(/\r?\n/);

let isInTemplate = false;

const code = lines
  .map((line, i) => {
    const kept = line.replace(LINE_COMMENT, '');

    const leavesOpen = (quote) => kept.split(quote).length % 2 === 0;

    const cutsString = kept !== line && (isInTemplate || ["'", '"', '`'].some(leavesOpen));

    // These patterns can't tell a comment from the same characters in a string, so refuse instead of damaging it.
    if (cutsString || kept.includes('/*')) {
      throw new Error(
        `${SCRIPT}:${i + 1}: ${line.trim()}\n` +
          'Put a comment on a line of its own, or write "//" between spaces and "/*" in a string differently.',
      );
    }

    if (leavesOpen('`')) isInTemplate = !isInTemplate;

    return kept.trim();
  })
  .filter(Boolean)
  .join(' ');

new Function(code); // throws on a syntax error

fs.writeFileSync(path.join(__dirname, BOOKMARKLET), `javascript:${encodeURIComponent(`void ${code}`)}`);

console.log(`${BOOKMARKLET} written (${code.length} characters of code)`);
