import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { ApiError, forbidden, unauthorized } from './errors.js';

export const hashPassword = (plain) => bcrypt.hashSync(plain, 10);
export const verifyPassword = (plain, hash) => bcrypt.compareSync(plain, hash || '');

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, designerId: user.designerId || null },
    config.jwtSecret,
    { expiresIn: config.tokenTtl },
  );
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }
}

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
    const payload = token ? verifyToken(token) : null;
    if (!payload) return next(unauthorized());
    const user = store.get('users', payload.sub);
    if (!user) return next(unauthorized('This session is no longer valid. Please sign in again.'));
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
