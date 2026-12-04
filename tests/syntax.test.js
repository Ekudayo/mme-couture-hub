import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Server modules, browser modules, the ops scripts *and* the test tree itself.
// The test tree is included on purpose: a duplicated `test(...)` header leaves a
// block unclosed, which otherwise surfaces as a bare "Unexpected end of input"
// pointing at the end of the file. A guard living inside a test file can never
// catch that file, so this check lives in its own module.
const DIRS = ['server', path.join('public', 'js'), 'tests', 'scripts'];

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

test('every module parses, so a duplicated or dropped fragment cannot reach CI', () => {
  const offenders = [];
  for (const dir of DIRS) {
    const root = path.join(ROOT, dir);
    if (!existsSync(root)) continue;
    for (const file of walk(root)) {
      try {
        execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
      } catch (error) {
        const detail = String(error.stderr || error.message || error).trim().split('\n').slice(0, 6).join('\n');
        offenders.push(`${path.relative(ROOT, file)}\n${detail}`);
      }
    }
  }
  assert.deepEqual(offenders, [], offenders.join('\n\n'));
});
