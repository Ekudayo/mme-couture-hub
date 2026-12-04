import crypto from 'node:crypto';

/**
 * Single-use password reset links.
 *
 * Only the SHA-256 of the token is stored, so a leaked/inspected db.json cannot
 * be replayed as a reset link. Tokens live for 30 minutes, one active link per
 * account, and are consumed exactly once. There is no mail transport in this
 * deployment — see the /auth/forgot-password route for how the link is handed
 * back — but the token rules here are the same ones a real mailer would use.
 */
export const RESET_TTL_MS = 30 * 60 * 1000;

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

/** Removes links that expired more than a day ago so the collection cannot grow forever. */
export function pruneResetTokens(store, now = Date.now()) {
  const cutoff = now - 24 * 60 * 60 * 1000;
  for (const row of store.all('passwordResets')) {
    if (new Date(row.expiresAt).getTime() < cutoff) store.remove('passwordResets', row.id);
  }
}

/** Issues a fresh link and retires any link that was still outstanding for the user. */
export function issueResetToken(store, user, { now = Date.now() } = {}) {
  pruneResetTokens(store, now);
  for (const row of store.all('passwordResets', (item) => item.userId === user.id && !item.usedAt)) {
    store.update('passwordResets', row.id, { usedAt: new Date(now).toISOString() });
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(now + RESET_TTL_MS).toISOString();
  store.insert('passwordResets', {
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt,
    usedAt: null,
  });
  return { token, expiresAt };
}

/**
 * Read-only lookup: returns `{ row, user }` for a live link, else null.
 * The caller marks the link used only after the new password is accepted, so a
 * rejected password does not burn the link.
 */
export function findResetToken(store, token, { now = Date.now() } = {}) {
  if (!token) return null;
  const row = store.find('passwordResets', (item) => item.tokenHash === hashToken(token));
  if (!row || row.usedAt) return null;
  if (new Date(row.expiresAt).getTime() <= now) return null;
  const user = store.get('users', row.userId);
  return user ? { row, user } : null;
}

export function markResetTokenUsed(store, row, { now = Date.now() } = {}) {
  store.update('passwordResets', row.id, { usedAt: new Date(now).toISOString() });
}
