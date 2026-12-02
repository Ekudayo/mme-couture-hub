import { ApiError, unprocessable } from './errors.js';

export function assert(condition, message, status = 422, details) {
  if (!condition) throw new ApiError(status, message, details);
}

export function required(body, fields) {
  const source = body || {};
  const missing = fields.filter((field) => {
    const value = source[field];
    return value === undefined || value === null || value === '';
  });
  assert(missing.length === 0, `Missing required field(s): ${missing.join(', ')}`, 422, { missing });
}

export function str(value, { name = 'value', min = 1, max = 4000 } = {}) {
  const normalized = typeof value === 'string' ? value.trim() : '';
  assert(normalized.length >= min, `${name} must be at least ${min} characters`, 422);
  assert(normalized.length <= max, `${name} must be under ${max} characters`, 422);
  return normalized;
}

export function optionalStr(value, options = {}) {
  if (value === undefined || value === null || value === '') return '';
  return str(value, options);
}

export function int(value, { name = 'value', min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number(value);
  assert(Number.isInteger(parsed), `${name} must be a whole number`, 422);
  assert(parsed >= min && parsed <= max, `${name} must be between ${min} and ${max}`, 422);
  return parsed;
}

export function email(value) {
  const normalized = str(value, { name: 'email', min: 3, max: 254 }).toLowerCase();
  assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized), 'Enter a valid email address', 422);
  return normalized;
}

export function oneOf(value, allowed, name = 'value') {
  assert(allowed.includes(value), `${name} must be one of: ${allowed.join(', ')}`, 422);
  return value;
}

export function isoDate(value, name = 'date') {
  const normalized = str(value, { name, min: 10, max: 10 });
  assert(/^\d{4}-\d{2}-\d{2}$/.test(normalized), `${name} must use the YYYY-MM-DD format`, 422);
  const parsed = new Date(`${normalized}T00:00:00.000Z`);
  assert(!Number.isNaN(parsed.getTime()), `${name} is not a valid date`, 422);
  return normalized;
}
