const TOKEN_KEY = 'mme.token';

export const session = {
  token: localStorage.getItem(TOKEN_KEY) || null,
  user: null,
  designer: null,
  client: null,
  unreadNotifications: 0,
};

export function setSession(payload) {
  if (payload?.token) {
    session.token = payload.token;
    localStorage.setItem(TOKEN_KEY, payload.token);
  }
  if ('user' in (payload || {})) session.user = payload.user;
  if ('designer' in (payload || {})) session.designer = payload.designer;
  if ('client' in (payload || {})) session.client = payload.client;
  if ('unreadNotifications' in (payload || {})) session.unreadNotifications = payload.unreadNotifications;
}

export function clearSession() {
  session.token = null;
  session.user = null;
  session.designer = null;
  session.client = null;
  session.unreadNotifications = 0;
  localStorage.removeItem(TOKEN_KEY);
}

// Public endpoints: a 401 from these means "wrong credentials", never "your
// session expired". Treating it as an expiry would clear the session and
// re-render the sign-in screen, wiping the form and the server's message.
const PUBLIC_AUTH_PATHS = new Set(['/auth/login', '/auth/register', '/auth/forgot-password', '/auth/reset-password']);

async function request(path, { method = 'GET', body, quiet = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = session.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    const error = new Error('The atelier server is unreachable. Check your connection and try again.');
    error.status = 0;
    throw error;
  }
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;
  if (!response.ok) {
    const error = new Error(data?.error?.message || `Request failed (${response.status})`);
    error.status = response.status;
    error.details = data?.error?.details;
    // The boot-time session probe passes `quiet` so a stale token from a
    // previous run is discarded without claiming a live session "expired".
    if (response.status === 401 && token && !PUBLIC_AUTH_PATHS.has(path)) {
      clearSession();
      if (!quiet) window.dispatchEvent(new CustomEvent('auth:expired'));
    }
    throw error;
  }
  return data;
}

export const api = {
  get: (path, options = {}) => request(path, options),
  post: (path, body = {}) => request(path, { method: 'POST', body }),
  patch: (path, body = {}) => request(path, { method: 'PATCH', body }),
  delete: (path) => request(path, { method: 'DELETE' }),
};

export async function uploadFile(file) {
  if (!file) throw new Error('Choose a file to upload.');
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
    throw new Error('Only PNG, JPEG, WEBP or GIF images can be uploaded.');
  }
  if (file.size > 4 * 1024 * 1024) throw new Error('Images must be 4MB or smaller.');
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Unable to read that image.'));
    reader.readAsDataURL(file);
  });
  const { file: uploaded } = await api.post('/uploads', { dataUrl, name: file.name });
  return uploaded;
}
