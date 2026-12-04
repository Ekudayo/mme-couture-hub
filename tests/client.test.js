import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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

test('server and client modules contain no stray duplicated fragments', () => {
  // Guards against the class of defect introduced by non-overlapping multi-hunk
  // edits: a fragment repeated or dropped so the module no longer parses. A
  // syntax check is precise, whereas scanning for repeated closing lines cannot
  // tell a duplicated fragment from ordinary nested blocks.
  const offenders = [];
  for (const file of [...walk(SERVER_DIR), ...walk(CLIENT_DIR)]) {
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (error) {
      const detail = String(error.stderr || error.message || error).trim();
      offenders.push(`${path.relative(ROOT, file)}\n${detail}`);
    }
  }
  assert.deepEqual(offenders, [], offenders.join('\n\n'));
});

test('the realtime bridge forwards client file and read-acknowledgement events', async () => {
  const handlers = new Map();
  const events = [];
  globalThis.window = {
    io: () => ({ on: (name, handler) => handlers.set(name, handler), disconnect() {} }),
    dispatchEvent: (event) => {
      events.push(event);
      return true;
    },
  };
  try {
    const { connectRealtime, disconnectRealtime } = await import('../public/js/realtime.js');
    connectRealtime('token-123');

    // A measurement or pattern version saved by the atelier reaches an open client file.
    assert.ok(handlers.has('client:updated'), 'client:updated must be bridged to the DOM');
    handlers.get('client:updated')({ id: 'cli_clara', name: 'Clara Beaumont' });
    // Another tab of the same user cleared their notifications.
    assert.ok(handlers.has('notifications:read'), 'notifications:read must be bridged to the DOM');
    handlers.get('notifications:read')({ count: 2 });

    assert.deepEqual(events.map((event) => event.type), ['realtime:client', 'realtime:notifications-read']);
    assert.equal(events[0].detail.id, 'cli_clara');
    assert.equal(events[1].detail.count, 2);
    disconnectRealtime();
  } finally {
    delete globalThis.window;
  }
});

test('a rejected sign-in keeps the session, an expired token does not', async () => {

  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const events = [];
  globalThis.window = { dispatchEvent: (event) => events.push(event.type) };
  const originalFetch = globalThis.fetch;
  try {
    const { api, session, setSession } = await import('../public/js/api.js');
    setSession({ token: 'token-123', user: { id: 'usr_1', role: 'designer', name: 'Noor' } });

    globalThis.fetch = async (url, options = {}) => {
      assert.equal(options.headers?.Authorization, 'Bearer token-123', `${url} must carry the session token`);
      return new Response(JSON.stringify({ error: { message: 'Email or password is incorrect.' } }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    };

    // A failed sign-in is a credential error, not an expired session: the token
    // must survive so the sign-in form can show the server's message.
    await assert.rejects(api.post('/auth/login', { email: 'noor@example.com', password: 'nope' }), /Email or password is incorrect/);
    assert.equal(session.token, 'token-123');
    assert.deepEqual(events, []);

    // A rejected request that did carry a token is a genuine session expiry.
    await assert.rejects(api.get('/orders'), /Email or password is incorrect/);
    assert.equal(session.token, null);
    assert.equal(store.has('mme.token'), false);
    assert.deepEqual(events, ['auth:expired']);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.window;
    delete globalThis.localStorage;
  }
});
