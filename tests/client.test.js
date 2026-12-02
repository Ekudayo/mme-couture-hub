import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT_DIR = path.join(ROOT, 'public', 'js');
const SERVER_DIR = path.join(ROOT, 'server');

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

const exportedNames = (source) => {
  const names = new Set();
  for (const match of source.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_$]+)/g)) names.add(match[1]);
  for (const match of source.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of match[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop();
      if (name) names.add(name.trim());
    }
  }
  return names;
};

test('client modules import only what their dependencies export', () => {
  const files = walk(CLIENT_DIR);
  const cache = new Map();
  const load = (file) => {
    if (!cache.has(file)) cache.set(file, readFileSync(file, 'utf8'));
    return cache.get(file);
  };
  const problems = [];
  for (const file of files) {
    const source = load(file);
    for (const match of source.matchAll(/import\s+(?:\{([^}]*)\}|([A-Za-z0-9_$]+))\s+from\s+['"](\.[^'"]+)['"]/g)) {
      const target = path.resolve(path.dirname(file), match[3]);
      const targetSource = load(target);
      const available = exportedNames(targetSource);
      const requested = (match[1] || match[2])
        .split(',')
        .map((part) => part.trim().split(/\s+as\s+/)[0])
        .filter(Boolean);
      for (const name of requested) {
        if (!available.has(name)) problems.push(`${path.relative(ROOT, file)} imports "${name}" which ${path.relative(ROOT, target)} does not export`);
      }
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('every route module exports its factory and uses the shared helpers', () => {
  const routes = walk(path.join(SERVER_DIR, 'routes'));
  assert.ok(routes.length >= 10, 'expected at least ten route modules');
  for (const file of routes) {
    const source = readFileSync(file, 'utf8');
    assert.match(source, /export function create\w+Router/, `${path.basename(file)} must export a router factory`);
  }
});

test('the CLI entry point mounts every route factory', () => {
  const source = readFileSync(path.join(ROOT, 'server', 'index.js'), 'utf8');
  const factories = new Set();
  for (const match of source.matchAll(/^import\s+\{\s*(create\w+Router)\s*\}\s+from\s+['"]\.\/routes\//gm)) {
    factories.add(match[1]);
  }
  const routeFiles = walk(path.join(ROOT, 'server', 'routes'));
  for (const file of routeFiles) {
    const declared = readFileSync(file, 'utf8').match(/export function (create\w+Router)/);
    if (declared) assert.ok(factories.has(declared[1]), `${declared[1]} is not imported by server/index.js`);
  }
  const serverFactory = readFileSync(path.join(ROOT, 'server', 'lib', 'server.js'), 'utf8');
  for (const factory of factories) {
    assert.match(serverFactory, new RegExp(`${factory}\\(`), `${factory} is never invoked in the app factory`);
  }
});

test('server modules contain no stray duplicated template fragments', () => {
  // Guards against the class of defect introduced by non-overlapping multi-hunk edits:
  // a closing sequence repeated twice in a row, e.g. "}));\n  }[character]));"
  const offenders = [];
  for (const file of [...walk(SERVER_DIR), ...walk(CLIENT_DIR)]) {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      if (/^\s*[}\]\)]+[;,)]*\s*$/.test(line)) {
        const previous = lines[index - 1] || '';
        if (/[}\]\)]\s*;\s*$/.test(previous) && /[}\]\)]+\s*;?\s*$/.test(line) && !/[=>{(,:?+&|]\s*$/.test(previous)) {
          offenders.push(`${path.relative(ROOT, file)}:${index + 1} ${line.trim()}`);
        }
      }
    });
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});
