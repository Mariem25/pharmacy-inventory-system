import { t, translateServerError } from '../i18n';

// The one place that talks to the server. Pages call api.get('/products')
// and get the JSON back, or an ApiError they can show to the user.

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details || {}; // { fieldName: 'what to fix' } for forms
  }
}

async function request(method, path, { params, body, form } = {}) {
  // Build /api/products?search=doli&page=2, leaving out empty values.
  let url = `/api${path}`;
  if (params) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') query.set(key, value);
    }
    if ([...query].length > 0) url += `?${query}`;
  }

  const options = { method, credentials: 'same-origin' }; // sends the login cookie
  if (form) {
    options.body = form; // FormData (file upload): the browser sets the Content-Type itself
  } else if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', t('Cannot reach the server. Check that it is running and try again.'));
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // Not JSON (for example the dev proxy answering while the API is down).
  }

  if (!response.ok) {
    const error = data?.error;
    // The session ended: tell the app so it can show the login page.
    if (response.status === 401 && error?.code === 'NOT_LOGGED_IN' && path !== '/auth/me') {
      window.dispatchEvent(new Event('session-expired'));
    }
    const code = error?.code || 'SERVER_ERROR';
    const english = error?.message || 'The server did not answer correctly. Check that it is running and try again.';
    // The server writes English; show it in the user's language.
    const { message, details } = translateServerError(code, english, error?.details, error?.details_i18n, error?.message_i18n);
    throw new ApiError(response.status, code, message, details);
  }
  return data;
}

export const api = {
  get: (path, params) => request('GET', path, { params }),
  post: (path, body = {}) => request('POST', path, { body }),
  put: (path, body = {}) => request('PUT', path, { body }),
  del: (path) => request('DELETE', path),
  postForm: (path, form) => request('POST', path, { form }),
};
