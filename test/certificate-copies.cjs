// Run from any directory with the five repositories checked out side by side.
// Default is read-only. --sync copies Luna files into clean tracked destinations.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const source = path.resolve(__dirname, '..');
const games = ['ethicity-data', 'ethicity-privacy', 'ethicity-publicness/publicness', 'ethicity-transparency'];
const files = ['js/completion-certificate.js', 'css/completion-certificate.css', 'test/completion-certificate.test.cjs'];
const normalize = s => s.replace(/\r\n/g, '\n');
const sync = process.argv[2] === '--sync';
const changes = [];
for (const file of files) {
  const expected = normalize(fs.readFileSync(path.join(source, file), 'utf8'));
  for (const game of games) {
    const cwd = path.resolve(source, '..', game);
    const relative = file.replace(/^test\//, 'tests/');
    const dest = path.join(cwd, relative);
    const actual = fs.readFileSync(dest, 'utf8');
    if (normalize(actual) === expected) continue;
    console.error('Mismatch', game, relative);
    if (sync) {
      const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
      git('ls-files', '--error-unmatch', '--', relative);
      if (git('status', '--porcelain', '--', relative).trim()) throw Error('Local edits in ' + dest);
    }
    changes.push([dest, actual.includes('\r\n') ? expected.replace(/\n/g, '\r\n') : expected]);
  }
}
if (changes.length && !sync) process.exitCode = 1;
else {
  for (const [dest, contents] of changes) fs.writeFileSync(dest, contents);
  console.log('Certificate JS, CSS and tests match in all five games. Updated', changes.length);
}
