import crypto from 'node:crypto';
import express from 'express';
import { config } from '../config.js';
import { hashPassword, logAuthEvent, logAuthFailure, publicUser, signToken, verifyPassword, verifyTokenResult } from '../lib/auth.js';
import { ApiError, asyncRoute, conflict, unauthorized } from '../lib/errors.js';
import { createMailer } from '../lib/mailer.js';
import { ensureConversation, postMessage } from '../lib/messaging.js';
import { findResetToken, issueResetToken, markResetTokenUsed, RESET_TTL_MS } from '../lib/passwordReset.js';
import { email as validateEmail, oneOf, optionalStr, required, str } from '../lib/validate.js';
import { clientView, designerView } from '../lib/views.js';
import { rooms } from '../lib/rooms.js';

const slugify = (value) =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

const inviteCodeFor = (name) => {
  const base = String(name).replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase() || 'ATLR';
  return `${base}-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
};

/**
 * Fixed-window attempt limiter shared by sign-in and password-reset.
 *
 * A key is forgotten as soon as its window lapses, so the map stays bounded by
 * live attempts instead of growing for the whole life of the process (rotating
 * IP/email pairs would otherwise leak memory indefinitely).
 */
function createAttemptLimiter({ windowMs, max, message }) {
  const records = new Map();
  const isExpired = (record, now) => !record || now - record.firstAt > windowMs;

  function prune(now) {
    if (records.size < 1000) return;
    for (const [key, record] of records) {
      if (isExpired(record, now)) records.delete(key);
    }
  }

  return {
    check(key) {
      const record = records.get(key);
      if (!record) return;
      const now = Date.now();
      if (now - record.firstAt > windowMs) {
        records.delete(key);
        return;
      }
      if (record.count >= max) throw new ApiError(429, message);
    },
    fail(key) {
      const now = Date.now();
      const record = records.get(key);
      if (isExpired(record, now)) {
        prune(now);
        records.set(key, { firstAt: now, count: 1 });
        return;
      }
      record.count += 1;
    },
    reset(key) {
      records.delete(key);
    },
  };
}

// bcrypt is deliberately slow, so a probe for an unknown email is padded with a
// throwaway comparison: otherwise "no account" answers faster than "wrong
// password" and the timing difference reveals which addresses are registered.
// The decoy hash is minted once, on the first failed sign-in.
let decoyHash = null;
function burnPasswordComparison(password) {
  if (!decoyHash) decoyHash = hashPassword(crypto.randomBytes(24).toString('hex'));
  verifyPassword(password, decoyHash);
}

function sessionPayload(store, user) {
  const designer = user.designerId ? store.get('designers', user.designerId) : null;
  const client = store.find('clients', (row) => row.userId === user.id);
  return {
    token: signToken(user),
    user: publicUser(user),
    designer: designer ? designerView(store, designer, { privateView: designer.userId === user.id }) : null,
    client: client ? clientView(store, client, { privateView: true }) : null,
  };
}

export function createAuthRouter({ store, notifier, mailer = createMailer() }) {
  const router = express.Router();
  // Injected by createApplication (and by tests); defaults to the env-driven
  // Resend transport so a bare createAuthRouter() still behaves sensibly.
  const accountMailer = mailer;

  // Lightweight brute-force protection for sign-in and reset requests.
  const signInLimiter = createAttemptLimiter({
    windowMs: 15 * 60 * 1000,
    max: 8,
    message: 'Too many sign-in attempts. Please wait 15 minutes and try again.',
  });
  const resetLimiter = createAttemptLimiter({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: 'Too many reset requests. Please wait 15 minutes and try again.',
  });

  router.post(
    '/register',
    asyncRoute((req, res) => {
      const { role } = req.body || {};
      oneOf(role, ['designer', 'customer'], 'role');
      required(req.body, ['name', 'email', 'password']);
      const name = str(req.body.name, { name: 'name', min: 2, max: 80 });
      const email = validateEmail(req.body.email);
      const password = str(req.body.password, { name: 'password', min: 8, max: 128 });
      if (store.find('users', (user) => user.email === email)) {
        throw conflict('An account already exists for this email address.');
      }

      if (role === 'designer') {
        required(req.body, ['atelierName']);
        const atelierName = str(req.body.atelierName, { name: 'atelier name', min: 2, max: 90 });
        const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
        const designerId = `dsg_${crypto.randomUUID().slice(0, 8)}`;
        const baseSlug = slugify(atelierName) || 'atelier';
        let slug = baseSlug;
        let suffix = 1;
        while (store.find('designers', (designer) => designer.slug === slug)) {
          slug = `${baseSlug}-${suffix++}`;
        }
        const user = store.insert('users', {
          id: userId,
          role: 'designer',
          name,
          email,
          passwordHash: hashPassword(password),
          phone: optionalStr(req.body.phone, { name: 'phone', max: 32 }),
          title: optionalStr(req.body.title, { name: 'title', max: 80 }) || 'Atelier Director',
          avatarColor: '#7b1e2b',
          designerId,
        });
        store.insert('designers', {
          id: designerId,
          userId,
          atelierName,
          slug,
          inviteCode: inviteCodeFor(atelierName),
          tagline: optionalStr(req.body.tagline, { name: 'tagline', max: 120 }) || 'New atelier on Madame Couture Hub',
          bio: optionalStr(req.body.bio, { name: 'bio', max: 1600 }),
          location: optionalStr(req.body.location, { name: 'location', max: 120 }),
          specialties: Array.isArray(req.body.specialties)
            ? req.body.specialties.slice(0, 6).map((item) => String(item).slice(0, 40))
            : [],
          status: 'pending',
          rating: 0,
          reviewCount: 0,
          commissionRate: 0.12,
          currency: 'USD',
          foundedYear: new Date().getFullYear(),
          coverColor: '#7b1e2b',
          website: '',
          statusHistory: [{ status: 'pending', at: new Date().toISOString(), reason: 'Self-registered atelier' }],
        });
        notifier.send({
          includeAdmins: true,
          type: 'designer_verification',
          title: `New atelier application · ${atelierName}`,
          body: `${name} applied to open ${atelierName}. Review the atelier profile and approve trading access.`,
          link: '#/designers',
          meta: { designerId },
          dedupeKey: `designer-application:${designerId}`,
        });
        return res.status(201).json(sessionPayload(store, user));
      }

      required(req.body, ['inviteCode']);
      const inviteCode = str(req.body.inviteCode, { name: 'invite code', min: 3, max: 32 }).toUpperCase();
      const designer = store.find('designers', (row) => String(row.inviteCode).toUpperCase() === inviteCode);
      if (!designer) throw new ApiError(404, 'That atelier invite code is not recognised.');
      if (designer.status !== 'active') throw conflict('This atelier is not accepting clients yet.');

      const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
      const user = store.insert('users', {
        id: userId,
        role: 'customer',
        name,
        email,
        passwordHash: hashPassword(password),
        phone: optionalStr(req.body.phone, { name: 'phone', max: 32 }),
        title: optionalStr(req.body.title, { name: 'title', max: 80 }) || 'Private client',
        avatarColor: '#a26769',
        designerId: designer.id,
      });
      const client = store.insert('clients', {
        id: `cli_${crypto.randomUUID().slice(0, 8)}`,
        userId,
        designerId: designer.id,
        name,
        email,
        phone: user.phone,
        status: 'active',
        stylePreferences: '',
        notes: '',
        inviteCodeUsed: designer.inviteCode,
        joinedAt: new Date().toISOString(),
        measurements: [],
        patterns: [],
      });
      const conversation = ensureConversation(store, {
        designerId: designer.id,
        clientId: client.id,
        subject: `${designer.atelierName} · ${name}`,
      });
      postMessage({
        store,
        io: req.app.get('io'),
        notifier,
        conversation,
        sender: { id: 'system', role: 'system', name: 'Atelier Hub' },
        type: 'text',
        body: `${name} joined ${designer.atelierName}. Share your event date and inspiration here to begin the commission.`,
        notify: false,
      });
      notifier.send({
        userIds: [designer.userId],
        type: 'client',
        title: `New client joined · ${name}`,
        body: `${name} joined ${designer.atelierName} with invite code ${designer.inviteCode}. Start a conversation to capture measurements and inspiration.`,
        link: `#/clients/${client.id}`,
        meta: { designerId: designer.id, clientId: client.id },
      });
      req.app.get('io')?.to(rooms.designer(designer.id)).emit('client:new', clientView(store, client, { privateView: true }));
      return res.status(201).json(sessionPayload(store, user));
    }),
  );

  router.post(
    '/login',
    asyncRoute((req, res) => {
      required(req.body, ['email', 'password']);
      const email = validateEmail(req.body.email);
      const key = `${req.ip}:${email}`;
      signInLimiter.check(key);
      const user = store.find('users', (row) => row.email === email);
      // Registration stores `str()`-trimmed passwords, so trim here too: a
      // pasted password with a trailing space/newline must still match.
      const password = String(req.body.password ?? '').trim();
      if (!user) {
        burnPasswordComparison(password);
        signInLimiter.fail(key);
        logAuthFailure(req, 'no account for that email');
        throw unauthorized('Email or password is incorrect.');
      }
      if (!verifyPassword(password, user.passwordHash)) {
        signInLimiter.fail(key);
        logAuthFailure(req, 'wrong password for existing account');
        throw unauthorized('Email or password is incorrect.');
      }
      if (user.role === 'designer') {
        const designer = store.get('designers', user.designerId);
        if (!designer) throw unauthorized('This atelier profile is no longer available.');
        if (designer.status === 'suspended') throw new ApiError(403, 'This atelier is suspended. Contact the platform administrator.');
      }
      signInLimiter.reset(key);
      store.update('users', user.id, { lastLoginAt: new Date().toISOString() });
      res.json(sessionPayload(store, user));
    }),
  );

  // --- Password recovery ------------------------------------------------------
  // The single-use link goes out by mail whenever a transport is configured.
  // Without one, production refuses with 503 instead of claiming an email was
  // sent, and outside production the token is returned so the sign-in screen
  // can show the link as a demo. Reset requests are throttled by `resetLimiter`
  // (declared above), keyed like sign-in so one address cannot spam a mailbox.

  router.post(
    '/forgot-password',
    asyncRoute(async (req, res) => {
      required(req.body, ['email']);
      const email = validateEmail(req.body.email);
      const key = `${req.ip}:${email}`;
      resetLimiter.check(key);
      resetLimiter.fail(key);

      // Identical body whether or not the account exists: no enumeration.
      const payload = {
        ok: true,
        message: 'If an account exists for that email, a reset link has been issued.',
        expiresInMinutes: Math.round(RESET_TTL_MS / 60000),
      };

      const user = store.find('users', (row) => row.email === email);
      if (!user) {
        logAuthEvent(req, 202, 'password reset requested for an unknown email');
        return res.status(202).json(payload);
      }

      if (!accountMailer.enabled && process.env.NODE_ENV === 'production') {
        // Never pretend an email went out: with no transport the user would wait
        // for a message that cannot arrive.
        throw new ApiError(
          503,
          'Password email delivery is not configured on this server. Contact the platform administrator.',
        );
      }

      const { token, expiresAt } = issueResetToken(store, user);
      const origin = config.appOrigin || `${req.protocol}://${req.get('host')}`;
      const resetUrl = `${origin}/#/reset?token=${encodeURIComponent(token)}`;

      if (accountMailer.enabled) {
        try {
          await accountMailer.send({
            to: email,
            subject: 'Reset your Madame Couture Hub password',
            text: [
              `A password reset was requested for ${email}.`,
              '',
              'Open this link within 30 minutes to choose a new password:',
              resetUrl,
              '',
              'If you did not request this, you can ignore this email — the link expires on its own.',
            ].join('\n'),
          });
        } catch (error) {
          console.error('[mail] password reset delivery failed:', error.message);
          throw new ApiError(502, 'We could not send the reset email right now. Please try again shortly.');
        }
        logAuthEvent(req, 202, `password reset email sent to ${email} (expires ${expiresAt})`);
        return res.status(202).json(payload);
      }

      // Demo delivery: no transport configured and not production.
      logAuthEvent(req, 202, `password reset link issued for ${email} (expires ${expiresAt})`);
      payload.resetToken = token;
      payload.resetPath = `#/reset?token=${encodeURIComponent(token)}`;
      return res.status(202).json(payload);
    }),
  );

  router.post(
    '/reset-password',
    asyncRoute((req, res) => {
      required(req.body, ['token', 'password']);
      const token = str(req.body.token, { name: 'reset token', min: 20, max: 200 });
      const password = str(req.body.password, { name: 'password', min: 8, max: 128 });
      const found = findResetToken(store, token);
      if (!found) throw new ApiError(400, 'This reset link is invalid or has expired. Request a new one.');

      const updated = store.update('users', found.user.id, {
        passwordHash: hashPassword(password),
        tokenVersion: (found.user.tokenVersion || 0) + 1,
        lastLoginAt: new Date().toISOString(),
      });
      markResetTokenUsed(store, found.row);
      logAuthEvent(req, 200, `password reset completed for ${found.user.email}`);
      res.json(sessionPayload(store, updated));
    }),
  );

  // Resolves the bearer token for the identity routes. They are mounted before
  // the global authenticate() middleware (so /register and /login stay public),
  // which means req.user is not populated yet when these handlers run.
  function requireUser(req, res, next) {
    if (req.user) return next();
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    const { payload, reason } = verifyTokenResult(token);
    if (!payload) {
      logAuthFailure(req, reason);
      return next(unauthorized());
    }
    const user = store.get('users', payload.sub);
    if (!user) {
      logAuthFailure(req, 'session user no longer exists');
      return next(unauthorized('This session is no longer valid. Please sign in again.'));
    }
    if (Number(payload.tv || 0) !== Number(user.tokenVersion || 0)) {
      logAuthFailure(req, 'session revoked by a later password change');
      return next(unauthorized('This session is no longer valid. Please sign in again.'));
    }
    req.user = user;
    req.actor = {
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      designerId: user.designerId || null,
    };
    next();
  }

  router.get('/me', requireUser, (req, res) => {
    const payload = sessionPayload(store, req.user);
    payload.unreadNotifications = store.count(
      'notifications',
      (notification) => notification.userId === req.user.id && !notification.readAt,
    );
    res.json(payload);
  });

  router.patch(
    '/profile',
    requireUser,
    (req, res) => {
      const body = req.body || {};
      const patch = {};
      if (body.name) patch.name = str(body.name, { name: 'name', min: 2, max: 80 });
      if (body.phone !== undefined) {
        // Whitespace-only input means "clear it": letting `str()` see '   '
        // would answer 422 ("phone must be at least 1 characters") and keep the
        // old number, which looks like a save failure to the user.
        const phone = typeof body.phone === 'string' ? body.phone.trim() : body.phone;
        patch.phone = phone ? str(phone, { name: 'phone', max: 32 }) : '';
      }
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (title) patch.title = str(title, { name: 'title', max: 80 });
      if (body.currentPassword !== undefined || body.newPassword !== undefined) {
        // Both halves are required: a lone `newPassword` used to be ignored and
        // still answered 200, so the settings screen reported a password change
        // that never happened.
        required(body, ['currentPassword', 'newPassword']);
        if (!verifyPassword(String(body.currentPassword).trim(), req.user.passwordHash)) {
          throw new ApiError(422, 'Current password is incorrect.');
        }
        patch.passwordHash = hashPassword(str(body.newPassword, { name: 'new password', min: 8, max: 128 }));
        // Revoke every existing session (other devices included) and hand this
        // caller a fresh token below so they stay signed in.
        patch.tokenVersion = (req.user.tokenVersion || 0) + 1;
      }
      const updated = store.update('users', req.user.id, patch);
      // The atelier's client book renders the `clients` row, not the user row,
      // so a customer's rename or new phone number has to be mirrored or the
      // designer keeps seeing the details captured at registration.
      if (updated.role === 'customer' && (patch.name !== undefined || patch.phone !== undefined)) {
        const linked = store.find('clients', (row) => row.userId === updated.id);
        if (linked) {
          const mirror = {};
          if (patch.name !== undefined) mirror.name = updated.name;
          if (patch.phone !== undefined) mirror.phone = updated.phone;
          store.update('clients', linked.id, mirror);
        }
      }
      const response = { user: publicUser(updated) };
      if (patch.passwordHash) response.token = signToken(updated);
      res.json(response);
    },
  );

  return router;
}
