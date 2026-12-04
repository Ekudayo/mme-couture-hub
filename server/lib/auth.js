import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { ApiError, forbidden, unauthorized } from './errors.js';

export const hashPassword = (plain) => bcrypt.hashSync(plain, 10);
export const verifyPassword = (plain, hash) => bcrypt.compareSync(plain, hash || '');

export function signToken(user) {
  return jwt.sign(
    // `tv` (token version) couples the JWT to the account state: changing the
    // password bumps users.tokenVersion, which revokes every older session.
    { sub: user.id, role: user.role, designerId: user.designerId || null, tv: user.tokenVersion || 0 },
    config.jwtSecret,
    { expiresIn: config.tokenTtl },
  );
}

export function verifyToken(token) {
  return verifyTokenResult(token).payload;
}

/**
 * Same check as verifyToken but reports *why* a token was rejected, so routes
 * and the server log can distinguish an expired session from a bad signature.
 */
export function verifyTokenResult(token) {
  if (!token) return { payload: null, reason: 'no bearer token' };
  try {
    return { payload: jwt.verify(token, config.jwtSecret), reason: null };
  } catch (error) {
    return {
      payload: null,
      reason: error.name === 'TokenExpiredError' ? 'session token expired' : 'invalid session token',
    };
  }
}

/** Console breadcrumb for auth events; silent while tests run. */
export function logAuthEvent(req, status, message) {
  if (process.env.NODE_ENV === 'test') return;
  console.warn(`[auth] ${status} ${message} · ${req.method} ${req.originalUrl}`);
}

export const logAuthFailure = (req, reason, status = 401) => logAuthEvent(req, status, reason);

export function publicUser(user) {
  if (!user) return null;
  const { passwordHash, ...safe } = user;
  return safe;
}

/**
 * Loads the signed-in user and the tenant context for every request.
 * designer -> req.designer ; customer -> req.clientProfile (their atelier client record)
 */
export function authenticate(store) {
  return (req, res, next) => {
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
    req.actor = { id: user.id, role: user.role, name: user.name, email: user.email, designerId: user.designerId || null };
    if (user.role === 'designer') {
      req.designer = store.get('designers', user.designerId);
      if (!req.designer) return next(forbidden('Your atelier profile is missing. Contact the platform administrator.'));
    }
    if (user.role === 'customer') {
      req.clientProfile = store.find('clients', (client) => client.userId === user.id);
    }
    next();
  };
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}

export function assertDesignerScope(req, designerId) {
  if (req.user.role === 'admin') return true;
  if (req.actor?.designerId !== designerId) {
    throw new ApiError(403, 'This record belongs to another atelier.');
  }
  return true;
}

export function requireActiveDesigner(req, res, next) {
  if (!req.designer) return next(forbidden('Atelier profile missing.'));
  if (req.designer.status !== 'active') {
    return next(forbidden('Your atelier is still under review. You can prepare your portfolio but cannot trade yet.'));
  }
  next();
}
