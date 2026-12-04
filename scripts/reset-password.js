#!/usr/bin/env node
// Ops escape hatch for when mail delivery is unavailable: set a password
// directly against the JSON store. Every existing session is revoked.
//
// Usage: npm run reset:password -- <email> [new-password]
// With no password a temporary one is generated and printed.
import crypto from 'node:crypto';
import { config } from '../server/config.js';
import { buildSeed } from '../server/db/seed.js';
import { JsonStore } from '../server/db/store.js';
import { hashPassword } from '../server/lib/auth.js';

const [emailArg, passwordArg] = process.argv.slice(2);
if (!emailArg) {
  console.error('Usage: npm run reset:password -- <email> [new-password]');
  process.exit(1);
}

const email = String(emailArg).trim().toLowerCase();
const password = passwordArg ? String(passwordArg) : `tmp-${crypto.randomBytes(6).toString('hex')}`;
if (password.length < 8) {
  console.error('The new password must be at least 8 characters.');
  process.exit(1);
}

const store = new JsonStore({ dir: config.dataDir, seedFactory: buildSeed });
try {
  const user = store.find('users', (row) => row.email === email);
  if (!user) {
    console.error(`No account for ${email}.`);
    process.exitCode = 1;
  } else {
    store.update('users', user.id, {
      passwordHash: hashPassword(password),
      tokenVersion: (user.tokenVersion || 0) + 1,
      lastLoginAt: null,
    });
    console.log(`Password reset for ${email} (${user.role}). New password: ${password}`);
    console.log('Every existing session for this account has been revoked.');
  }
} finally {
  store.close();
}
