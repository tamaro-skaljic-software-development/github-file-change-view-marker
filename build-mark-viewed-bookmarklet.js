// Builds mark-viewed.bookmarklet.txt from mark-viewed.js. Usage: node build-bookmarklet.js
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, 'mark-viewed.js'), 'utf8');
// Bookmarks may lose line breaks, so drop the comments and put everything on one line.
const code = source
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split(/\r?\n/)
  .map((line) => line.replace(/(^|\s)\/\/\s.*$/, '').trim())
  .filter(Boolean)
  .join(' ');
new Function(code); // throws on a syntax error
fs.writeFileSync(path.join(__dirname, 'mark-viewed.bookmarklet.js'), `javascript:${encodeURIComponent(`void ${code}`)}`);
console.log(`mark-viewed.bookmarklet.txt written (${code.length} characters of code)`);
