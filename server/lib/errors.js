export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (message, details) => new ApiError(400, message, details);
export const unauthorized = (message = 'Authentication required') => new ApiError(401, message);
export const forbidden = (message = 'You do not have access to this resource') => new ApiError(403, message);
export const notFound = (message = 'Resource not found') => new ApiError(404, message);
export const conflict = (message, details) => new ApiError(409, message, details);
export const unprocessable = (message, details) => new ApiError(422, message, details);

export function asyncRoute(handler) {
  return (req, res, next) => {
    try {
      const result = handler(req, res, next);
      if (result && typeof result.catch === 'function') result.catch(next);
    } catch (error) {
      next(error);
    }
  };
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const status = Number(error.status) || 500;
  const expose = status !== 500;
  if (status >= 500) {
    console.error(`[api] ${req.method} ${req.originalUrl} failed:`, error);
  } else if (status !== 401 && process.env.NODE_ENV !== 'test') {
    // 401s are logged by lib/auth.js with the token diagnosis attached; this
    // covers validation/registration rejections that otherwise vanish into the
    // browser's network tab.
    const details = error.details ? ` ${JSON.stringify(error.details)}` : '';
    console.warn(`[api] ${status} ${req.method} ${req.originalUrl} · ${error.message}${details}`);
  }
  res.status(status).json({
    error: {
      // 500 hides internals; deliberate 502/503 explain an operational problem
      // (e.g. "mail is not configured") and must reach the user verbatim.
      message: expose ? error.message : 'Something went wrong on our side.',
      details: error.details || undefined,
    },
  });
}
