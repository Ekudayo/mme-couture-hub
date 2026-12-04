import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApplication } from '../server/index.js';

// Keeps the auth/validation console breadcrumbs out of test output.
process.env.NODE_ENV = 'test';

export const PASSWORD = 'Passw0rd!23';

export async function startTestServer(options = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mme-hub-test-'));
  const application = createApplication({
    dataDir: path.join(dir, 'data'),
    uploadsDir: path.join(dir, 'uploads'),
    ...options,
  });
  const port = await application.start(0, { runEngine: false });
  const base = `http://127.0.0.1:${port}`;

  async function request(method, pathname, { token, body } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`${base}/api${pathname}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    return { status: response.status, data };
  }

  async function login(email, password = PASSWORD) {
    const result = await request('POST', '/auth/login', { body: { email, password } });
    if (result.status !== 200) throw new Error(`Login failed for ${email}: ${JSON.stringify(result.data)}`);
    return result.data;
  }

  return {
    application,
    base,
    port,
    request,
    login,
    async close() {
      await application.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
